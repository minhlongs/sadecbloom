import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LocalSqliteDb, applyMigrations } from '../apps/api/src/db.js';
import { seedDatabase } from '../apps/api/src/seed.js';
import { createApp } from '../apps/api/src/app.js';
import {
  LocalSqliteAsyncAdapter,
  D1AsyncAdapter,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
} from '../apps/api/src/db-adapter.js';
import { enqueueOutboxEvent } from '../apps/api/src/orca-outbox.js';
import { verifyCfAccessJwt } from '../apps/api/src/cf-access.js';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'db/migrations');

function createTestDb(): LocalSqliteDb {
  const db = new LocalSqliteDb(':memory:');
  applyMigrations(db, MIGRATIONS_DIR);
  seedDatabase(db);
  return db;
}

function buildValidInterviewPayload(leadId = 'lead_syn_01', idempotencyKey?: string) {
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
    nonIdentifyingNotes: 'Ghi chú thực địa đã ẩn danh.',
    scriptVersion: 'v1.0',
    ...(idempotencyKey ? { idempotencyKey } : {}),
  };
}

describe('SC06: Cloudflare Private Field Pilot & Orca Live Intelligence', () => {
  let db: LocalSqliteDb;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(() => {
    db.close();
    delete process.env.SADECBLOOM_ENV;
  });

  describe('1. AsyncDbAdapter (LocalSqliteAsyncAdapter + D1AsyncAdapter)', () => {
    it('supports first, all, run, and transactional batch on LocalSqliteAsyncAdapter', async () => {
      const adapter = new LocalSqliteAsyncAdapter(db);
      const batchRes = await adapter.batch([
        {
          sql: `INSERT INTO system_settings (key, value) VALUES (?, ?)`,
          params: ['sc06_test_a', '1'],
        },
        {
          sql: `INSERT INTO system_settings (key, value) VALUES (?, ?)`,
          params: ['sc06_test_b', '2'],
        },
      ]);
      expect(batchRes).toHaveLength(2);
      expect(batchRes[0]?.changes).toBe(1);

      const one = await adapter.first<{ key: string; value: string }>(
        `SELECT key, value FROM system_settings WHERE key = ?`,
        ['sc06_test_a']
      );
      expect(one).toEqual({ key: 'sc06_test_a', value: '1' });

      const many = await adapter.all<{ key: string }>(
        `SELECT key FROM system_settings WHERE key LIKE ? ORDER BY key ASC`,
        ['sc06_test_%']
      );
      expect(many.map((r) => r.key)).toEqual(['sc06_test_a', 'sc06_test_b']);
    });

    it('implements D1AsyncAdapter contract against a D1Database-compatible mock', async () => {
      const boundCalls: Array<{ sql: string; params: readonly unknown[] }> = [];

      const mockD1: D1DatabaseLike = {
        prepare(query: string): D1PreparedStatementLike {
          let bound: readonly unknown[] = [];
          const stmt: D1PreparedStatementLike = {
            bind(...values: readonly unknown[]) {
              bound = values;
              return stmt;
            },
            async first<T>() {
              boundCalls.push({ sql: query, params: bound });
              return { id: 'row_1' } as unknown as T;
            },
            async all<T>() {
              boundCalls.push({ sql: query, params: bound });
              return { results: [{ id: 'row_1' }, { id: 'row_2' }] as unknown as T[], success: true };
            },
            async run() {
              boundCalls.push({ sql: query, params: bound });
              return { success: true, meta: { changes: 1, last_row_id: 42 } };
            },
          };
          return stmt;
        },
        async batch(statements) {
          return statements.map(() => ({ success: true, meta: { changes: 1, last_row_id: 7 } }));
        },
      };

      const d1Adapter = new D1AsyncAdapter(mockD1);
      const firstRow = await d1Adapter.first<{ id: string }>('SELECT id FROM t WHERE id = ?', ['row_1']);
      expect(firstRow).toEqual({ id: 'row_1' });

      const allRows = await d1Adapter.all<{ id: string }>('SELECT id FROM t');
      expect(allRows).toHaveLength(2);

      const runRes = await d1Adapter.run('INSERT INTO t VALUES (?)', ['x']);
      expect(runRes).toEqual({ changes: 1, lastInsertRowid: 42 });

      const batchRes = await d1Adapter.batch([
        { sql: 'INSERT INTO t VALUES (?)', params: ['a'] },
        { sql: 'INSERT INTO t VALUES (?)', params: ['b'] },
      ]);
      expect(batchRes).toHaveLength(2);
      expect(batchRes[0]?.lastInsertRowid).toBe(7);
      expect(boundCalls).toHaveLength(3);
    });
  });

  describe('2. private_pilot lockdown & synthetic seed guard', () => {
    it('blocks seedDatabase when SADECBLOOM_ENV is private_pilot or production', () => {
      const freshDb = new LocalSqliteDb(':memory:');
      applyMigrations(freshDb, MIGRATIONS_DIR);
      try {
        process.env.SADECBLOOM_ENV = 'private_pilot';
        expect(() => seedDatabase(freshDb)).toThrow(/private_pilot/i);

        process.env.SADECBLOOM_ENV = 'production';
        expect(() => seedDatabase(freshDb)).toThrow(/production/i);
      } finally {
        freshDb.close();
      }
    });

    it('returns 403 PRIVATE_PILOT_LOCKED for /api/seller/*, state-changing /api/public/*, and /api/auth/login', async () => {
      const app = createApp({ db, env: 'private_pilot' });

      const sellerRes = await app.request('/api/seller/catalog');
      expect(sellerRes.status).toBe(403);
      expect((await sellerRes.json()) as { code: string }).toMatchObject({
        code: 'PRIVATE_PILOT_LOCKED',
      });

      const publicPostRes = await app.request('/api/public/buyer/sheets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ projectName: 'Test Project' }),
      });
      expect(publicPostRes.status).toBe(403);
      expect((await publicPostRes.json()) as { code: string }).toMatchObject({
        code: 'PRIVATE_PILOT_LOCKED',
      });

      const loginRes = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'founder', password: 'Founder@2026!' }),
      });
      expect(loginRes.status).toBe(403);
      expect((await loginRes.json()) as { code: string }).toMatchObject({
        code: 'PRIVATE_PILOT_LOCKED',
      });
    });
  });

  describe('3. Cloudflare Access JWT verification & RBAC mapping', () => {
    it('fails closed when Access header is missing or invalid in private_pilot, rejects revoked users, and accepts valid Access JWT', async () => {
      // Add an active user and a revoked user mapped by email
      db.run(
        `INSERT INTO users (id, username, display_name, role, status, password_hash, password_salt, data_classification)
         VALUES ('usr_cf_founder', 'founder@sadecbloom.vn', 'Founder CF', 'FOUNDER', 'ACTIVE', 'h', 's', 'INTERNAL_OPERATIONAL')`
      );
      db.run(
        `INSERT INTO users (id, username, display_name, role, status, password_hash, password_salt, data_classification)
         VALUES ('usr_cf_revoked', 'revoked@sadecbloom.vn', 'Revoked Agent', 'FIELD_AGENT', 'REVOKED', 'h', 's', 'INTERNAL_OPERATIONAL')`
      );

      const app = createApp({
        db,
        env: 'private_pilot',
        cfAccess: {
          audience: 'aud-pilot-123',
          teamDomain: 'sadecbloom.cloudflareaccess.com',
          verifyJwt: (token) => {
            if (token === 'valid-founder-jwt') {
              return {
                email: 'founder@sadecbloom.vn',
                aud: ['aud-pilot-123'],
                iss: 'https://sadecbloom.cloudflareaccess.com',
                exp: Math.floor(Date.now() / 1000) + 300,
              };
            }
            if (token === 'valid-revoked-jwt') {
              return {
                email: 'revoked@sadecbloom.vn',
                aud: ['aud-pilot-123'],
                iss: 'https://sadecbloom.cloudflareaccess.com',
                exp: Math.floor(Date.now() / 1000) + 300,
              };
            }
            return null;
          },
        },
      });

      // Missing header -> 401
      const missingRes = await app.request('/api/auth/me');
      expect(missingRes.status).toBe(401);

      // Invalid JWT -> 401
      const invalidRes = await app.request('/api/auth/me', {
        headers: { 'Cf-Access-Jwt-Assertion': 'bad-token' },
      });
      expect(invalidRes.status).toBe(401);

      // Revoked user -> 403 ACCOUNT_REVOKED
      const revokedRes = await app.request('/api/auth/me', {
        headers: { 'Cf-Access-Jwt-Assertion': 'valid-revoked-jwt' },
      });
      expect(revokedRes.status).toBe(403);
      expect((await revokedRes.json()) as { code: string }).toMatchObject({
        code: 'ACCOUNT_REVOKED',
      });

      // Valid founder JWT -> 200
      const validRes = await app.request('/api/auth/me', {
        headers: { 'Cf-Access-Jwt-Assertion': 'valid-founder-jwt' },
      });
      expect(validRes.status).toBe(200);
      const body = (await validRes.json()) as { user: { username: string; role: string } };
      expect(body.user.username).toBe('founder@sadecbloom.vn');
      expect(body.user.role).toBe('FOUNDER');
    });

    it('verifies a real RS256 JWT signed with Web Crypto subtle API', async () => {
      const keyPair = await globalThis.crypto.subtle.generateKey(
        {
          name: 'RSASSA-PKCS1-v1_5',
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['sign', 'verify']
      );
      const publicJwk = (await globalThis.crypto.subtle.exportKey('jwk', keyPair.publicKey)) as JsonWebKey;
      const toB64Url = (buf: Uint8Array) =>
        Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

      const headerB64 = toB64Url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', kid: 'k1' })));
      const payloadB64 = toB64Url(
        new TextEncoder().encode(
          JSON.stringify({
            email: 'founder@sadecbloom.vn',
            aud: ['aud-rs256'],
            iss: 'https://sadecbloom.cloudflareaccess.com',
            exp: Math.floor(Date.now() / 1000) + 600,
          })
        )
      );
      const sigBuf = await globalThis.crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        keyPair.privateKey,
        new TextEncoder().encode(`${headerB64}.${payloadB64}`)
      );
      const jwt = `${headerB64}.${payloadB64}.${toB64Url(new Uint8Array(sigBuf))}`;

      const res = await verifyCfAccessJwt(jwt, {
        audience: 'aud-rs256',
        teamDomain: 'sadecbloom.cloudflareaccess.com',
        jwks: [{ ...publicJwk, kid: 'k1', kty: 'RSA' }],
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.claims.email).toBe('founder@sadecbloom.vn');
      }
    });
  });

  describe('4. Outbox enqueue, Agent API cursor pagination, Ack, and Lease Claim', () => {
    it('enqueues FIELD_INTERVIEW_SUBMITTED on interview submit, paginates, acks, and claims leases atomically', async () => {
      const serviceToken = 'orca-secret-token-sc06';
      const app = createApp({ db, orcaServiceToken: serviceToken });

      // Login as field.agent1
      const loginRes = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'field.agent1', password: 'FieldAgent@2026!' }),
      });
      expect(loginRes.status).toBe(200);
      const { token } = (await loginRes.json()) as { token: string };

      // Submit 2 interviews
      const sub1 = await app.request('/api/interviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(buildValidInterviewPayload('lead_syn_01', 'idem-sc06-1')),
      });
      expect(sub1.status).toBe(201);

      const sub2 = await app.request('/api/interviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(buildValidInterviewPayload('lead_syn_02', 'idem-sc06-2')),
      });
      expect(sub2.status).toBe(201);

      // Deduplication check on enqueueOutboxEvent
      const dup1 = enqueueOutboxEvent(db, {
        eventId: 'evt_dedupe_test',
        eventType: 'FIELD_INTERVIEW_SUBMITTED',
        recordId: 'rec_1',
        payload: { ok: true },
      });
      const dup2 = enqueueOutboxEvent(db, {
        eventId: 'evt_dedupe_test',
        eventType: 'FIELD_INTERVIEW_SUBMITTED',
        recordId: 'rec_1',
        payload: { ok: true },
      });
      expect(dup1.deduplicated).toBe(false);
      expect(dup2.deduplicated).toBe(true);
      expect(dup2.eventSequence).toBe(dup1.eventSequence);

      // Unauthorized agent request -> 401
      const unauthEvents = await app.request('/api/agent/v1/events');
      expect(unauthEvents.status).toBe(401);

      // Page 1 (limit=2)
      const page1Res = await app.request('/api/agent/v1/events?after=0&limit=2', {
        headers: { 'x-orca-service-token': serviceToken },
      });
      expect(page1Res.status).toBe(200);
      const page1 = (await page1Res.json()) as {
        schemaVersion: string;
        nextCursor: number;
        hasMore: boolean;
        events: Array<{ eventType: string; eventSequence: number; eventId: string }>;
      };
      expect(page1.schemaVersion).toBe('1.0');
      expect(page1.events).toHaveLength(2);
      expect(page1.hasMore).toBe(true);
      expect(page1.events[0]?.eventType).toBe('FIELD_INTERVIEW_SUBMITTED');

      // Page 2 (after=page1.nextCursor)
      const page2Res = await app.request(`/api/agent/v1/events?after=${page1.nextCursor}&limit=10`, {
        headers: { 'x-orca-service-token': serviceToken },
      });
      expect(page2Res.status).toBe(200);
      const page2 = (await page2Res.json()) as { events: Array<{ eventSequence: number }>; hasMore: boolean };
      expect(page2.events).toHaveLength(1);
      expect(page2.hasMore).toBe(false);

      // Ack checkpoint
      const ackRes = await app.request('/api/agent/v1/ack', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-orca-service-token': serviceToken },
        body: JSON.stringify({
          consumerId: 'orca-poller-test',
          lastAckedSequence: page1.nextCursor,
          lastEventId: page1.events[1]?.eventId,
        }),
      });
      expect(ackRes.status).toBe(200);

      // Status reflects pending count and receipt
      const statusRes = await app.request('/api/agent/v1/status', {
        headers: { 'x-orca-service-token': serviceToken },
      });
      expect(statusRes.status).toBe(200);
      const statusBody = (await statusRes.json()) as {
        pendingCount: number;
        lastCommittedSequence: number;
        lastAckedSequence: number;
        deliveryLag: number;
      };
      expect(statusBody.pendingCount).toBe(3);
      expect(statusBody.lastAckedSequence).toBe(page1.nextCursor);
      expect(statusBody.deliveryLag).toBe(1);

      // Claim all 3 events sequentially, then expect 204
      for (let i = 0; i < 3; i += 1) {
        const claimRes = await app.request('/api/orca/outbox/claim', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-orca-service-token': serviceToken },
          body: JSON.stringify({ leaseOwner: 'worker-1', leaseTtlSec: 60 }),
        });
        expect(claimRes.status).toBe(200);
      }
      const emptyClaim = await app.request('/api/orca/outbox/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-orca-service-token': serviceToken },
        body: JSON.stringify({ leaseOwner: 'worker-1', leaseTtlSec: 60 }),
      });
      expect(emptyClaim.status).toBe(204);
    });
  });

  describe('5. Field Capture Kill Switch (FOUNDER-only)', () => {
    it('rejects new field submissions with 503 FIELD_CAPTURE_SUSPENDED while preserving existing evidence', async () => {
      const app = createApp({ db });

      // Login as founder & field.agent1
      const founderLogin = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'founder', password: 'Founder@2026!' }),
      });
      const { token: founderToken } = (await founderLogin.json()) as { token: string };

      const agentLogin = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'field.agent1', password: 'FieldAgent@2026!' }),
      });
      const { token: agentToken } = (await agentLogin.json()) as { token: string };

      // Submit 1 interview before kill switch
      const beforeRes = await app.request('/api/interviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${agentToken}` },
        body: JSON.stringify(buildValidInterviewPayload('lead_syn_01')),
      });
      expect(beforeRes.status).toBe(201);

      // Field agent cannot toggle kill switch -> 403
      const forbiddenToggle = await app.request('/api/admin/field-pilot/kill-switch', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${agentToken}` },
        body: JSON.stringify({ suspended: true, reason: 'Unauthorized attempt' }),
      });
      expect(forbiddenToggle.status).toBe(403);

      // Founder activates kill switch -> 200
      const suspendRes = await app.request('/api/admin/field-pilot/kill-switch', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${founderToken}` },
        body: JSON.stringify({ suspended: true, reason: 'Emergency field pause' }),
      });
      expect(suspendRes.status).toBe(200);

      // New submission is rejected with 503 FIELD_CAPTURE_SUSPENDED
      const blockedRes = await app.request('/api/interviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${agentToken}` },
        body: JSON.stringify(buildValidInterviewPayload('lead_syn_02')),
      });
      expect(blockedRes.status).toBe(503);
      expect((await blockedRes.json()) as { code: string }).toMatchObject({
        code: 'FIELD_CAPTURE_SUSPENDED',
      });

      // Existing evidence is preserved
      const evidenceRes = await app.request('/api/evidence', {
        headers: { authorization: `Bearer ${founderToken}` },
      });
      expect(evidenceRes.status).toBe(200);
      const evidenceBody = (await evidenceRes.json()) as { items?: unknown[]; evidence?: unknown[] };
      const evidenceList = evidenceBody.items ?? evidenceBody.evidence ?? [];
      expect(evidenceList.length).toBeGreaterThanOrEqual(1);

      // Founder resumes field capture -> 200, and submission works again
      const resumeRes = await app.request('/api/admin/field-pilot/kill-switch', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${founderToken}` },
        body: JSON.stringify({ suspended: false, reason: 'Resumed' }),
      });
      expect(resumeRes.status).toBe(200);

      const afterRes = await app.request('/api/interviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${agentToken}` },
        body: JSON.stringify(buildValidInterviewPayload('lead_syn_02')),
      });
      expect(afterRes.status).toBe(201);
    });
  });
});
