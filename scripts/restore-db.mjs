import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = path.resolve(process.cwd(), process.env.DB_PATH ?? 'data/sadecbloom-local.db');
const backupArg = process.argv[2];
if (!backupArg || !fs.existsSync(backupArg)) {
  process.stderr.write('Usage: node scripts/restore-db.mjs <backup-file.db>\n');
  process.exit(1);
}
execFileSync('sqlite3', [dbPath, `.restore '${path.resolve(backupArg)}'`], { stdio: 'inherit' });
process.stdout.write(`Restored ${dbPath} from ${backupArg}\n`);
