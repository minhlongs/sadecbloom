import fs from 'node:fs';
import path from 'node:path';

const pidFile = path.join(process.cwd(), '.runtime', 'pids.json');
if (!fs.existsSync(pidFile)) {
  process.stdout.write('No tracked SaDecBloom local processes found.\n');
  process.exit(0);
}

const data = JSON.parse(fs.readFileSync(pidFile, 'utf8'));
for (const [name, pid] of Object.entries({ api: data.apiPid, web: data.webPid })) {
  if (typeof pid === 'number') {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try { process.kill(pid, 'SIGTERM'); } catch {}
    }
    process.stdout.write(`Stopped ${name} (PID ${pid})\n`);
  }
}
fs.unlinkSync(pidFile);
