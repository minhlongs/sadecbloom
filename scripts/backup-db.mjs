import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = path.resolve(process.cwd(), process.env.DB_PATH ?? 'data/sadecbloom-local.db');
const backupDir = path.resolve(process.cwd(), 'data/backups');
fs.mkdirSync(backupDir, { recursive: true });
const outPath = path.join(backupDir, `sadecbloom-backup-${Date.now()}.db`);

execFileSync('sqlite3', [dbPath, `.backup '${outPath}'`], { stdio: 'inherit' });
process.stdout.write(`Backup created: ${outPath}\n`);
