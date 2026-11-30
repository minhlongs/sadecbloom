import { D1AsyncAdapter } from './db-adapter.js';
import { verifyCfAccessJwt, resolveAccessIdentityAsync } from './cf-access.js';
import {
  buildCfAccessConfig,
  createFieldPilotWorkerApp,
  type AssetsFetcher,
  type WorkerEnv,
} from './field-pilot-worker-routes.js';

export type { AssetsFetcher, WorkerEnv };

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

const BLOCKED_COMMERCIAL_SPA_PREFIXES = [
  '/seller',
  '/buyer',
  '/q',
  '/chu-vua',
  '/pricing',
  '/login',
  '/register',
] as const;

export function isBlockedCommercialSpaPath(pathname: string): boolean {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true;
  }
  const normalized = decoded.replace(/\/+/g, '/').toLowerCase();
  return BLOCKED_COMMERCIAL_SPA_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

const PUBLIC_MARKETING_REDIRECT_PATHS = new Set<string>([
  '/',
  '/nha-thau',
  '/cach-hoat-dong',
  '/bao-gia-mau',
  '/dang-ky-thu-nghiem',
  '/kien-thuc',
  '/ve-chung-toi',
  '/lien-he',
  '/bao-mat',
  '/dieu-khoan',
]);

const PRIVATE_PILOT_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'";

const HSTS_HEADER = 'max-age=31536000; includeSubDomains';

export function isPublicMarketingRedirectPath(pathname: string): boolean {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  const normalized = decoded.replace(/\/+/g, '/').replace(/\/$/, '').toLowerCase() || '/';
  return PUBLIC_MARKETING_REDIRECT_PATHS.has(normalized);
}

function applySecurityHeaders(headers: Headers): void {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Security-Policy', PRIVATE_PILOT_CSP);
  headers.set('Strict-Transport-Security', HSTS_HEADER);
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
  });
  applySecurityHeaders(headers);
  return new Response(JSON.stringify(body), {
    status,
    headers,
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv, _ctx?: ExecutionContextLike): Promise<Response> {
    if (!env.CF_ACCESS_AUD?.trim() || !env.CF_ACCESS_TEAM_DOMAIN?.trim()) {
      return jsonResponse(
        {
          status: 'locked',
          code: 'BLOCKED_ACCESS_CONFIGURATION_REQUIRED',
          error: 'Cloudflare Access perimeter is not configured. Fail-closed bootstrap active.',
          commitSha: env.GIT_SHA ?? 'unknown',
        },
        503
      );
    }

    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      const apiApp = createFieldPilotWorkerApp(env);
      return apiApp.fetch(request);
    }

    // Fail-closed commercial/public SPA paths
    if (isBlockedCommercialSpaPath(url.pathname)) {
      return jsonResponse(
        {
          code: 'HOLD',
          error: 'Commercial/public route is locked (HOLD) in Cloudflare Private Field Pilot.',
        },
        403
      );
    }

    // P0-02: Validate Cloudflare Access JWT BEFORE serving any HTML/JS/static assets
    const accessConfig = buildCfAccessConfig(env);
    const cfJwt = request.headers.get('cf-access-jwt-assertion') ?? undefined;
    const verified = await verifyCfAccessJwt(cfJwt, accessConfig);
    if (!verified.ok) {
      return jsonResponse({ code: verified.code, error: verified.error }, verified.status);
    }

    const db = new D1AsyncAdapter(env.DB);
    const resolved = await resolveAccessIdentityAsync(db, verified.identity);
    if (!resolved.ok) {
      return jsonResponse({ code: resolved.code, error: resolved.error }, resolved.status);
    }

    // Redirect public marketing paths to the authenticated role landing route
    if (isPublicMarketingRedirectPath(url.pathname)) {
      const targetPath = resolved.user.role === 'FIELD_AGENT' ? '/field/today' : '/admin/overview';
      const headers = new Headers({
        Location: targetPath,
      });
      applySecurityHeaders(headers);
      return new Response(null, { status: 302, headers });
    }

    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      const headers = new Headers(assetRes.headers);
      applySecurityHeaders(headers);
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers,
      });
    }

    return new Response('Not Found', { status: 404 });
  },
};
