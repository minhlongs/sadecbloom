import { serve } from '@hono/node-server';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { LocalSqliteDb, applyMigrations } from './db.js';
import { seedDatabase } from './seed.js';
import { createApp } from './app.js';

const port = Number(process.env.API_PORT ?? '4101');
const dbPath = process.env.DB_PATH ?? path.resolve(process.cwd(), '../../data/sadecbloom-local.db');
const migrationsDir = path.resolve(process.cwd(), '../../db/migrations');

let gitSha = process.env.GIT_SHA ?? '095113768993d196775e112bd4480cfcdf1d5852';
try {
  gitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
} catch {
  // fallback to default
}

const db = new LocalSqliteDb(dbPath);
applyMigrations(db, migrationsDir);
seedDatabase(db);

const app = createApp({ db, gitSha });

const server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, (info) => {
  process.stdout.write(`SaDecBloom Admin API running at http://127.0.0.1:${info.port}\n`);
});

const shutdown = (): void => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
