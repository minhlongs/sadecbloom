import { Hono } from 'hono';
import { z } from 'zod';
import { D1AsyncAdapter, type AsyncBatchStatement, type D1DatabaseLike } from './db-adapter.js';
import {
  verifyCfAccessJwt,
  resolveAccessIdentityAsync,
  type CfAccessConfig,
  type CfAccessJwk,
  type CfAccessVerifyHook,
  type MappedAccessUser,
} from './cf-access.js';

export interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv {
  DB: D1DatabaseLike;
  ASSETS?: AssetsFetcher;
  GIT_SHA?: string;
  SADECBLOOM_ENV?: string;
  FIELD_DISCOVERY_MODE?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  CF_ACCESS_ALLOWED_MACHINE_CLIENT_IDS?: string;
  ORCA_SERVICE_TOKEN?: string;
  ORCA_CALLBACK_SECRET?: string;
  // Optional test-only hooks (never set in production wrangler.toml)
  CF_ACCESS_JWKS_JSON?: string;
  __testVerifyJwt?: CfAccessVerifyHook;
  __testNowSec?: () => number;
}

type WorkerVariables = {
  authUser: MappedAccessUser;
};

const patchGateSchema = z.object({
  founderDecision: z.enum(['HOLD', 'PASS', 'FAIL', 'PIVOT', 'KILL']),
  remainingBlockers: z.string().trim().max(1000).optional(),
});

const patchDecisionSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED']),
  authorizationSource: z.string().trim().max(240).optional(),
  scopeSummary: z.string().trim().max(1000).optional(),
});

function containsProhibitedPii(text: string): string | null {
  if (!text) return null;
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text)) {
    return 'email';
  }
  const compactDigits = text.replace(/(?<=\d)[\s.()/-]+(?=\d)/g, '');
  if (/(?<!\d)(?:\+84|84|0)(?:3|5|7|8|9)\d{8}(?!\d)/.test(compactDigits)) {
    return 'phone_number';
  }
  if (/(?<!\d)\d{12}(?!\d)/.test(compactDigits)) {
    return 'national_id_cccd';
  }
  if (/(?<!\d)\d{10,16}(?!\d)/.test(compactDigits)) {
    return 'bank_account_or_id_number';
  }
  return null;
}

function findProhibitedPiiInFields(values: Array<string | undefined>): string | null {
  for (const value of values) {
    if (!value) continue;
    const match = containsProhibitedPii(value);
    if (match) return match;
  }
  return null;
}

const BLOCKED_COMMERCIAL_API_PREFIXES = [
  '/api/seller',
  '/api/buyer',
  '/api/public',
  '/api/marketing',
  '/api/revops',
  '/api/payments',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/register',
] as const;

export function isBlockedCommercialApiPath(pathname: string): boolean {
  return BLOCKED_COMMERCIAL_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function buildCfAccessConfig(env: WorkerEnv): CfAccessConfig {
  let jwks: readonly CfAccessJwk[] | undefined;
  if (env.CF_ACCESS_JWKS_JSON) {
    try {
      const parsed = JSON.parse(env.CF_ACCESS_JWKS_JSON) as unknown;
      if (Array.isArray(parsed)) {
        jwks = parsed as CfAccessJwk[];
      }
    } catch {
      jwks = undefined;
    }
  }

  const allowedMachineClientIds = (env.CF_ACCESS_ALLOWED_MACHINE_CLIENT_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
    audience: env.CF_ACCESS_AUD,
    jwks,
    allowedMachineClientIds,
    verifyJwt: env.__testVerifyJwt,
    nowSec: env.__testNowSec,
  };
}

function makeId(prefix: string): string {
  return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return hex;
}

const createLeadSchema = z.object({
  organizationName: z.string().trim().min(2).max(200),
  organizationType: z.string().trim().min(2).max(100).default('NURSERY'),
  businessSide: z.enum(['SELLER', 'BUYER', 'BOTH']).default('SELLER'),
  publicSourceRef: z.string().trim().min(2).max(300).default('FIELD_DISCOVERY'),
  geographicArea: z.string().trim().min(2).max(120).default('Sa Dec'),
  productSegment: z.string().trim().min(2).max(120).default('ORNAMENTAL_PLANTS'),
  assignedStaffId: z.string().trim().min(1).optional(),
});

const patchAssignmentStatusSchema = z.object({
  status: z.enum([
    'DRAFT',
    'ASSIGNED',
    'ACCEPTED',
    'IN_PROGRESS',
    'SUBMITTED',
    'NEEDS_REVISION',
    'APPROVED',
    'REJECTED',
    'CANCELLED',
  ]),
  blockerNote: z.string().max(500).optional(),
});

const createInterviewSchema = z.object({
  leadId: z.string().trim().min(1),
  assignmentId: z.string().trim().min(1).optional(),
  interviewDate: z.string().trim().min(8).max(32),
  method: z.enum(['IN_PERSON', 'PHONE', 'ZALO_TEXT', 'VIDEO']),
  durationMinutes: z.number().int().min(0).max(600),
  completed: z.boolean().default(true),
  isFollowUp: z.boolean().default(false),
  respondentRoleCategory: z.string().trim().min(1).max(100),
  quotesLast7d: z.string().max(64).default('UNKNOWN'),
  typicalSkusPerQuote: z.string().max(64).default('UNKNOWN'),
  currentQuoteChannel: z.string().max(64).default('UNKNOWN'),
  currentSoftwareCategory: z.string().max(64).default('UNKNOWN'),
  softwareSpendRange: z.string().max(64).default('UNKNOWN'),
  reportedQuoteDurationMin: z.string().max(64).default('UNKNOWN'),
  observedQuoteDurationMin: z.string().max(64).default('NOT_OBSERVED'),
  priceErrorExperience: z.string().max(64).default('UNKNOWN'),
  quantitySpecError: z.string().max(64).default('UNKNOWN'),
  commercialImpact: z.string().max(64).default('UNKNOWN'),
  topThreePain: z.boolean().default(false),
  wtpCategory: z.enum(['W0', 'W1', 'W2', 'W3']).default('W0'),
  offerTested: z.enum(['NONE', 'A1', 'B', 'C']).default('NONE'),
  objectionCategory: z.string().max(100).default('NONE'),
  nonIdentifyingNotes: z.string().max(2000).default(''),
  scriptVersion: z.string().max(32).default('v1.0'),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

const reviewEvidenceSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'SUPERSEDED']),
  classification: z
    .enum([
      'VERIFIED',
      'PARTIALLY_VERIFIED',
      'ESTIMATE',
      'ASSUMPTION',
      'FORECAST',
      'UNVERIFIED',
      'CONTRADICTED',
    ])
    .optional(),
  reviewOutcome: z.string().trim().max(500).default(''),
});

const killSwitchSchema = z.object({
  fieldCaptureSuspended: z.boolean(),
  suspendedReason: z.string().trim().max(500).default(''),
});

const agentAckStatusSchema = z.enum(['COMPLETED', 'ACKED', 'DEAD_LETTER']).default('COMPLETED');

const agentAckSchema = z.union([
  z.object({
    consumerId: z.string().trim().min(1).max(120),
    eventId: z.string().trim().min(1).max(120),
    eventSequence: z.number().int().min(0).optional(),
    status: agentAckStatusSchema,
  }),
  z.object({
    consumerId: z.string().trim().min(1).max(120),
    lastAckedSequence: z.number().int().min(0),
    lastEventId: z.string().trim().min(1).max(120).optional(),
    status: agentAckStatusSchema,
  }),
]);

const agentHeartbeatSchema = z.object({
  consumerId: z.string().trim().min(1).max(120),
});

export function createFieldPilotWorkerApp(env: WorkerEnv): Hono<{ Variables: WorkerVariables }> {
  const app = new Hono<{ Variables: WorkerVariables }>();
  const db = new D1AsyncAdapter(env.DB);
  const runtimeEnv = env.SADECBLOOM_ENV ?? 'private_pilot';
  const gitSha = env.GIT_SHA ?? 'dev-worker';
  const accessConfig = buildCfAccessConfig(env);

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('Cache-Control', 'no-store');
  });

  // Public health & version endpoints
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

  // Fail-closed commercial/seller/public/marketing/revops/payment/login routes
  app.use('/api/*', async (c, next) => {
    if (isBlockedCommercialApiPath(c.req.path)) {
      return c.json(
        {
          code: 'HOLD',
          error: 'Route is locked (HOLD) in Cloudflare Private Field Pilot.',
        },
        403
      );
    }
    return next();
  });

  // Cloudflare Access JWT authentication for all remaining /api/* routes
  app.use('/api/*', async (c, next) => {
    const cfJwt = c.req.header('cf-access-jwt-assertion');
    const verified = await verifyCfAccessJwt(cfJwt, accessConfig);
    if (!verified.ok) {
      return c.json({ code: verified.code, error: verified.error }, verified.status);
    }

    const resolved = await resolveAccessIdentityAsync(db, verified.identity);
    if (!resolved.ok) {
      return c.json({ code: resolved.code, error: resolved.error }, resolved.status);
    }

    c.set('authUser', resolved.user);

    // CSRF protection for state-changing HUMAN_IDENTITY requests
    const method = c.req.method.toUpperCase();
    if (
      resolved.user.identityKind === 'HUMAN_IDENTITY' &&
      !['GET', 'HEAD', 'OPTIONS'].includes(method)
    ) {
      const expectedOrigin = new URL(c.req.url).origin;
      const origin = c.req.header('origin');
      const referer = c.req.header('referer');
      if (origin && origin !== expectedOrigin) {
        return c.json({ code: 'CSRF_ORIGIN_MISMATCH', error: 'Cross-origin mutation rejected.' }, 403);
      }
      if (!origin && referer) {
        try {
          if (new URL(referer).origin !== expectedOrigin) {
            return c.json({ code: 'CSRF_ORIGIN_MISMATCH', error: 'Cross-origin referer rejected.' }, 403);
          }
        } catch {
          return c.json({ code: 'CSRF_ORIGIN_MISMATCH', error: 'Invalid referer header.' }, 403);
        }
      }
      const mediaType = (c.req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      const hasCustomHeader = Boolean(c.req.header('x-csrf-token') || c.req.header('x-requested-with'));
      if (mediaType !== 'application/json' && !hasCustomHeader) {
        return c.json(
          { code: 'CSRF_HEADER_REQUIRED', error: 'Exact application/json content-type or custom CSRF header required.' },
          403
        );
      }
    }

    return next();
  });

  // Auth identity inspection
  app.get('/api/auth/me', (c) => {
    const user = c.get('authUser');
    return c.json({
      identityKind: user.identityKind,
      user,
    });
  });

  // Field capture kill-switch status (read)
  app.get('/api/field/capture-status', async (c) => {
    try {
      const row = await db.first<{
        field_capture_suspended: number;
        suspended_reason: string;
        updated_by: string | null;
        updated_at: string | null;
      }>(
        `SELECT field_capture_suspended, suspended_reason, updated_by, updated_at
         FROM field_pilot_controls
         WHERE control_key = 'default'
         LIMIT 1`
      );
      if (!row) {
        return c.json({
          fieldCaptureSuspended: true,
          suspendedReason: 'Kill-switch control row missing (fail-closed).',
          updatedBy: null,
          updatedAt: null,
        });
      }
      return c.json({
        fieldCaptureSuspended: row.field_capture_suspended !== 0,
        suspendedReason: row.suspended_reason,
        updatedBy: row.updated_by,
        updatedAt: row.updated_at,
      });
    } catch {
      return c.json({
        fieldCaptureSuspended: true,
        suspendedReason: 'Kill-switch status check failed (fail-closed).',
        updatedBy: null,
        updatedAt: null,
      });
    }
  });

  // Kill-switch toggle (FOUNDER human only)
  app.put('/api/admin/field-pilot/kill-switch', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder human identity required.' }, 403);
    }
    const raw = await c.req.json().catch(() => null);
    const parsed = killSwitchSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid kill-switch payload.' }, 400);
    }
    const nowIso = new Date().toISOString();
    await db.run(
      `INSERT INTO field_pilot_controls (control_key, field_capture_suspended, suspended_reason, updated_by, updated_at)
       VALUES ('default', ?, ?, ?, ?)
       ON CONFLICT(control_key) DO UPDATE SET
         field_capture_suspended = excluded.field_capture_suspended,
         suspended_reason = excluded.suspended_reason,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
      [parsed.data.fieldCaptureSuspended ? 1 : 0, parsed.data.suspendedReason, user.id, nowIso]
    );
    return c.json({
      fieldCaptureSuspended: parsed.data.fieldCaptureSuspended,
      suspendedReason: parsed.data.suspendedReason,
      updatedBy: user.id,
      updatedAt: nowIso,
    });
  });

  // Leads (row-isolated for FIELD_AGENT)
  app.get('/api/leads', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json({ code: 'FORBIDDEN', error: 'Insufficient permissions to access leads.' }, 403);
    }
    const rows =
      user.role === 'FIELD_AGENT'
        ? await db.all(
            `SELECT id, lead_code, organization_name, organization_type, business_side,
                    geographic_area, product_segment, icp_status, assigned_staff_id, stage,
                    data_classification, created_at, updated_at
             FROM leads
             WHERE assigned_staff_id = ?
             ORDER BY created_at DESC`,
            [user.id]
          )
        : await db.all(
            `SELECT id, lead_code, organization_name, organization_type, business_side,
                    geographic_area, product_segment, icp_status, assigned_staff_id, stage,
                    data_classification, created_at, updated_at
             FROM leads
             ORDER BY created_at DESC`
          );
    return c.json({ items: rows, leads: rows });
  });

  app.post('/api/leads', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json({ code: 'FORBIDDEN', error: 'Insufficient permissions to create lead.' }, 403);
    }
    const raw = await c.req.json().catch(() => null);
    const parsed = createLeadSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid lead payload.' }, 400);
    }
    const id = makeId('lead');
    const leadCode = `LD-${id.slice(-6).toUpperCase()}`;
    const assignedStaffId =
      user.role === 'FIELD_AGENT' ? user.id : (parsed.data.assignedStaffId ?? user.id);
    const dupKey = `${parsed.data.organizationName.toLowerCase()}::${parsed.data.geographicArea.toLowerCase()}`;
    const classification =
      env.FIELD_DISCOVERY_MODE === 'ACTUAL_FIELD_L1' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY';
    if (classification === 'ACTUAL_FIELD') {
      const piiMatch = findProhibitedPiiInFields([
        parsed.data.organizationName,
        parsed.data.organizationType,
        parsed.data.publicSourceRef,
        parsed.data.geographicArea,
        parsed.data.productSegment,
      ]);
      if (piiMatch) {
        return c.json(
          {
            code: 'PII_DETECTED',
            error: `Prohibited PII (${piiMatch}) is not permitted in ACTUAL_FIELD discovery records.`,
          },
          400
        );
      }
    }

    const assignmentId = makeId('asg');
    const dueDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();

    await db.batch([
      {
        sql: `INSERT INTO leads (
          id, lead_code, organization_name, organization_type, business_side,
          public_source_ref, geographic_area, product_segment, assigned_staff_id,
          duplicate_key, data_classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          leadCode,
          parsed.data.organizationName,
          parsed.data.organizationType,
          parsed.data.businessSide,
          parsed.data.publicSourceRef,
          parsed.data.geographicArea,
          parsed.data.productSegment,
          assignedStaffId,
          dupKey,
          classification,
        ],
      },
      {
        sql: `INSERT INTO assignments (
          id, lead_id, staff_id, assigned_by, objective, priority, deadline, status, data_classification, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'HIGH', ?, 'ASSIGNED', ?, ?, ?)`,
        params: [
          assignmentId,
          id,
          assignedStaffId,
          user.id,
          `Phỏng vấn thực địa G1 - ${leadCode}`,
          dueDate,
          classification,
          nowIso,
          nowIso,
        ],
      },
    ]);
    return c.json({ id, leadCode, assignedStaffId, assignmentId }, 201);
  });

  // Assignments (row-isolated for FIELD_AGENT)
  app.get('/api/assignments', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json({ code: 'FORBIDDEN', error: 'Insufficient permissions to access assignments.' }, 403);
    }
    const rows =
      user.role === 'FIELD_AGENT'
        ? await db.all(
            `SELECT a.id, a.lead_id, a.staff_id, a.assigned_by, a.objective, a.priority, a.deadline, a.status,
                    a.blocker_note, a.created_at, a.updated_at,
                    l.organization_name, l.geographic_area, u.display_name AS staff_name
             FROM assignments a
             LEFT JOIN leads l ON l.id = a.lead_id
             LEFT JOIN users u ON u.id = a.staff_id
             WHERE a.staff_id = ?
             ORDER BY a.created_at DESC`,
            [user.id]
          )
        : await db.all(
            `SELECT a.id, a.lead_id, a.staff_id, a.assigned_by, a.objective, a.priority, a.deadline, a.status,
                    a.blocker_note, a.created_at, a.updated_at,
                    l.organization_name, l.geographic_area, u.display_name AS staff_name
             FROM assignments a
             LEFT JOIN leads l ON l.id = a.lead_id
             LEFT JOIN users u ON u.id = a.staff_id
             ORDER BY a.created_at DESC`
          );
    return c.json({ items: rows, assignments: rows });
  });

  app.patch('/api/assignments/:id/status', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json({ code: 'FORBIDDEN', error: 'Insufficient permissions to update assignment.' }, 403);
    }
    const assignmentId = c.req.param('id');
    const existing = await db.first<{ id: string; staff_id: string }>(
      `SELECT id, staff_id FROM assignments WHERE id = ? LIMIT 1`,
      [assignmentId]
    );
    if (!existing) {
      return c.json({ code: 'NOT_FOUND', error: 'Assignment not found.' }, 404);
    }
    if (user.role === 'FIELD_AGENT' && existing.staff_id !== user.id) {
      return c.json({ code: 'FORBIDDEN', error: 'Cannot update another collector assignment.' }, 403);
    }
    const raw = await c.req.json().catch(() => null);
    const parsed = patchAssignmentStatusSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid assignment status payload.' }, 400);
    }
    if (
      user.role === 'FIELD_AGENT' &&
      !['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED'].includes(parsed.data.status)
    ) {
      return c.json(
        { code: 'FORBIDDEN', error: 'Field agents cannot approve, reject, or cancel assignments.' },
        403
      );
    }
    const nowIso = new Date().toISOString();
    await db.run(
      `UPDATE assignments
       SET status = ?, blocker_note = COALESCE(?, blocker_note), updated_at = ?
       WHERE id = ?`,
      [parsed.data.status, parsed.data.blockerNote ?? null, nowIso, assignmentId]
    );
    return c.json({ id: assignmentId, status: parsed.data.status, updatedAt: nowIso });
  });

  // Interviews (row-isolated for FIELD_AGENT; atomic D1 batch + scoped idempotency + kill-switch)
  app.get('/api/interviews', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json({ code: 'FORBIDDEN', error: 'Insufficient permissions to read interviews.' }, 403);
    }
    const rows =
      user.role === 'FIELD_AGENT'
        ? await db.all(
            `SELECT i.id, i.assignment_id, i.lead_id, i.staff_id, i.interview_date, i.method, i.duration_minutes,
                    i.completed, i.respondent_role_category, i.top_three_pain, i.wtp_category, i.offer_tested,
                    i.review_status, i.data_classification, i.created_at,
                    l.organization_name, l.geographic_area, u.display_name AS staff_name
             FROM interviews i
             LEFT JOIN leads l ON l.id = i.lead_id
             LEFT JOIN users u ON u.id = i.staff_id
             WHERE i.staff_id = ?
             ORDER BY i.created_at DESC`,
            [user.id]
          )
        : await db.all(
            `SELECT i.id, i.assignment_id, i.lead_id, i.staff_id, i.interview_date, i.method, i.duration_minutes,
                    i.completed, i.respondent_role_category, i.top_three_pain, i.wtp_category, i.offer_tested,
                    i.review_status, i.data_classification, i.created_at,
                    l.organization_name, l.geographic_area, u.display_name AS staff_name
             FROM interviews i
             LEFT JOIN leads l ON l.id = i.lead_id
             LEFT JOIN users u ON u.id = i.staff_id
             ORDER BY i.created_at DESC`
          );
    return c.json({ items: rows, interviews: rows });
  });

  app.post('/api/interviews', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json(
        { code: 'FORBIDDEN', error: 'Only authorized human field collectors or Founder can submit interviews.' },
        403
      );
    }

    // Fail-closed kill-switch check
    const control = await db.first<{ field_capture_suspended: number; suspended_reason: string }>(
      `SELECT field_capture_suspended, suspended_reason
       FROM field_pilot_controls
       WHERE control_key = 'default'
       LIMIT 1`
    );
    if (!control || control.field_capture_suspended !== 0) {
      return c.json(
        {
          code: 'FIELD_CAPTURE_SUSPENDED',
          error: control?.suspended_reason || 'Field capture is currently suspended.',
        },
        503
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = createInterviewSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid interview payload.' }, 400);
    }
    const input = parsed.data;

    // Verify lead exists and enforce row-level isolation for FIELD_AGENT
    const lead = await db.first<{ id: string; assigned_staff_id: string | null }>(
      `SELECT id, assigned_staff_id FROM leads WHERE id = ? LIMIT 1`,
      [input.leadId]
    );
    if (!lead) {
      return c.json({ code: 'NOT_FOUND', error: 'Lead not found.' }, 404);
    }
    if (user.role === 'FIELD_AGENT' && lead.assigned_staff_id !== user.id) {
      return c.json({ code: 'FORBIDDEN', error: 'Lead is not assigned to this collector.' }, 403);
    }

    // Scoped idempotency key + request_sha256 conflict detection
    const rawIdemKey = (c.req.header('idempotency-key') ?? input.idempotencyKey ?? '').trim();
    const scopedIdemKey = rawIdemKey ? `${user.id}:POST:/api/interviews:${rawIdemKey}` : null;
    const requestSha256 = await sha256Hex(JSON.stringify(input));

    if (scopedIdemKey) {
      const existingIdem = await db.first<{
        response_status: number;
        response_body_json: string;
        request_sha256: string | null;
      }>(
        `SELECT response_status, response_body_json, request_sha256
         FROM idempotency_keys
         WHERE key = ?
         LIMIT 1`,
        [scopedIdemKey]
      );
      if (existingIdem) {
        if (existingIdem.request_sha256 && existingIdem.request_sha256 !== requestSha256) {
          return c.json(
            {
              code: 'IDEMPOTENCY_CONFLICT',
              error: 'Idempotency key was already used with a different request payload.',
            },
            409
          );
        }
        c.header('X-Idempotency-Replayed', 'true');
        const body = JSON.parse(existingIdem.response_body_json) as Record<string, unknown>;
        return c.json({ ...body, idempotencyReplayed: true }, existingIdem.response_status as 201);
      }
    }

    const interviewId = makeId('int');
    const evidenceId = makeId('evd');
    const outboxId = makeId('obx');
    const eventId = `evt_interview_${interviewId}`;
    const nowIso = new Date().toISOString();

    const outboxPayload = {
      interviewId,
      evidenceId,
      leadId: input.leadId,
      staffId: user.id,
      interviewDate: input.interviewDate,
      method: input.method,
      durationMinutes: input.durationMinutes,
      completed: input.completed,
      topThreePain: input.topThreePain,
      wtpCategory: input.wtpCategory,
      offerTested: input.offerTested,
    };
    const outboxPayloadJson = JSON.stringify(outboxPayload);
    const outboxPayloadSha256 = await sha256Hex(outboxPayloadJson);

    const responseBody = {
      interviewId,
      evidenceId,
      eventId,
      idempotencyReplayed: false,
    };

    const recordClassification =
      env.FIELD_DISCOVERY_MODE === 'ACTUAL_FIELD_L1' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY';
    if (recordClassification === 'ACTUAL_FIELD') {
      const piiMatch = findProhibitedPiiInFields([
        input.respondentRoleCategory,
        input.currentQuoteChannel,
        input.currentSoftwareCategory,
        input.softwareSpendRange,
        input.commercialImpact,
        input.offerTested,
        input.objectionCategory,
        input.nonIdentifyingNotes,
      ]);
      if (piiMatch) {
        return c.json(
          {
            code: 'PII_DETECTED',
            error: `Prohibited PII (${piiMatch}) detected in nonIdentifyingNotes. Remove personal identifiers before submitting.`,
          },
          400
        );
      }
    }

    const statements: AsyncBatchStatement[] = [
      {
        sql: `INSERT INTO interviews (
          id, assignment_id, lead_id, staff_id, interview_date, method, duration_minutes,
          completed, is_follow_up, respondent_role_category, quotes_last_7d, typical_skus_per_quote,
          current_quote_channel, current_software_category, software_spend_range,
          reported_quote_duration_min, observed_quote_duration_min, price_error_experience,
          quantity_spec_error, commercial_impact, top_three_pain, wtp_category, offer_tested,
          objection_category, non_identifying_notes, script_version, review_status,
          source_provenance, data_classification, idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', 'FIELD_ENTRY', ?, ?, ?, ?)`,
        params: [
          interviewId,
          input.assignmentId ?? null,
          input.leadId,
          user.id,
          input.interviewDate,
          input.method,
          input.durationMinutes,
          input.completed ? 1 : 0,
          input.isFollowUp ? 1 : 0,
          input.respondentRoleCategory,
          input.quotesLast7d,
          input.typicalSkusPerQuote,
          input.currentQuoteChannel,
          input.currentSoftwareCategory,
          input.softwareSpendRange,
          input.reportedQuoteDurationMin,
          input.observedQuoteDurationMin,
          input.priceErrorExperience,
          input.quantitySpecError,
          input.commercialImpact,
          input.topThreePain ? 1 : 0,
          input.wtpCategory,
          input.offerTested,
          input.objectionCategory,
          input.nonIdentifyingNotes,
          input.scriptVersion,
          recordClassification,
          scopedIdemKey,
          nowIso,
          nowIso,
        ],
      },
      {
        sql: `INSERT INTO evidence (
          id, source_type, source_id, evidence_type, collection_method, collector_id,
          summary, classification, data_classification, status, created_at, updated_at
        ) VALUES (?, 'INTERVIEW', ?, 'FIELD_INTERVIEW', ?, ?, ?, 'UNVERIFIED', ?, 'SUBMITTED', ?, ?)`,
        params: [
          evidenceId,
          interviewId,
          input.method,
          user.id,
          `Interview ${interviewId} (${input.wtpCategory}, pain=${input.topThreePain ? 'yes' : 'no'})`,
          recordClassification,
          nowIso,
          nowIso,
        ],
      },
      {
        sql: `INSERT INTO orca_outbox (
          id, event_id, event_type, record_id, record_revision, environment,
          evidence_classification, payload_json, payload_sha256, status,
          attempt_count, max_attempts, occurred_at, created_at, updated_at
        ) VALUES (?, ?, 'INTERVIEW_SUBMITTED', ?, 1, ?, ?, ?, ?, 'PENDING', 0, 5, ?, ?, ?)`,
        params: [
          outboxId,
          eventId,
          interviewId,
          runtimeEnv,
          recordClassification,
          outboxPayloadJson,
          outboxPayloadSha256,
          nowIso,
          nowIso,
          nowIso,
        ],
      },
    ];

    if (input.assignmentId) {
      const assignmentRow = await db.first<{ id: string; staff_id: string; status: string }>(
        `SELECT id, staff_id, status FROM assignments WHERE id = ? AND lead_id = ? LIMIT 1`,
        [input.assignmentId, input.leadId]
      );
      if (!assignmentRow) {
        return c.json({ code: 'NOT_FOUND', error: 'Assignment not found for this lead.' }, 404);
      }
      if (user.role === 'FIELD_AGENT' && assignmentRow.staff_id !== user.id) {
        return c.json({ code: 'FORBIDDEN', error: 'Cannot submit another collector assignment.' }, 403);
      }
      statements.push({
        sql:
          user.role === 'FIELD_AGENT'
            ? `UPDATE assignments
               SET status = 'SUBMITTED', submitted_at = ?, updated_at = ?
               WHERE id = ? AND lead_id = ? AND staff_id = ? AND status NOT IN ('APPROVED', 'REJECTED', 'CANCELLED')`
            : `UPDATE assignments
               SET status = 'SUBMITTED', submitted_at = ?, updated_at = ?
               WHERE id = ? AND lead_id = ? AND status NOT IN ('APPROVED', 'REJECTED', 'CANCELLED')`,
        params:
          user.role === 'FIELD_AGENT'
            ? [nowIso, nowIso, input.assignmentId, input.leadId, user.id]
            : [nowIso, nowIso, input.assignmentId, input.leadId],
      });
    }

    if (scopedIdemKey) {
      statements.push({
        sql: `INSERT INTO idempotency_keys (key, user_id, endpoint, response_status, response_body_json, request_sha256, created_at)
              VALUES (?, ?, 'POST:/api/interviews', 201, ?, ?, ?)`,
        params: [scopedIdemKey, user.id, JSON.stringify(responseBody), requestSha256, nowIso],
      });
    }

    await db.batch(statements);
    return c.json(responseBody, 201);
  });

  // Evidence (row-isolated for FIELD_AGENT; review FOUNDER only)
  app.get('/api/evidence', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY') {
      return c.json({ code: 'FORBIDDEN', error: 'Machine identity cannot read evidence directly.' }, 403);
    }
    if (!['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)) {
      return c.json({ code: 'FORBIDDEN', error: 'Role not permitted to access field evidence.' }, 403);
    }
    const rows =
      user.role === 'FIELD_AGENT'
        ? await db.all(
            `SELECT e.id, e.source_type, e.source_id, e.evidence_type, e.collection_method, e.collector_id,
                    e.summary, e.classification, e.data_classification, e.status, e.reviewer_id, e.review_outcome,
                    e.reviewed_at, e.created_at, u.display_name AS collector_name
             FROM evidence e
             LEFT JOIN users u ON u.id = e.collector_id
             WHERE e.collector_id = ?
             ORDER BY e.created_at DESC`,
            [user.id]
          )
        : await db.all(
            `SELECT e.id, e.source_type, e.source_id, e.evidence_type, e.collection_method, e.collector_id,
                    e.summary, e.classification, e.data_classification, e.status, e.reviewer_id, e.review_outcome,
                    e.reviewed_at, e.created_at, u.display_name AS collector_name
             FROM evidence e
             LEFT JOIN users u ON u.id = e.collector_id
             ORDER BY e.created_at DESC`
          );
    return c.json({ items: rows, evidence: rows });
  });

  app.patch('/api/evidence/:id/review', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder human identity required to review evidence.' }, 403);
    }
    const evidenceId = c.req.param('id');
    const existing = await db.first<{ id: string }>(
      `SELECT id FROM evidence WHERE id = ? LIMIT 1`,
      [evidenceId]
    );
    if (!existing) {
      return c.json({ code: 'NOT_FOUND', error: 'Evidence record not found.' }, 404);
    }
    const raw = await c.req.json().catch(() => null);
    const parsed = reviewEvidenceSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid evidence review payload.' }, 400);
    }
    const nowIso = new Date().toISOString();
    await db.run(
      `UPDATE evidence
       SET status = ?,
           classification = COALESCE(?, classification),
           reviewer_id = ?,
           review_outcome = ?,
           reviewed_at = ?,
           updated_at = ?
       WHERE id = ?`,
      [
        parsed.data.status,
        parsed.data.classification ?? null,
        user.id,
        parsed.data.reviewOutcome,
        nowIso,
        nowIso,
        evidenceId,
      ]
    );
    return c.json({
      id: evidenceId,
      status: parsed.data.status,
      reviewerId: user.id,
      reviewedAt: nowIso,
    });
  });

  // Founder read-only overview, gates, approvals
  app.get('/api/dashboard/overview', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder read-only access required.' }, 403);
    }
    const nowIso = new Date().toISOString();
    const [
      leadsCnt,
      assignmentsCnt,
      tasksPendingCnt,
      tasksOverdueCnt,
      interviewsCnt,
      evidenceCnt,
      evidenceAwaitingCnt,
      engineeringOpenCnt,
      pendingOutboxCnt,
      control,
    ] = await Promise.all([
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM leads`),
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM assignments`),
      db.first<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM assignments WHERE status IN ('ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'SUBMITTED')`
      ),
      db.first<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM assignments WHERE deadline IS NOT NULL AND deadline < ? AND status NOT IN ('APPROVED', 'REJECTED', 'CANCELLED')`,
        [nowIso]
      ),
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM interviews`),
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM evidence`),
      db.first<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM evidence WHERE status IN ('SUBMITTED', 'UNDER_REVIEW')`
      ),
      db
        .first<{ cnt: number }>(
          `SELECT COUNT(*) as cnt FROM engineering_tasks WHERE status NOT IN ('DONE', 'CANCELLED', 'CLOSED')`
        )
        .catch(() => ({ cnt: 0 })),
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM orca_outbox WHERE status = 'PENDING'`),
      db.first<{ field_capture_suspended: number; suspended_reason: string }>(
        `SELECT field_capture_suspended, suspended_reason FROM field_pilot_controls WHERE control_key = 'default' LIMIT 1`
      ),
    ]);
    const leadsCount = Number(leadsCnt?.cnt ?? 0);
    const assignmentsCount = Number(assignmentsCnt?.cnt ?? 0);
    const tasksPending = Number(tasksPendingCnt?.cnt ?? 0);
    const tasksOverdue = Number(tasksOverdueCnt?.cnt ?? 0);
    const interviewsCount = Number(interviewsCnt?.cnt ?? 0);
    const evidenceCount = Number(evidenceCnt?.cnt ?? 0);
    const evidenceAwaitingReview = Number(evidenceAwaitingCnt?.cnt ?? 0);
    const engineeringTasksOpen = Number(engineeringOpenCnt?.cnt ?? 0);
    const pendingOutboxCount = Number(pendingOutboxCnt?.cnt ?? 0);

    return c.json({
      env: runtimeEnv,
      counts: {
        leads: leadsCount,
        assignments: assignmentsCount,
        interviews: interviewsCount,
        evidence: evidenceCount,
        pendingOutboxEvents: pendingOutboxCount,
      },
      fieldCaptureSuspended: control ? control.field_capture_suspended !== 0 : true,
      suspendedReason: control?.suspended_reason ?? '',
      actualMetrics: await (async () => {
        const actualInt = Number(
          (
            await db.first<{ c: number }>(
              `SELECT COUNT(*) AS c FROM interviews WHERE data_classification = 'ACTUAL_FIELD' AND completed = 1 AND is_follow_up = 0`
            )
          )?.c ?? 0
        );
        const actualVer = Number(
          (
            await db.first<{ c: number }>(
              `SELECT COUNT(*) AS c FROM evidence WHERE data_classification = 'ACTUAL_FIELD' AND classification = 'VERIFIED'`
            )
          )?.c ?? 0
        );
        const actualWtp = Number(
          (
            await db.first<{ c: number }>(
              `SELECT COUNT(*) AS c FROM interviews WHERE data_classification = 'ACTUAL_FIELD' AND completed = 1 AND is_follow_up = 0 AND top_three_pain = 1 AND wtp_category IN ('W2', 'W3')`
            )
          )?.c ?? 0
        );
        return {
          independentInterviews: actualInt,
          verifiedInterviews: actualVer,
          credibleWtpCount: actualWtp,
          loiCount: 0,
        };
      })(),
      syntheticMetrics: {
        independentInterviews: Number(
          (
            await db.first<{ c: number }>(
              `SELECT COUNT(*) AS c FROM interviews WHERE data_classification != 'ACTUAL_FIELD'`
            )
          )?.c ?? 0
        ),
        verifiedInterviews: Number(
          (
            await db.first<{ c: number }>(
              `SELECT COUNT(*) AS c FROM evidence WHERE data_classification != 'ACTUAL_FIELD'`
            )
          )?.c ?? 0
        ),
        credibleWtpCount: 0,
        loiCount: 0,
      },
      g1Progress: await (async () => {
        const actualInterviews = Number(
          (
            await db.first<{ c: number }>(
              `SELECT COUNT(*) AS c FROM interviews WHERE data_classification = 'ACTUAL_FIELD' AND completed = 1 AND is_follow_up = 0`
            )
          )?.c ?? 0
        );
        const actualCredibleWtp = Number(
          (
            await db.first<{ c: number }>(
              `SELECT COUNT(*) AS c FROM interviews WHERE data_classification = 'ACTUAL_FIELD' AND completed = 1 AND is_follow_up = 0 AND top_three_pain = 1 AND wtp_category IN ('W2', 'W3')`
            )
          )?.c ?? 0
        );
        return {
          targetInterviews: 30,
          targetPainWtp: 10,
          actualInterviews,
          actualCredibleWtp,
          computedEligible: actualInterviews >= 30 && actualCredibleWtp >= 10,
        };
      })(),
      operations: {
        leadsTotal: leadsCount,
        tasksPending,
        tasksOverdue,
        evidenceAwaitingReview,
        engineeringTasksOpen,
        assignmentsActive: assignmentsCount,
        evidencePendingReview: evidenceAwaitingReview,
        outboxPending: pendingOutboxCount,
      },
      finance: {
        budgetAuthorizedVnd: 1_000_000,
        expensesPendingVnd: 0,
        expensesApprovedUnpaidVnd: 0,
        expensesPaidVnd: 0,
        remainingAuthorizedVnd: 1_000_000,
      },
      sync: {
        latestEventSeq: pendingOutboxCount,
        lastSyncAt: nowIso,
      },
    });
  });

  app.get('/api/gates', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder read-only access required.' }, 403);
    }
    const gates = await db.all(
      `SELECT id, gate_code, title, criteria_summary, founder_decision, remaining_blockers, decided_at, updated_at
       FROM gate_reviews
       ORDER BY gate_code ASC`
    );
    return c.json({ items: gates, gates });
  });

  app.patch('/api/gates/:id', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder human identity required to update gate decision.' }, 403);
    }
    const gateId = c.req.param('id');
    const raw = await c.req.json().catch(() => null);
    const parsed = patchGateSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid gate decision payload.' }, 400);
    }
    const existing = await db.first<{ id: string; gate_code: string }>(
      `SELECT id, gate_code FROM gate_reviews WHERE id = ? OR gate_code = ? LIMIT 1`,
      [gateId, gateId]
    );
    if (!existing) {
      return c.json({ code: 'NOT_FOUND', error: 'Gate not found.' }, 404);
    }
    const nowIso = new Date().toISOString();
    await db.run(
      `UPDATE gate_reviews
       SET founder_decision = ?, remaining_blockers = COALESCE(?, remaining_blockers), decided_at = ?, updated_at = ?
       WHERE id = ?`,
      [parsed.data.founderDecision, parsed.data.remainingBlockers ?? null, nowIso, nowIso, existing.id]
    );
    return c.json({
      id: existing.id,
      gateCode: existing.gate_code,
      founderDecision: parsed.data.founderDecision,
      decidedAt: nowIso,
    });
  });

  app.get('/api/approvals', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder read-only access required.' }, 403);
    }
    const approvals = await db.all(
      `SELECT id, decision_code, category, title, status, authorization_source, scope_summary, decided_at, updated_at
       FROM founder_decisions
       ORDER BY decision_code ASC`
    );
    return c.json({ items: approvals, approvals });
  });

  app.patch('/api/decisions/:id', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder human identity required to update founder decision.' }, 403);
    }
    const decisionId = c.req.param('id');
    const raw = await c.req.json().catch(() => null);
    const parsed = patchDecisionSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid founder decision payload.' }, 400);
    }
    const existing = await db.first<{ id: string; decision_code: string }>(
      `SELECT id, decision_code FROM founder_decisions WHERE id = ? OR decision_code = ? LIMIT 1`,
      [decisionId, decisionId]
    );
    if (!existing) {
      return c.json({ code: 'NOT_FOUND', error: 'Founder decision not found.' }, 404);
    }
    const nowIso = new Date().toISOString();
    await db.run(
      `UPDATE founder_decisions
       SET status = ?, authorization_source = COALESCE(?, authorization_source), scope_summary = COALESCE(?, scope_summary), decided_at = ?, updated_at = ?
       WHERE id = ?`,
      [
        parsed.data.status,
        parsed.data.authorizationSource ?? null,
        parsed.data.scopeSummary ?? null,
        nowIso,
        nowIso,
        existing.id,
      ]
    );
    return c.json({
      id: existing.id,
      decisionCode: existing.decision_code,
      status: parsed.data.status,
      decidedAt: nowIso,
    });
  });

  app.get('/api/events', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder read-only access required.' }, 403);
    }
    const items = await db.all(
      `SELECT event_sequence as seq, event_type as action, record_id as summary, created_at
       FROM orca_outbox
       ORDER BY event_sequence DESC
       LIMIT 25`
    );
    return c.json({ items });
  });

  app.get('/api/admin/seller-ops', (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder read-only access required.' }, 403);
    }
    return c.json({
      mode: 'SYNTHETIC_ONLY',
      authorization: 'HOLD',
      dataClassification: 'SYNTHETIC_ONLY',
      tenantsCount: 0,
      syntheticQuotesIssued: 0,
      extractionJobs: 0,
      extractionFailures: 0,
      avgExtractionLatencyMs: 0,
      actualGateImpact: {
        g1Actual: 0,
        g2Actual: 0,
        g3ActualSent: 0,
      },
      sellers: [],
      quotes: [],
      metrics: {
        totalQuotes: 0,
        issuedQuotes: 0,
      },
    });
  });

  // Safe read handlers for Private OS sidebar navigation (Founder/Field RBAC enforced)
  app.get('/api/staff', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || !['FOUNDER', 'FIELD_LEAD'].includes(user.role)) {
      return c.json({ code: 'FORBIDDEN', error: 'Founder or Field Lead access required.' }, 403);
    }
    const rows = await db.all(
      `SELECT id, username, display_name, role, status, email, data_classification, created_at
       FROM users
       ORDER BY created_at ASC`
    );
    return c.json({ items: rows, staff: rows });
  });

  app.get('/api/offers', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json({ code: 'FORBIDDEN', error: 'Insufficient permissions to read offers.' }, 403);
    }
    const rows = await db
      .all(`SELECT * FROM offers ORDER BY created_at DESC`)
      .catch(() => [] as Record<string, unknown>[]);
    return c.json({ items: rows, offers: rows });
  });

  app.get('/api/expenses', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json({ code: 'FORBIDDEN', error: 'Insufficient permissions to read expenses.' }, 403);
    }
    const rows =
      user.role === 'FIELD_AGENT'
        ? await db
            .all(`SELECT * FROM expenses WHERE staff_id = ? ORDER BY created_at DESC`, [user.id])
            .catch(() => [] as Record<string, unknown>[])
        : await db
            .all(`SELECT * FROM expenses ORDER BY created_at DESC`)
            .catch(() => [] as Record<string, unknown>[]);
    return c.json({ items: rows, expenses: rows });
  });

  app.get('/api/budgets', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || !['FOUNDER', 'FIELD_LEAD'].includes(user.role)) {
      return c.json({ code: 'FORBIDDEN', error: 'Founder or Field Lead access required.' }, 403);
    }
    const rows = await db
      .all(`SELECT * FROM budgets ORDER BY id ASC`)
      .catch(() => [] as Record<string, unknown>[]);
    return c.json({ items: rows, budgets: rows });
  });

  app.get('/api/activity', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || !['FOUNDER', 'FIELD_LEAD'].includes(user.role)) {
      return c.json({ code: 'FORBIDDEN', error: 'Founder or Field Lead access required.' }, 403);
    }
    const rows = await db
      .all(`SELECT * FROM operational_events ORDER BY created_at DESC LIMIT 50`)
      .catch(() => [] as Record<string, unknown>[]);
    return c.json({ items: rows, activity: rows });
  });

  app.get('/api/feedback', async (c) => {
    const user = c.get('authUser');
    if (
      user.identityKind !== 'HUMAN_IDENTITY' ||
      !['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT'].includes(user.role)
    ) {
      return c.json({ code: 'FORBIDDEN', error: 'Insufficient permissions to read feedback.' }, 403);
    }
    const rows =
      user.role === 'FIELD_AGENT'
        ? await db
            .all(`SELECT * FROM feedback WHERE staff_id = ? ORDER BY created_at DESC`, [user.id])
            .catch(() => [] as Record<string, unknown>[])
        : await db
            .all(`SELECT * FROM feedback ORDER BY created_at DESC`)
            .catch(() => [] as Record<string, unknown>[]);
    return c.json({ items: rows, feedback: rows });
  });

  app.get('/api/engineering', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || !['FOUNDER', 'FIELD_LEAD'].includes(user.role)) {
      return c.json({ code: 'FORBIDDEN', error: 'Founder or Field Lead access required.' }, 403);
    }
    const rows = await db
      .all(`SELECT * FROM engineering_tasks ORDER BY created_at DESC`)
      .catch(() => [] as Record<string, unknown>[]);
    return c.json({ items: rows, tasks: rows });
  });

  app.get('/api/audit', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder read-only access required.' }, 403);
    }
    const rows = await db
      .all(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100`)
      .catch(() => [] as Record<string, unknown>[]);
    return c.json({ items: rows, logs: rows });
  });

  app.get('/api/settings', async (c) => {
    const user = c.get('authUser');
    if (user.identityKind !== 'HUMAN_IDENTITY' || user.role !== 'FOUNDER') {
      return c.json({ code: 'FORBIDDEN', error: 'Founder read-only access required.' }, 403);
    }
    const rows = await db
      .all(`SELECT * FROM system_settings ORDER BY key ASC`)
      .catch(() => [] as Record<string, unknown>[]);
    return c.json({ items: rows, settings: rows });
  });

  // Authoritative Orca Bridge endpoints (MACHINE_IDENTITY or FOUNDER only)
  const canAccessOrcaBridge = (user: MappedAccessUser): boolean =>
    user.identityKind === 'MACHINE_IDENTITY' || user.role === 'FOUNDER';

  app.get('/api/agent/v1/events', async (c) => {
    const user = c.get('authUser');
    if (!canAccessOrcaBridge(user)) {
      return c.json({ code: 'FORBIDDEN', error: 'Machine identity or Founder required for Orca bridge.' }, 403);
    }
    const rawLimit = Number(c.req.query('limit') ?? '20');
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100) : 20;
    const rawAfter = c.req.query('after');
    const parsedAfter = rawAfter !== undefined && rawAfter !== '' ? Number(rawAfter) : null;
    const afterSeq =
      parsedAfter !== null && Number.isSafeInteger(parsedAfter) && parsedAfter >= 0
        ? parsedAfter
        : null;
    const consumerId = (c.req.query('consumerId') ?? user.username).trim() || user.username;
    const nowIso = new Date().toISOString();
    const leaseExpiresAt = new Date(Date.now() + 60_000).toISOString();

    type OutboxRow = {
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
      occurred_at: string;
    };

    const rows =
      afterSeq !== null
        ? await db.all<OutboxRow>(
            `SELECT event_sequence, id, event_id, event_type, record_id, record_revision,
                    environment, evidence_classification, payload_json, payload_sha256, occurred_at
             FROM orca_outbox
             WHERE (status = 'PENDING' AND event_sequence > ?)
                OR (status = 'LEASED' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?)
             ORDER BY event_sequence ASC
             LIMIT ?`,
            [afterSeq, nowIso, limit]
          )
        : await db.all<OutboxRow>(
            `SELECT event_sequence, id, event_id, event_type, record_id, record_revision,
                    environment, evidence_classification, payload_json, payload_sha256, occurred_at
             FROM orca_outbox
             WHERE status = 'PENDING'
                OR (status = 'LEASED' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?)
             ORDER BY event_sequence ASC
             LIMIT ?`,
            [nowIso, limit]
          );

    if (rows.length > 0) {
      await db.batch(
        rows.map((row) => ({
          sql: `UPDATE orca_outbox
                SET status = 'LEASED',
                    lease_owner = ?,
                    lease_expires_at = ?,
                    attempt_count = attempt_count + 1,
                    updated_at = ?
                WHERE id = ?`,
          params: [consumerId, leaseExpiresAt, nowIso, row.id],
        }))
      );
    }

    const events = rows.map((row) => ({
      schemaVersion: '1.0' as const,
      eventId: row.event_id,
      eventSequence: Number(row.event_sequence),
      eventType: row.event_type,
      recordId: row.record_id,
      recordRevision: Number(row.record_revision),
      environment: row.environment,
      evidenceClassification: row.evidence_classification,
      occurredAt: row.occurred_at,
      payloadSha256: row.payload_sha256,
      payload: JSON.parse(row.payload_json) as Record<string, unknown>,
    }));

    return c.json({ schemaVersion: '1.0', events });
  });

  app.post('/api/agent/v1/ack', async (c) => {
    const user = c.get('authUser');
    if (!canAccessOrcaBridge(user)) {
      return c.json({ code: 'FORBIDDEN', error: 'Machine identity or Founder required for Orca bridge.' }, 403);
    }
    const raw = await c.req.json().catch(() => null);
    const parsed = agentAckSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid ack payload.' }, 400);
    }
    const nowIso = new Date().toISOString();
    // D1 CHECK constraint permits ('PENDING', 'LEASED', 'COMPLETED', 'DEAD_LETTER')
    const dbStatus = parsed.data.status === 'DEAD_LETTER' ? 'DEAD_LETTER' : 'COMPLETED';

    if ('eventId' in parsed.data) {
      const row = await db.first<{ id: string; event_sequence: number }>(
        `SELECT id, event_sequence FROM orca_outbox WHERE event_id = ? LIMIT 1`,
        [parsed.data.eventId]
      );
      if (!row) {
        return c.json({ code: 'NOT_FOUND', error: 'Outbox event not found.' }, 404);
      }
      // Never advance cursor past the acknowledged event's actual sequence
      const seq = Number(row.event_sequence);

      await db.batch([
        {
          sql: `UPDATE orca_outbox
                SET status = ?, lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
                WHERE id = ?`,
          params: [dbStatus, nowIso, row.id],
        },
        {
          sql: `INSERT INTO agent_delivery_checkpoints (consumer_id, last_acked_sequence, last_event_id, last_receipt_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(consumer_id) DO UPDATE SET
                  last_acked_sequence = MAX(agent_delivery_checkpoints.last_acked_sequence, excluded.last_acked_sequence),
                  last_event_id = excluded.last_event_id,
                  last_receipt_at = excluded.last_receipt_at,
                  updated_at = excluded.updated_at`,
          params: [parsed.data.consumerId, seq, parsed.data.eventId, nowIso, nowIso],
        },
      ]);

      return c.json({
        acked: true,
        eventId: parsed.data.eventId,
        eventSequence: seq,
        status: dbStatus,
      });
    }

    // Batch / cumulative cursor acknowledgement
    const targetSeq = parsed.data.lastAckedSequence;
    const latestEligible = await db.first<{ event_sequence: number; event_id: string }>(
      `SELECT event_sequence, event_id
       FROM orca_outbox
       WHERE event_sequence <= ?
       ORDER BY event_sequence DESC
       LIMIT 1`,
      [targetSeq]
    );
    const effectiveSeq = latestEligible ? Number(latestEligible.event_sequence) : 0;
    const resolvedLastEventId = parsed.data.lastEventId ?? latestEligible?.event_id ?? null;

    await db.batch([
      {
        sql: `UPDATE orca_outbox
              SET status = ?, lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
              WHERE event_sequence <= ? AND status IN ('PENDING', 'LEASED')`,
        params: [dbStatus, nowIso, effectiveSeq],
      },
      {
        sql: `INSERT INTO agent_delivery_checkpoints (consumer_id, last_acked_sequence, last_event_id, last_receipt_at, updated_at)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(consumer_id) DO UPDATE SET
                last_acked_sequence = MAX(agent_delivery_checkpoints.last_acked_sequence, excluded.last_acked_sequence),
                last_event_id = COALESCE(excluded.last_event_id, agent_delivery_checkpoints.last_event_id),
                last_receipt_at = excluded.last_receipt_at,
                updated_at = excluded.updated_at`,
        params: [parsed.data.consumerId, effectiveSeq, resolvedLastEventId, nowIso, nowIso],
      },
    ]);

    return c.json({
      acked: true,
      lastAckedSequence: effectiveSeq,
      lastEventId: resolvedLastEventId,
      status: dbStatus,
    });
  });

  app.get('/api/agent/v1/status', async (c) => {
    const user = c.get('authUser');
    if (!canAccessOrcaBridge(user)) {
      return c.json({ code: 'FORBIDDEN', error: 'Machine identity or Founder required for Orca bridge.' }, 403);
    }
    const [pending, leased, completed, deadLetter, latest, checkpoints] = await Promise.all([
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM orca_outbox WHERE status = 'PENDING'`),
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM orca_outbox WHERE status = 'LEASED'`),
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM orca_outbox WHERE status = 'COMPLETED'`),
      db.first<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM orca_outbox WHERE status = 'DEAD_LETTER'`),
      db.first<{ max_seq: number | null }>(`SELECT MAX(event_sequence) as max_seq FROM orca_outbox`),
      db.all(
        `SELECT consumer_id, last_acked_sequence, last_event_id, last_receipt_at, bridge_heartbeat_at
         FROM agent_delivery_checkpoints
         ORDER BY consumer_id ASC`
      ),
    ]);
    return c.json({
      schemaVersion: '1.0',
      pendingCount: Number(pending?.cnt ?? 0),
      leasedCount: Number(leased?.cnt ?? 0),
      completedCount: Number(completed?.cnt ?? 0),
      deadLetterCount: Number(deadLetter?.cnt ?? 0),
      lastCommittedSequence: Number(latest?.max_seq ?? 0),
      checkpoints,
    });
  });

  app.post('/api/agent/v1/heartbeat', async (c) => {
    const user = c.get('authUser');
    if (!canAccessOrcaBridge(user)) {
      return c.json({ code: 'FORBIDDEN', error: 'Machine identity or Founder required for Orca bridge.' }, 403);
    }
    const raw = await c.req.json().catch(() => null);
    const parsed = agentHeartbeatSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', error: 'Invalid heartbeat payload.' }, 400);
    }
    const nowIso = new Date().toISOString();
    await db.run(
      `INSERT INTO agent_delivery_checkpoints (consumer_id, bridge_heartbeat_at, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(consumer_id) DO UPDATE SET
         bridge_heartbeat_at = excluded.bridge_heartbeat_at,
         updated_at = excluded.updated_at`,
      [parsed.data.consumerId, nowIso, nowIso]
    );
    return c.json({ ok: true, consumerId: parsed.data.consumerId, heartbeatAt: nowIso });
  });

  // Unknown /api/* routes always return 404 JSON (never SPA HTML)
  app.all('/api/*', (c) =>
    c.json({ code: 'NOT_FOUND', error: `API route not found: ${c.req.path}` }, 404)
  );

  return app;
}
