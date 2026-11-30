import path from 'node:path';
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { LocalSqliteDb, applyMigrations } from '../apps/api/src/db.js';
import { seedDatabase } from '../apps/api/src/seed.js';
import type {
  D1DatabaseLike,
  D1ExecResultLike,
  D1PreparedStatementLike,
} from '../apps/api/src/db-adapter.js';
import type { CfAccessJwk } from '../apps/api/src/cf-access.js';
import worker, { type WorkerEnv } from '../apps/api/src/worker.js';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'db/migrations');
const TEST_AUD = 'aud-sadecbloom-pilot-001';
const TEST_TEAM_DOMAIN = 'sadecbloom.cloudflareaccess.com';
const ALLOWED_MACHINE_CN = 'orca-poller-prod-client-id';

interface InternalPrepared extends D1PreparedStatementLike {
  __runSync(): D1ExecResultLike;
}

function createSqliteBackedD1(sqlite: LocalSqliteDb): D1DatabaseLike {
  const makePrepared = (query: string, boundParams: readonly unknown[] = []): InternalPrepared => {
    const runSync = (): D1ExecResultLike => {
      const res = sqlite.run(query, boundParams as never[]);
      return {
        success: true,
        meta: {
          changes: Number(res.changes),
          last_row_id: Number(res.lastInsertRowid),
        },
      };
    };

    return {
      bind(...values: readonly unknown[]) {
        return makePrepared(query, values);
      },
      async first<T = Record<string, unknown>>() {
        const row = sqlite.get<T>(query, boundParams as never[]);
        return row ?? null;
      },
      async all<T = Record<string, unknown>>(): Promise<D1ExecResultLike<T>> {
        const results = sqlite.all<T>(query, boundParams as never[]);
        return { results, success: true };
      },
      async run(): Promise<D1ExecResultLike> {
        return runSync();
      },
      __runSync: runSync,
    };
  };

  return {
    prepare(query: string) {
      return makePrepared(query, []);
    },
    async batch<T = unknown>(statements: readonly D1PreparedStatementLike[]): Promise<D1ExecResultLike<T>[]> {
      return sqlite.transaction(() =>
        statements.map((stmt) => (stmt as InternalPrepared).__runSync() as D1ExecResultLike<T>)
      );
    },
  };
}

function toBase64Url(buf: Uint8Array): string {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signRs256Jwt(
  privateKey: CryptoKey,
  payload: Record<string, unknown>,
  kid = 'k-pilot-1'
): Promise<string> {
  const headerB64 = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', kid })));
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await globalThis.crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(`${headerB64}.${payloadB64}`)
  );
  return `${headerB64}.${payloadB64}.${toBase64Url(new Uint8Array(sig))}`;
}

function buildInterviewPayload(leadId: string, idempotencyKey?: string) {
  return {
    leadId,
    interviewDate: '2026-11-29',
    method: 'IN_PERSON',
    durationMinutes: 22,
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
    nonIdentifyingNotes: 'Ghi chu thuc dia synthetic.',
    scriptVersion: 'v1.0',
    ...(idempotencyKey ? { idempotencyKey } : {}),
  };
}

describe('SC06.2: Cloudflare Private Field Pilot Worker Runtime & Negative Security Matrix', () => {
  let keyPair: CryptoKeyPair;
  let publicJwk: CfAccessJwk;
  let sqlite: LocalSqliteDb;
  let env: WorkerEnv;
  let assetsFetchCount: number;

  beforeAll(async () => {
    keyPair = (await globalThis.crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
    const exported = (await globalThis.crypto.subtle.exportKey('jwk', keyPair.publicKey)) as JsonWebKey;
    publicJwk = { ...exported, kid: 'k-pilot-1', kty: 'RSA' };
  });

  beforeEach(() => {
    sqlite = new LocalSqliteDb(':memory:');
    applyMigrations(sqlite, MIGRATIONS_DIR);
    seedDatabase(sqlite);

    // Ensure two distinct field collectors + founder emails are present
    sqlite.run(`UPDATE users SET email = 'founder@sadecbloom.vn' WHERE role = 'FOUNDER'`);
    sqlite.run(
      `INSERT OR IGNORE INTO users (id, username, email, display_name, role, status, password_hash, password_salt)
       VALUES
         ('usr_col_a', 'collector.a@sadecbloom.vn', 'collector.a@sadecbloom.vn', 'Collector A', 'FIELD_AGENT', 'ACTIVE', 'h', 's'),
         ('usr_col_b', 'collector.b@sadecbloom.vn', 'collector.b@sadecbloom.vn', 'Collector B', 'FIELD_AGENT', 'ACTIVE', 'h', 's')`
    );
    sqlite.run(
      `INSERT OR IGNORE INTO leads (
         id, lead_code, organization_name, organization_type, business_side,
         public_source_ref, geographic_area, product_segment, assigned_staff_id, duplicate_key, data_classification
       ) VALUES (
         'lead_col_a_01', 'LD-COLA-01', 'Vuon Kieng A', 'NURSERY', 'SELLER',
         'FIELD_PILOT', 'Sa Dec', 'ORNAMENTAL_PLANTS', 'usr_col_a', 'vuon kieng a::sa dec', 'SYNTHETIC_ONLY'
       )`
    );

    assetsFetchCount = 0;
    env = {
      DB: createSqliteBackedD1(sqlite),
      ASSETS: {
        async fetch() {
          assetsFetchCount += 1;
          return new Response('<html><body>Private Field Pilot App</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        },
      },
      GIT_SHA: 'test-sha-sc062',
      SADECBLOOM_ENV: 'private_pilot',
      CF_ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN,
      CF_ACCESS_AUD: TEST_AUD,
      CF_ACCESS_ALLOWED_MACHINE_CLIENT_IDS: ALLOWED_MACHINE_CN,
      CF_ACCESS_JWKS_JSON: JSON.stringify([publicJwk]),
    };
  });

  afterEach(() => {
    sqlite.close();
  });

  async function makeHumanJwt(email: string, overrides: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000);
    return signRs256Jwt(keyPair.privateKey, {
      email,
      sub: `sub-${email}`,
      aud: [TEST_AUD],
      iss: `https://${TEST_TEAM_DOMAIN}`,
      exp: now + 600,
      nbf: now - 5,
      ...overrides,
    });
  }

  async function makeMachineJwt(commonName: string, overrides: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000);
    return signRs256Jwt(keyPair.privateKey, {
      common_name: commonName,
      aud: [TEST_AUD],
      iss: `https://${TEST_TEAM_DOMAIN}`,
      exp: now + 600,
      nbf: now - 5,
      ...overrides,
    });
  }

  describe('1. D1 Migration Recovery & Alias Remapping', () => {
    it('applies 0001..0007 cleanly and remaps legacy duplicate 0002_ versions without re-running', () => {
      const legacyDb = new LocalSqliteDb(':memory:');
      applyMigrations(legacyDb, MIGRATIONS_DIR);

      // Simulate a legacy DB that recorded the old filenames before renaming
      legacyDb.run(`DELETE FROM schema_migrations`);
      const legacyNames = [
        '0001_initial_schema.sql',
        '0002_marketing_os.sql',
        '0002_revops_schema.sql',
        '0003_seller_os_synthetic.sql',
        '0004_buyer_compare_synthetic.sql',
        '0005_sc05_first_revenue_closure.sql',
        '0006_sc06_orca_outbox_and_access.sql',
      ];
      for (const name of legacyNames) {
        legacyDb.run(`INSERT INTO schema_migrations (version) VALUES (?)`, [name]);
      }

      const newlyApplied = applyMigrations(legacyDb, MIGRATIONS_DIR);
      expect(newlyApplied).toEqual([]);

      const versions = legacyDb
        .all<{ version: string }>(`SELECT version FROM schema_migrations ORDER BY version ASC`)
        .map((r) => r.version);
      expect(versions).toEqual([
        '0001_initial_schema.sql',
        '0002_marketing_os.sql',
        '0003_revops_schema.sql',
        '0004_seller_os_synthetic.sql',
        '0005_buyer_compare_synthetic.sql',
        '0006_sc05_first_revenue_closure.sql',
        '0007_sc06_orca_outbox_and_access.sql',
      ]);
      legacyDb.close();
    });
  });

  describe('2. Full Private Field Pilot Journey', () => {
    it('runs end-to-end: auth -> interview submit -> D1 batch -> replay -> founder dashboard -> Orca poll & ack -> isolation -> kill-switch', async () => {
      const collectorAJwt = await makeHumanJwt('collector.a@sadecbloom.vn');
      const collectorBJwt = await makeHumanJwt('collector.b@sadecbloom.vn');
      const founderJwt = await makeHumanJwt('founder@sadecbloom.vn');
      const machineJwt = await makeMachineJwt(ALLOWED_MACHINE_CN);

      // Health & version
      const healthRes = await worker.fetch(new Request('https://pilot.sadecbloom.vn/api/health'), env);
      expect(healthRes.status).toBe(200);
      const versionRes = await worker.fetch(new Request('https://pilot.sadecbloom.vn/api/version'), env);
      expect(versionRes.status).toBe(200);
      const versionBody = (await versionRes.json()) as { commitSha: string };
      expect(versionBody.commitSha).toBe('test-sha-sc062');

      // Auth /me for human & machine
      const meHuman = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/auth/me', {
          headers: { 'CF-Access-Jwt-Assertion': collectorAJwt },
        }),
        env
      );
      expect(meHuman.status).toBe(200);
      expect(((await meHuman.json()) as { identityKind: string }).identityKind).toBe('HUMAN_IDENTITY');

      const meMachine = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/auth/me', {
          headers: { 'CF-Access-Jwt-Assertion': machineJwt },
        }),
        env
      );
      expect(meMachine.status).toBe(200);
      expect(((await meMachine.json()) as { identityKind: string }).identityKind).toBe('MACHINE_IDENTITY');

      // Collector A submits interview with idempotency key
      const payload = buildInterviewPayload('lead_col_a_01', 'idem-col-a-001');
      const submitRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': collectorAJwt,
            'Idempotency-Key': 'idem-col-a-001',
          },
          body: JSON.stringify(payload),
        }),
        env
      );
      expect(submitRes.status).toBe(201);
      const created = (await submitRes.json()) as {
        interviewId: string;
        evidenceId: string;
        eventId: string;
        idempotencyReplayed: boolean;
      };
      expect(created.interviewId).toMatch(/^int_/);
      expect(created.evidenceId).toMatch(/^evd_/);
      expect(created.eventId).toBe(`evt_interview_${created.interviewId}`);
      expect(created.idempotencyReplayed).toBe(false);

      // Duplicate idempotency replay returns cached response without duplicate insert
      const replayRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': collectorAJwt,
            'Idempotency-Key': 'idem-col-a-001',
          },
          body: JSON.stringify(payload),
        }),
        env
      );
      expect(replayRes.status).toBe(201);
      expect(replayRes.headers.get('X-Idempotency-Replayed')).toBe('true');
      const replayed = (await replayRes.json()) as { interviewId: string; idempotencyReplayed: boolean };
      expect(replayed.interviewId).toBe(created.interviewId);
      expect(replayed.idempotencyReplayed).toBe(true);

      // Cross-collector isolation: Collector B sees 0 of Collector A's leads/interviews and cannot submit on A's lead
      const leadsBRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/leads', {
          headers: { 'CF-Access-Jwt-Assertion': collectorBJwt },
        }),
        env
      );
      expect(leadsBRes.status).toBe(200);
      const leadsB = (await leadsBRes.json()) as { leads: Array<{ id: string }> };
      expect(leadsB.leads.some((l) => l.id === 'lead_col_a_01')).toBe(false);

      const crossSubmitRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': collectorBJwt,
          },
          body: JSON.stringify(buildInterviewPayload('lead_col_a_01')),
        }),
        env
      );
      expect(crossSubmitRes.status).toBe(403);

      // Machine identity cannot submit interviews
      const machineSubmitRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': machineJwt,
          },
          body: JSON.stringify(buildInterviewPayload('lead_col_a_01')),
        }),
        env
      );
      expect(machineSubmitRes.status).toBe(403);

      // Founder dashboard & evidence review
      const overviewRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/dashboard/overview', {
          headers: { 'CF-Access-Jwt-Assertion': founderJwt },
        }),
        env
      );
      expect(overviewRes.status).toBe(200);
      const overview = (await overviewRes.json()) as { counts: { interviews: number; pendingOutboxEvents: number } };
      expect(overview.counts.interviews).toBeGreaterThanOrEqual(1);
      expect(overview.counts.pendingOutboxEvents).toBe(1);

      const reviewRes = await worker.fetch(
        new Request(`https://pilot.sadecbloom.vn/api/evidence/${created.evidenceId}/review`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': founderJwt,
          },
          body: JSON.stringify({ status: 'ACCEPTED', classification: 'VERIFIED', reviewOutcome: 'Verified in pilot' }),
        }),
        env
      );
      expect(reviewRes.status).toBe(200);

      // Orca machine polls outbox, acks event, sends heartbeat, checks status
      const pollRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/events?consumerId=orca-1&limit=10', {
          headers: { 'CF-Access-Jwt-Assertion': machineJwt },
        }),
        env
      );
      expect(pollRes.status).toBe(200);
      const polled = (await pollRes.json()) as { events: Array<{ eventId: string; eventSequence: number }> };
      expect(polled.events).toHaveLength(1);
      expect(polled.events[0]?.eventId).toBe(created.eventId);

      const ackRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/ack', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': machineJwt,
          },
          body: JSON.stringify({
            consumerId: 'orca-1',
            eventId: created.eventId,
            eventSequence: polled.events[0]?.eventSequence,
            status: 'COMPLETED',
          }),
        }),
        env
      );
      expect(ackRes.status).toBe(200);

      const hbRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/heartbeat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': machineJwt,
          },
          body: JSON.stringify({ consumerId: 'orca-1' }),
        }),
        env
      );
      expect(hbRes.status).toBe(200);

      const statusRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/status', {
          headers: { 'CF-Access-Jwt-Assertion': machineJwt },
        }),
        env
      );
      expect(statusRes.status).toBe(200);
      const statusBody = (await statusRes.json()) as { pendingCount: number; completedCount: number };
      expect(statusBody.pendingCount).toBe(0);
      expect(statusBody.completedCount).toBe(1);

      // Founder activates kill-switch -> 503 FIELD_CAPTURE_SUSPENDED
      const killRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/admin/field-pilot/kill-switch', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': founderJwt,
          },
          body: JSON.stringify({ fieldCaptureSuspended: true, suspendedReason: 'Emergency pause' }),
        }),
        env
      );
      expect(killRes.status).toBe(200);

      const blockedSubmit = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': collectorAJwt,
          },
          body: JSON.stringify(buildInterviewPayload('lead_col_a_01')),
        }),
        env
      );
      expect(blockedSubmit.status).toBe(503);
      expect(((await blockedSubmit.json()) as { code: string }).code).toBe('FIELD_CAPTURE_SUSPENDED');
    });
  });

  describe('3. Negative Security Matrix', () => {
    it('blocks anonymous HTML and static asset requests with 401 before calling ASSETS', async () => {
      const htmlRes = await worker.fetch(new Request('https://pilot.sadecbloom.vn/'), env);
      expect(htmlRes.status).toBe(401);

      const jsRes = await worker.fetch(new Request('https://pilot.sadecbloom.vn/assets/index.js'), env);
      expect(jsRes.status).toBe(401);
      expect(assetsFetchCount).toBe(0);

      // Authenticated Founder on '/' redirects to /admin/overview with CSP + HSTS headers
      const founderJwt = await makeHumanJwt('founder@sadecbloom.vn');
      const rootRedirectRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/', {
          headers: { 'CF-Access-Jwt-Assertion': founderJwt },
        }),
        env
      );
      expect(rootRedirectRes.status).toBe(302);
      expect(rootRedirectRes.headers.get('location')).toBe('/admin/overview');
      expect(rootRedirectRes.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(rootRedirectRes.headers.get('strict-transport-security')).toBe(
        'max-age=31536000; includeSubDomains'
      );

      // Authenticated human CAN fetch SPA HTML on /admin/overview
      const okRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/admin/overview', {
          headers: { 'CF-Access-Jwt-Assertion': founderJwt },
        }),
        env
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('content-security-policy')).toContain("default-src 'self'");
      expect(assetsFetchCount).toBe(1);
    });

    it('rejects expired, future-nbf, bad-aud, bad-iss, tampered, and unknown common_name JWTs', async () => {
      const now = Math.floor(Date.now() / 1000);
      const cases = [
        await makeHumanJwt('founder@sadecbloom.vn', { exp: now - 10 }),
        await makeHumanJwt('founder@sadecbloom.vn', { nbf: now + 120 }),
        await makeHumanJwt('founder@sadecbloom.vn', { aud: ['wrong-aud'] }),
        await makeHumanJwt('founder@sadecbloom.vn', { iss: 'https://evil.cloudflareaccess.com' }),
        await makeMachineJwt('unknown-rogue-client-id'),
        'not.a.validjwt',
      ];

      for (const token of cases) {
        const res = await worker.fetch(
          new Request('https://pilot.sadecbloom.vn/api/auth/me', {
            headers: { 'CF-Access-Jwt-Assertion': token },
          }),
          env
        );
        expect(res.status).toBe(401);
      }

      // Raw CF-Access-Client-Id header without signed JWT must be rejected
      const rawClientIdRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/status', {
          headers: { 'CF-Access-Client-Id': ALLOWED_MACHINE_CN },
        }),
        env
      );
      expect(rawClientIdRes.status).toBe(401);
    });

    it('enforces role boundaries: human collector forbidden on machine endpoints, machine forbidden on admin', async () => {
      const collectorAJwt = await makeHumanJwt('collector.a@sadecbloom.vn');
      const machineJwt = await makeMachineJwt(ALLOWED_MACHINE_CN);

      const humanOnMachine = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/events', {
          headers: { 'CF-Access-Jwt-Assertion': collectorAJwt },
        }),
        env
      );
      expect(humanOnMachine.status).toBe(403);

      const machineOnAdmin = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/admin/field-pilot/kill-switch', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': machineJwt,
          },
          body: JSON.stringify({ fieldCaptureSuspended: true }),
        }),
        env
      );
      expect(machineOnAdmin.status).toBe(403);
    });

    it('returns 409 IDEMPOTENCY_CONFLICT when idempotency key is reused with different payload', async () => {
      const collectorAJwt = await makeHumanJwt('collector.a@sadecbloom.vn');
      const first = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': collectorAJwt,
            'Idempotency-Key': 'idem-conflict-01',
          },
          body: JSON.stringify(buildInterviewPayload('lead_col_a_01', 'idem-conflict-01')),
        }),
        env
      );
      expect(first.status).toBe(201);

      const second = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': collectorAJwt,
            'Idempotency-Key': 'idem-conflict-01',
          },
          body: JSON.stringify({
            ...buildInterviewPayload('lead_col_a_01', 'idem-conflict-01'),
            durationMinutes: 99,
          }),
        }),
        env
      );
      expect(second.status).toBe(409);
      expect(((await second.json()) as { code: string }).code).toBe('IDEMPOTENCY_CONFLICT');
    });

    it('fails closed on commercial routes (403 HOLD), unknown /api/* (404 JSON), and missing Access config (503)', async () => {
      const founderJwt = await makeHumanJwt('founder@sadecbloom.vn');

      for (const blockedPath of ['/api/seller/quotes', '/api/public/quote', '/api/marketing/campaigns', '/api/revops/deals', '/api/auth/login']) {
        const res = await worker.fetch(new Request(`https://pilot.sadecbloom.vn${blockedPath}`), env);
        expect(res.status).toBe(403);
        expect(((await res.json()) as { code: string }).code).toBe('HOLD');
      }

      for (const blockedSpa of ['/seller/dashboard', '/buyer/compare', '/q/abc123', '/chu-vua']) {
        const res = await worker.fetch(
          new Request(`https://pilot.sadecbloom.vn${blockedSpa}`, {
            headers: { 'CF-Access-Jwt-Assertion': founderJwt },
          }),
          env
        );
        expect(res.status).toBe(403);
      }

      const unknownApi = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/does-not-exist', {
          headers: { 'CF-Access-Jwt-Assertion': founderJwt },
        }),
        env
      );
      expect(unknownApi.status).toBe(404);
      expect(unknownApi.headers.get('content-type')).toContain('application/json');

      const unconfiguredRes = await worker.fetch(new Request('https://pilot.sadecbloom.vn/api/health'), {
        ...env,
        CF_ACCESS_AUD: '',
      });
      expect(unconfiguredRes.status).toBe(503);
      expect(((await unconfiguredRes.json()) as { code: string }).code).toBe(
        'BLOCKED_ACCESS_CONFIGURATION_REQUIRED'
      );
    });
  });

  describe('4. Orca Delivery Protocol Recovery, API Contract Parity & Governance Seed', () => {
    it('supports ?after= cursor, expired LEASED recovery, and batch/cumulative ACK', async () => {
      const collectorAJwt = await makeHumanJwt('collector.a@sadecbloom.vn');
      const orcaJwt = await makeMachineJwt(ALLOWED_MACHINE_CN);

      // Submit 2 interviews to enqueue 2 outbox events
      const r1 = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': collectorAJwt,
          },
          body: JSON.stringify(buildInterviewPayload('lead_col_a_01')),
        }),
        env
      );
      expect(r1.status).toBe(201);

      const r2 = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/interviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': collectorAJwt,
          },
          body: JSON.stringify(buildInterviewPayload('lead_col_a_01')),
        }),
        env
      );
      expect(r2.status).toBe(201);

      // Poll with ?after=1 should return only sequence 2
      const pollAfter = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/events?after=1&limit=10', {
          headers: { 'CF-Access-Jwt-Assertion': orcaJwt },
        }),
        env
      );
      expect(pollAfter.status).toBe(200);
      const afterBody = (await pollAfter.json()) as { events: Array<{ eventSequence: number; eventId: string }> };
      expect(afterBody.events).toHaveLength(1);
      expect(afterBody.events[0]!.eventSequence).toBe(2);

      // Expire lease on sequence 2 and verify it is re-leased even with ?after=99
      sqlite.run(
        `UPDATE orca_outbox SET lease_expires_at = '2000-01-01T00:00:00.000Z' WHERE event_sequence = 2`
      );
      const recoverPoll = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/events?after=99&limit=10', {
          headers: { 'CF-Access-Jwt-Assertion': orcaJwt },
        }),
        env
      );
      expect(recoverPoll.status).toBe(200);
      const recoverBody = (await recoverPoll.json()) as { events: Array<{ eventSequence: number }> };
      expect(recoverBody.events.map((e) => e.eventSequence)).toEqual([2]);

      // Batch/cumulative ACK up to sequence 2 transitions both rows to COMPLETED
      const batchAck = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/agent/v1/ack', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Access-Jwt-Assertion': orcaJwt,
          },
          body: JSON.stringify({
            consumerId: 'orca-batch-consumer',
            lastAckedSequence: 2,
            status: 'ACKED',
          }),
        }),
        env
      );
      expect(batchAck.status).toBe(200);
      const ackJson = (await batchAck.json()) as { acked: boolean; lastAckedSequence: number; status: string };
      expect(ackJson.acked).toBe(true);
      expect(ackJson.lastAckedSequence).toBe(2);
      expect(ackJson.status).toBe('COMPLETED');
    });

    it('returns contract-aligned payloads for leads, assignments, interviews, evidence, overview, seller-ops, and sidebar routes', async () => {
      const founderJwt = await makeHumanJwt('founder@sadecbloom.vn');
      const collectorAJwt = await makeHumanJwt('collector.a@sadecbloom.vn');

      // Public marketing redirect for FIELD_AGENT -> /field/today
      const fieldRedirect = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/nha-thau', {
          headers: { 'CF-Access-Jwt-Assertion': collectorAJwt },
        }),
        env
      );
      expect(fieldRedirect.status).toBe(302);
      expect(fieldRedirect.headers.get('location')).toBe('/field/today');

      const leadsRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/leads', {
          headers: { 'CF-Access-Jwt-Assertion': founderJwt },
        }),
        env
      );
      expect(leadsRes.status).toBe(200);
      const leadsBody = (await leadsRes.json()) as { items: unknown[]; leads: unknown[] };
      expect(Array.isArray(leadsBody.items)).toBe(true);
      expect(leadsBody.items.length).toBe(leadsBody.leads.length);

      const overviewRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/dashboard/overview', {
          headers: { 'CF-Access-Jwt-Assertion': founderJwt },
        }),
        env
      );
      expect(overviewRes.status).toBe(200);
      const overviewBody = (await overviewRes.json()) as {
        operations: {
          tasksPending: number;
          tasksOverdue: number;
          evidenceAwaitingReview: number;
          engineeringTasksOpen: number;
        };
      };
      expect(typeof overviewBody.operations.tasksPending).toBe('number');
      expect(typeof overviewBody.operations.tasksOverdue).toBe('number');
      expect(typeof overviewBody.operations.evidenceAwaitingReview).toBe('number');
      expect(typeof overviewBody.operations.engineeringTasksOpen).toBe('number');

      const sellerOpsRes = await worker.fetch(
        new Request('https://pilot.sadecbloom.vn/api/admin/seller-ops', {
          headers: { 'CF-Access-Jwt-Assertion': founderJwt },
        }),
        env
      );
      expect(sellerOpsRes.status).toBe(200);
      const sellerOpsBody = (await sellerOpsRes.json()) as { mode: string; authorization: string };
      expect(sellerOpsBody.mode).toBe('SYNTHETIC_ONLY');
      expect(sellerOpsBody.authorization).toBe('HOLD');

      for (const route of [
        '/api/assignments',
        '/api/interviews',
        '/api/evidence',
        '/api/staff',
        '/api/offers',
        '/api/expenses',
        '/api/budgets',
        '/api/activity',
        '/api/feedback',
        '/api/engineering',
        '/api/audit',
        '/api/settings',
      ]) {
        const res = await worker.fetch(
          new Request(`https://pilot.sadecbloom.vn${route}`, {
            headers: { 'CF-Access-Jwt-Assertion': founderJwt },
          }),
          env
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { items: unknown[] };
        expect(Array.isArray(body.items)).toBe(true);
      }
    });

    it('applies seed-d1-governance.mjs idempotently without overwriting existing rows', async () => {
      const { buildGovernanceSeedSql } = await import('../scripts/seed-d1-governance.mjs');
      const sql = buildGovernanceSeedSql();
      sqlite.exec(sql);
      sqlite.exec(sql);

      const gatesCount = sqlite.get<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM gate_reviews`);
      const passCount = sqlite.get<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM gate_reviews WHERE founder_decision = 'PASS'`
      );
      expect(gatesCount?.cnt).toBe(10);
      expect(passCount?.cnt).toBe(0);

      const fdCount = sqlite.get<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM founder_decisions WHERE decision_code IN ('FD-01','FD-02','FD-03','FD-04','FD-05','FD-06')`
      );
      expect(fdCount?.cnt).toBe(6);

      const synUser = sqlite.get<{ role: string; data_classification: string }>(
        `SELECT role, data_classification FROM users WHERE email = 'synthetic-collector@sadecbloom.invalid'`
      );
      expect(synUser?.role).toBe('FIELD_AGENT');
      expect(synUser?.data_classification).toBe('SYNTHETIC_ONLY');
    });
  });
});
