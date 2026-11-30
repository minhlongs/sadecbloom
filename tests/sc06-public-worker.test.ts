import { describe, expect, it } from 'vitest';
import publicWorker, { type PublicWorkerEnv } from '../apps/api/src/worker-public.js';

function createMockEnv(gitSha = 'abc1234'): PublicWorkerEnv {
  return {
    GIT_SHA: gitSha,
    ASSETS: {
      async fetch(req: Request): Promise<Response> {
        const url = new URL(req.url);
        return new Response(`<html><body>SaDecBloom Public ${url.pathname}</body></html>`, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
  };
}

describe('sadecbloom-public Worker (parallel public showcase)', () => {
  it('serves /api/health and /api/version with exact GIT_SHA', async () => {
    const env = createMockEnv('deadbeef1234');
    const health = await publicWorker.fetch(new Request('https://sadecbloom-public.example/api/health'), env);
    expect(health.status).toBe(200);
    expect(health.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(health.headers.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains');
    const healthJson = (await health.json()) as { ok: boolean; service: string };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.service).toBe('sadecbloom-public');

    const version = await publicWorker.fetch(new Request('https://sadecbloom-public.example/api/version'), env);
    expect(version.status).toBe(200);
    const versionJson = (await version.json()) as { commitSha: string; commercialPayments: string };
    expect(versionJson.commitSha).toBe('deadbeef1234');
    expect(versionJson.commercialPayments).toBe('HOLD');
  });

  it('serves public showcase SPA routes', async () => {
    const env = createMockEnv();
    for (const p of ['/', '/chu-vua', '/pricing', '/llms.txt']) {
      const res = await publicWorker.fetch(new Request(`https://sadecbloom-public.example${p}`), env);
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
      expect(res.headers.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains');
    }
  });

  it('blocks internal, admin, field, and commercial routes with 403', async () => {
    const env = createMockEnv();
    const blocked = [
      '/admin/overview',
      '/field/sync',
      '/seller/quotes',
      '/login',
      '/api/interviews',
      '/api/dashboard/overview',
      '/api/agent/v1/events',
      '/api/seller/quotes',
      '/api/payments/create',
    ];
    for (const p of blocked) {
      const res = await publicWorker.fetch(new Request(`https://sadecbloom-public.example${p}`), env);
      expect(res.status).toBe(403);
    }
  });
});
