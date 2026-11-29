import { Hono } from 'hono';
import { D1AsyncAdapter, type D1DatabaseLike } from './db-adapter.js';
import { verifyCfAccessJwt } from './cf-access.js';

export interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv {
  DB: D1DatabaseLike;
  ASSETS?: AssetsFetcher;
  GIT_SHA?: string;
  SADECBLOOM_ENV?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  ORCA_SERVICE_TOKEN?: string;
  ORCA_CALLBACK_SECRET?: string;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

function createWorkerApiApp(env: WorkerEnv): Hono {
  const app = new Hono();
  const db = new D1AsyncAdapter(env.DB);
  const runtimeEnv = env.SADECBLOOM_ENV ?? 'private_pilot';
  const gitSha = env.GIT_SHA ?? 'dev-worker';

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('Cache-Control', 'no-store');
  });

  app.get('/api/health', (c) =>
    c.json({
      status: 'ok',
      env: runtimeEnv,
      runtime: 'cloudflare-workers',
      timestamp: new Date().toISOString(),
    })
  );

  app.get('/api/version', (c) =>
    c.json({
      service: 'sadecbloom-field-pilot',
      version: '1.0.0',
      commitSha: gitSha,
      env: runtimeEnv,
      realFieldDataAuthorization: 'HOLD_PENDING_APPLICABLE_CLEARANCE',
      sellerMvpAuthorization: 'HOLD',
      productionAuthorization: 'HOLD',
    })
  );

  // Private pilot lockdown for seller & public mutation routes
  app.use('/api/*', async (c, next) => {
    if (runtimeEnv === 'private_pilot') {
      const reqPath = c.req.path;
      if (reqPath.startsWith('/api/seller/')) {
        return c.json({ code: 'PRIVATE_PILOT_LOCKED', error: 'Seller routes are locked in private_pilot.' }, 403);
      }
      if (reqPath.startsWith('/api/public/') && !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
        return c.json({ code: 'PRIVATE_PILOT_LOCKED', error: 'Public write routes are locked in private_pilot.' }, 403);
      }
    }
    return next();
  });

  app.get('/api/agent/v1/status', async (c) => {
    const token = c.req.header('x-orca-service-token') ?? '';
    const expectedToken = env.ORCA_SERVICE_TOKEN ?? '';
    let serviceTokenOk = false;
    if (expectedToken.length > 0 && token.length === expectedToken.length) {
      let diff = 0;
      for (let i = 0; i < expectedToken.length; i += 1) {
        diff |= token.charCodeAt(i) ^ expectedToken.charCodeAt(i);
      }
      serviceTokenOk = diff === 0;
    }

    if (!serviceTokenOk) {
      const cfJwt = c.req.header('cf-access-jwt-assertion');
      const verified = await verifyCfAccessJwt(cfJwt, {
        teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
        audience: env.CF_ACCESS_AUD,
      });
      if (!verified.ok) {
        return c.json({ code: verified.code, error: verified.error }, verified.status);
      }
      const user = await db.first<{ id: string; role: string; status: string }>(
        `SELECT id, role, status FROM users WHERE lower(username) = lower(?) LIMIT 1`,
        [verified.claims.email]
      );
      if (!user || user.status !== 'ACTIVE') {
        return c.json({ code: 'ACCOUNT_REVOKED', error: 'Account is suspended or not provisioned.' }, 403);
      }
      if (!['FOUNDER', 'ENGINEERING_AGENT'].includes(user.role)) {
        return c.json({ code: 'FORBIDDEN', error: 'Insufficient role for agent status endpoint.' }, 403);
      }
    }

    const pending = await db.first<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM orca_outbox WHERE status = 'PENDING'`
    );
    const latest = await db.first<{ max_seq: number | null }>(
      `SELECT MAX(event_sequence) as max_seq FROM orca_outbox`
    );
    return c.json({
      schemaVersion: '1.0',
      pendingCount: pending?.cnt ?? 0,
      lastCommittedSequence: latest?.max_seq ?? 0,
    });
  });

  return app;
}

export default {
  async fetch(request: Request, env: WorkerEnv, _ctx?: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const apiApp = createWorkerApiApp(env);
      return apiApp.fetch(request);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
