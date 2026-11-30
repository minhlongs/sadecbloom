#!/usr/bin/env node
/**
 * SaDecBloom Orca Outbound Polling Daemon (SC06)
 *
 * Zero-dependency Node.js (>=20) outbound-only poller for the Founder's workstation.
 * - Zero inbound listening ports
 * - Zero remote command execution (all event payloads treated as untrusted data)
 * - Durable checkpointing to .runtime/orca-poller-checkpoint.json
 * - Sanitized event artifacts written to .runtime/orca-inbox/
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_POLL_INTERVAL_MS = 5000;
const MAX_BACKOFF_MS = 60000;
const MAX_PROCESSED_IDS = 5000;
const MAX_LATENCY_SAMPLES = 500;
const DEFAULT_LIMIT = 50;

/**
 * Validates an untrusted event envelope from the pilot API.
 * @param {unknown} raw
 * @returns {{ valid: true, event: Record<string, unknown> } | { valid: false, reason: string }}
 */
export function validateEventEnvelope(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, reason: 'envelope_not_object' };
  }
  const obj = /** @type {Record<string, unknown>} */ (raw);

  const validSchemaVersion =
    (typeof obj.schemaVersion === 'string' && obj.schemaVersion.trim().length > 0) ||
    (typeof obj.schemaVersion === 'number' && Number.isInteger(obj.schemaVersion) && obj.schemaVersion > 0);
  if (!validSchemaVersion) {
    return { valid: false, reason: 'invalid_schemaVersion' };
  }

  if (typeof obj.eventId !== 'string' || obj.eventId.trim().length === 0 || obj.eventId.length > 128) {
    return { valid: false, reason: 'invalid_eventId' };
  }

  if (typeof obj.eventSequence !== 'number' || !Number.isSafeInteger(obj.eventSequence) || obj.eventSequence < 0) {
    return { valid: false, reason: 'invalid_eventSequence' };
  }

  if (typeof obj.eventType !== 'string' || obj.eventType.trim().length === 0 || obj.eventType.length > 128) {
    return { valid: false, reason: 'invalid_eventType' };
  }

  if (typeof obj.environment !== 'string' || obj.environment.trim().length === 0 || obj.environment.length > 64) {
    return { valid: false, reason: 'invalid_environment' };
  }

  return { valid: true, event: obj };
}

/**
 * Computes P50, P95, and max latency in milliseconds from a list of samples.
 * @param {number[]} samplesMs
 * @returns {{ count: number, p50Ms: number, p95Ms: number, maxMs: number }}
 */
export function computeLatencyStats(samplesMs) {
  if (!Array.isArray(samplesMs) || samplesMs.length === 0) {
    return { count: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 };
  }
  const sorted = samplesMs
    .filter((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);

  if (sorted.length === 0) {
    return { count: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 };
  }

  const p50Index = Math.max(0, Math.ceil(0.5 * sorted.length) - 1);
  const p95Index = Math.max(0, Math.ceil(0.95 * sorted.length) - 1);
  return {
    count: sorted.length,
    p50Ms: sorted[p50Index],
    p95Ms: sorted[p95Index],
    maxMs: sorted[sorted.length - 1],
  };
}

/**
 * Sanitizes an event ID for safe filename creation.
 * @param {string} eventId
 * @returns {string}
 */
function safeFilenameToken(eventId) {
  return eventId.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 96);
}

/**
 * Processes a batch of untrusted events with schema validation, deduplication,
 * and fail-closed cursor durability (cursor never advances if artifact persistence fails).
 *
 * @param {unknown[]} events
 * @param {{ cursor: number, processedEventIds: string[], lastHeartbeatAt: string | null, latencySamplesMs: number[] }} checkpoint
 * @param {{ writeArtifact?: (event: Record<string, unknown>) => void | Promise<void>, nowMs?: number }} [options]
 */
export async function processEventsBatch(events, checkpoint, options = {}) {
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const seen = new Set(Array.isArray(checkpoint.processedEventIds) ? checkpoint.processedEventIds : []);
  const processedList = Array.isArray(checkpoint.processedEventIds) ? [...checkpoint.processedEventIds] : [];
  const latencySamples = Array.isArray(checkpoint.latencySamplesMs) ? [...checkpoint.latencySamplesMs] : [];
  let nextCursor = typeof checkpoint.cursor === 'number' && Number.isSafeInteger(checkpoint.cursor) ? checkpoint.cursor : 0;

  let accepted = 0;
  let duplicates = 0;
  let rejected = 0;

  for (const raw of Array.isArray(events) ? events : []) {
    const check = validateEventEnvelope(raw);
    if (!check.valid) {
      rejected += 1;
      continue;
    }

    const event = check.event;
    const eventId = /** @type {string} */ (event.eventId);
    const eventSequence = /** @type {number} */ (event.eventSequence);

    if (seen.has(eventId)) {
      duplicates += 1;
      continue;
    }

    const sanitizedEnvelope = {
      schemaVersion: event.schemaVersion,
      eventId,
      eventSequence,
      eventType: event.eventType,
      environment: event.environment,
      occurredAt: typeof event.occurredAt === 'string' ? event.occurredAt : null,
      receivedAt: new Date(nowMs).toISOString(),
      payload: event.payload && typeof event.payload === 'object' ? event.payload : {},
    };

    try {
      if (typeof options.writeArtifact === 'function') {
        await options.writeArtifact(sanitizedEnvelope);
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        accepted,
        duplicates,
        rejected,
        checkpoint,
      };
    }

    seen.add(eventId);
    processedList.push(eventId);
    if (eventSequence > nextCursor) {
      nextCursor = eventSequence;
    }

    const tsSource =
      typeof event.occurredAt === 'string'
        ? event.occurredAt
        : typeof event.createdAt === 'string'
          ? event.createdAt
          : null;
    if (tsSource) {
      const parsed = Date.parse(tsSource);
      if (Number.isFinite(parsed)) {
        latencySamples.push(Math.max(0, nowMs - parsed));
      }
    }

    accepted += 1;
  }

  return {
    ok: true,
    accepted,
    duplicates,
    rejected,
    checkpoint: {
      cursor: nextCursor,
      processedEventIds: processedList.slice(-MAX_PROCESSED_IDS),
      lastHeartbeatAt: checkpoint.lastHeartbeatAt ?? null,
      latencySamplesMs: latencySamples.slice(-MAX_LATENCY_SAMPLES),
    },
  };
}

function loadCheckpoint(checkpointPath) {
  try {
    const raw = fs.readFileSync(checkpointPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      cursor: typeof parsed.cursor === 'number' && Number.isSafeInteger(parsed.cursor) ? parsed.cursor : 0,
      processedEventIds: Array.isArray(parsed.processedEventIds)
        ? parsed.processedEventIds.filter((id) => typeof id === 'string')
        : [],
      lastHeartbeatAt: typeof parsed.lastHeartbeatAt === 'string' ? parsed.lastHeartbeatAt : null,
      latencySamplesMs: Array.isArray(parsed.latencySamplesMs)
        ? parsed.latencySamplesMs.filter((n) => typeof n === 'number' && Number.isFinite(n))
        : [],
    };
  } catch {
    return {
      cursor: 0,
      processedEventIds: [],
      lastHeartbeatAt: null,
      latencySamplesMs: [],
    };
  }
}

function saveCheckpointAtomic(checkpointPath, checkpoint) {
  fs.mkdirSync(path.dirname(checkpointPath), { recursive: true });
  const tmpPath = `${checkpointPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(checkpoint, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, checkpointPath);
}

function buildAuthHeaders(env) {
  /** @type {Record<string, string>} */
  const headers = {
    Accept: 'application/json',
  };
  if (env.CF_ACCESS_CLIENT_ID) {
    headers['CF-Access-Client-Id'] = env.CF_ACCESS_CLIENT_ID;
  }
  if (env.CF_ACCESS_CLIENT_SECRET) {
    headers['CF-Access-Client-Secret'] = env.CF_ACCESS_CLIENT_SECRET;
  }
  const serviceToken = env.ORCA_SERVICE_TOKEN || env.ORCA_AGENT_TOKEN;
  if (serviceToken) {
    headers['X-Orca-Service-Token'] = serviceToken;
  }
  return headers;
}

function logLine(level, message, meta = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    component: 'orca-poller',
    message,
    ...meta,
  };
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}

export async function pollOnce(config, checkpoint) {
  const baseUrl = config.pilotUrl.replace(/\/+$/, '');
  const eventsUrl = `${baseUrl}/api/agent/v1/events?after=${encodeURIComponent(String(checkpoint.cursor))}&limit=${config.limit}`;
  const headers = buildAuthHeaders(process.env);

  const res = await fetch(eventsUrl, {
    method: 'GET',
    headers,
    redirect: 'manual',
  });

  if (!res.ok) {
    throw new Error(`poll_http_${res.status}`);
  }

  const body = await res.json();
  const events = Array.isArray(body) ? body : Array.isArray(body?.events) ? body.events : [];

  fs.mkdirSync(config.inboxDir, { recursive: true });
  const acceptedEvents = [];
  const result = await processEventsBatch(events, checkpoint, {
    writeArtifact: (sanitizedEvent) => {
      const seq = String(sanitizedEvent.eventSequence).padStart(10, '0');
      const token = safeFilenameToken(String(sanitizedEvent.eventId));
      const targetPath = path.join(config.inboxDir, `${seq}-${token}.json`);
      const tmpPath = `${targetPath}.tmp.${process.pid}`;
      fs.writeFileSync(tmpPath, `${JSON.stringify(sanitizedEvent, null, 2)}\n`, 'utf8');
      fs.renameSync(tmpPath, targetPath);
      acceptedEvents.push({
        eventId: String(sanitizedEvent.eventId),
        eventSequence: Number(sanitizedEvent.eventSequence),
      });
    },
  });

  if (!result.ok) {
    throw new Error(`artifact_persist_failed:${result.error}`);
  }

  const nextCheckpoint = {
    ...result.checkpoint,
    lastHeartbeatAt: new Date().toISOString(),
  };

  const stats = computeLatencyStats(nextCheckpoint.latencySamplesMs);
  const consumerId = process.env.ORCA_CONSUMER_ID || 'orca-poller';
  const ackUrl = `${baseUrl}/api/agent/v1/ack`;
  const processedSet = new Set(checkpoint.processedEventIds);
  const ackMap = new Map();
  for (const evt of acceptedEvents) {
    ackMap.set(evt.eventId, evt);
  }
  for (const rawEvt of events) {
    const eventId = typeof rawEvt?.eventId === 'string' ? rawEvt.eventId : '';
    const eventSequence = Number(rawEvt?.eventSequence);
    if (eventId && Number.isFinite(eventSequence) && processedSet.has(eventId) && !ackMap.has(eventId)) {
      ackMap.set(eventId, { eventId, eventSequence });
    }
  }
  for (const evt of ackMap.values()) {
    const ackRes = await fetch(ackUrl, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        consumerId,
        eventId: evt.eventId,
        eventSequence: evt.eventSequence,
        status: 'COMPLETED',
      }),
      redirect: 'manual',
    });

    if (!ackRes.ok) {
      logLine('error', 'ack_event_failed', {
        status: ackRes.status,
        eventId: evt.eventId,
        eventSequence: evt.eventSequence,
      });
      throw new Error(`ack_http_${ackRes.status}:${evt.eventId}`);
    }
  }

  saveCheckpointAtomic(config.checkpointPath, nextCheckpoint);

  logLine('info', 'poll_cycle_complete', {
    cursor: nextCheckpoint.cursor,
    accepted: result.accepted,
    duplicates: result.duplicates,
    rejected: result.rejected,
    latency: stats,
  });

  return nextCheckpoint;
}

async function runCli() {
  const args = process.argv.slice(2);
  const once = args.includes('--once');
  const pilotUrl = process.env.PILOT_URL || '';
  if (!pilotUrl) {
    logLine('error', 'missing_pilot_url', { hint: 'Set PILOT_URL=https://pilot.sadecbloom.vn' });
    process.exitCode = 1;
    return;
  }

  const intervalMs = Math.max(
    1000,
    Number.parseInt(process.env.ORCA_POLL_INTERVAL_MS || String(DEFAULT_POLL_INTERVAL_MS), 10) ||
      DEFAULT_POLL_INTERVAL_MS
  );
  const runtimeDir = path.resolve(process.cwd(), '.runtime');
  const config = {
    pilotUrl,
    intervalMs,
    limit: DEFAULT_LIMIT,
    checkpointPath: path.join(runtimeDir, 'orca-poller-checkpoint.json'),
    inboxDir: path.join(runtimeDir, 'orca-inbox'),
  };

  let checkpoint = loadCheckpoint(config.checkpointPath);
  let backoffMs = intervalMs;

  logLine('info', 'poller_started', {
    pilotUrl: config.pilotUrl,
    intervalMs: config.intervalMs,
    cursor: checkpoint.cursor,
    once,
  });

  while (true) {
    try {
      checkpoint = await pollOnce(config, checkpoint);
      backoffMs = intervalMs;
    } catch (err) {
      logLine('error', 'poll_cycle_error', {
        error: err instanceof Error ? err.message : String(err),
        cursor: checkpoint.cursor,
        nextRetryMs: backoffMs,
      });
      if (once) {
        process.exitCode = 1;
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
      backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
      continue;
    }

    if (once) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void runCli();
}
