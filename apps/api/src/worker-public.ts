import type { AssetsFetcher, ExecutionContextLike } from './worker.js';

export interface PublicWorkerEnv {
  ASSETS?: AssetsFetcher;
  GIT_SHA?: string;
}

const BLOCKED_INTERNAL_SPA_PREFIXES = [
  '/admin',
  '/field',
  '/seller',
  '/buyer',
  '/login',
  '/register',
  '/q',
] as const;

export function isBlockedPublicSpaPath(pathname: string): boolean {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true;
  }
  const normalized = decoded.replace(/\/+/g, '/').toLowerCase();
  return BLOCKED_INTERNAL_SPA_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

const PUBLIC_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'";
const PUBLIC_HSTS = 'max-age=31536000; includeSubDomains';

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Security-Policy': PUBLIC_CSP,
      'Strict-Transport-Security': PUBLIC_HSTS,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': 'no-store',
    },
  });
}

export default {
  async fetch(
    request: Request,
    env: PublicWorkerEnv,
    _ctx?: ExecutionContextLike
  ): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse(
        {
          ok: true,
          service: 'sadecbloom-public',
          mode: 'public_showcase',
        },
        200
      );
    }

    if (pathname === '/api/version' && request.method === 'GET') {
      return jsonResponse(
        {
          ok: true,
          service: 'sadecbloom-public',
          mode: 'public_showcase',
          commitSha: env.GIT_SHA ?? 'unknown',
          commercialPayments: 'HOLD',
          privatePilotIsolated: true,
        },
        200
      );
    }

    if (pathname.startsWith('/api/')) {
      return jsonResponse(
        {
          code: 'PUBLIC_ONLY_LOCKED',
          error: 'Internal, field-pilot, and commercial APIs are disabled on the public showcase origin.',
        },
        403
      );
    }

    if (isBlockedPublicSpaPath(pathname)) {
      return jsonResponse(
        {
          code: 'PUBLIC_ONLY_LOCKED',
          error: 'Internal/admin/field/commercial routes are disabled on the public showcase origin.',
        },
        403
      );
    }

    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      const headers = new Headers(assetRes.headers);
      headers.set('Content-Security-Policy', PUBLIC_CSP);
      headers.set('Strict-Transport-Security', PUBLIC_HSTS);
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('X-Frame-Options', 'DENY');
      headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers,
      });
    }

    return new Response('Not Found', { status: 404 });
  },
};
