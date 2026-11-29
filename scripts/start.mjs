import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const root = process.cwd();
const runtimeDir = path.join(root, '.runtime');
fs.mkdirSync(runtimeDir, { recursive: true });
const pidFile = path.join(runtimeDir, 'pids.json');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForHttp(url, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {}
    await sleep(300);
  }
  return false;
}

// Clean any stale local processes we started (kill process group first)
if (fs.existsSync(pidFile)) {
  try {
    const old = JSON.parse(fs.readFileSync(pidFile, 'utf8'));
    for (const pid of [old.apiPid, old.webPid]) {
      if (typeof pid === 'number') {
        try {
          process.kill(-pid, 'SIGTERM');
        } catch {
          try {
            process.kill(pid, 'SIGTERM');
          } catch {}
        }
      }
    }
    await sleep(500);
  } catch {}
}

// Fail loudly if ports are still occupied by an untracked process
for (const port of [4101, 4100]) {
  if (await isPortOpen(port)) {
    process.stderr.write(
      `ERROR: Port 127.0.0.1:${port} is already in use by another process. Stop the existing owner (lsof -i :${port}) before running pnpm start.\n`
    );
    process.exit(1);
  }
}

execFileSync('pnpm', ['--filter', '@sadecbloom/api', 'db:migrate'], { stdio: 'inherit' });
execFileSync('pnpm', ['--filter', '@sadecbloom/api', 'db:seed'], { stdio: 'inherit' });

const apiLog = fs.openSync(path.join(runtimeDir, 'api.log'), 'a');
const webLog = fs.openSync(path.join(runtimeDir, 'web.log'), 'a');

const api = spawn('pnpm', ['--filter', '@sadecbloom/api', 'start'], {
  cwd: root,
  detached: true,
  stdio: ['ignore', apiLog, apiLog],
});

const web = spawn('pnpm', ['--filter', '@sadecbloom/web', 'preview', '--strictPort'], {
  cwd: root,
  detached: true,
  stdio: ['ignore', webLog, webLog],
});

api.unref();
web.unref();

fs.writeFileSync(
  pidFile,
  JSON.stringify({ apiPid: api.pid, webPid: web.pid, startedAt: new Date().toISOString() }, null, 2)
);

const apiReady = await waitForHttp('http://127.0.0.1:4101/api/health');
const webReady = await waitForHttp('http://127.0.0.1:4100/');

if (!apiReady || !webReady) {
  for (const pid of [api.pid, web.pid]) {
    if (typeof pid === 'number') {
      try {
        process.kill(-pid, 'SIGTERM');
      } catch {
        try {
          process.kill(pid, 'SIGTERM');
        } catch {}
      }
    }
  }
  try { fs.unlinkSync(pidFile); } catch {}
  try { fs.closeSync(apiLog); } catch {}
  try { fs.closeSync(webLog); } catch {}
  process.stderr.write(
    `ERROR: SaDecBloom local services failed healthcheck (apiReady=${apiReady}, webReady=${webReady}). Cleaned up spawned processes. Check .runtime/api.log and .runtime/web.log.\n`
  );
  process.exit(1);
}

process.stdout.write(
  `Started SaDecBloom Admin OS (healthcheck 200 OK):\n- API: http://127.0.0.1:4101 (PID ${api.pid})\n- Admin UI: http://127.0.0.1:4100/admin/overview (PID ${web.pid})\n- Field PWA: http://127.0.0.1:4100/field/today\n`
);
