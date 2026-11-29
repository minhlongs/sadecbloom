function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalizeJson(v)}`).join(',')}}`;
}

function computeIdempotencyPayloadHash(payload: unknown): string {
  return crypto.createHash('sha256').update(canonicalizeJson(payload)).digest('hex');
}

function buildScopedIdempotencyKey(userId: string, method: string, routePath: string, rawKey: string): string {
  return `${userId}:${method.toUpperCase()}:${routePath}:${rawKey}`;
}

interface StoredIdempotencyPayload {
  __idempotencyMeta?: { requestSha256?: string };
  body?: Record<string, unknown>;
}

function encodeIdempotencyResponse(body: Record<string, unknown>, requestSha256: string): string {
  return JSON.stringify({
    __idempotencyMeta: { requestSha256 },
    body,
  });
}

function decodeIdempotencyResponse(
  rawJson: string,
  requestSha256: string
): { match: true; body: Record<string, unknown> } | { match: false } {
  const parsed = JSON.parse(rawJson) as StoredIdempotencyPayload;
  if (parsed && typeof parsed === 'object' && parsed.__idempotencyMeta?.requestSha256) {
    if (parsed.__idempotencyMeta.requestSha256 !== requestSha256) {
      return { match: false };
    }
    return { match: true, body: parsed.body ?? {} };
  }
  return { match: true, body: parsed as Record<string, unknown> };
}

const ALLOWED_SYSTEM_SETTING_KEYS = new Set<string>([
  'orca_dispatch_paused',
  'orca_max_daily_tasks',
  'field_capture_suspended',
  'pilot_banner_message',
]);

import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import crypto from 'node:crypto';
import path from 'node:path';
import type { LocalSqliteDb } from './db.js';
import { registerMarketingRoutes } from './marketing-routes.js';
import { registerBuyerCompareRoutes } from './buyer-routes.js';
import {
  newId,
  hashPassword,
  verifyPassword,
  hashToken,
  verifyHmac,
  buildCanonicalOrcaString,
  recordAudit,
  recordOperationalEvent,
  pushNotification,
} from './security.js';
import {
  probeOrcaCapabilities,
  dispatchToLocalMockAdapter,
  type SanitizedTaskBundle,
} from './orca-bridge.js';
import { registerRevOpsRoutes } from './revops-routes.js';
import { registerSellerRoutes } from './seller-routes.js';
import { verifyCfAccessJwt, resolveAccessUser, type CfAccessConfig } from './cf-access.js';
import {
  enqueueOutboxEvent,
  getFieldCaptureControl,
  registerOrcaOutboxRoutes,
} from './orca-outbox.js';
import {
  LoginSchema,
  CreateStaffSchema,
  UpdateStaffStatusSchema,
  CreateLeadSchema,
  CreateAssignmentSchema,
  UpdateAssignmentStatusSchema,
  CreateInterviewSchema,
  CreateWtpSchema,
  ReviewEvidenceSchema,
  CreateExpenseSchema,
  ReviewExpenseSchema,
  CreateFeedbackSchema,
  CreateEngineeringTaskSchema,
  sanitizeForEngineeringTask,
  redactPii,
  normalizeDuplicateKey,
  type Role,
} from '@sadecbloom/shared';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  status: string;
  csrfToken: string;
  sessionId: string;
}

type AppEnv = {
  Variables: {
    user: AuthUser;
  };
};

export interface CreateAppOptions {
  db: LocalSqliteDb;
  gitSha?: string;
  env?: string;
  cfAccess?: CfAccessConfig;
  orcaServiceToken?: string;
  allowLocalLoginInPilot?: boolean;
  orcaCallbackSecret?: string;
  orcaCallbackSecretPrevious?: string;
  handoffDir?: string;
  loginRateLimitMax?: number;
  loginRateLimitWindowMs?: number;
}

export function createApp(opts: CreateAppOptions): Hono<AppEnv> {
  const { db } = opts;
  const getRuntimeEnv = (): string => opts.env ?? process.env.SADECBLOOM_ENV ?? 'local_synthetic';
  const gitSha = opts.gitSha ?? process.env.GIT_SHA ?? '095113768993d196775e112bd4480cfcdf1d5852';
  const orcaCallbackSecret = opts.orcaCallbackSecret ?? process.env.ORCA_CALLBACK_SECRET ?? '';
  const orcaCallbackSecretPrevious =
    opts.orcaCallbackSecretPrevious ?? process.env.ORCA_CALLBACK_SECRET_PREVIOUS ?? '';
  const handoffDir = opts.handoffDir ?? path.resolve(process.cwd(), '../../.runtime/orca-handoff');
  // LOCAL_RUNTIME_ONLY in-memory sliding-window login rate limiter (bounded FIFO)
  const loginRateLimitMax = opts.loginRateLimitMax ?? 5;
  const loginRateLimitWindowMs = opts.loginRateLimitWindowMs ?? 60_000;
  const loginFailures = new Map<string, number[]>();
  const dummySalt = '00112233445566778899aabbccddeeff';
  const dummyHash = hashPassword('dummy-enumeration-guard-password', dummySalt).hash;

  const app = new Hono<AppEnv>();

  // Private pilot route lockdown middleware
  app.use('/api/*', async (c, next) => {
    if (getRuntimeEnv() === 'private_pilot') {
      const reqPath = c.req.path;
      if (reqPath.startsWith('/api/seller/')) {
        return c.json(
          { code: 'PRIVATE_PILOT_LOCKED', error: 'Seller routes are locked in private_pilot mode.' },
          403
        );
      }
      if (reqPath.startsWith('/api/public/') && !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
        return c.json(
          { code: 'PRIVATE_PILOT_LOCKED', error: 'Public state-changing routes are locked in private_pilot mode.' },
          403
        );
      }
    }
    return next();
  });

  // Security headers middleware
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    const reqPath = c.req.path;
    const isSellerPath = reqPath.startsWith('/api/seller') || reqPath.startsWith('/seller');
    c.header(
      'Permissions-Policy',
      isSellerPath
        ? 'geolocation=(), microphone=(self), camera=(self)'
        : 'geolocation=(), microphone=(), camera=()'
    );
    c.header('Cache-Control', 'no-store');
  });

  // Public health & version endpoints (no operational data exposed)
  app.get('/api/health', (c) =>
    c.json({
      status: 'ok',
      env: process.env.SADECBLOOM_ENV ?? 'local_synthetic',
      timestamp: new Date().toISOString(),
    })
  );

  app.get('/api/version', (c) =>
    c.json({
      service: 'sadecbloom-admin-os',
      version: '1.0.0',
      commitSha: gitSha,
      orcaAdapter: probeOrcaCapabilities().adapterMode,
      realFieldDataAuthorization: 'HOLD_PENDING_APPLICABLE_CLEARANCE',
      sellerLocalSyntheticBuild: 'AUTHORIZED',
      sellerMvpAuthorization: 'HOLD',
      productionAuthorization: 'HOLD',
    })
  );

  app.get('/api/ax/manifest', (c) =>
    c.json({
      version: '1.0',
      totalScreens: 77,
      portals: ['public', 'admin', 'marketing', 'revops', 'field', 'seller'],
      axContract: {
        readyAttr: 'data-ax-ready',
        routeAttr: 'data-ax-route',
        stateAttr: 'data-ax-state',
        valueVndAttr: 'data-value-vnd',
      },
      syntheticBoundary: 'SYNTHETIC_ONLY',
    })
  );

  // --- Auth Routes ---
  app.post('/api/auth/login', async (c) => {
    if (getRuntimeEnv() === 'private_pilot' && !opts.allowLocalLoginInPilot) {
      return c.json(
        {
          code: 'PRIVATE_PILOT_LOCKED',
          error: 'Synthetic password login is disabled in private_pilot mode. Authenticate via Cloudflare Access.',
        },
        403
      );
    }
    const body = await c.req.json().catch(() => null);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Thông tin đăng nhập không hợp lệ.' }, 400);
    }
    const { username, password } = parsed.data;
    const rateKey = username.trim().toLowerCase();
    const nowMs = Date.now();
    const recent = (loginFailures.get(rateKey) ?? []).filter((t) => nowMs - t < loginRateLimitWindowMs);
    if (recent.length > 0) {
      loginFailures.set(rateKey, recent);
    } else {
      loginFailures.delete(rateKey);
    }

    if (recent.length >= loginRateLimitMax) {
      const oldest = recent[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((loginRateLimitWindowMs - (nowMs - oldest)) / 1000));
      c.header('Retry-After', String(retryAfterSec));
      recordAudit(db, {
        action: 'AUTH_LOGIN_THROTTLED',
        resourceType: 'SESSION',
        resourceId: rateKey,
        outcome: 'DENIED',
      });
      return c.json({ error: 'Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau.' }, 429);
    }

    const userRow = db.get<{
      id: string;
      username: string;
      display_name: string;
      role: Role;
      status: string;
      password_hash: string;
      password_salt: string;
    }>('SELECT * FROM users WHERE username = ?', [username]);

    const passwordOk = userRow
      ? verifyPassword(password, userRow.password_hash, userRow.password_salt)
      : verifyPassword(password, dummyHash, dummySalt) && false;

    if (!userRow || !passwordOk) {
      recent.push(nowMs);
      if (!loginFailures.has(rateKey) && loginFailures.size >= 2000) {
        const oldestKey = loginFailures.keys().next().value;
        if (oldestKey) loginFailures.delete(oldestKey);
      }
      loginFailures.set(rateKey, recent);
      recordAudit(db, {
        actorId: userRow?.id ?? null,
        actorRole: userRow?.role ?? null,
        action: 'AUTH_LOGIN',
        resourceType: 'SESSION',
        resourceId: rateKey,
        outcome: 'DENIED',
      });
      return c.json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' }, 401);
    }

    if (userRow.status !== 'ACTIVE') {
      recordAudit(db, {
        actorId: userRow.id,
        actorRole: userRow.role,
        action: 'AUTH_LOGIN_SUSPENDED',
        resourceType: 'SESSION',
        resourceId: userRow.id,
        outcome: 'DENIED',
      });
      return c.json({ error: 'Tài khoản đã bị tạm khóa hoặc thu hồi quyền truy cập.' }, 403);
    }

    loginFailures.delete(rateKey);

    const rawToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');
    const sessionId = newId('ses');
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

    db.run(
      `INSERT INTO sessions (id, user_id, token_hash, csrf_token, expires_at) VALUES (?, ?, ?, ?, ?)`,
      [sessionId, userRow.id, hashToken(rawToken), csrfToken, expiresAt]
    );

    recordAudit(db, {
      actorId: userRow.id,
      actorRole: userRow.role,
      action: 'AUTH_LOGIN',
      resourceType: 'SESSION',
      resourceId: sessionId,
      outcome: 'SUCCESS',
    });

    setCookie(c, 'sb_session', rawToken, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: getRuntimeEnv() === 'private_pilot' || getRuntimeEnv() === 'production',
      path: '/',
      maxAge: 12 * 60 * 60,
    });

    return c.json({
      user: {
        id: userRow.id,
        username: userRow.username,
        displayName: userRow.display_name,
        role: userRow.role,
      },
      csrfToken,
      token: rawToken,
    });
  });

  app.post('/api/auth/logout', async (c) => {
    const rawToken = getCookie(c, 'sb_session') ?? extractBearer(c);
    if (rawToken) {
      db.run(
        `UPDATE sessions SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE token_hash = ?`,
        [hashToken(rawToken)]
      );
    }
    deleteCookie(c, 'sb_session', { path: '/' });
    return c.json({ ok: true });
  });

  // --- Orca Callback Endpoint (Canonical HMAC-SHA256 v1 + bounded timestamp + atomic replay protection) ---
  app.post('/api/orca/callback', async (c) => {
    if (!orcaCallbackSecret && !orcaCallbackSecretPrevious) {
      return c.json({ error: 'Orca callback bị tắt vì chưa cấu hình ORCA_CALLBACK_SECRET.' }, 503);
    }

    const rawBody = await c.req.text();
    if (Buffer.byteLength(rawBody, 'utf8') > 65_536) {
      return c.json({ error: 'Payload callback vượt quá giới hạn 64KB.' }, 413);
    }

    const version = c.req.header('x-orca-version') ?? '';
    const timestamp = c.req.header('x-orca-timestamp') ?? '';
    const nonce = c.req.header('x-orca-nonce') ?? '';
    const signature = c.req.header('x-orca-signature') ?? '';

    if (version !== 'v1' || !timestamp || !nonce || !signature || !/^[a-zA-Z0-9_-]{12,128}$/.test(nonce)) {
      recordAudit(db, {
        action: 'ORCA_CALLBACK_AUTH',
        resourceType: 'ENGINEERING_TASK',
        resourceId: 'unknown',
        outcome: 'DENIED',
      });
      return c.json({ error: 'Thiếu hoặc sai định dạng header xác thực callback Orca (v1).' }, 401);
    }

    const tsNum = Number(timestamp);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(tsNum) || !Number.isInteger(tsNum) || Math.abs(nowSec - tsNum) > 300) {
      recordAudit(db, {
        action: 'ORCA_CALLBACK_TIMESTAMP',
        resourceType: 'ENGINEERING_TASK',
        resourceId: 'unknown',
        outcome: 'DENIED',
      });
      return c.json({ error: 'Timestamp callback nằm ngoài cửa sổ hợp lệ (±300 giây).' }, 401);
    }

    const canonical = buildCanonicalOrcaString({
      version,
      method: c.req.method,
      path: c.req.path,
      timestamp,
      nonce,
      rawBody,
    });

    const sigValid =
      (orcaCallbackSecret !== '' && verifyHmac(canonical, signature, orcaCallbackSecret)) ||
      (orcaCallbackSecretPrevious !== '' && verifyHmac(canonical, signature, orcaCallbackSecretPrevious));

    if (!sigValid) {
      recordAudit(db, {
        action: 'ORCA_CALLBACK_AUTH',
        resourceType: 'ENGINEERING_TASK',
        resourceId: 'unknown',
        outcome: 'DENIED',
      });
      return c.json({ error: 'Chữ ký callback Orca không hợp lệ.' }, 401);
    }

    let payload: {
      taskId?: string;
      status?: string;
      executionSummary?: string;
      branchCommitRef?: string;
      testResults?: Record<string, unknown>;
    };
    try {
      const parsed = JSON.parse(rawBody) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return c.json({ error: 'Payload callback phải là JSON object.' }, 400);
      }
      payload = parsed as typeof payload;
    } catch {
      return c.json({ error: 'JSON không hợp lệ.' }, 400);
    }

    if (typeof payload.taskId !== 'string' || typeof payload.status !== 'string' || !payload.taskId || !payload.status) {
      return c.json({ error: 'Thiếu taskId hoặc status.' }, 400);
    }

    const allowedStatuses = new Set([
      'ACKNOWLEDGED',
      'IN_PROGRESS',
      'IMPLEMENTED',
      'TEST_FAILED',
      'AUDIT_REQUIRED',
      'READY_FOR_FOUNDER_REVIEW',
      'BLOCKED',
    ]);
    if (!allowedStatuses.has(payload.status)) {
      return c.json({ error: 'Trạng thái callback không được phép.' }, 400);
    }

    const task = db.get<{ id: string; task_code: string; approval_status: string; delivery_status: string }>(
      'SELECT id, task_code, approval_status, delivery_status FROM engineering_tasks WHERE id = ?',
      [payload.taskId]
    );
    if (!task) return c.json({ error: 'Không tìm thấy engineering task.' }, 404);

    if (
      task.approval_status !== 'APPROVED' ||
      task.delivery_status === 'CLOSED' ||
      task.delivery_status === 'REJECTED' ||
      task.delivery_status === 'NEW' ||
      task.delivery_status === 'PROPOSED'
    ) {
      return c.json({ error: `Chuyển trạng thái không hợp lệ từ ${task.delivery_status} sang ${payload.status}.` }, 409);
    }

    let replayDetected = false;
    db.transaction(() => {
      const ins = db.run('INSERT OR IGNORE INTO orca_dispatch_replays (nonce, task_id) VALUES (?, ?)', [
        nonce,
        task.id,
      ]);
      if (ins.changes === 0) {
        replayDetected = true;
        return;
      }
      db.run(
        `UPDATE engineering_tasks
         SET delivery_status = ?, execution_summary = COALESCE(?, execution_summary),
             branch_commit_ref = COALESCE(?, branch_commit_ref),
             test_results_json = COALESCE(?, test_results_json),
             version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
        [
          payload.status ?? 'IN_PROGRESS',
          payload.executionSummary ?? null,
          payload.branchCommitRef ?? null,
          payload.testResults ? JSON.stringify(payload.testResults) : null,
          task.id,
        ]
      );
      recordOperationalEvent(db, {
        entityType: 'ENGINEERING_TASK',
        entityId: task.id,
        action: `ORCA_${payload.status}`,
        actorRole: 'ENGINEERING_AGENT',
        summary: `Orca cập nhật task ${task.task_code} -> ${payload.status}`,
      });
      pushNotification(db, {
        userId: 'usr_founder',
        dedupeKey: `orca_${task.id}_${payload.status}_${nonce}`,
        eventType: payload.status === 'TEST_FAILED' ? 'ENGINEERING_TASK_FAILED' : 'ENGINEERING_TASK_UPDATE',
        title: `Orca cập nhật ${task.task_code}`,
        body: `Trạng thái: ${payload.status}. ${payload.executionSummary ?? ''}`,
        entityType: 'ENGINEERING_TASK',
        entityId: task.id,
      });
    });

    if (replayDetected) {
      return c.json({ error: 'Callback bị phát hiện lặp lại (replay detected).' }, 409);
    }

    return c.json({ ok: true, taskId: task.id, status: payload.status });
  });

  // --- Auth Middleware for all remaining /api/* routes ---
  app.use('/api/*', async (c, next) => {
    const reqPath = c.req.path;
    if (
      reqPath === '/api/health' ||
      reqPath === '/api/version' ||
      reqPath === '/api/auth/login' ||
      reqPath === '/api/auth/logout' ||
      reqPath === '/api/orca/callback' ||
      reqPath === '/api/orca/outbox/claim' ||
      reqPath.startsWith('/api/agent/v1/') ||
      reqPath.startsWith('/api/public/') ||
      reqPath.startsWith('/api/seller/')
    ) {
      return next();
    }

    const cfAccessHeader = c.req.header('cf-access-jwt-assertion');
    const isPrivatePilot = getRuntimeEnv() === 'private_pilot';
    if (cfAccessHeader || (isPrivatePilot && !opts.allowLocalLoginInPilot)) {
      const cfConfig: CfAccessConfig = opts.cfAccess ?? {
        teamDomain: process.env.CF_ACCESS_TEAM_DOMAIN,
        audience: process.env.CF_ACCESS_AUD,
      };
      const verified = await verifyCfAccessJwt(cfAccessHeader, cfConfig);
      if (!verified.ok) {
        return c.json({ code: verified.code, error: verified.error }, verified.status);
      }
      const resolved = resolveAccessUser(db, verified.claims.email ?? '');
      if (!resolved.ok) {
        return c.json({ code: resolved.code, error: resolved.error }, resolved.status);
      }
      if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
        const origin = c.req.header('origin');
        if (origin) {
          const expectedOrigin = new URL(c.req.url).origin;
          if (origin !== expectedOrigin) {
            return c.json({ code: 'CSRF_ORIGIN_MISMATCH', error: 'Cross-origin state-changing request rejected.' }, 403);
          }
        }
        const mediaType = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
        const hasCustomHeader = Boolean(c.req.header('x-csrf-token') || c.req.header('x-requested-with'));
        if (mediaType !== 'application/json' && !hasCustomHeader) {
          return c.json({ code: 'CSRF_HEADER_REQUIRED', error: 'JSON Content-Type or CSRF header required.' }, 403);
        }
      }
      c.set('user', {
        id: resolved.user.id,
        username: resolved.user.username,
        displayName: resolved.user.displayName,
        role: resolved.user.role,
        status: resolved.user.status,
        csrfToken: 'cf-access-stateless',
        sessionId: `cf_${resolved.user.id}`,
      });
      await next();
      return;
    }

    const cookieToken = getCookie(c, 'sb_session');
    const bearerToken = extractBearer(c);
    const rawToken = cookieToken ?? bearerToken;
    if (!rawToken) {
      return c.json({ error: 'Yêu cầu đăng nhập để truy cập hệ thống nội bộ.' }, 401);
    }

    const row = db.get<{
      session_id: string;
      csrf_token: string;
      expires_at: string;
      revoked_at: string | null;
      user_id: string;
      username: string;
      display_name: string;
      role: Role;
      status: string;
    }>(
      `SELECT s.id as session_id, s.csrf_token, s.expires_at, s.revoked_at,
              u.id as user_id, u.username, u.display_name, u.role, u.status
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
      [hashToken(rawToken)]
    );

    if (!row || row.revoked_at !== null || new Date(row.expires_at).getTime() < Date.now()) {
      return c.json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã bị thu hồi.' }, 401);
    }

    if (row.status !== 'ACTIVE') {
      return c.json({ error: 'Tài khoản đã bị tạm khóa.' }, 403);
    }

    // CSRF protection for cookie-authenticated mutations
    const method = c.req.method;
    if (cookieToken && !bearerToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const csrfHeader = c.req.header('x-csrf-token');
      if (csrfHeader !== row.csrf_token) {
        return c.json({ error: 'Thiếu hoặc sai mã CSRF.' }, 403);
      }
    }

    c.set('user', {
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      status: row.status,
      csrfToken: row.csrf_token,
      sessionId: row.session_id,
    });

    await next();
  });

  function requireRoles(c: Context<AppEnv>, allowed: Role[]): Response | null {
    const user = c.get('user');
    if (!allowed.includes(user.role)) {
      recordAudit(db, {
        actorId: user.id,
        actorRole: user.role,
        action: `DENIED_${c.req.method}_${c.req.path}`,
        resourceType: 'ENDPOINT',
        resourceId: c.req.path,
        outcome: 'DENIED',
      });
      return c.json({ error: 'Không có quyền thực hiện thao tác này (RBAC fail-closed).' }, 403);
    }
    return null;
  }

  app.get('/api/auth/me', (c) => {
    const user = c.get('user');
    return c.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
      csrfToken: user.csrfToken,
    });
  });

  // --- 1. Founder Mission Control Dashboard ---
  app.get('/api/dashboard/overview', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;

    const count = (sql: string, params: (string | number)[] = []): number => {
      const row = db.get<{ cnt: number }>(sql, params);
      return Number(row?.cnt ?? 0);
    };

    // Actual metrics strictly exclude SYNTHETIC_ONLY
    const actualMetrics = {
      totalPublicLeads: count("SELECT COUNT(*) as cnt FROM leads WHERE data_classification = 'ACTUAL_FIELD'"),
      preliminaryIcp: count("SELECT COUNT(*) as cnt FROM leads WHERE data_classification = 'ACTUAL_FIELD' AND icp_status IN ('PRELIMINARY_ICP_QUALIFIED', 'FIELD_ICP_CONFIRMED')"),
      assignedLeads: count("SELECT COUNT(*) as cnt FROM leads WHERE data_classification = 'ACTUAL_FIELD' AND assigned_staff_id IS NOT NULL"),
      contactAttempts: count("SELECT COALESCE(SUM(contact_attempts), 0) as cnt FROM leads WHERE data_classification = 'ACTUAL_FIELD'"),
      meetingsArranged: count("SELECT COUNT(*) as cnt FROM leads WHERE data_classification = 'ACTUAL_FIELD' AND meeting_arranged = 1"),
      actualIndependentInterviews: count("SELECT COUNT(DISTINCT lead_id) as cnt FROM interviews WHERE data_classification = 'ACTUAL_FIELD' AND completed = 1 AND is_follow_up = 0"),
      verifiedInterviews: count("SELECT COUNT(DISTINCT lead_id) as cnt FROM interviews WHERE data_classification = 'ACTUAL_FIELD' AND review_status = 'VERIFIED' AND is_follow_up = 0"),
      topThreePainCount: count("SELECT COUNT(DISTINCT lead_id) as cnt FROM interviews WHERE data_classification = 'ACTUAL_FIELD' AND top_three_pain = 1 AND is_follow_up = 0"),
      credibleWtpCount: count("SELECT COUNT(DISTINCT lead_id) as cnt FROM wtp_observations WHERE data_classification = 'ACTUAL_FIELD' AND wtp_level IN ('W2', 'W3') AND approval_status = 'APPROVED'"),
    };

    // Synthetic/demo metrics clearly separated
    const syntheticMetrics = {
      totalLeads: count("SELECT COUNT(*) as cnt FROM leads WHERE data_classification = 'SYNTHETIC_ONLY'"),
      assignedLeads: count("SELECT COUNT(*) as cnt FROM leads WHERE data_classification = 'SYNTHETIC_ONLY' AND assigned_staff_id IS NOT NULL"),
      independentInterviews: count("SELECT COUNT(DISTINCT lead_id) as cnt FROM interviews WHERE data_classification = 'SYNTHETIC_ONLY' AND completed = 1 AND is_follow_up = 0"),
      verifiedInterviews: count("SELECT COUNT(DISTINCT lead_id) as cnt FROM interviews WHERE data_classification = 'SYNTHETIC_ONLY' AND review_status = 'VERIFIED' AND is_follow_up = 0"),
      topThreePainCount: count("SELECT COUNT(DISTINCT lead_id) as cnt FROM interviews WHERE data_classification = 'SYNTHETIC_ONLY' AND top_three_pain = 1 AND is_follow_up = 0"),
      credibleWtpCount: count("SELECT COUNT(DISTINCT lead_id) as cnt FROM wtp_observations WHERE data_classification = 'SYNTHETIC_ONLY' AND wtp_level IN ('W2', 'W3') AND approval_status = 'APPROVED'"),
    };

    const trancheA = db.get<{ authorized_vnd: number; status: string }>(
      "SELECT authorized_vnd, status FROM budgets WHERE tranche_code = 'TRANCHE_A'"
    );
    const expensesPending = count("SELECT COALESCE(SUM(submitted_vnd), 0) as cnt FROM expenses WHERE review_status = 'PENDING'");
    const expensesApprovedUnpaid = count("SELECT COALESCE(SUM(approved_vnd), 0) as cnt FROM expenses WHERE review_status = 'APPROVED'");
    const expensesPaid = count("SELECT COALESCE(SUM(paid_vnd), 0) as cnt FROM expenses WHERE review_status = 'PAID'");

    const latestEvent = db.get<{ seq: number; created_at: string }>(
      'SELECT seq, created_at FROM operational_events ORDER BY seq DESC LIMIT 1'
    );

    return c.json({
      actualMetrics,
      syntheticMetrics,
      g1Progress: {
        targetInterviews: 30,
        targetPainWtp: 10,
        actualInterviews: actualMetrics.actualIndependentInterviews,
        actualCredibleWtp: actualMetrics.credibleWtpCount,
        computedEligible:
          actualMetrics.actualIndependentInterviews >= 30 &&
          actualMetrics.topThreePainCount >= 10 &&
          actualMetrics.credibleWtpCount >= 10,
      },
      operations: {
        tasksPending: count("SELECT COUNT(*) as cnt FROM assignments WHERE status IN ('ASSIGNED', 'ACCEPTED', 'IN_PROGRESS')"),
        tasksOverdue: count("SELECT COUNT(*) as cnt FROM assignments WHERE status IN ('ASSIGNED', 'ACCEPTED', 'IN_PROGRESS') AND deadline IS NOT NULL AND deadline < date('now')"),
        evidenceAwaitingReview: count("SELECT COUNT(*) as cnt FROM evidence WHERE status IN ('SUBMITTED', 'UNDER_REVIEW')"),
        feedbackAwaitingTriage: count("SELECT COUNT(*) as cnt FROM feedback WHERE review_status = 'NEW'"),
        engineeringTasksOpen: count("SELECT COUNT(*) as cnt FROM engineering_tasks WHERE delivery_status NOT IN ('CLOSED', 'REJECTED')"),
        pendingApprovals: count("SELECT COUNT(*) as cnt FROM founder_decisions WHERE status = 'PENDING'"),
        totalWorkMinutes: count('SELECT COALESCE(SUM(duration_minutes), 0) as cnt FROM work_sessions'),
      },
      finance: {
        budgetAuthorizedVnd: trancheA?.authorized_vnd ?? 1_000_000,
        expensesPendingVnd: expensesPending,
        expensesApprovedUnpaidVnd: expensesApprovedUnpaid,
        expensesPaidVnd: expensesPaid,
        remainingAuthorizedVnd: Math.max(0, (trancheA?.authorized_vnd ?? 1_000_000) - expensesApprovedUnpaid - expensesPaid),
      },
      sync: {
        latestEventSeq: latestEvent?.seq ?? 0,
        lastSyncAt: latestEvent?.created_at ?? new Date().toISOString(),
      },
    });
  });

  // --- 2. Staff Management & RBAC ---
  app.get('/api/staff', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const rows = db.all(
      `SELECT id, username, display_name, role, status, data_classification, version, created_at, updated_at
       FROM users ORDER BY created_at ASC`
    );
    return c.json({ items: rows });
  });

  app.post('/api/staff', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const user = c.get('user');
    const parsed = CreateStaffSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu nhân sự không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const { username, displayName, role, password, dataClassification } = parsed.data;
    const existing = db.get('SELECT id FROM users WHERE username = ?', [username]);
    if (existing) return c.json({ error: 'Tên đăng nhập đã tồn tại.' }, 409);

    const { hash, salt } = hashPassword(password);
    const id = newId('usr');
    db.transaction(() => {
      db.run(
        `INSERT INTO users (id, username, display_name, role, status, password_hash, password_salt, data_classification)
         VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
        [id, username, displayName, role, hash, salt, dataClassification]
      );
      recordOperationalEvent(db, {
        entityType: 'USER',
        entityId: id,
        action: 'STAFF_CREATED',
        actorId: user.id,
        actorRole: user.role,
        summary: `Tạo tài khoản nhân sự ${username} (${role})`,
      });
      recordAudit(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'STAFF_CREATE',
        resourceType: 'USER',
        resourceId: id,
        outcome: 'SUCCESS',
      });
    });

    return c.json({ id, username, displayName, role, status: 'ACTIVE', version: 1 }, 201);
  });

  app.patch('/api/staff/:id/status', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const user = c.get('user');
    const targetId = c.req.param('id');
    const parsed = UpdateStaffStatusSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Dữ liệu cập nhật trạng thái không hợp lệ.' }, 400);

    const target = db.get<{ id: string; version: number; username: string }>(
      'SELECT id, version, username FROM users WHERE id = ?',
      [targetId]
    );
    if (!target) return c.json({ error: 'Không tìm thấy nhân sự.' }, 404);
    if (target.version !== parsed.data.version) {
      return c.json({ error: 'Xung đột phiên bản dữ liệu (optimistic lock conflict).' }, 409);
    }

    db.transaction(() => {
      db.run(
        `UPDATE users SET status = ?, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
        [parsed.data.status, targetId]
      );
      if (parsed.data.status === 'SUSPENDED' || parsed.data.status === 'REVOKED') {
        db.run(
          `UPDATE sessions SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE user_id = ? AND revoked_at IS NULL`,
          [targetId]
        );
      }
      recordAudit(db, {
        actorId: user.id,
        actorRole: user.role,
        action: `STAFF_STATUS_${parsed.data.status}`,
        resourceType: 'USER',
        resourceId: targetId,
        outcome: 'SUCCESS',
      });
    });

    return c.json({ id: targetId, status: parsed.data.status, version: target.version + 1 });
  });

  // --- 3. Lead CRM ---
  app.get('/api/leads', (c) => {
    const user = c.get('user');
    if (user.role === 'ENGINEERING_AGENT') {
      return c.json({ error: 'ENGINEERING_AGENT không được phép truy cập hồ sơ khách hàng/lead.' }, 403);
    }
    const rows =
      user.role === 'FIELD_AGENT'
        ? db.all('SELECT * FROM leads WHERE assigned_staff_id = ? ORDER BY created_at DESC', [user.id])
        : db.all('SELECT * FROM leads ORDER BY created_at DESC');
    return c.json({ items: rows });
  });

  app.post('/api/leads', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const parsed = CreateLeadSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu Lead không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;
    if (d.dataClassification === 'ACTUAL_FIELD') {
      const dec = db.get<{ status: string }>(
        "SELECT status FROM founder_decisions WHERE decision_code = 'ADMIN_REAL_FIELD_DATA'"
      );
      if (dec?.status !== 'APPROVED') {
        return c.json({ error: 'ADMIN_REAL_FIELD_DATA đang HOLD — chỉ cho phép tạo lead SYNTHETIC_ONLY.' }, 403);
      }
    }

    const dupKey = normalizeDuplicateKey(d.organizationName, d.geographicArea);
    const dupMatch = db.get<{ id: string }>('SELECT id FROM leads WHERE duplicate_key = ?', [dupKey]);
    const id = newId('lead');

    db.transaction(() => {
      db.run(
        `INSERT INTO leads (
          id, lead_code, organization_name, organization_type, business_side,
          public_source_ref, geographic_area, product_segment, wholesale_evidence,
          year_round_evidence, icp_status, qualification_rationale,
          duplicate_key, duplicate_status, data_classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          d.leadCode,
          d.organizationName,
          d.organizationType,
          d.businessSide,
          d.publicSourceRef,
          d.geographicArea,
          d.productSegment,
          d.wholesaleEvidence,
          d.yearRoundEvidence,
          d.icpStatus,
          d.qualificationRationale,
          dupKey,
          dupMatch ? 'POTENTIAL_DUPLICATE' : 'UNIQUE',
          d.dataClassification,
        ]
      );
      recordOperationalEvent(db, {
        entityType: 'LEAD',
        entityId: id,
        action: 'LEAD_CREATED',
        actorId: user.id,
        actorRole: user.role,
        summary: `Thêm lead ${d.leadCode} (${d.dataClassification})`,
      });
    });

    return c.json({ id, leadCode: d.leadCode, duplicateStatus: dupMatch ? 'POTENTIAL_DUPLICATE' : 'UNIQUE' }, 201);
  });

  // --- 4. Assignments & Field Operations ---
  app.get('/api/assignments', (c) => {
    const user = c.get('user');
    if (user.role === 'ENGINEERING_AGENT') {
      return c.json({ error: 'ENGINEERING_AGENT không có quyền xem phân công thực địa.' }, 403);
    }
    const baseSql = `SELECT a.*, l.organization_name, l.lead_code, l.geographic_area, u.display_name as staff_name
                     FROM assignments a
                     JOIN leads l ON l.id = a.lead_id
                     JOIN users u ON u.id = a.staff_id`;
    const rows =
      user.role === 'FIELD_AGENT'
        ? db.all(`${baseSql} WHERE a.staff_id = ? ORDER BY a.created_at DESC`, [user.id])
        : db.all(`${baseSql} ORDER BY a.created_at DESC`);
    return c.json({ items: rows });
  });

  app.post('/api/assignments', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const parsed = CreateAssignmentSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Dữ liệu phân công không hợp lệ.' }, 400);
    const d = parsed.data;

    const lead = db.get<{ id: string; organization_name: string; data_classification: string }>(
      'SELECT id, organization_name, data_classification FROM leads WHERE id = ?',
      [d.leadId]
    );
    const staff = db.get<{ id: string; status: string }>(
      'SELECT id, status FROM users WHERE id = ?',
      [d.staffId]
    );
    if (!lead || !staff || staff.status !== 'ACTIVE') {
      return c.json({ error: 'Lead hoặc nhân sự không tồn tại / không hoạt động.' }, 404);
    }

    const id = newId('asg');
    db.transaction(() => {
      db.run(
        `INSERT INTO assignments (
          id, lead_id, staff_id, assigned_by, objective, priority, deadline,
          script_version, checklist_json, expense_limit_vnd, status, data_classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ASSIGNED', ?)`,
        [
          id,
          d.leadId,
          d.staffId,
          user.id,
          d.objective,
          d.priority,
          d.deadline ?? null,
          d.scriptVersion,
          JSON.stringify(d.checklist),
          d.expenseLimitVnd,
          lead.data_classification,
        ]
      );
      db.run('UPDATE leads SET assigned_staff_id = ?, version = version + 1 WHERE id = ?', [
        d.staffId,
        d.leadId,
      ]);
      recordOperationalEvent(db, {
        entityType: 'ASSIGNMENT',
        entityId: id,
        action: 'ASSIGNMENT_CREATED',
        actorId: user.id,
        actorRole: user.role,
        summary: `Giao nhiệm vụ ${lead.organization_name}`,
      });
      pushNotification(db, {
        userId: d.staffId,
        dedupeKey: `asg_new_${id}`,
        eventType: 'NEW_ASSIGNMENT',
        title: 'Nhiệm vụ thực địa mới',
        body: `Bạn được giao phỏng vấn: ${lead.organization_name}`,
        entityType: 'ASSIGNMENT',
        entityId: id,
      });
    });

    return c.json({ id, status: 'ASSIGNED', version: 1 }, 201);
  });

  app.patch('/api/assignments/:id/status', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const parsed = UpdateAssignmentStatusSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Dữ liệu cập nhật nhiệm vụ không hợp lệ.' }, 400);

    const asg = db.get<{ id: string; staff_id: string; version: number; status: string }>(
      'SELECT id, staff_id, version, status FROM assignments WHERE id = ?',
      [id]
    );
    if (!asg) return c.json({ error: 'Không tìm thấy nhiệm vụ.' }, 404);

    if (user.role === 'FIELD_AGENT') {
      if (asg.staff_id !== user.id) {
        return c.json({ error: 'Nhân sự không được thao tác trên nhiệm vụ của người khác.' }, 403);
      }
      if (!['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED'].includes(parsed.data.status)) {
        return c.json({ error: 'Nhân sự thực địa không có quyền tự phê duyệt hoặc từ chối nhiệm vụ.' }, 403);
      }
    } else if (!['FOUNDER', 'FIELD_LEAD'].includes(user.role)) {
      return c.json({ error: 'Không có quyền cập nhật trạng thái nhiệm vụ.' }, 403);
    }

    if (asg.version !== parsed.data.version) {
      return c.json({ error: 'Xung đột phiên bản nhiệm vụ (409 Conflict).' }, 409);
    }

    db.transaction(() => {
      db.run(
        `UPDATE assignments
         SET status = ?, blocker_note = COALESCE(?, blocker_note),
             revision_request = COALESCE(?, revision_request),
             review_outcome = COALESCE(?, review_outcome),
             version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
        [
          parsed.data.status,
          parsed.data.blockerNote ?? null,
          parsed.data.revisionRequest ?? null,
          parsed.data.reviewOutcome ?? null,
          id,
        ]
      );
      recordOperationalEvent(db, {
        entityType: 'ASSIGNMENT',
        entityId: id,
        action: `ASSIGNMENT_${parsed.data.status}`,
        actorId: user.id,
        actorRole: user.role,
        summary: `Cập nhật nhiệm vụ ${id} -> ${parsed.data.status}`,
      });
    });

    return c.json({ id, status: parsed.data.status, version: asg.version + 1 });
  });

  // --- 5. Mobile Field Interviews ---
  app.get('/api/interviews', (c) => {
    const user = c.get('user');
    if (user.role === 'ENGINEERING_AGENT') {
      return c.json({ error: 'ENGINEERING_AGENT không được phép đọc dữ liệu phỏng vấn.' }, 403);
    }
    const baseSql = `SELECT i.*, l.organization_name, l.lead_code, u.display_name as staff_name
                     FROM interviews i
                     JOIN leads l ON l.id = i.lead_id
                     JOIN users u ON u.id = i.staff_id`;
    const rows =
      user.role === 'FIELD_AGENT'
        ? db.all(`${baseSql} WHERE i.staff_id = ? ORDER BY i.created_at DESC`, [user.id])
        : db.all(`${baseSql} ORDER BY i.created_at DESC`);
    return c.json({ items: rows });
  });

  app.post('/api/interviews', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const captureControl = getFieldCaptureControl(db);
    if (captureControl.fieldCaptureSuspended) {
      return c.json(
        {
          code: 'FIELD_CAPTURE_SUSPENDED',
          error: 'Thu thập phỏng vấn thực địa đang tạm dừng bởi Founder.',
          reason: captureControl.suspendedReason,
        },
        503
      );
    }
    const user = c.get('user');
    const parsed = CreateInterviewSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu phỏng vấn không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;

    // Idempotency check (scoped per user + method + path with payload SHA-256 verification)
    const scopedIdempotencyKey = d.idempotencyKey
      ? buildScopedIdempotencyKey(user.id, 'POST', '/api/interviews', d.idempotencyKey)
      : null;
    const requestPayloadHash = scopedIdempotencyKey ? computeIdempotencyPayloadHash(d) : null;
    if (scopedIdempotencyKey && requestPayloadHash) {
      const cached = db.get<{ response_status: number; response_body_json: string }>(
        'SELECT response_status, response_body_json FROM idempotency_keys WHERE key = ?',
        [scopedIdempotencyKey]
      );
      if (cached) {
        const decoded = decodeIdempotencyResponse(cached.response_body_json, requestPayloadHash);
        if (!decoded.match) {
          return c.json(
            {
              error: 'Khóa idempotency đã được sử dụng với dữ liệu khác.',
              code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            },
            409
          );
        }
        return c.json(decoded.body as Record<string, unknown>, cached.response_status as 200 | 201);
      }
    }

    const lead = db.get<{ id: string; assigned_staff_id: string | null; data_classification: string; organization_name: string }>(
      'SELECT id, assigned_staff_id, data_classification, organization_name FROM leads WHERE id = ?',
      [d.leadId]
    );
    if (!lead) return c.json({ error: 'Không tìm thấy cơ sở/lead.' }, 404);
    if (user.role === 'FIELD_AGENT' && lead.assigned_staff_id !== user.id) {
      return c.json({ error: 'Nhân sự chỉ được gửi phỏng vấn cho cơ sở được phân công.' }, 403);
    }

    const id = newId('int');
    const evidenceId = newId('evd');
    const responseBody = {
      id,
      evidenceId,
      leadId: d.leadId,
      reviewStatus: 'SUBMITTED',
      dataClassification: lead.data_classification,
      version: 1,
    };

    db.transaction(() => {
      db.run(
        `INSERT INTO interviews (
          id, assignment_id, lead_id, staff_id, interview_date, method, duration_minutes,
          completed, is_follow_up, respondent_role_category, quotes_last_7d,
          typical_skus_per_quote, current_quote_channel, current_software_category,
          software_spend_range, reported_quote_duration_min, observed_quote_duration_min,
          price_error_experience, quantity_spec_error, commercial_impact,
          top_three_pain, wtp_category, offer_tested, objection_category,
          non_identifying_notes, script_version, review_status, data_classification, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, ?)`,
        [
          id,
          d.assignmentId ?? null,
          d.leadId,
          user.id,
          d.interviewDate,
          d.method,
          d.durationMinutes,
          d.completed ? 1 : 0,
          d.isFollowUp ? 1 : 0,
          d.respondentRoleCategory,
          d.quotesLast7d,
          d.typicalSkusPerQuote,
          d.currentQuoteChannel,
          d.currentSoftwareCategory,
          d.softwareSpendRange,
          d.reportedQuoteDurationMin,
          d.observedQuoteDurationMin,
          d.priceErrorExperience,
          d.quantitySpecError,
          d.commercialImpact,
          d.topThreePain ? 1 : 0,
          d.wtpCategory,
          d.offerTested,
          d.objectionCategory,
          d.nonIdentifyingNotes,
          d.scriptVersion,
          lead.data_classification,
          scopedIdempotencyKey,
        ]
      );

      // Automatically create Evidence record awaiting independent review
      db.run(
        `INSERT INTO evidence (
          id, source_type, source_id, evidence_type, collection_method, collector_id,
          summary, classification, data_classification, status
        ) VALUES (?, 'INTERVIEW', ?, 'FIELD_INTERVIEW_RECORD', ?, ?, ?, 'UNVERIFIED', ?, 'SUBMITTED')`,
        [
          evidenceId,
          id,
          d.method,
          user.id,
          `Phỏng vấn ${lead.organization_name} | Top3Pain=${d.topThreePain ? 'YES' : 'NO'} | WTP=${d.wtpCategory}`,
          lead.data_classification,
        ]
      );

      if (d.assignmentId) {
        if (user.role === 'FIELD_AGENT') {
          db.run(
            `UPDATE assignments SET status = 'SUBMITTED', submitted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1 WHERE id = ? AND lead_id = ? AND staff_id = ?`,
            [d.assignmentId, d.leadId, user.id]
          );
        } else {
          db.run(
            `UPDATE assignments SET status = 'SUBMITTED', submitted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1 WHERE id = ? AND lead_id = ?`,
            [d.assignmentId, d.leadId]
          );
        }
      }

      if (scopedIdempotencyKey && requestPayloadHash) {
        db.run(
          `INSERT INTO idempotency_keys (key, user_id, endpoint, response_status, response_body_json)
           VALUES (?, ?, '/api/interviews', 201, ?)`,
          [scopedIdempotencyKey, user.id, encodeIdempotencyResponse(responseBody, requestPayloadHash)]
        );
      }

      recordOperationalEvent(db, {
        entityType: 'INTERVIEW',
        entityId: id,
        action: 'INTERVIEW_SUBMITTED',
        actorId: user.id,
        actorRole: user.role,
        summary: `Gửi phỏng vấn mới cho ${lead.organization_name}`,
      });

      pushNotification(db, {
        userId: 'usr_founder',
        dedupeKey: `int_sub_${id}`,
        eventType: 'INTERVIEW_SUBMITTED',
        title: 'Phỏng vấn thực địa mới',
        body: `${user.displayName} đã nộp phỏng vấn cho ${lead.organization_name}.`,
        entityType: 'INTERVIEW',
        entityId: id,
      });

      enqueueOutboxEvent(db, {
        eventId: `evt_${id}_v1`,
        eventType: 'FIELD_INTERVIEW_SUBMITTED',
        recordId: id,
        recordRevision: 1,
        environment: getRuntimeEnv(),
        evidenceClassification: lead.data_classification,
        payload: {
          interviewId: id,
          evidenceId,
          leadId: d.leadId,
          method: d.method,
          durationMinutes: d.durationMinutes,
          completed: d.completed,
          isFollowUp: d.isFollowUp,
          topThreePain: d.topThreePain,
          wtpCategory: d.wtpCategory,
          offerTested: d.offerTested,
          reviewStatus: 'SUBMITTED',
        },
      });
    });

    return c.json(responseBody, 201);
  });

  // --- 6. Evidence Management ---
  app.get('/api/evidence', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const rows = db.all(
      `SELECT e.*, u.display_name as collector_name
       FROM evidence e JOIN users u ON u.id = e.collector_id
       ORDER BY e.created_at DESC`
    );
    return c.json({ items: rows });
  });

  app.patch('/api/evidence/:id/review', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');
    const id = c.req.param('id');
    const parsed = ReviewEvidenceSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Dữ liệu duyệt bằng chứng không hợp lệ.' }, 400);

    const ev = db.get<{ id: string; source_type: string; source_id: string; collector_id: string; version: number }>(
      'SELECT id, source_type, source_id, collector_id, version FROM evidence WHERE id = ?',
      [id]
    );
    if (!ev) return c.json({ error: 'Không tìm thấy bằng chứng.' }, 404);
    if (ev.version !== parsed.data.version) {
      return c.json({ error: 'Xung đột phiên bản bằng chứng (409 Conflict).' }, 409);
    }

    db.transaction(() => {
      db.run(
        `UPDATE evidence
         SET status = ?, classification = ?, verification_method = ?, review_outcome = ?,
             reviewer_id = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
             version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
        [
          parsed.data.status,
          parsed.data.classification,
          parsed.data.verificationMethod,
          parsed.data.reviewOutcome,
          user.id,
          id,
        ]
      );

      if (ev.source_type === 'INTERVIEW') {
        const interviewReview = parsed.data.status === 'ACCEPTED' ? 'VERIFIED' : parsed.data.status === 'REJECTED' ? 'REJECTED' : 'UNDER_REVIEW';
        db.run(
          `UPDATE interviews SET review_status = ?, reviewed_by = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1 WHERE id = ?`,
          [interviewReview, user.id, ev.source_id]
        );
      }

      recordOperationalEvent(db, {
        entityType: 'EVIDENCE',
        entityId: id,
        action: `EVIDENCE_${parsed.data.status}`,
        actorId: user.id,
        actorRole: user.role,
        summary: `Duyệt bằng chứng ${id} -> ${parsed.data.status} (${parsed.data.classification})`,
      });
    });

    return c.json({ id, status: parsed.data.status, version: ev.version + 1 });
  });

  // --- 7. Offers & WTP Engine ---
  app.get('/api/offers', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');
    const offers = db.all('SELECT * FROM offers ORDER BY code ASC');
    const wtp =
      user.role === 'FIELD_AGENT'
        ? db.all(
            `SELECT w.*, l.organization_name, l.business_side
             FROM wtp_observations w JOIN leads l ON l.id = w.lead_id
             WHERE l.assigned_staff_id = ?
             ORDER BY w.created_at DESC`,
            [user.id]
          )
        : db.all(
            `SELECT w.*, l.organization_name, l.business_side
             FROM wtp_observations w JOIN leads l ON l.id = w.lead_id
             ORDER BY w.created_at DESC`
          );
    return c.json({ offers, observations: wtp, revenueRecognizedVnd: 0, paymentAuthorization: 'HOLD' });
  });

  app.post('/api/wtp', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');
    const raw = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (raw && raw.wtpLevel === 'W4') {
      return c.json({ error: 'W4 (thanh toán thực tế) bị khóa khi COMMERCIAL_PAYMENT_AUTHORIZATION đang HOLD.' }, 403);
    }
    const parsed = CreateWtpSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Dữ liệu WTP không hợp lệ.' }, 400);
    const d = parsed.data;
    if ((d.wtpLevel === 'W2' || d.wtpLevel === 'W3') && d.supportingEvidenceRef.trim().length < 3) {
      return c.json({ error: 'W2/W3 bắt buộc có tham chiếu bằng chứng hỗ trợ.' }, 400);
    }

    const lead = db.get<{ data_classification: string; assigned_staff_id: string | null }>(
      'SELECT data_classification, assigned_staff_id FROM leads WHERE id = ?',
      [d.leadId]
    );
    if (!lead) return c.json({ error: 'Không tìm thấy lead.' }, 404);
    if (user.role === 'FIELD_AGENT' && lead.assigned_staff_id !== user.id) {
      return c.json({ error: 'Nhân sự chỉ được ghi nhận WTP cho cơ sở được phân công.' }, 403);
    }

    const id = newId('wtp');
    db.transaction(() => {
      db.run(
        `INSERT INTO wtp_observations (
          id, interview_id, lead_id, offer_code, wtp_level, decision_maker_available,
          price_objection, feature_objection, pilot_interest, supporting_evidence_ref,
          approval_status, data_classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
        [
          id,
          d.interviewId,
          d.leadId,
          d.offerCode,
          d.wtpLevel,
          d.decisionMakerAvailable ? 1 : 0,
          d.priceObjection,
          d.featureObjection,
          d.pilotInterest ? 1 : 0,
          d.supportingEvidenceRef,
          lead.data_classification,
        ]
      );
      recordOperationalEvent(db, {
        entityType: 'WTP',
        entityId: id,
        action: 'WTP_RECORDED',
        actorId: user.id,
        actorRole: user.role,
        summary: `Ghi nhận WTP ${d.wtpLevel} cho Offer ${d.offerCode}`,
      });
    });

    return c.json({ id, approvalStatus: 'PENDING', revenueRecognizedVnd: 0 }, 201);
  });

  app.post('/api/payments', (c) => {
    return c.json(
      { error: 'Tạo bản ghi thanh toán thương mại bị chặn vì FD-06 (COMMERCIAL_PAYMENT_AUTHORIZATION) đang HOLD.' },
      403
    );
  });

  // --- 8. Time, Expenses & Budget Control ---
  app.get('/api/budgets', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const budgets = db.all('SELECT * FROM budgets ORDER BY tranche_code ASC');
    return c.json({ items: budgets });
  });

  app.get('/api/expenses', (c) => {
    const user = c.get('user');
    if (user.role === 'ENGINEERING_AGENT') {
      return c.json({ error: 'ENGINEERING_AGENT không được phép truy cập chi phí.' }, 403);
    }
    const sql = `SELECT e.*, u.display_name as staff_name FROM expenses e JOIN users u ON u.id = e.staff_id`;
    const rows =
      user.role === 'FIELD_AGENT'
        ? db.all(`${sql} WHERE e.staff_id = ? ORDER BY e.created_at DESC`, [user.id])
        : db.all(`${sql} ORDER BY e.created_at DESC`);
    return c.json({ items: rows });
  });

  app.post('/api/expenses', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');
    const parsed = CreateExpenseSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Dữ liệu chi phí không hợp lệ.' }, 400);
    const d = parsed.data;

    const scopedIdempotencyKey = d.idempotencyKey
      ? buildScopedIdempotencyKey(user.id, 'POST', '/api/expenses', d.idempotencyKey)
      : null;
    const requestPayloadHash = scopedIdempotencyKey ? computeIdempotencyPayloadHash(d) : null;
    if (scopedIdempotencyKey && requestPayloadHash) {
      const cached = db.get<{ response_status: number; response_body_json: string }>(
        'SELECT response_status, response_body_json FROM idempotency_keys WHERE key = ?',
        [scopedIdempotencyKey]
      );
      if (cached) {
        const decoded = decodeIdempotencyResponse(cached.response_body_json, requestPayloadHash);
        if (!decoded.match) {
          return c.json(
            {
              error: 'Khóa idempotency đã được sử dụng với dữ liệu khác.',
              code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            },
            409
          );
        }
        return c.json(decoded.body as Record<string, unknown>, cached.response_status as 200 | 201);
      }
    }

    const id = newId('exp');
    const body = { id, reviewStatus: 'PENDING', submittedVnd: d.submittedVnd, version: 1 };
    db.transaction(() => {
      db.run(
        `INSERT INTO expenses (id, staff_id, assignment_id, tranche_code, category, submitted_vnd, reason, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, user.id, d.assignmentId ?? null, d.trancheCode, d.category, d.submittedVnd, d.reason, scopedIdempotencyKey]
      );
      if (scopedIdempotencyKey && requestPayloadHash) {
        db.run(
          `INSERT INTO idempotency_keys (key, user_id, endpoint, response_status, response_body_json)
           VALUES (?, ?, '/api/expenses', 201, ?)`,
          [scopedIdempotencyKey, user.id, encodeIdempotencyResponse(body, requestPayloadHash)]
        );
      }
      recordOperationalEvent(db, {
        entityType: 'EXPENSE',
        entityId: id,
        action: 'EXPENSE_SUBMITTED',
        actorId: user.id,
        actorRole: user.role,
        summary: `Đề nghị chi phí ${d.submittedVnd.toLocaleString('vi-VN')} VNĐ (${d.trancheCode})`,
      });
    });

    return c.json(body, 201);
  });

  app.patch('/api/expenses/:id/review', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const user = c.get('user');
    const id = c.req.param('id');
    const parsed = ReviewExpenseSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Dữ liệu duyệt chi phí không hợp lệ.' }, 400);

    const exp = db.get<{
      id: string;
      staff_id: string;
      tranche_code: string;
      submitted_vnd: number;
      review_status: string;
      version: number;
    }>('SELECT * FROM expenses WHERE id = ?', [id]);
    if (!exp) return c.json({ error: 'Không tìm thấy khoản chi phí.' }, 404);
    if (exp.version !== parsed.data.version) {
      return c.json({ error: 'Xung đột phiên bản chi phí (409 Conflict).' }, 409);
    }

    if (parsed.data.action === 'APPROVE') {
      const budget = db.get<{ authorized_vnd: number; status: string }>(
        'SELECT authorized_vnd, status FROM budgets WHERE tranche_code = ?',
        [exp.tranche_code]
      );
      if (!budget || budget.status !== 'AUTHORIZED') {
        return c.json({ error: `Ngân sách ${exp.tranche_code} đang HOLD, không thể phê duyệt.` }, 403);
      }
      const approveAmount = parsed.data.approvedVnd ?? exp.submitted_vnd;
      const usedRow = db.get<{ used: number }>(
        `SELECT COALESCE(SUM(CASE WHEN review_status = 'PAID' THEN paid_vnd ELSE approved_vnd END), 0) as used
         FROM expenses WHERE tranche_code = ? AND review_status IN ('APPROVED', 'PAID')`,
        [exp.tranche_code]
      );
      const used = Number(usedRow?.used ?? 0);
      if (used + approveAmount > budget.authorized_vnd) {
        pushNotification(db, {
          userId: 'usr_founder',
          dedupeKey: `bud_overrun_${id}`,
          eventType: 'BUDGET_EXCEEDED_ATTEMPT',
          title: 'Cảnh báo vượt ngân sách',
          body: `Khoản chi ${approveAmount} VNĐ vượt hạn mức ${exp.tranche_code} (${budget.authorized_vnd} VNĐ).`,
          entityType: 'EXPENSE',
          entityId: id,
        });
        return c.json(
          { error: `Vượt hạn mức ngân sách ${exp.tranche_code} (đã dùng ${used} + ${approveAmount} > ${budget.authorized_vnd} VNĐ).` },
          400
        );
      }

      db.run(
        `UPDATE expenses SET review_status = 'APPROVED', approved_vnd = ?, reviewed_by = ?,
         reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1 WHERE id = ?`,
        [approveAmount, user.id, id]
      );
      return c.json({ id, reviewStatus: 'APPROVED', approvedVnd: approveAmount, version: exp.version + 1 });
    }

    if (parsed.data.action === 'REJECT') {
      db.run(
        `UPDATE expenses SET review_status = 'REJECTED', rejection_reason = ?, reviewed_by = ?,
         reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1 WHERE id = ?`,
        [parsed.data.rejectionReason ?? 'Từ chối', user.id, id]
      );
      return c.json({ id, reviewStatus: 'REJECTED', version: exp.version + 1 });
    }

    return c.json({ error: 'Hành động không hỗ trợ.' }, 400);
  });

  // --- 9. Gate Governance Engine (G0..G9) ---
  app.get('/api/gates', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const items = db.all('SELECT * FROM gate_reviews ORDER BY gate_code ASC');
    return c.json({ items });
  });

  app.patch('/api/gates/:code', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const code = c.req.param('code');
    const body = (await c.req.json().catch(() => null)) as { decision?: string; version?: number; blockers?: string } | null;
    if (!body?.decision || !body.version) return c.json({ error: 'Thiếu decision hoặc version.' }, 400);

    const gate = db.get<{ gate_code: string; version: number }>(
      'SELECT gate_code, version FROM gate_reviews WHERE gate_code = ?',
      [code]
    );
    if (!gate) return c.json({ error: 'Không tìm thấy Gate.' }, 404);
    if (gate.version !== body.version) return c.json({ error: 'Xung đột phiên bản Gate.' }, 409);

    if (code === 'G1' && body.decision === 'PASS') {
      const actualCount = db.get<{ cnt: number }>(
        "SELECT COUNT(DISTINCT lead_id) as cnt FROM interviews WHERE data_classification = 'ACTUAL_FIELD' AND review_status = 'VERIFIED' AND is_follow_up = 0"
      );
      if (Number(actualCount?.cnt ?? 0) < 30) {
        return c.json(
          { error: 'Không thể duyệt G1 PASS khi chưa đủ 30 phỏng vấn thực tế đã xác minh (dữ liệu synthetic không được tính).' },
          400
        );
      }
    }

    db.run(
      `UPDATE gate_reviews SET founder_decision = ?, remaining_blockers = COALESCE(?, remaining_blockers),
       decided_by = ?, decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1 WHERE gate_code = ?`,
      [body.decision, body.blockers ?? null, c.get('user').id, code]
    );
    return c.json({ gateCode: code, decision: body.decision, version: gate.version + 1 });
  });

  // --- 10. Founder Approval Center ---
  app.get('/api/approvals', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const items = db.all('SELECT * FROM founder_decisions ORDER BY category DESC, decision_code ASC');
    return c.json({ items });
  });

  app.patch('/api/approvals/:code', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const code = c.req.param('code');
    const body = (await c.req.json().catch(() => null)) as { status?: string; version?: number } | null;
    if (!body?.status || !body.version) return c.json({ error: 'Thiếu status hoặc version.' }, 400);
    if (!['PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED'].includes(body.status)) {
      return c.json({ error: 'Trạng thái phê duyệt không hợp lệ.' }, 400);
    }

    const dec = db.get<{ decision_code: string; version: number }>(
      'SELECT decision_code, version FROM founder_decisions WHERE decision_code = ?',
      [code]
    );
    if (!dec) return c.json({ error: 'Không tìm thấy quyết định.' }, 404);
    if (dec.version !== body.version) return c.json({ error: 'Xung đột phiên bản quyết định.' }, 409);

    const nextStatus = body.status;
    db.transaction(() => {
      db.run(
        `UPDATE founder_decisions SET status = ?, decided_by = ?, decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE decision_code = ?`,
        [nextStatus, c.get('user').id, code]
      );
      recordAudit(db, {
        actorId: c.get('user').id,
        actorRole: c.get('user').role,
        action: `APPROVAL_${code}_${nextStatus}`,
        resourceType: 'FOUNDER_DECISION',
        resourceId: code,
        outcome: 'SUCCESS',
      });
    });

    return c.json({ decisionCode: code, status: body.status, version: dec.version + 1 });
  });

  // --- 11. Product Feedback Inbox ---
  app.get('/api/feedback', (c) => {
    const user = c.get('user');
    if (user.role === 'ENGINEERING_AGENT') {
      return c.json({ error: 'ENGINEERING_AGENT chỉ được đọc sanitized engineering tasks, không đọc raw feedback.' }, 403);
    }
    const rows =
      user.role === 'FIELD_AGENT'
        ? db.all('SELECT * FROM feedback WHERE staff_id = ? ORDER BY created_at DESC', [user.id])
        : db.all('SELECT * FROM feedback ORDER BY created_at DESC');
    return c.json({ items: rows });
  });

  app.post('/api/feedback', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');
    const parsed = CreateFeedbackSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Dữ liệu phản hồi không hợp lệ.' }, 400);
    const d = parsed.data;

    const id = newId('fbk');
    db.transaction(() => {
      db.run(
        `INSERT INTO feedback (
          id, staff_id, assignment_id, interview_id, lead_id, category, observed_issue,
          frequency_estimate, severity, user_impact, existing_workaround, suggested_outcome,
          evidence_ref, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          user.id,
          d.assignmentId ?? null,
          d.interviewId ?? null,
          d.leadId ?? null,
          d.category,
          d.observedIssue,
          d.frequencyEstimate,
          d.severity,
          d.userImpact,
          d.existingWorkaround,
          d.suggestedOutcome,
          d.evidenceRef,
          d.idempotencyKey ?? null,
        ]
      );
      recordOperationalEvent(db, {
        entityType: 'FEEDBACK',
        entityId: id,
        action: 'FEEDBACK_SUBMITTED',
        actorId: user.id,
        actorRole: user.role,
        summary: `Phản hồi mới [${d.category}/${d.severity}]`,
      });
    });

    return c.json({ id, reviewStatus: 'NEW' }, 201);
  });

  // --- 12. Engineering Task Factory & Orca Bridge ---
  app.get('/api/engineering/tasks', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR', 'ENGINEERING_AGENT']);
    if (denied) return denied;
    const items = db.all(
      `SELECT id, task_code, lane, sanitized_problem, scope_reference, severity, priority,
              expected_behavior, acceptance_criteria, affected_module, allowed_files_json,
              required_tests_json, rollback_requirement, approval_status, delivery_status,
              orca_job_id, orca_adapter_mode, execution_summary, branch_commit_ref,
              correlation_id, version, created_at, updated_at
       FROM engineering_tasks ORDER BY created_at DESC`
    );
    return c.json({ items, orcaCapabilities: probeOrcaCapabilities() });
  });

  app.post('/api/engineering/tasks', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const parsed = CreateEngineeringTaskSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Dữ liệu engineering task không hợp lệ.' }, 400);
    const d = parsed.data;

    // Sanitize untrusted text & strip prompt injection / PII
    const probSan = sanitizeForEngineeringTask(d.sanitizedProblem);
    const expSan = sanitizeForEngineeringTask(d.expectedBehavior);
    const accSan = sanitizeForEngineeringTask(d.acceptanceCriteria);

    const id = newId('eng');
    const taskCode = `ENG-${Math.floor(1000 + Math.random() * 9000)}`;
    const correlationId = newId('cor');

    db.transaction(() => {
      db.run(
        `INSERT INTO engineering_tasks (
          id, task_code, feedback_id, lane, sanitized_problem, evidence_ids_json,
          scope_reference, severity, priority, expected_behavior, acceptance_criteria,
          reproduction_steps, affected_module, allowed_files_json, security_implications,
          required_tests_json, rollback_requirement, approval_status, delivery_status, correlation_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'PROPOSED', ?)`,
        [
          id,
          taskCode,
          d.feedbackId ?? null,
          d.lane,
          probSan.sanitized,
          JSON.stringify(d.evidenceIds),
          d.scopeReference,
          d.severity,
          d.priority,
          expSan.sanitized,
          accSan.sanitized,
          redactPii(d.reproductionSteps),
          d.affectedModule,
          JSON.stringify(d.allowedFiles),
          d.securityImplications,
          JSON.stringify(d.requiredTests),
          d.rollbackRequirement,
          correlationId,
        ]
      );
      if (d.feedbackId) {
        db.run("UPDATE feedback SET review_status = 'CONVERTED_TO_TASK', version = version + 1 WHERE id = ?", [
          d.feedbackId,
        ]);
      }
      recordOperationalEvent(db, {
        entityType: 'ENGINEERING_TASK',
        entityId: id,
        action: 'TASK_CREATED',
        actorId: user.id,
        actorRole: user.role,
        summary: `Tạo engineering task ${taskCode} (${d.lane})`,
      });
    });

    return c.json(
      {
        id,
        taskCode,
        correlationId,
        sanitizedProblem: probSan.sanitized,
        hadPiiRedacted: probSan.hadPii,
        hadInjectionStripped: probSan.hadInjectionAttempt,
        approvalStatus: 'PENDING',
        deliveryStatus: 'PROPOSED',
      },
      201
    );
  });

  app.post('/api/engineering/tasks/:id/approve', (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const id = c.req.param('id');
    const task = db.get<{ id: string; task_code: string }>('SELECT id, task_code FROM engineering_tasks WHERE id = ?', [id]);
    if (!task) return c.json({ error: 'Không tìm thấy engineering task.' }, 404);

    db.run(
      `UPDATE engineering_tasks SET approval_status = 'APPROVED', delivery_status = 'APPROVED',
       approved_by = ?, approved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1 WHERE id = ?`,
      [c.get('user').id, id]
    );
    return c.json({ id, approvalStatus: 'APPROVED', deliveryStatus: 'APPROVED' });
  });

  app.post('/api/engineering/tasks/:id/dispatch', (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const id = c.req.param('id');

    const killSwitch = db.get<{ value: string }>("SELECT value FROM system_settings WHERE key = 'orca_dispatch_paused'");
    if (killSwitch?.value === 'true') {
      return c.json({ error: 'Orca dispatch đang bị tạm dừng bởi Kill Switch của Founder.' }, 403);
    }

    const task = db.get<{
      id: string;
      task_code: string;
      lane: string;
      sanitized_problem: string;
      expected_behavior: string;
      acceptance_criteria: string;
      affected_module: string;
      allowed_files_json: string;
      required_tests_json: string;
      rollback_requirement: string;
      approval_status: string;
      correlation_id: string;
      version: number;
    }>('SELECT * FROM engineering_tasks WHERE id = ?', [id]);
    if (!task) return c.json({ error: 'Không tìm thấy task.' }, 404);

    if (task.lane === 'LANE_B_PRODUCT_BUSINESS_SECURITY' && task.approval_status !== 'APPROVED') {
      return c.json({ error: 'Lane B bắt buộc phải có phê duyệt Founder trước khi dispatch.' }, 403);
    }

    if (task.approval_status !== 'APPROVED') {
      return c.json({ error: 'Task chưa được Founder phê duyệt.' }, 403);
    }

    const bridgeDec = db.get<{ status: string }>(
      "SELECT status FROM founder_decisions WHERE decision_code = 'ORCA_BRIDGE_ACTIVATION'"
    );
    if (bridgeDec?.status === 'REVOKED') {
      return c.json({ error: 'Quyền ORCA_BRIDGE_ACTIVATION đã bị thu hồi (REVOKED).' }, 403);
    }

    const bundle: SanitizedTaskBundle = {
      schemaVersion: '1.0',
      taskId: task.id,
      taskCode: task.task_code,
      correlationId: task.correlation_id,
      lane: task.lane,
      sanitizedProblem: task.sanitized_problem,
      expectedBehavior: task.expected_behavior,
      acceptanceCriteria: task.acceptance_criteria,
      affectedModule: task.affected_module,
      allowedFiles: JSON.parse(task.allowed_files_json) as string[],
      requiredTests: JSON.parse(task.required_tests_json) as string[],
      rollbackRequirement: task.rollback_requirement,
      timestamp: new Date().toISOString(),
      version: task.version,
    };

    const result = dispatchToLocalMockAdapter(bundle, handoffDir, orcaCallbackSecret);

    db.transaction(() => {
      db.run(
        `UPDATE engineering_tasks
         SET delivery_status = 'QUEUED', orca_job_id = ?, orca_adapter_mode = ?,
             version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
        [result.jobId, result.adapterMode, task.id]
      );
      recordOperationalEvent(db, {
        entityType: 'ENGINEERING_TASK',
        entityId: task.id,
        action: 'ORCA_DISPATCHED_MOCK',
        actorId: c.get('user').id,
        actorRole: c.get('user').role,
        summary: `Đã đẩy ${task.task_code} tới ${result.adapterMode} (job ${result.jobId})`,
      });
    });

    return c.json(result);
  });

  // --- 13. Activity Feed, Sync Cursor, Notifications, Audit & Settings ---
  app.get('/api/events', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const afterSeq = Number(c.req.query('afterSeq') ?? '0');
    const items = db.all(
      'SELECT * FROM operational_events WHERE seq > ? ORDER BY seq ASC LIMIT 100',
      [Number.isFinite(afterSeq) ? afterSeq : 0]
    );
    const latestSeq = items.length > 0 ? Number((items[items.length - 1] as { seq: number }).seq) : afterSeq;
    return c.json({ items, latestSeq, serverTime: new Date().toISOString() });
  });

  app.get('/api/notifications', (c) => {
    const user = c.get('user');
    const items = db.all(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [user.id]
    );
    return c.json({ items });
  });

  app.patch('/api/notifications/:id/read', (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    db.run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [id, user.id]);
    return c.json({ ok: true });
  });

  app.get('/api/audit', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'AUDITOR']);
    if (denied) return denied;
    const items = db.all('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200');
    return c.json({ items });
  });

  app.get('/api/settings', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'AUDITOR']);
    if (denied) return denied;
    const items = db.all('SELECT * FROM system_settings ORDER BY key ASC');
    return c.json({ items, orcaCapabilities: probeOrcaCapabilities() });
  });

  app.patch('/api/settings/:key', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const user = c.get('user');
    const key = c.req.param('key');
    if (!ALLOWED_SYSTEM_SETTING_KEYS.has(key)) {
      return c.json({ error: 'Khóa cài đặt không hợp lệ.', code: 'INVALID_SETTING_KEY' }, 400);
    }
    const body = (await c.req.json().catch(() => null)) as { value?: string } | null;
    if (typeof body?.value !== 'string') return c.json({ error: 'Thiếu value.' }, 400);
    const previous = db.get<{ value: string }>('SELECT value FROM system_settings WHERE key = ?', [key]);
    db.run(
      `INSERT INTO system_settings (key, value, updated_by) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      [key, body.value, user.id]
    );
    recordAudit(db, {
      actorId: user.id,
      actorRole: user.role,
      action: 'SETTING_UPDATED',
      resourceType: 'SYSTEM_SETTING',
      resourceId: key,
      outcome: 'SUCCESS',
      metadata: {
        previousValue: previous?.value ?? null,
        newValue: body.value,
      },
    });
    return c.json({ key, value: body.value });
  });

  // SC02-B Marketing Full-Stack OS routes
  registerMarketingRoutes(app as unknown as Hono<{ Variables: Record<string, unknown> }>, {
    db,
    getAuthUser: (c) => {
      const u = c.get('user') as { id: string; username: string; role: string; displayName: string } | undefined;
      if (!u) return null;
      return { id: u.id, email: u.username, role: u.role, display_name: u.displayName };
    },
  });

  // SC02-C Sales & Customer Success OS (RevOps) routes
  registerRevOpsRoutes(app, db);

  // SC03 Seller Product OS (LANE 1: Local Synthetic MVP) routes
  registerSellerRoutes(app as unknown as Hono<{ Variables: Record<string, unknown> }>, db);

  // Offer C — Buyer Internal Quote Comparison Tool (SYNTHETIC_ONLY)
  registerBuyerCompareRoutes(app as unknown as Hono<{ Variables: Record<string, unknown> }>, db);

  // SC06 — Orca Outbox, Agent Evidence API, and Field Pilot Kill Switch
  const resolvedCfAccess = opts.cfAccess ?? (
    process.env.CF_ACCESS_TEAM_DOMAIN || process.env.CF_ACCESS_AUD
      ? {
          teamDomain: process.env.CF_ACCESS_TEAM_DOMAIN,
          audience: process.env.CF_ACCESS_AUD,
        }
      : undefined
  );
  registerOrcaOutboxRoutes(app as unknown as Hono<{ Variables: Record<string, unknown> }>, {
    db,
    orcaServiceToken: opts.orcaServiceToken,
    orcaCallbackSecret,
    orcaCallbackSecretPrevious,
    cfAccess: resolvedCfAccess,
  });

  return app;
}

function extractBearer(c: Context): string | undefined {
  const auth = c.req.header('authorization');
  if (!auth?.startsWith('Bearer ')) return undefined;
  return auth.slice(7).trim();
}
