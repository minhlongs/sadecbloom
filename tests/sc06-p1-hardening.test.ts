import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LocalSqliteDb, applyMigrations } from '../apps/api/src/db.js';
import { seedDatabase } from '../apps/api/src/seed.js';
import { createApp } from '../apps/api/src/app.js';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'db/migrations');

function createTestDb(): LocalSqliteDb {
  const db = new LocalSqliteDb(':memory:');
  applyMigrations(db, MIGRATIONS_DIR);
  seedDatabase(db);
  return db;
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  username: string,
  password: string
): Promise<{ cookie: string; csrfToken: string }> {
  const res = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const cookie = setCookie.split(';')[0] ?? '';
  const body = (await res.json()) as { csrfToken: string };
  return { cookie, csrfToken: body.csrfToken };
}

function buildInterviewPayload(leadId: string, idempotencyKey: string, notes = 'Ghi chú thực địa ẩn danh.') {
  return {
    leadId,
    interviewDate: '2026-11-29',
    method: 'IN_PERSON',
    durationMinutes: 25,
    completed: true,
    isFollowUp: false,
    respondentRoleCategory: 'OWNER',
    quotesLast7d: '10-20',
    typicalSkusPerQuote: '5-10',
    currentQuoteChannel: 'ZALO',
    currentSoftwareCategory: 'NONE',
    softwareSpendRange: '0',
    reportedQuoteDurationMin: '20',
    observedQuoteDurationMin: '18',
    priceErrorExperience: 'OCCASIONAL',
    quantitySpecError: 'OCCASIONAL',
    commercialImpact: 'MEDIUM',
    topThreePain: true,
    wtpCategory: 'W2',
    offerTested: 'A1',
    objectionCategory: 'PRICE',
    nonIdentifyingNotes: notes,
    scriptVersion: 'v1.0',
    idempotencyKey,
  };
}

function buildExpensePayload(idempotencyKey: string, submittedVnd = 120000, reason = 'Chi phí di chuyển thực địa') {
  return {
    trancheCode: 'TRANCHE_A',
    category: 'TRAVEL',
    submittedVnd,
    reason,
    idempotencyKey,
  };
}

describe('SC06.2 P1 Hardening', () => {
  let db: LocalSqliteDb;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createTestDb();
    app = createApp({ db });
  });

  afterEach(() => {
    db.close();
  });

  describe('1. Idempotency Hardening (POST /api/interviews & POST /api/expenses)', () => {
    it('isolates idempotency keys across different users on POST /api/interviews', async () => {
      const agent1 = await loginAs(app, 'field.agent1', 'FieldAgent@2026!');
      const lead = await loginAs(app, 'field.lead', 'FieldLead@2026!');
      const sharedKey = 'idem-shared-interview-001';

      const res1 = await app.request('/api/interviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: agent1.cookie,
          'x-csrf-token': agent1.csrfToken,
        },
        body: JSON.stringify(buildInterviewPayload('lead_syn_01', sharedKey)),
      });
      expect(res1.status).toBe(201);
      const body1 = (await res1.json()) as { id: string };

      const res2 = await app.request('/api/interviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: lead.cookie,
          'x-csrf-token': lead.csrfToken,
        },
        body: JSON.stringify(buildInterviewPayload('lead_syn_01', sharedKey)),
      });
      expect(res2.status).toBe(201);
      const body2 = (await res2.json()) as { id: string };

      expect(body1.id).not.toBe(body2.id);
    });

    it('replays identical payload and returns 409 IDEMPOTENCY_PAYLOAD_MISMATCH on modified payload for POST /api/interviews', async () => {
      const agent1 = await loginAs(app, 'field.agent1', 'FieldAgent@2026!');
      const key = 'idem-interview-hash-001';

      const first = await app.request('/api/interviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: agent1.cookie,
          'x-csrf-token': agent1.csrfToken,
        },
        body: JSON.stringify(buildInterviewPayload('lead_syn_01', key, 'Original notes')),
      });
      expect(first.status).toBe(201);
      const firstBody = (await first.json()) as { id: string };

      const replay = await app.request('/api/interviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: agent1.cookie,
          'x-csrf-token': agent1.csrfToken,
        },
        body: JSON.stringify(buildInterviewPayload('lead_syn_01', key, 'Original notes')),
      });
      expect(replay.status).toBe(201);
      const replayBody = (await replay.json()) as { id: string };
      expect(replayBody.id).toBe(firstBody.id);

      const mismatch = await app.request('/api/interviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: agent1.cookie,
          'x-csrf-token': agent1.csrfToken,
        },
        body: JSON.stringify(buildInterviewPayload('lead_syn_01', key, 'Tampered notes')),
      });
      expect(mismatch.status).toBe(409);
      const mismatchBody = (await mismatch.json()) as { code: string };
      expect(mismatchBody.code).toBe('IDEMPOTENCY_PAYLOAD_MISMATCH');
    });

    it('isolates idempotency keys across users and returns 409 on payload mismatch for POST /api/expenses', async () => {
      const agent1 = await loginAs(app, 'field.agent1', 'FieldAgent@2026!');
      const agent2 = await loginAs(app, 'field.agent2', 'FieldAgent@2026!');
      const key = 'idem-expense-001';

      const res1 = await app.request('/api/expenses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: agent1.cookie,
          'x-csrf-token': agent1.csrfToken,
        },
        body: JSON.stringify(buildExpensePayload(key, 120000)),
      });
      expect(res1.status).toBe(201);
      const body1 = (await res1.json()) as { id: string };

      const res2 = await app.request('/api/expenses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: agent2.cookie,
          'x-csrf-token': agent2.csrfToken,
        },
        body: JSON.stringify(buildExpensePayload(key, 120000)),
      });
      expect(res2.status).toBe(201);
      const body2 = (await res2.json()) as { id: string };
      expect(body2.id).not.toBe(body1.id);

      const mismatch = await app.request('/api/expenses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: agent1.cookie,
          'x-csrf-token': agent1.csrfToken,
        },
        body: JSON.stringify(buildExpensePayload(key, 999000)),
      });
      expect(mismatch.status).toBe(409);
      const mismatchBody = (await mismatch.json()) as { code: string };
      expect(mismatchBody.code).toBe('IDEMPOTENCY_PAYLOAD_MISMATCH');
    });
  });

  describe('2. PATCH /api/settings/:key Allowlist, Audit & RBAC', () => {
    it('rejects unknown setting keys with 400 INVALID_SETTING_KEY', async () => {
      const founder = await loginAs(app, 'founder', 'Founder@2026!');
      const res = await app.request('/api/settings/arbitrary_unlisted_key', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: founder.cookie,
          'x-csrf-token': founder.csrfToken,
        },
        body: JSON.stringify({ value: 'true' }),
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe('INVALID_SETTING_KEY');
    });

    it('updates allowlisted setting and writes an audit_logs entry for FOUNDER', async () => {
      const founder = await loginAs(app, 'founder', 'Founder@2026!');
      const res = await app.request('/api/settings/orca_dispatch_paused', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: founder.cookie,
          'x-csrf-token': founder.csrfToken,
        },
        body: JSON.stringify({ value: 'true' }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { key: string; value: string };
      expect(body).toEqual({ key: 'orca_dispatch_paused', value: 'true' });

      const audit = db.get<{ action: string; resource_type: string; resource_id: string; outcome: string }>(
        `SELECT action, resource_type, resource_id, outcome
         FROM audit_logs
         WHERE action = 'SETTING_UPDATED' AND resource_id = 'orca_dispatch_paused'
         ORDER BY created_at DESC LIMIT 1`
      );
      expect(audit).toEqual({
        action: 'SETTING_UPDATED',
        resource_type: 'SYSTEM_SETTING',
        resource_id: 'orca_dispatch_paused',
        outcome: 'SUCCESS',
      });
    });

    it('denies FIELD_AGENT, FIELD_LEAD, and ENGINEERING_AGENT with 403', async () => {
      const nonFounders = [
        { username: 'field.agent1', password: 'FieldAgent@2026!' },
        { username: 'field.lead', password: 'FieldLead@2026!' },
        { username: 'orca.agent', password: 'EngAgent@2026!' },
      ];

      for (const account of nonFounders) {
        const session = await loginAs(app, account.username, account.password);
        const res = await app.request('/api/settings/orca_dispatch_paused', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Cookie: session.cookie,
            'x-csrf-token': session.csrfToken,
          },
          body: JSON.stringify({ value: 'true' }),
        });
        expect(res.status).toBe(403);
      }
    });
  });
});
