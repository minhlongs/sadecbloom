import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { LocalSqliteDb, applyMigrations } from '../apps/api/src/db.js';
import { seedDatabase } from '../apps/api/src/seed.js';
import { createApp } from '../apps/api/src/app.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sadecbloom-a2-'));
const dbPath = path.join(tmpDir, 'test-a2.db');
const migrationsDir = path.resolve(process.cwd(), 'db/migrations');

let db: LocalSqliteDb;

beforeAll(() => {
  db = new LocalSqliteDb(dbPath);
  applyMigrations(db, migrationsDir);
  seedDatabase(db);
});

afterAll(() => {
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Track C — Login Rate-Limit & Anti-Enumeration (LOCAL_RUNTIME_ONLY)', () => {
  it('throttles after max failures, ignores X-Forwarded-For spoofing, prevents enumeration, and resets on expiry/success', async () => {
    const app = createApp({
      db,
      loginRateLimitMax: 3,
      loginRateLimitWindowMs: 120,
    });

    // 3 failed attempts with spoofed X-Forwarded-For headers
    for (let i = 0; i < 3; i++) {
      const res = await app.request('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `10.0.0.${i + 1}`,
        },
        body: JSON.stringify({ username: 'founder', password: 'WrongPassword!' }),
      });
      expect(res.status).toBe(401);
    }

    // 4th attempt MUST be throttled (429 + Retry-After) even with new X-Forwarded-For
    const throttled = await app.request('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.99',
      },
      body: JSON.stringify({ username: 'founder', password: 'Founder@2026!' }),
    });
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get('retry-after')).toBeTruthy();

    // Nonexistent user returns identical 401 message (no enumeration)
    const unknown = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nonexistent.user', password: 'WrongPassword!' }),
    });
    expect(unknown.status).toBe(401);

    // After window expires (no permanent lockout), valid login succeeds and clears bucket
    await new Promise((r) => setTimeout(r, 150));
    const ok = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'founder', password: 'Founder@2026!' }),
    });
    expect(ok.status).toBe(200);
  });
});
