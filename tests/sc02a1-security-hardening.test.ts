import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { LocalSqliteDb, applyMigrations } from '../apps/api/src/db.js';
import { seedDatabase } from '../apps/api/src/seed.js';
import { createApp } from '../apps/api/src/app.js';
import { signCanonicalOrcaCallback } from '../apps/api/src/security.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sadecbloom-a1-'));
const dbPath = path.join(tmpDir, 'test-a1.db');
const migrationsDir = path.resolve(process.cwd(), 'db/migrations');
const primarySecret = 'primary_rotated_secret_v2_' + crypto.randomBytes(12).toString('hex');
const previousSecret = 'previous_secret_v1_' + crypto.randomBytes(12).toString('hex');

let db: LocalSqliteDb;
let app: ReturnType<typeof createApp>;
let appNoSecret: ReturnType<typeof createApp>;
let founderToken = '';
let agent1Token = '';
let agent2Token = '';
let engToken = '';
let queuedTaskId = '';
let unapprovedTaskId = '';

async function login(username: string, password: string): Promise<string> {
  const res = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json()) as { token: string };
  return data.token;
}

beforeAll(async () => {
  db = new LocalSqliteDb(dbPath);
  applyMigrations(db, migrationsDir);
  seedDatabase(db);
  app = createApp({
    db,
    orcaCallbackSecret: primarySecret,
    orcaCallbackSecretPrevious: previousSecret,
    handoffDir: path.join(tmpDir, 'handoff'),
  });
  appNoSecret = createApp({ db, orcaCallbackSecret: '', orcaCallbackSecretPrevious: '' });

  founderToken = await login('founder', 'Founder@2026!');
  agent1Token = await login('field.agent1', 'FieldAgent@2026!');
  agent2Token = await login('field.agent2', 'FieldAgent@2026!');
  engToken = await login('orca.agent', 'EngAgent@2026!');

  // Create one approved+queued task and one unapproved task
  const t1 = await app.request('/api/engineering/tasks', {
    method: 'POST',
    headers: { Authorization: `Bearer ${founderToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lane: 'LANE_A_ADMIN_MAINTENANCE',
      sanitizedProblem: 'Fix label typo in field sync',
      scopeReference: 'SC02-A.1',
      expectedBehavior: 'Correct label',
      acceptanceCriteria: 'Test pass',
      affectedModule: 'apps/web',
    }),
  });
  queuedTaskId = ((await t1.json()) as { id: string }).id;
  await app.request(`/api/engineering/tasks/${queuedTaskId}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  await app.request(`/api/engineering/tasks/${queuedTaskId}/dispatch`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${founderToken}` },
  });

  const t2 = await app.request('/api/engineering/tasks', {
    method: 'POST',
    headers: { Authorization: `Bearer ${founderToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lane: 'LANE_B_PRODUCT_BUSINESS_SECURITY',
      sanitizedProblem: 'Unapproved Lane B task',
      scopeReference: 'SC02-A.1',
      expectedBehavior: 'Blocked',
      acceptanceCriteria: 'Blocked',
      affectedModule: 'apps/api',
    }),
  });
  unapprovedTaskId = ((await t2.json()) as { id: string }).id;
});

afterAll(() => {
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Track B — Orca Callback Canonical HMAC-SHA256 v1 (14 Negative Tests + Rotation)', () => {
  const nowSec = () => Math.floor(Date.now() / 1000);
  const randNonce = () => 'n_' + crypto.randomBytes(12).toString('hex');

  it('1-6: Missing/invalid signature, modified body, modified nonce, modified timestamp, modified method/path all return 401', async () => {
    const body = JSON.stringify({ taskId: queuedTaskId, status: 'IN_PROGRESS' });
    const ts = String(nowSec());
    const nonce = randNonce();
    const validSig = signCanonicalOrcaCallback(
      { method: 'POST', path: '/api/orca/callback', timestamp: ts, nonce, rawBody: body },
      primarySecret
    );

    // 1. Missing signature
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: { 'x-orca-version': 'v1', 'x-orca-timestamp': ts, 'x-orca-nonce': nonce },
        body,
      })).status
    ).toBe(401);

    // 2. Invalid signature
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: { 'x-orca-version': 'v1', 'x-orca-timestamp': ts, 'x-orca-nonce': nonce, 'x-orca-signature': 'ff'.repeat(32) },
        body,
      })).status
    ).toBe(401);

    // 3. Modified request body
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: { 'x-orca-version': 'v1', 'x-orca-timestamp': ts, 'x-orca-nonce': nonce, 'x-orca-signature': validSig },
        body: JSON.stringify({ taskId: queuedTaskId, status: 'IMPLEMENTED' }),
      })).status
    ).toBe(401);

    // 4. Modified nonce with original signature
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: { 'x-orca-version': 'v1', 'x-orca-timestamp': ts, 'x-orca-nonce': randNonce(), 'x-orca-signature': validSig },
        body,
      })).status
    ).toBe(401);

    // 5. Modified timestamp with original signature
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: { 'x-orca-version': 'v1', 'x-orca-timestamp': String(nowSec() - 5), 'x-orca-nonce': nonce, 'x-orca-signature': validSig },
        body,
      })).status
    ).toBe(401);

    // 6. Signature signed for different path/method fails
    const wrongPathSig = signCanonicalOrcaCallback(
      { method: 'PUT', path: '/api/orca/other', timestamp: ts, nonce, rawBody: body },
      primarySecret
    );
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: { 'x-orca-version': 'v1', 'x-orca-timestamp': ts, 'x-orca-nonce': nonce, 'x-orca-signature': wrongPathSig },
        body,
      })).status
    ).toBe(401);
  });

  it('7-8: Expired callback and future timestamp outside ±300s window return 401', async () => {
    const body = JSON.stringify({ taskId: queuedTaskId, status: 'IN_PROGRESS' });
    const expiredTs = String(nowSec() - 600);
    const futureTs = String(nowSec() + 600);
    const n1 = randNonce();
    const n2 = randNonce();

    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: {
          'x-orca-version': 'v1',
          'x-orca-timestamp': expiredTs,
          'x-orca-nonce': n1,
          'x-orca-signature': signCanonicalOrcaCallback(
            { method: 'POST', path: '/api/orca/callback', timestamp: expiredTs, nonce: n1, rawBody: body },
            primarySecret
          ),
        },
        body,
      })).status
    ).toBe(401);

    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: {
          'x-orca-version': 'v1',
          'x-orca-timestamp': futureTs,
          'x-orca-nonce': n2,
          'x-orca-signature': signCanonicalOrcaCallback(
            { method: 'POST', path: '/api/orca/callback', timestamp: futureTs, nonce: n2, rawBody: body },
            primarySecret
          ),
        },
        body,
      })).status
    ).toBe(401);
  });

  it('9-10: Duplicate nonce and concurrent duplicate callbacks return 409', async () => {
    const body = JSON.stringify({ taskId: queuedTaskId, status: 'IN_PROGRESS' });
    const ts = String(nowSec());
    const nonce = randNonce();
    const sig = signCanonicalOrcaCallback(
      { method: 'POST', path: '/api/orca/callback', timestamp: ts, nonce, rawBody: body },
      primarySecret
    );
    const headers = { 'x-orca-version': 'v1', 'x-orca-timestamp': ts, 'x-orca-nonce': nonce, 'x-orca-signature': sig };

    const [r1, r2] = await Promise.all([
      app.request('/api/orca/callback', { method: 'POST', headers, body }),
      app.request('/api/orca/callback', { method: 'POST', headers, body }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('11-14: Missing secret (503), oversized/malformed payload (413/400), unknown task (404), invalid state transition (409), plus secret rotation (200)', async () => {
    const body = JSON.stringify({ taskId: queuedTaskId, status: 'IMPLEMENTED' });
    const ts = String(nowSec());

    // 11. Missing secret outside mock mode
    expect(
      (await appNoSecret.request('/api/orca/callback', { method: 'POST', body })).status
    ).toBe(503);

    // 12a. Oversized payload (>64KB)
    const bigBody = 'x'.repeat(70_000);
    expect(
      (await app.request('/api/orca/callback', { method: 'POST', body: bigBody })).status
    ).toBe(413);

    // 12b. Malformed JSON with valid signature
    const badJson = '{not-json';
    const nBad = randNonce();
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: {
          'x-orca-version': 'v1',
          'x-orca-timestamp': ts,
          'x-orca-nonce': nBad,
          'x-orca-signature': signCanonicalOrcaCallback(
            { method: 'POST', path: '/api/orca/callback', timestamp: ts, nonce: nBad, rawBody: badJson },
            primarySecret
          ),
        },
        body: badJson,
      })).status
    ).toBe(400);

    // 13. Unknown/unauthorized taskId
    const unknownBody = JSON.stringify({ taskId: 'eng_nonexistent', status: 'IMPLEMENTED' });
    const nUnk = randNonce();
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: {
          'x-orca-version': 'v1',
          'x-orca-timestamp': ts,
          'x-orca-nonce': nUnk,
          'x-orca-signature': signCanonicalOrcaCallback(
            { method: 'POST', path: '/api/orca/callback', timestamp: ts, nonce: nUnk, rawBody: unknownBody },
            primarySecret
          ),
        },
        body: unknownBody,
      })).status
    ).toBe(404);

    // 14. Invalid state transition (unapproved task)
    const invalidStateBody = JSON.stringify({ taskId: unapprovedTaskId, status: 'IMPLEMENTED' });
    const nInv = randNonce();
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: {
          'x-orca-version': 'v1',
          'x-orca-timestamp': ts,
          'x-orca-nonce': nInv,
          'x-orca-signature': signCanonicalOrcaCallback(
            { method: 'POST', path: '/api/orca/callback', timestamp: ts, nonce: nInv, rawBody: invalidStateBody },
            primarySecret
          ),
        },
        body: invalidStateBody,
      })).status
    ).toBe(409);

    // Secret rotation: previousSecret still accepted during rotation window
    const nRot = randNonce();
    expect(
      (await app.request('/api/orca/callback', {
        method: 'POST',
        headers: {
          'x-orca-version': 'v1',
          'x-orca-timestamp': ts,
          'x-orca-nonce': nRot,
          'x-orca-signature': signCanonicalOrcaCallback(
            { method: 'POST', path: '/api/orca/callback', timestamp: ts, nonce: nRot, rawBody: body },
            previousSecret
          ),
        },
        body,
      })).status
    ).toBe(200);
  });
});

describe('Track C & D — RBAC Re-Audit & ACTUAL_FIELD Isolation', () => {
  it('blocks /api/events for FIELD_AGENT and ENGINEERING_AGENT, blocks cross-agent WTP, blocks ACTUAL_FIELD lead creation', async () => {
    expect((await app.request('/api/events?afterSeq=0', { headers: { Authorization: `Bearer ${agent1Token}` } })).status).toBe(403);
    expect((await app.request('/api/events?afterSeq=0', { headers: { Authorization: `Bearer ${engToken}` } })).status).toBe(403);

    // agent2 cannot post WTP for lead_syn_01 (assigned to agent1)
    const crossWtp = await app.request('/api/wtp', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agent2Token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        interviewId: 'int_fake',
        leadId: 'lead_syn_01',
        offerCode: 'A1',
        wtpLevel: 'W2',
        supportingEvidenceRef: 'evd_ref',
      }),
    });
    expect(crossWtp.status).toBe(403);

    // Direct API attempt to create ACTUAL_FIELD lead is blocked while ADMIN_REAL_FIELD_DATA is PENDING/HOLD
    const actualLead = await app.request('/api/leads', {
      method: 'POST',
      headers: { Authorization: `Bearer ${founderToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadCode: 'REAL-001',
        organizationName: 'Vựa Thật Test Bypass',
        organizationType: 'Vựa sỉ',
        businessSide: 'SELLER',
        publicSourceRef: 'https://example.com',
        geographicArea: 'Sa Đéc',
        productSegment: 'Hoa kiểng',
        dataClassification: 'ACTUAL_FIELD',
      }),
    });
    expect(actualLead.status).toBe(403);
  });
});
