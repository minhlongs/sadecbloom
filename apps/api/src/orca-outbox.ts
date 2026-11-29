import crypto from 'node:crypto';
import { z } from 'zod';
import type { Context, Hono } from 'hono';
import type { Role } from '@sadecbloom/shared';
import type { LocalSqliteDb } from './db.js';
import { newId, recordAudit, verifyHmac } from './security.js';
import { verifyCfAccessJwt, resolveAccessUser, type CfAccessConfig } from './cf-access.js';

export interface OutboxPayload {
  [key: string]: string | number | boolean | null | undefined;
}

export interface EnqueueOutboxInput {
  eventId: string;
  eventType: string;
  recordId: string;
  recordRevision?: number;
  environment?: string;
  evidenceClassification?: string;
  payload: OutboxPayload;
  occurredAt?: string;
  maxAttempts?: number;
}

export interface EnqueueOutboxResult {
  id: string;
  eventId: string;
  eventSequence: number;
  payloadSha256: string;
  deduplicated: boolean;
}

interface OutboxRow {
  event_sequence: number;
  id: string;
  event_id: string;
  event_type: string;
  record_id: string;
  record_revision: number;
  environment: string;
  evidence_classification: string;
  payload_json: string;
  payload_sha256: string;
  status: string;
  lease_owner: string | null;
  lease_expires_at: string | null;
  attempt_count: number;
  max_attempts: number;
  occurred_at: string;
  created_at: string;
  updated_at: string;
}

export interface OutboxEventEnvelope {
  schemaVersion: '1.0';
  eventId: string;
  eventSequence: number;
  eventType: string;
  recordId: string;
  recordRevision: number;
  environment: string;
  evidenceClassification: string;
  occurredAt: string;
  payloadSha256: string;
  payload: Record<string, unknown>;
}

export interface FieldCaptureControlState {
  fieldCaptureSuspended: boolean;
  suspendedReason: string;
  updatedBy: string | null;
  updatedAt: string | null;
}

export function computePayloadSha256(payloadJson: string): string {
  return crypto.createHash('sha256').update(payloadJson, 'utf8').digest('hex');
}

export function enqueueOutboxEvent(db: LocalSqliteDb, input: EnqueueOutboxInput): EnqueueOutboxResult {
  const payloadJson = JSON.stringify(input.payload);
  const payloadSha256 = computePayloadSha256(payloadJson);
  const id = newId('obx');
  const occurredAt = input.occurredAt ?? new Date().toISOString();

  const existing = db.get<{ id: string; event_sequence: number; payload_sha256: string }>(
    'SELECT id, event_sequence, payload_sha256 FROM orca_outbox WHERE event_id = ?',
    [input.eventId]
  );
  if (existing) {
    return {
      id: existing.id,
      eventId: input.eventId,
      eventSequence: existing.event_sequence,
      payloadSha256: existing.payload_sha256,
      deduplicated: true,
    };
  }

  const res = db.run(
    `INSERT OR IGNORE INTO orca_outbox (
      id, event_id, event_type, record_id, record_revision, environment,
      evidence_classification, payload_json, payload_sha256, status,
      attempt_count, max_attempts, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?, ?)`,
    [
      id,
      input.eventId,
      input.eventType,
      input.recordId,
      input.recordRevision ?? 1,
      input.environment ?? process.env.SADECBLOOM_ENV ?? 'local_synthetic',
      input.evidenceClassification ?? 'SYNTHETIC_ONLY',
      payloadJson,
      payloadSha256,
      input.maxAttempts ?? 5,
      occurredAt,
    ]
  );

  if (res.changes === 0) {
    const raced = db.get<{ id: string; event_sequence: number; payload_sha256: string }>(
      'SELECT id, event_sequence, payload_sha256 FROM orca_outbox WHERE event_id = ?',
      [input.eventId]
    );
    return {
      id: raced?.id ?? id,
      eventId: input.eventId,
      eventSequence: raced?.event_sequence ?? 0,
      payloadSha256: raced?.payload_sha256 ?? payloadSha256,
      deduplicated: true,
    };
  }

  return {
    id,
    eventId: input.eventId,
    eventSequence: Number(res.lastInsertRowid),
    payloadSha256,
    deduplicated: false,
  };
}

export function getFieldCaptureControl(db: LocalSqliteDb): FieldCaptureControlState {
  try {
    const row = db.get<{
      field_capture_suspended: number;
      suspended_reason: string;
      updated_by: string | null;
      updated_at: string | null;
    }>(
      `SELECT field_capture_suspended, suspended_reason, updated_by, updated_at
       FROM field_pilot_controls WHERE control_key = 'default'`
    );
    if (!row) {
      return {
        fieldCaptureSuspended: false,
        suspendedReason: '',
        updatedBy: null,
        updatedAt: null,
      };
    }
    return {
      fieldCaptureSuspended: row.field_capture_suspended === 1,
      suspendedReason: row.suspended_reason ?? '',
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
    };
  } catch {
    return {
      fieldCaptureSuspended: true,
      suspendedReason: 'FIELD_CONTROL_DB_ERROR',
      updatedBy: null,
      updatedAt: null,
    };
  }
}

function toEnvelope(row: OutboxRow): OutboxEventEnvelope {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(row.payload_json) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  return {
    schemaVersion: '1.0',
    eventId: row.event_id,
    eventSequence: row.event_sequence,
    eventType: row.event_type,
    recordId: row.record_id,
    recordRevision: row.record_revision,
    environment: row.environment,
    evidenceClassification: row.evidence_classification,
    occurredAt: row.occurred_at,
    payloadSha256: row.payload_sha256,
    payload: parsed,
  };
}

const AckSchema = z
  .object({
    consumerId: z.string().trim().min(1).max(120).default('orca-poller'),
    lastAckedSequence: z.number().int().min(0),
    lastEventId: z.string().trim().max(120).optional(),
  })
  .strict();

const ClaimSchema = z
  .object({
    leaseOwner: z.string().trim().min(1).max(120),
    leaseTtlSec: z.number().int().min(5).max(600).default(60),
  })
  .strict();

const KillSwitchSchema = z
  .object({
    suspended: z.boolean(),
    reason: z.string().trim().max(300).default(''),
  })
  .strict();

export interface RegisterOrcaOutboxOptions {
  db: LocalSqliteDb;
  orcaServiceToken?: string;
  orcaCallbackSecret?: string;
  orcaCallbackSecretPrevious?: string;
  cfAccess?: CfAccessConfig;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function registerOrcaOutboxRoutes(
  app: Hono<{ Variables: Record<string, unknown> }>,
  opts: RegisterOrcaOutboxOptions
): void {
  const { db } = opts;

  async function authorizeAgentRequest(c: Context<{ Variables: Record<string, unknown> }>, rawBody = ''): Promise<Response | null> {
    // 1. Check Orca Service Token header
    const configuredToken = opts.orcaServiceToken ?? process.env.ORCA_SERVICE_TOKEN ?? '';
    const providedToken = c.req.header('x-orca-service-token') ?? '';
    if (configuredToken && providedToken && timingSafeStringEqual(configuredToken, providedToken)) {
      return null;
    }

    // 2. Check HMAC signature header (X-Orca-Timestamp + X-Orca-Signature)
    const sig = c.req.header('x-orca-signature');
    const ts = c.req.header('x-orca-timestamp');
    const secrets = [
      opts.orcaCallbackSecret ?? process.env.ORCA_CALLBACK_SECRET ?? '',
      opts.orcaCallbackSecretPrevious ?? process.env.ORCA_CALLBACK_SECRET_PREVIOUS ?? '',
    ].filter(Boolean);
    if (sig && ts && secrets.length > 0) {
      const tsNum = Number(ts);
      if (Number.isFinite(tsNum) && Math.abs(Date.now() - tsNum) <= 5 * 60 * 1000) {
        const canonical = `v1:${ts}:${c.req.method}:${c.req.path}:${rawBody}`;
        if (secrets.some((secret) => verifyHmac(canonical, sig, secret))) {
          return null;
        }
      }
    }

    // 3. Check Cloudflare Access JWT for AGENT_EVIDENCE_READER / ENGINEERING_AGENT / FOUNDER
    const cfJwt = c.req.header('cf-access-jwt-assertion');
    if (cfJwt && opts.cfAccess) {
      const verified = await verifyCfAccessJwt(cfJwt, opts.cfAccess);
      if (!verified.ok) {
        return c.json({ code: verified.code, error: verified.error }, verified.status);
      }
      if (!verified.claims.email) {
        return c.json({ code: 'CF_ACCESS_INVALID', error: 'Missing email claim in Access JWT.' }, 401);
      }
      const resolved = resolveAccessUser(db, verified.claims.email);
      if (!resolved.ok) {
        return c.json({ code: resolved.code, error: resolved.error }, resolved.status);
      }
      if (
        resolved.user.role === 'ENGINEERING_AGENT' ||
        resolved.user.role === 'FOUNDER' ||
        resolved.user.accessRole === 'AGENT_EVIDENCE_READER'
      ) {
        return null;
      }
      return c.json({ code: 'AGENT_ROLE_REQUIRED', error: 'Insufficient role for agent endpoint.' }, 403);
    }

    // 4. Check authenticated session user if present
    const user = c.get('user') as { role?: Role } | undefined;
    if (user && (user.role === 'ENGINEERING_AGENT' || user.role === 'FOUNDER')) {
      return null;
    }

    return c.json({ code: 'AGENT_AUTH_REQUIRED', error: 'Valid Orca agent credentials required.' }, 401);
  }

  app.get('/api/agent/v1/events', async (c) => {
    const denied = await authorizeAgentRequest(c);
    if (denied) return denied;

    const afterRaw = c.req.query('after') ?? '0';
    const limitRaw = c.req.query('limit') ?? '50';
    const after = Number.parseInt(afterRaw, 10);
    const limit = Number.parseInt(limitRaw, 10);

    if (!Number.isFinite(after) || after < 0) {
      return c.json({ error: 'Invalid after cursor.' }, 400);
    }
    const clampedLimit = Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 200) : 50;

    const rows = db.all<OutboxRow>(
      `SELECT * FROM orca_outbox WHERE event_sequence > ? ORDER BY event_sequence ASC LIMIT ?`,
      [after, clampedLimit + 1]
    );
    const hasMore = rows.length > clampedLimit;
    const pageRows = hasMore ? rows.slice(0, clampedLimit) : rows;
    const events = pageRows.map(toEnvelope);
    const nextCursor = pageRows.length > 0 ? pageRows[pageRows.length - 1]!.event_sequence : after;

    return c.json({
      schemaVersion: '1.0',
      after,
      nextCursor,
      hasMore,
      events,
    });
  });

  app.get('/api/agent/v1/status', async (c) => {
    const denied = await authorizeAgentRequest(c);
    if (denied) return denied;

    const counts = db.all<{ status: string; cnt: number }>(
      `SELECT status, COUNT(*) as cnt FROM orca_outbox GROUP BY status`
    );
    const countMap = new Map<string, number>();
    for (const row of counts) {
      countMap.set(row.status, row.cnt);
    }

    const latest = db.get<{ max_seq: number | null }>(
      `SELECT MAX(event_sequence) as max_seq FROM orca_outbox`
    );
    const checkpoint = db.get<{
      consumer_id: string;
      last_acked_sequence: number;
      last_event_id: string | null;
      last_receipt_at: string | null;
      bridge_heartbeat_at: string | null;
    }>(
      `SELECT consumer_id, last_acked_sequence, last_event_id, last_receipt_at, bridge_heartbeat_at
       FROM agent_delivery_checkpoints ORDER BY updated_at DESC LIMIT 1`
    );

    const lastCommittedSequence = latest?.max_seq ?? 0;
    const lastAckedSequence = checkpoint?.last_acked_sequence ?? 0;

    return c.json({
      schemaVersion: '1.0',
      pendingCount: countMap.get('PENDING') ?? 0,
      leasedCount: countMap.get('LEASED') ?? 0,
      completedCount: countMap.get('COMPLETED') ?? 0,
      deadLetterCount: countMap.get('DEAD_LETTER') ?? 0,
      lastCommittedSequence,
      lastAckedSequence,
      deliveryLag: Math.max(0, lastCommittedSequence - lastAckedSequence),
      lastAgentReceipt: checkpoint
        ? {
            consumerId: checkpoint.consumer_id,
            lastAckedSequence: checkpoint.last_acked_sequence,
            lastEventId: checkpoint.last_event_id,
            lastReceiptAt: checkpoint.last_receipt_at,
          }
        : null,
      bridgeHeartbeatAt: checkpoint?.bridge_heartbeat_at ?? null,
    });
  });

  app.post('/api/agent/v1/ack', async (c) => {
    const rawText = await c.req.text();
    const denied = await authorizeAgentRequest(c, rawText);
    if (denied) return denied;

    let rawJson: unknown = null;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      rawJson = null;
    }
    const parsed = AckSchema.safeParse(rawJson);
    if (!parsed.success) {
      return c.json({ error: 'Invalid ack payload.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;
    const nowIso = new Date().toISOString();

    db.run(
      `INSERT INTO agent_delivery_checkpoints (
        consumer_id, last_acked_sequence, last_event_id, last_receipt_at, bridge_heartbeat_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(consumer_id) DO UPDATE SET
        last_acked_sequence = MAX(agent_delivery_checkpoints.last_acked_sequence, excluded.last_acked_sequence),
        last_event_id = COALESCE(excluded.last_event_id, agent_delivery_checkpoints.last_event_id),
        last_receipt_at = excluded.last_receipt_at,
        bridge_heartbeat_at = excluded.bridge_heartbeat_at,
        updated_at = excluded.updated_at`,
      [d.consumerId, d.lastAckedSequence, d.lastEventId ?? null, nowIso, nowIso, nowIso]
    );

    return c.json({
      ok: true,
      consumerId: d.consumerId,
      lastAckedSequence: d.lastAckedSequence,
      bridgeHeartbeatAt: nowIso,
    });
  });

  app.post('/api/orca/outbox/claim', async (c) => {
    const rawText = await c.req.text();
    const denied = await authorizeAgentRequest(c, rawText);
    if (denied) return denied;

    let rawJson: unknown = null;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      rawJson = null;
    }
    const parsed = ClaimSchema.safeParse(rawJson);
    if (!parsed.success) {
      return c.json({ error: 'Invalid claim payload.', details: parsed.error.flatten() }, 400);
    }
    const { leaseOwner, leaseTtlSec } = parsed.data;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const leaseExpiresIso = new Date(nowMs + leaseTtlSec * 1000).toISOString();

    const claimed = db.transaction(() => {
      // Reclaim expired leases
      db.run(
        `UPDATE orca_outbox
         SET status = CASE WHEN attempt_count >= max_attempts THEN 'DEAD_LETTER' ELSE 'PENDING' END,
             lease_owner = NULL,
             lease_expires_at = NULL,
             updated_at = ?
         WHERE status = 'LEASED' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?`,
        [nowIso, nowIso]
      );

      const candidate = db.get<OutboxRow>(
        `SELECT * FROM orca_outbox WHERE status = 'PENDING' ORDER BY event_sequence ASC LIMIT 1`
      );
      if (!candidate) return null;

      const updated = db.run(
        `UPDATE orca_outbox
         SET status = 'LEASED',
             lease_owner = ?,
             lease_expires_at = ?,
             attempt_count = attempt_count + 1,
             updated_at = ?
         WHERE event_sequence = ? AND status = 'PENDING'`,
        [leaseOwner, leaseExpiresIso, nowIso, candidate.event_sequence]
      );
      if (updated.changes === 0) return null;

      return {
        row: candidate,
        attemptCount: candidate.attempt_count + 1,
        leaseExpiresAt: leaseExpiresIso,
      };
    });

    if (!claimed) {
      return c.body(null, 204);
    }

    return c.json({
      leaseOwner,
      leaseExpiresAt: claimed.leaseExpiresAt,
      attemptCount: claimed.attemptCount,
      event: toEnvelope(claimed.row),
    });
  });

  app.post('/api/admin/field-pilot/kill-switch', async (c) => {
    const user = c.get('user') as { id: string; role: Role } | undefined;
    if (!user || user.role !== 'FOUNDER') {
      return c.json({ error: 'Chỉ Founder mới có quyền bật/tắt kill switch thực địa.' }, 403);
    }

    const parsed = KillSwitchSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu kill switch không hợp lệ.' }, 400);
    }
    const { suspended, reason } = parsed.data;
    const nowIso = new Date().toISOString();

    db.run(
      `INSERT INTO field_pilot_controls (control_key, field_capture_suspended, suspended_reason, updated_by, updated_at)
       VALUES ('default', ?, ?, ?, ?)
       ON CONFLICT(control_key) DO UPDATE SET
         field_capture_suspended = excluded.field_capture_suspended,
         suspended_reason = excluded.suspended_reason,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
      [suspended ? 1 : 0, reason, user.id, nowIso]
    );

    recordAudit(db, {
      actorId: user.id,
      actorRole: user.role,
      action: suspended ? 'FIELD_CAPTURE_SUSPENDED' : 'FIELD_CAPTURE_RESUMED',
      resourceType: 'FIELD_PILOT_CONTROL',
      resourceId: 'default',
      outcome: 'SUCCESS',
    });

    return c.json({
      ok: true,
      fieldCaptureSuspended: suspended,
      suspendedReason: reason,
      updatedBy: user.id,
      updatedAt: nowIso,
    });
  });
}
