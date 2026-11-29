import path from 'node:path';
import { LocalSqliteDb, applyMigrations } from './db.js';

const dbPath = process.env.DB_PATH ?? path.resolve(process.cwd(), '../../data/sadecbloom-local.db');
const migrationsDir = path.resolve(process.cwd(), '../../db/migrations');
const db = new LocalSqliteDb(dbPath);
const applied = applyMigrations(db, migrationsDir);
db.close();
process.stdout.write(`Applied migrations (${applied.length}): ${applied.join(', ') || 'none'}\n`);
