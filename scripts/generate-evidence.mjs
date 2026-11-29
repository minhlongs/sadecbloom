import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const targetDir = path.resolve(
  process.cwd(),
  process.argv[2] ?? 'plans/reports/261129-1633-sc04-acceptance'
);

if (!fs.existsSync(targetDir)) {
  process.stderr.write(`Target evidence directory not found: ${targetDir}\n`);
  process.exit(1);
}

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (
      entry.isFile() &&
      entry.name !== 'SHA256SUMS.txt' &&
      entry.name !== 'SHA256SUMS.txt.sha256'
    ) {
      files.push(full);
    }
  }
  return files.sort();
}

const files = walk(targetDir);
const lines = files.map((file) => {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const rel = path.relative(targetDir, file);
  return `${hash}  ${rel}`;
});

const manifestPath = path.join(targetDir, 'SHA256SUMS.txt');
const manifestContent = `${lines.join('\n')}\n`;
fs.writeFileSync(manifestPath, manifestContent, 'utf8');

const detachedHash = crypto.createHash('sha256').update(manifestContent).digest('hex');
const detachedPath = path.join(targetDir, 'SHA256SUMS.txt.sha256');
fs.writeFileSync(detachedPath, `${detachedHash}  SHA256SUMS.txt\n`, 'utf8');

process.stdout.write(
  `Generated SHA-256 manifest for ${files.length} files:\n- ${manifestPath}\n- ${detachedPath} (${detachedHash})\n`
);
