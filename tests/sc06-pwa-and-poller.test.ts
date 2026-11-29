import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { redactClientPii } from '../apps/web/src/lib/offline-queue';
import { apiFetch } from '../apps/web/src/lib/api';
import {
  validateEventEnvelope,
  processEventsBatch,
  computeLatencyStats,
} from '../scripts/orca-poller.mjs';

const REPO_ROOT = path.resolve(__dirname, '..');

describe('SC06 Service Worker cache-safety hardening', () => {
  const swPath = path.join(REPO_ROOT, 'apps/web/public/sw.js');
  const swSource = fs.readFileSync(swPath, 'utf8');

  it('bypasses /api/ and /cdn-cgi/ paths', () => {
    expect(swSource).toContain("url.pathname.startsWith('/api/')");
    expect(swSource).toContain("url.pathname.startsWith('/cdn-cgi/')");
  });

  it('never caches redirected or cross-origin responses', () => {
    expect(swSource).toContain('!res.redirected');
    expect(swSource).toContain('new URL(res.url).origin === self.location.origin');
    expect(swSource).toContain('url.origin !== self.location.origin');
  });
});

describe('SC06 Client-side PII redaction guard', () => {
  it('scrubs Vietnamese phone numbers, 9/12-digit CCCD/CMND, and email addresses recursively', () => {
    const input = {
      note: 'Liên hệ anh Nam 0912345678 hoặc +84 987 654 321, email nam.nguyen@sadecbloom.vn',
      nested: {
        cccd: 'Số CCCD 087091002345 và CMND cũ 341234567',
        safeCount: 42,
      },
      tags: ['vườn hoa', '038-123-4567', 'owner@example.com'],
    };

    const scrubbed = redactClientPii(input);

    expect(scrubbed.note).not.toContain('0912345678');
    expect(scrubbed.note).not.toContain('987 654 321');
    expect(scrubbed.note).not.toContain('nam.nguyen@sadecbloom.vn');
    expect(scrubbed.note).toContain('[REDACTED_PHONE]');
    expect(scrubbed.note).toContain('[REDACTED_EMAIL]');

    expect(scrubbed.nested.cccd).not.toContain('087091002345');
    expect(scrubbed.nested.cccd).not.toContain('341234567');
    expect(scrubbed.nested.cccd).toContain('[REDACTED_ID]');
    expect(scrubbed.nested.safeCount).toBe(42);

    expect(scrubbed.tags[0]).toBe('vườn hoa');
    expect(scrubbed.tags[1]).toBe('[REDACTED_PHONE]');
    expect(scrubbed.tags[2]).toBe('[REDACTED_EMAIL]');
  });
});

describe('SC06 apiFetch Cloudflare Access & revocation handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('surfaces ACCESS_SESSION_EXPIRED on 401 and opaqueredirect', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 401,
        type: 'basic',
        json: async () => ({ error: 'Unauthorized' }),
      })
    );
    const res401 = await apiFetch('/api/v1/farms');
    expect(res401.ok).toBe(false);
    expect(res401.errorCode).toBe('ACCESS_SESSION_EXPIRED');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 0,
        type: 'opaqueredirect',
        json: async () => {
          throw new Error('opaque');
        },
      })
    );
    const resOpaque = await apiFetch('/api/v1/farms');
    expect(resOpaque.ok).toBe(false);
    expect(resOpaque.status).toBe(401);
    expect(resOpaque.errorCode).toBe('ACCESS_SESSION_EXPIRED');
  });

  it('surfaces ACCOUNT_REVOKED on 403 ACCOUNT_REVOKED', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 403,
        type: 'basic',
        json: async () => ({ code: 'ACCOUNT_REVOKED', error: 'Account revoked' }),
      })
    );
    const res = await apiFetch('/api/v1/farms');
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
    expect(res.errorCode).toBe('ACCOUNT_REVOKED');
  });
});

describe('SC06 Orca outbound poller core logic', () => {
  it('validates event envelopes strictly', () => {
    const valid = validateEventEnvelope({
      schemaVersion: '1.0',
      eventId: 'evt_001',
      eventSequence: 1,
      eventType: 'farm.created',
      environment: 'pilot',
    });
    expect(valid.valid).toBe(true);

    const missingField = validateEventEnvelope({
      schemaVersion: '1.0',
      eventId: 'evt_002',
      eventSequence: -1,
      eventType: 'farm.created',
      environment: 'pilot',
    });
    expect(missingField.valid).toBe(false);
  });

  it('deduplicates by eventId and advances cursor only after safe persistence', async () => {
    const initialCheckpoint = {
      cursor: 5,
      processedEventIds: ['evt_005'],
      lastHeartbeatAt: null,
      latencySamplesMs: [],
    };
    const written: Record<string, unknown>[] = [];
    const nowMs = Date.parse('2026-11-29T12:00:10.000Z');

    const result = await processEventsBatch(
      [
        {
          schemaVersion: '1.0',
          eventId: 'evt_005',
          eventSequence: 5,
          eventType: 'farm.updated',
          environment: 'pilot',
          occurredAt: '2026-11-29T12:00:00.000Z',
        },
        {
          schemaVersion: '1.0',
          eventId: 'evt_006',
          eventSequence: 6,
          eventType: 'farm.updated',
          environment: 'pilot',
          occurredAt: '2026-11-29T12:00:08.500Z',
        },
        { invalid: true },
      ],
      initialCheckpoint,
      {
        nowMs,
        writeArtifact: (ev) => {
          written.push(ev);
        },
      }
    );

    expect(result.ok).toBe(true);
    expect(result.accepted).toBe(1);
    expect(result.duplicates).toBe(1);
    expect(result.rejected).toBe(1);
    expect(written).toHaveLength(1);
    expect(result.checkpoint.cursor).toBe(6);
    expect(result.checkpoint.processedEventIds).toContain('evt_006');
    expect(result.checkpoint.latencySamplesMs).toEqual([1500]);
  });

  it('preserves cursor durability when artifact persistence fails', async () => {
    const initialCheckpoint = {
      cursor: 10,
      processedEventIds: [],
      lastHeartbeatAt: null,
      latencySamplesMs: [],
    };

    const result = await processEventsBatch(
      [
        {
          schemaVersion: '1.0',
          eventId: 'evt_011',
          eventSequence: 11,
          eventType: 'order.created',
          environment: 'pilot',
        },
      ],
      initialCheckpoint,
      {
        writeArtifact: () => {
          throw new Error('disk_full');
        },
      }
    );

    expect(result.ok).toBe(false);
    expect(result.checkpoint.cursor).toBe(10);
    expect(result.checkpoint.processedEventIds).toEqual([]);
  });

  it('computes P50 and P95 latency statistics accurately', () => {
    const samples = Array.from({ length: 20 }, (_, i) => (i + 1) * 100);
    const stats = computeLatencyStats(samples);
    expect(stats.count).toBe(20);
    expect(stats.p50Ms).toBe(1000);
    expect(stats.p95Ms).toBe(1900);
    expect(stats.maxMs).toBe(2000);

    expect(computeLatencyStats([])).toEqual({ count: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 });
  });
});
