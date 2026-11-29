import crypto from 'node:crypto';
import type { LocalSqliteDb } from './db.js';
import type { Role } from '@sadecbloom/shared';

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, actualSalt, 60_000, 32, 'sha256').toString('hex');
  return { hash, salt: actualSalt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signHmac(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifyHmac(payload: string, signature: string, secret: string): boolean {
  if (!secret || !signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = signHmac(payload, secret);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signature, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function buildCanonicalOrcaString(params: {
  version: string;
  method: string;
  path: string;
  timestamp: string;
  nonce: string;
  rawBody: string;
}): string {
  return [
    params.version,
    params.method.toUpperCase(),
    params.path,
    params.timestamp,
    params.nonce,
    sha256Hex(params.rawBody),
  ].join('\n');
}

export function signCanonicalOrcaCallback(
  params: {
    version?: string;
    method: string;
    path: string;
    timestamp: string;
    nonce: string;
    rawBody: string;
  },
  secret: string
): string {
  const canonical = buildCanonicalOrcaString({
    version: params.version ?? 'v1',
    method: params.method,
    path: params.path,
    timestamp: params.timestamp,
    nonce: params.nonce,
    rawBody: params.rawBody,
  });
  return signHmac(canonical, secret);
}

export function recordAudit(
  db: LocalSqliteDb,
  params: {
    actorId?: string | null;
    actorRole?: Role | null;
    action: string;
    resourceType: string;
    resourceId: string;
    outcome: 'SUCCESS' | 'DENIED' | 'FAILED';
    metadata?: Record<string, unknown>;
  }
): void {
  db.run(
    `INSERT INTO audit_logs (id, actor_id, actor_role, action, resource_type, resource_id, outcome, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId('aud'),
      params.actorId ?? null,
      params.actorRole ?? null,
      params.action,
      params.resourceType,
      params.resourceId,
      params.outcome,
      JSON.stringify(params.metadata ?? {}),
    ]
  );
}

export function recordOperationalEvent(
  db: LocalSqliteDb,
  params: {
    entityType: string;
    entityId: string;
    action: string;
    actorId?: string | null;
    actorRole?: Role | null;
    summary: string;
    payload?: Record<string, unknown>;
  }
): string {
  const eventId = newId('evt');
  db.run(
    `INSERT INTO operational_events (event_id, entity_type, entity_id, action, actor_id, actor_role, summary, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      eventId,
      params.entityType,
      params.entityId,
      params.action,
      params.actorId ?? null,
      params.actorRole ?? null,
      params.summary,
      JSON.stringify(params.payload ?? {}),
    ]
  );
  return eventId;
}

export function pushNotification(
  db: LocalSqliteDb,
  params: {
    userId: string;
    dedupeKey: string;
    eventType: string;
    title: string;
    body: string;
    entityType?: string;
    entityId?: string;
  }
): void {
  db.run(
    `INSERT OR IGNORE INTO notifications (id, user_id, dedupe_key, event_type, title, body, entity_type, entity_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId('ntf'),
      params.userId,
      params.dedupeKey,
      params.eventType,
      params.title,
      params.body,
      params.entityType ?? null,
      params.entityId ?? null,
    ]
  );
}
