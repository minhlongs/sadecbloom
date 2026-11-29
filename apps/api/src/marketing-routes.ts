import crypto from 'node:crypto';
import type { Hono } from 'hono';
import type { LocalSqliteDb } from './db.js';
import {
  PublicLeadCaptureSchema,
  PublicAnalyticsEventSchema,
  CampaignCreateSchema,
  CampaignStatusPatchSchema,
  ContentCreateSchema,
  ContentStatePatchSchema,
  MarketingFeedbackToOrcaSchema,
  containsUnsafeHtml,
  normalizeDuplicateKey,
  sanitizeForEngineeringTask,
  safeConversionRate,
  computeMarketingEconomics,
  stripPiiFromUtm,
} from '@sadecbloom/shared';
import { recordOperationalEvent } from './security.js';

const MAX_RATE_BUCKET_KEYS = 2000;
const rateBuckets = new Map<string, number[]>();

function pruneRateBuckets(now: number, windowMs: number): void {
  for (const [k, timestamps] of rateBuckets.entries()) {
    const active = timestamps.filter((ts) => now - ts < windowMs);
    if (active.length === 0) {
      rateBuckets.delete(k);
    } else {
      rateBuckets.set(k, active);
    }
  }
  while (rateBuckets.size >= MAX_RATE_BUCKET_KEYS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (!oldestKey) break;
    rateBuckets.delete(oldestKey);
  }
}

function resolveClientKey(c: { req: { header: (name: string) => string | undefined } }): string {
  const trustProxy = process.env.TRUST_PROXY === 'true';
  if (trustProxy) {
    const cfIp = c.req.header('cf-connecting-ip')?.trim();
    if (cfIp) return cfIp.slice(0, 64);
    const xff = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (xff) return xff.slice(0, 64);
  }
  if (process.env.VITEST === 'true') {
    const testIp = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (testIp) return testIp.slice(0, 64);
  }
  return 'local-default-client';
}

function checkRateLimit(key: string, maxReq: number, windowMs: number): { allowed: boolean } {
  const now = Date.now();
  if (rateBuckets.size >= MAX_RATE_BUCKET_KEYS) {
    pruneRateBuckets(now, windowMs);
  }
  const list = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxReq) {
    rateBuckets.set(key, list);
    return { allowed: false };
  }
  list.push(now);
  rateBuckets.set(key, list);
  return { allowed: true };
}

const utf8Encoder = new TextEncoder();
function utf8ByteLength(input: string): number {
  return utf8Encoder.encode(input).byteLength;
}

interface MarketingUser {
  id: string;
  email: string;
  role: string;
  display_name: string;
}

interface MarketingRouteContext {
  db: LocalSqliteDb;
  getAuthUser: (c: { get: (k: string) => unknown }) => MarketingUser | null;
}

function getFlagStatus(db: LocalSqliteDb, flagKey: string): string {
  const row = db.get<{ status: string }>(
    `SELECT status FROM mkt_authorization_flags WHERE flag_key = ?`,
    [flagKey],
  );
  return row?.status ?? 'HOLD';
}

function appendMarketingEvent(
  db: LocalSqliteDb,
  eventType: string,
  entityId: string,
  _correlationId: string,
  dataClassification: 'SYNTHETIC_ONLY' | 'ACTUAL_FIELD',
  payload: Record<string, unknown>,
): void {
  recordOperationalEvent(db, {
    action: eventType,
    entityType: 'MARKETING',
    entityId,
    actorRole: null,
    summary: `${eventType} (${dataClassification})`,
    payload,
  });
}

function requireMarketingRead(c: { get: (k: string) => unknown }, getAuthUser: MarketingRouteContext['getAuthUser']): MarketingUser | null {
  const user = getAuthUser(c);
  if (!user) return null;
  if (!['FOUNDER', 'FIELD_LEAD', 'AUDITOR'].includes(user.role)) return null;
  return user;
}

function requireMarketingWrite(c: { get: (k: string) => unknown }, getAuthUser: MarketingRouteContext['getAuthUser']): MarketingUser | null {
  const user = getAuthUser(c);
  if (!user) return null;
  if (!['FOUNDER', 'FIELD_LEAD'].includes(user.role)) return null;
  return user;
}

export function registerMarketingRoutes(app: Hono<{ Variables: Record<string, unknown> }>, ctx: MarketingRouteContext): void {
  const { db, getAuthUser } = ctx;

  // ── Technical SEO: robots.txt & sitemap.xml (Section 18) ─────────────────
  app.get('/robots.txt', (c) => {
    const publicDeploy = getFlagStatus(db, 'MARKETING_PUBLIC_DEPLOYMENT');
    c.header('Content-Type', 'text/plain; charset=utf-8');
    c.header('X-Robots-Tag', 'noindex, nofollow');
    if (publicDeploy !== 'AUTHORIZED') {
      return c.body('User-agent: *\nDisallow: /\n# Local preview / PUBLIC_DEPLOYMENT: HOLD\n');
    }
    return c.body('User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /field/\nDisallow: /api/\nSitemap: /sitemap.xml\n');
  });

  app.get('/sitemap.xml', (c) => {
    const pages = db.all<{ route_path: string; updated_at: string }>(
      `SELECT route_path, updated_at FROM mkt_seo_pages WHERE is_public = 1 ORDER BY route_path ASC`,
    );
    const articles = db.all<{ slug: string; updated_at: string }>(
      `SELECT slug, updated_at FROM mkt_content_items
       WHERE content_type = 'ARTICLE' AND approval_state IN ('APPROVED', 'READY_TO_PUBLISH', 'PUBLISHED')
       ORDER BY slug ASC`,
    );
    const urls = [
      ...pages.map((p) => ({ loc: `http://127.0.0.1:4100${p.route_path}`, lastmod: p.updated_at.slice(0, 10) })),
      ...articles.map((a) => ({ loc: `http://127.0.0.1:4100/kien-thuc/${a.slug}`, lastmod: a.updated_at.slice(0, 10) })),
    ];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`),
      '</urlset>',
    ].join('\n');
    c.header('Content-Type', 'application/xml; charset=utf-8');
    c.header('X-Robots-Tag', 'noindex, nofollow');
    return c.body(xml);
  });

  // ── Public Marketing Config & Content (Unauthenticated, Safe) ────────────
  app.get('/api/public/config', (c) => {
    const flags = db.all<{ flag_key: string; status: string; scope_note: string }>(
      `SELECT flag_key, status, scope_note FROM mkt_authorization_flags ORDER BY flag_key ASC`,
    );
    const seoPages = db.all<{ route_path: string; title: string; meta_description: string; robots_policy: string; schema_type: string }>(
      `SELECT route_path, title, meta_description, robots_policy, schema_type FROM mkt_seo_pages WHERE is_public = 1`,
    );
    c.header('X-Robots-Tag', 'noindex, nofollow');
    return c.json({
      mode: 'SYNTHETIC_ONLY',
      publicDeployment: getFlagStatus(db, 'MARKETING_PUBLIC_DEPLOYMENT'),
      realLeadCapture: getFlagStatus(db, 'MARKETING_REAL_LEAD_CAPTURE'),
      flags,
      seoPages,
    });
  });

  app.get('/api/public/content', (c) => {
    const items = db.all<{
      id: string;
      slug: string;
      title: string;
      summary: string;
      pillar: string;
      audience: string;
      claim_verification_status: string;
      updated_at: string;
    }>(
      `SELECT id, slug, title, summary, pillar, audience, claim_verification_status, updated_at
       FROM mkt_content_items
       WHERE content_type = 'ARTICLE' AND approval_state IN ('APPROVED', 'READY_TO_PUBLISH', 'PUBLISHED')
       ORDER BY created_at DESC`,
    );
    return c.json({ items });
  });

  app.get('/api/public/content/:slug', (c) => {
    const slug = c.req.param('slug');
    const item = db.get<{
      id: string;
      slug: string;
      title: string;
      summary: string;
      body_md: string;
      pillar: string;
      audience: string;
      claim_verification_status: string;
      evidence_refs_json: string;
      updated_at: string;
    }>(
      `SELECT id, slug, title, summary, body_md, pillar, audience, claim_verification_status, evidence_refs_json, updated_at
       FROM mkt_content_items
       WHERE slug = ? AND content_type = 'ARTICLE' AND approval_state IN ('APPROVED', 'READY_TO_PUBLISH', 'PUBLISHED')`,
      [slug],
    );
    if (!item) return c.json({ error: 'Nội dung không tồn tại hoặc chưa được phê duyệt.' }, 404);
    return c.json({ item });
  });

  // ── Public Lead Capture Engine (Section 10 & 11) ─────────────────────────
  app.post('/api/public/leads/capture', async (c) => {
    const clientKey = resolveClientKey(c);
    const rl = checkRateLimit(`mkt-lead:${clientKey}`, 20, 60_000);
    if (!rl.allowed) {
      return c.json({ error: 'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.' }, 429);
    }

    const rawBody = await c.req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      return c.json({ error: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
    }

    // Block real customer lead capture when MARKETING_REAL_LEAD_CAPTURE is HOLD
    const requestedClassification = (rawBody as Record<string, unknown>).dataClassification;
    if (requestedClassification === 'ACTUAL_FIELD' && getFlagStatus(db, 'MARKETING_REAL_LEAD_CAPTURE') !== 'AUTHORIZED') {
      return c.json(
        { error: 'Thu thập dữ liệu khách hàng thật đang ở trạng thái HOLD. Chỉ cho phép chế độ SYNTHETIC_ONLY.' },
        403,
      );
    }

    const parsed = PublicLeadCaptureSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: 'Vui lòng kiểm tra lại các trường thông tin bắt buộc.', details: parsed.error.issues.map((i) => i.path.join('.')) }, 400);
    }

    const data = parsed.data;

    // Reject unsafe HTML / script injection in free-text fields
    const textFields = [data.organizationName, data.businessType, data.productSegment, data.geographicArea, data.currentWorkflow, data.mainProblem];
    if (textFields.some((f) => containsUnsafeHtml(f))) {
      return c.json({ error: 'Nội dung chứa mã HTML/script không được phép.' }, 400);
    }

    // Deterministic idempotency key
    const dupKey = normalizeDuplicateKey(data.organizationName, data.geographicArea);
    const idempotencyKey =
      data.idempotencyKey ??
      crypto.createHash('sha256').update(`${data.inquiryType}:${dupKey}:${data.mainProblem.slice(0, 80)}`).digest('hex').slice(0, 32);

    const existingSub = db.get<{ id: string; lead_id: string | null; dedup_status: string }>(
      `SELECT id, lead_id, dedup_status FROM mkt_funnel_submissions WHERE idempotency_key = ?`,
      [idempotencyKey],
    );
    if (existingSub) {
      return c.json({
        ok: true,
        idempotentReplay: true,
        submissionId: existingSub.id,
        leadId: existingSub.lead_id,
        dedupStatus: existingSub.dedup_status,
        dataClassification: 'SYNTHETIC_ONLY',
        message: 'Đăng ký giả lập này đã được ghi nhận trước đó.',
      });
    }

    const now = new Date().toISOString();
    const correlationId = crypto.randomUUID();
    const submissionId = crypto.randomUUID();

    // Strip PII from UTM parameters
    const utmSource = stripPiiFromUtm(data.utmSource);
    const utmMedium = stripPiiFromUtm(data.utmMedium);
    const utmCampaign = stripPiiFromUtm(data.utmCampaign);
    const utmContent = stripPiiFromUtm(data.utmContent);
    const utmTerm = stripPiiFromUtm(data.utmTerm);

    // Match existing campaign if utm_campaign matches code or utm_campaign
    const matchedCampaign = utmCampaign
      ? db.get<{ id: string }>(`SELECT id FROM mkt_campaigns WHERE utm_campaign = ? OR code = ? LIMIT 1`, [utmCampaign, utmCampaign])
      : undefined;

    // Check existing shared CRM leads for duplicate candidate (do not silently merge!)
    const existingLead = db.get<{ id: string; organization_name: string }>(
      `SELECT id, organization_name FROM leads WHERE duplicate_key = ? LIMIT 1`,
      [dupKey],
    );

    let leadId: string;
    let dedupCandidateLeadId: string | null = null;
    let dedupStatus: 'UNIQUE' | 'DEDUP_CANDIDATE' = 'UNIQUE';

    if (existingLead) {
      leadId = existingLead.id;
      dedupCandidateLeadId = existingLead.id;
      dedupStatus = 'DEDUP_CANDIDATE';
      db.run(
        `UPDATE leads SET inbound_submission_count = inbound_submission_count + 1, updated_at = ? WHERE id = ?`,
        [now, existingLead.id],
      );
    } else {
      leadId = crypto.randomUUID();
      const leadCode = `MKT-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      const businessSide = data.inquiryType === 'BUYER_DISCOVERY' ? 'BUYER' : 'SELLER';
      const { sanitized: safeProblem } = sanitizeForEngineeringTask(data.mainProblem);

      db.run(
        `INSERT INTO leads
         (id, lead_code, organization_name, organization_type, business_side, public_source_ref, geographic_area, product_segment, icp_status, qualification_rationale, stage, duplicate_key, duplicate_status, data_classification, funnel_channel, campaign_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, marketing_stage, inbound_submission_count, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'WEB_SYNTHETIC_FORM', ?, ?, 'PUBLIC_CANDIDATE', ?, 'NEW', ?, 'UNIQUE', 'SYNTHETIC_ONLY', ?, ?, ?, ?, ?, ?, ?, 'INBOUND_INTEREST', 1, 1, ?, ?)`,
        [
          leadId,
          leadCode,
          data.organizationName,
          data.businessType || 'Vựa hoa kiểng',
          businessSide,
          data.geographicArea,
          data.productSegment || data.businessType || 'Chưa phân loại',
          safeProblem,
          dupKey,
          data.inquiryType,
          matchedCampaign?.id ?? null,
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          utmTerm,
          now,
          now,
        ],
      );
    }

    const { sanitized: sanitizedProblem } = sanitizeForEngineeringTask(data.mainProblem);

    db.run(
      `INSERT INTO mkt_funnel_submissions
       (id, lead_id, dedup_candidate_lead_id, inquiry_type, organization_name, business_type, product_segment, geographic_area, quotation_frequency, current_workflow, main_problem, preferred_contact_channel, contact_handle_redacted, privacy_notice_ack, marketing_opt_in, utm_source, utm_medium, utm_campaign, utm_content, utm_term, referral_code, campaign_id, idempotency_key, dedup_status, marketing_stage, data_classification, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[REDACTED]', 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INBOUND_INTEREST', 'SYNTHETIC_ONLY', ?)`,
      [
        submissionId,
        leadId,
        dedupCandidateLeadId,
        data.inquiryType,
        data.organizationName,
        data.businessType,
        data.productSegment,
        data.geographicArea,
        data.quotationFrequency,
        data.currentWorkflow,
        sanitizedProblem,
        data.preferredContactChannel,
        data.marketingOptIn ? 1 : 0,
        utmSource,
        utmMedium,
        utmCampaign,
        utmContent,
        utmTerm,
        stripPiiFromUtm(data.referralCode),
        matchedCampaign?.id ?? null,
        idempotencyKey,
        dedupStatus,
        now,
      ],
    );

    if (data.referralCode) {
      db.run(`UPDATE mkt_referrals SET attributed_leads = attributed_leads + 1 WHERE code = ?`, [data.referralCode.trim()]);
    }

    // Record first-party synthetic business event (zero PII)
    db.run(
      `INSERT INTO mkt_analytics_events
       (id, event_name, category, route_path, utm_source, utm_medium, utm_campaign, utm_content, utm_term, referrer_type, data_classification, created_at)
       VALUES (?, 'lead_persisted', 'BUSINESS_OUTCOME', '/dang-ky-thu-nghiem', ?, ?, ?, ?, ?, ?, 'SYNTHETIC_ONLY', ?)`,
      [crypto.randomUUID(), utmSource, utmMedium, utmCampaign, utmContent, utmTerm, utmSource ? 'CAMPAIGN' : 'DIRECT_UNKNOWN', now],
    );

    // Emit operational event to shared event bus (Section 12 — NO PII or raw free text)
    appendMarketingEvent(
      db,
      dedupStatus === 'DEDUP_CANDIDATE' ? 'marketing.lead_dedup_candidate' : 'marketing.lead_submitted',
      leadId,
      correlationId,
      'SYNTHETIC_ONLY',
      {
        submissionId,
        inquiryType: data.inquiryType,
        dedupStatus,
        marketingOptIn: data.marketingOptIn,
        utmSource,
        utmCampaign,
      },
    );

    return c.json(
      {
        ok: true,
        submissionId,
        leadId,
        dedupStatus,
        marketingStage: 'INBOUND_INTEREST',
        marketingOptIn: data.marketingOptIn,
        dataClassification: 'SYNTHETIC_ONLY',
        message:
          dedupStatus === 'DEDUP_CANDIDATE'
            ? 'Đã ghi nhận đăng ký giả lập và đánh dấu ứng viên trùng lặp để Founder rà soát.'
            : 'Đã ghi nhận đăng ký quan tâm thử nghiệm (chế độ dữ liệu giả lập).',
      },
      201,
    );
  });

  // ── First-Party Synthetic Analytics Collector (Section 19 & SC02-B.1 A1) ──
  app.post('/api/public/analytics/event', async (c) => {
    const clientKey = resolveClientKey(c);
    const rl = checkRateLimit(`mkt-analytics:${clientKey}`, 60, 60_000);
    if (!rl.allowed) {
      return c.json({ error: 'Quá nhiều sự kiện analytics. Vui lòng thử lại sau.' }, 429);
    }

    const contentLength = Number(c.req.header('content-length') ?? '0');
    if (Number.isFinite(contentLength) && contentLength > 4096) {
      return c.json({ error: 'Kích thước yêu cầu vượt quá giới hạn cho phép (4KB).' }, 413);
    }

    const rawText = await c.req.text().catch(() => '');
    if (utf8ByteLength(rawText) > 4096) {
      return c.json({ error: 'Kích thước yêu cầu vượt quá giới hạn cho phép (4KB UTF-8).' }, 413);
    }

    let raw: unknown = null;
    try {
      raw = JSON.parse(rawText);
    } catch {
      return c.json({ error: 'Dữ liệu JSON analytics không hợp lệ.' }, 400);
    }

    if (
      raw &&
      typeof raw === 'object' &&
      (raw as Record<string, unknown>).dataClassification === 'ACTUAL_FIELD' &&
      getFlagStatus(db, 'MARKETING_ANALYTICS_ACTIVATION') !== 'AUTHORIZED'
    ) {
      return c.json({ error: 'MARKETING_ANALYTICS_ACTIVATION đang ở trạng thái HOLD. Không thể ghi dữ liệu thực.' }, 403);
    }

    const parsed = PublicAnalyticsEventSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: 'Sự kiện analytics không hợp lệ hoặc chứa trường không được phép.' }, 400);
    }
    const d = parsed.data;
    if (containsUnsafeHtml(d.routePath)) {
      return c.json({ error: 'Đường dẫn sự kiện không hợp lệ.' }, 400);
    }
    const now = new Date().toISOString();
    db.run(
      `INSERT INTO mkt_analytics_events
       (id, event_name, category, route_path, utm_source, utm_medium, utm_campaign, utm_content, utm_term, referrer_type, data_classification, created_at)
       VALUES (?, ?, 'WEBSITE', ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC_ONLY', ?)`,
      [
        crypto.randomUUID(),
        d.eventName,
        d.routePath.slice(0, 160),
        stripPiiFromUtm(d.utmSource),
        stripPiiFromUtm(d.utmMedium),
        stripPiiFromUtm(d.utmCampaign),
        stripPiiFromUtm(d.utmContent),
        stripPiiFromUtm(d.utmTerm),
        stripPiiFromUtm(d.referrerType),
        now,
      ],
    );
    return c.json({ ok: true, dataClassification: 'SYNTHETIC_ONLY' }, 201);
  });

  // ── Protected Marketing Admin Control Plane (Section 13) ─────────────────
  app.get('/api/admin/marketing/overview', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập Marketing Admin.' }, 403);

    const visits = db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mkt_analytics_events WHERE event_name IN ('page_view', 'landing_view') AND data_classification = 'SYNTHETIC_ONLY'`,
    )?.cnt ?? 0;
    const ctaClicks = db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mkt_analytics_events WHERE event_name = 'cta_clicked' AND data_classification = 'SYNTHETIC_ONLY'`,
    )?.cnt ?? 0;
    const formStarts = db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mkt_analytics_events WHERE event_name = 'form_started' AND data_classification = 'SYNTHETIC_ONLY'`,
    )?.cnt ?? 0;
    const totalSubmissions = db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mkt_funnel_submissions WHERE data_classification = 'SYNTHETIC_ONLY'`,
    )?.cnt ?? 0;
    const uniqueLeads = db.get<{ cnt: number }>(
      `SELECT COUNT(DISTINCT lead_id) AS cnt FROM mkt_funnel_submissions WHERE data_classification = 'SYNTHETIC_ONLY'`,
    )?.cnt ?? 0;
    const dedupCandidates = db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mkt_funnel_submissions WHERE dedup_status = 'DEDUP_CANDIDATE'`,
    )?.cnt ?? 0;
    const qualifiedLeads = db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM leads WHERE public_source_ref = 'WEB_SYNTHETIC_FORM' AND marketing_stage IN ('MARKETING_QUALIFIED_LEAD', 'FIELD_ICP_CONFIRMED', 'PILOT')`,
    )?.cnt ?? 0;
    const actualG1Interviews = db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM interviews WHERE data_classification = 'ACTUAL_FIELD'`,
    )?.cnt ?? 0;
    const actualPayingCustomers = db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM leads WHERE data_classification = 'ACTUAL_FIELD' AND marketing_stage = 'PAYING_CUSTOMER'`,
    )?.cnt ?? 0;

    const spendRow = db.get<{ cash: number; fHours: number; sHours: number }>(
      `SELECT COALESCE(SUM(actual_cash_spend_vnd), 0) AS cash, COALESCE(SUM(founder_hours), 0) AS fHours, COALESCE(SUM(staff_hours), 0) AS sHours FROM mkt_campaigns`,
    );

    const economics = computeMarketingEconomics({
      cashSpendVnd: spendRow?.cash ?? 0,
      founderHours: spendRow?.fHours ?? 0,
      staffHours: spendRow?.sHours ?? 0,
      founderHourlyRateVnd: 250_000,
      staffHourlyRateVnd: 100_000,
      validLeads: uniqueLeads,
      qualifiedLeads,
      completedInterviews: actualG1Interviews,
      payingCustomers: actualPayingCustomers,
    });

    return c.json({
      mode: 'SYNTHETIC_ONLY',
      funnel: {
        measuredVisits: visits,
        ctaClicks,
        formStarts,
        formSubmissions: totalSubmissions,
        validUniqueLeads: uniqueLeads,
        dedupCandidates,
        qualifiedLeads,
        leadConversionRatePct: safeConversionRate(uniqueLeads, visits),
        qualificationRatePct: safeConversionRate(qualifiedLeads, uniqueLeads),
      },
      actualBusinessGuards: {
        actualG1Interviews,
        actualPayingCustomers,
        note: 'Đăng ký website giả lập KHÔNG bao giờ được tính vào G1 (phỏng vấn thực địa) hoặc G4 (doanh thu thực).',
      },
      economics,
      flags: db.all<{ flag_key: string; status: string }>(`SELECT flag_key, status FROM mkt_authorization_flags`),
    });
  });

  app.get('/api/admin/marketing/leads', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const items = db.all(
      `SELECT s.id, s.lead_id, s.dedup_candidate_lead_id, s.inquiry_type, s.organization_name, s.geographic_area,
              s.product_segment, s.main_problem, s.marketing_opt_in, s.utm_source, s.utm_medium, s.utm_campaign,
              s.dedup_status, s.marketing_stage, s.data_classification, s.created_at,
              l.lead_code, l.icp_status, l.stage AS crm_stage
       FROM mkt_funnel_submissions s
       LEFT JOIN leads l ON l.id = s.lead_id
       ORDER BY s.created_at DESC
       LIMIT 200`,
    );
    return c.json({ items });
  });

  app.patch('/api/admin/marketing/leads/:id/stage', async (c) => {
    const user = requireMarketingWrite(c, getAuthUser);
    if (!user) return c.json({ error: 'Chỉ Founder/Field Lead được cập nhật giai đoạn lead.' }, 403);
    const submissionId = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as { marketingStage?: string };
    const allowed = ['PUBLIC_LEAD', 'INBOUND_INTEREST', 'MARKETING_QUALIFIED_LEAD', 'FIELD_ICP_CONFIRMED', 'PILOT'];
    if (!body.marketingStage || !allowed.includes(body.marketingStage)) {
      return c.json({ error: 'Giai đoạn marketing không hợp lệ (không thể tự đặt ACTUAL_INTERVIEW hoặc PAYING_CUSTOMER từ Marketing).' }, 400);
    }
    const sub = db.get<{ lead_id: string }>(`SELECT lead_id FROM mkt_funnel_submissions WHERE id = ?`, [submissionId]);
    if (!sub) return c.json({ error: 'Không tìm thấy bản ghi.' }, 404);
    const now = new Date().toISOString();
    db.run(`UPDATE mkt_funnel_submissions SET marketing_stage = ? WHERE id = ?`, [body.marketingStage, submissionId]);
    if (sub.lead_id) {
      db.run(`UPDATE leads SET marketing_stage = ?, updated_at = ? WHERE id = ?`, [body.marketingStage, now, sub.lead_id]);
      appendMarketingEvent(db, 'marketing.lead_qualified', sub.lead_id, crypto.randomUUID(), 'SYNTHETIC_ONLY', {
        submissionId,
        marketingStage: body.marketingStage,
        actorId: user.id,
      });
    }
    return c.json({ ok: true, submissionId, marketingStage: body.marketingStage });
  });

  app.get('/api/admin/marketing/campaigns', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const items = db.all(`SELECT * FROM mkt_campaigns ORDER BY created_at DESC`);
    return c.json({ items });
  });

  app.post('/api/admin/marketing/campaigns', async (c) => {
    const user = requireMarketingWrite(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền tạo chiến dịch.' }, 403);
    const raw = await c.req.json().catch(() => null);
    const parsed = CampaignCreateSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Thông tin chiến dịch không hợp lệ.' }, 400);
    const d = parsed.data;
    if (d.budgetProposedVnd > 0 && getFlagStatus(db, 'MARKETING_PAID_SPEND') !== 'AUTHORIZED') {
      // Allow recording proposed budget as DRAFT, but budget_authorized_vnd stays 0
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.run(
      `INSERT INTO mkt_campaigns
       (id, code, name, channel, icp, objective, offer_version, landing_page, budget_proposed_vnd, budget_authorized_vnd, actual_cash_spend_vnd, founder_hours, staff_hours, status, utm_source, utm_medium, utm_campaign, utm_content, utm_term, owner_id, data_classification, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, 'SYNTHETIC_ONLY', ?, ?)`,
      [
        id,
        d.code,
        d.name,
        d.channel,
        d.icp,
        d.objective,
        d.offerVersion,
        d.landingPage,
        d.budgetProposedVnd,
        d.founderHours,
        d.staffHours,
        stripPiiFromUtm(d.utmSource),
        stripPiiFromUtm(d.utmMedium),
        stripPiiFromUtm(d.utmCampaign || d.code),
        stripPiiFromUtm(d.utmContent),
        stripPiiFromUtm(d.utmTerm),
        user.id,
        now,
        now,
      ],
    );
    appendMarketingEvent(db, 'marketing.campaign_created', id, crypto.randomUUID(), 'SYNTHETIC_ONLY', { code: d.code, channel: d.channel });
    return c.json({ ok: true, id, status: 'DRAFT', budgetAuthorizedVnd: 0 }, 201);
  });

  app.patch('/api/admin/marketing/campaigns/:id/status', async (c) => {
    const user = requireMarketingWrite(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền cập nhật chiến dịch.' }, 403);
    const id = c.req.param('id');
    const rawBody = await c.req.json().catch(() => null);
    const parsed = CampaignStatusPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: 'Trạng thái hoặc ngân sách chiến dịch không hợp lệ.' }, 400);
    }
    const body = parsed.data;
    const campaign = db.get<{ id: string; budget_authorized_vnd: number; status: string }>(
      `SELECT id, budget_authorized_vnd, status FROM mkt_campaigns WHERE id = ?`,
      [id],
    );
    if (!campaign) return c.json({ error: 'Không tìm thấy chiến dịch.' }, 404);

    if (campaign.status === 'ARCHIVED' && body.status && body.status !== 'ARCHIVED') {
      return c.json({ error: 'Không thể chuyển trạng thái từ ARCHIVED.' }, 409);
    }
    if (body.status === 'ACTIVE' && getFlagStatus(db, 'MARKETING_CAMPAIGN_ACTIVATION') !== 'AUTHORIZED') {
      return c.json({ error: 'MARKETING_CAMPAIGN_ACTIVATION đang ở trạng thái HOLD. Không thể kích hoạt chiến dịch bên ngoài.' }, 403);
    }
    if (typeof body.actualCashSpendVnd === 'number' && body.actualCashSpendVnd > campaign.budget_authorized_vnd) {
      return c.json({ error: 'Chi tiêu marketing không được vượt quá ngân sách đã phê duyệt (budget_authorized_vnd).' }, 403);
    }

    const nextStatus = body.status ?? campaign.status;
    const now = new Date().toISOString();
    db.run(`UPDATE mkt_campaigns SET status = ?, updated_at = ? WHERE id = ?`, [nextStatus, now, id]);
    return c.json({ ok: true, id, status: nextStatus });
  });

  app.get('/api/admin/marketing/content', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const items = db.all(`SELECT * FROM mkt_content_items ORDER BY content_type ASC, updated_at DESC`);
    return c.json({ items });
  });

  app.post('/api/admin/marketing/content', async (c) => {
    const user = requireMarketingWrite(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền tạo nội dung.' }, 403);
    const raw = await c.req.json().catch(() => null);
    const parsed = ContentCreateSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Nội dung không hợp lệ.' }, 400);
    const d = parsed.data;
    if (containsUnsafeHtml(d.title) || containsUnsafeHtml(d.summary) || containsUnsafeHtml(d.bodyMd)) {
      return c.json({ error: 'Từ chối nội dung chứa thẻ HTML/script không an toàn.' }, 400);
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.run(
      `INSERT INTO mkt_content_items
       (id, slug, title, summary, body_md, pillar, content_type, audience, channel, search_intent, keyword_hypothesis, cta, related_offer, claim_verification_status, author, revision, approval_state, publication_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'DRAFT', 'UNPUBLISHED', ?, ?)`,
      [id, d.slug, d.title, d.summary, d.bodyMd, d.pillar, d.contentType, d.audience, d.channel, d.searchIntent, d.keywordHypothesis, d.cta, d.relatedOffer, d.claimVerificationStatus, user.display_name, now, now],
    );
    appendMarketingEvent(db, 'marketing.content_review_required', id, crypto.randomUUID(), 'SYNTHETIC_ONLY', { slug: d.slug });
    return c.json({ ok: true, id, approvalState: 'DRAFT', publicationState: 'UNPUBLISHED' }, 201);
  });

  app.patch('/api/admin/marketing/content/:id/state', async (c) => {
    const user = requireMarketingWrite(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền cập nhật trạng thái nội dung.' }, 403);
    const id = c.req.param('id');
    const rawBody = await c.req.json().catch(() => null);
    const parsed = ContentStatePatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: 'Trạng thái duyệt hoặc xuất bản nội dung không hợp lệ.' }, 400);
    }
    const body = parsed.data;
    const item = db.get<{ id: string; approval_state: string }>(
      `SELECT id, approval_state FROM mkt_content_items WHERE id = ?`,
      [id],
    );
    if (!item) return c.json({ error: 'Không tìm thấy nội dung.' }, 404);

    if (body.publicationState === 'PUBLISHED' || body.approvalState === 'PUBLISHED') {
      if (getFlagStatus(db, 'MARKETING_CONTENT_PUBLICATION') !== 'AUTHORIZED') {
        return c.json({ error: 'MARKETING_CONTENT_PUBLICATION đang ở trạng thái HOLD. Không thể xuất bản công khai.' }, 403);
      }
    }
    const now = new Date().toISOString();
    if (body.approvalState) {
      db.run(`UPDATE mkt_content_items SET approval_state = ?, reviewer = ?, updated_at = ? WHERE id = ?`, [body.approvalState, user.id, now, id]);
    }
    return c.json({ ok: true, id, approvalState: body.approvalState ?? item.approval_state });
  });

  app.get('/api/admin/marketing/seo', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const pages = db.all(`SELECT * FROM mkt_seo_pages ORDER BY route_path ASC`);
    return c.json({
      pages,
      indexingStatus: getFlagStatus(db, 'MARKETING_PUBLIC_DEPLOYMENT') === 'AUTHORIZED' ? 'READY' : 'BLOCKED_LOCAL_PREVIEW',
      searchConsoleChecklist: [
        'Xác minh quyền sở hữu tên miền chính thức sau khi Founder duyệt mua/trỏ DNS',
        'Gỡ header X-Robots-Tag: noindex, nofollow khi MARKETING_PUBLIC_DEPLOYMENT = AUTHORIZED',
        'Nộp /sitemap.xml lên Google Search Console (chưa thực hiện trong SC02-B)',
      ],
    });
  });

  app.get('/api/admin/marketing/experiments', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const items = db.all(`SELECT * FROM mkt_experiments ORDER BY code ASC`);
    return c.json({ items });
  });

  app.get('/api/admin/marketing/referrals', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const items = db.all(`SELECT * FROM mkt_referrals ORDER BY created_at DESC`);
    return c.json({ items });
  });

  app.get('/api/admin/marketing/analytics', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const byEvent = db.all<{ event_name: string; category: string; cnt: number }>(
      `SELECT event_name, category, COUNT(*) AS cnt FROM mkt_analytics_events GROUP BY event_name, category ORDER BY cnt DESC`,
    );
    const bySource = db.all<{ utm_source: string; cnt: number }>(
      `SELECT CASE WHEN utm_source = '' THEN 'DIRECT_UNKNOWN' ELSE utm_source END AS utm_source, COUNT(*) AS cnt
       FROM mkt_funnel_submissions GROUP BY utm_source ORDER BY cnt DESC`,
    );
    return c.json({ byEvent, bySource, dataClassification: 'SYNTHETIC_ONLY' });
  });

  app.get('/api/admin/marketing/economics', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const spendRow = db.get<{ cash: number; fHours: number; sHours: number }>(
      `SELECT COALESCE(SUM(actual_cash_spend_vnd), 0) AS cash, COALESCE(SUM(founder_hours), 0) AS fHours, COALESCE(SUM(staff_hours), 0) AS sHours FROM mkt_campaigns`,
    );
    const uniqueLeads = db.get<{ cnt: number }>(`SELECT COUNT(DISTINCT lead_id) AS cnt FROM mkt_funnel_submissions`)?.cnt ?? 0;
    const qualifiedLeads = db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM mkt_funnel_submissions WHERE marketing_stage = 'MARKETING_QUALIFIED_LEAD'`)?.cnt ?? 0;
    const economics = computeMarketingEconomics({
      cashSpendVnd: spendRow?.cash ?? 0,
      founderHours: spendRow?.fHours ?? 0,
      staffHours: spendRow?.sHours ?? 0,
      founderHourlyRateVnd: 250_000,
      staffHourlyRateVnd: 100_000,
      validLeads: uniqueLeads,
      qualifiedLeads,
      completedInterviews: 0,
      payingCustomers: 0,
    });
    return c.json({
      economics,
      budgetStatus: 'PENDING_FOUNDER_APPROVAL',
      assumptions: 'Giả định chi phí giờ công: Founder 250.000 VNĐ/giờ, Nhân sự 100.000 VNĐ/giờ (ASSUMPTION).',
    });
  });

  app.get('/api/admin/marketing/approvals', (c) => {
    const user = requireMarketingRead(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền truy cập.' }, 403);
    const flags = db.all(`SELECT * FROM mkt_authorization_flags ORDER BY flag_key ASC`);
    return c.json({ flags });
  });

  // ── Marketing-to-Orca Engineering Loop (Section 24) ──────────────────────
  app.post('/api/admin/marketing/feedback-to-orca', async (c) => {
    const user = requireMarketingWrite(c, getAuthUser);
    if (!user) return c.json({ error: 'Không có quyền tạo task kỹ thuật.' }, 403);
    const raw = await c.req.json().catch(() => null);
    const parsed = MarketingFeedbackToOrcaSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Dữ liệu phản hồi kỹ thuật không hợp lệ.' }, 400);

    const d = parsed.data;
    const prob = sanitizeForEngineeringTask(d.problemDescription);
    const repro = sanitizeForEngineeringTask(d.reproductionSteps);
    const exp = sanitizeForEngineeringTask(d.expectedBehavior);

    const now = new Date().toISOString();
    const taskId = crypto.randomUUID();
    const taskCode = `MKT-ENG-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const dbLane = d.lane === 'LANE_B' ? 'LANE_B_PRODUCT_BUSINESS_SECURITY' : 'LANE_A_ADMIN_MAINTENANCE';
    const approvalStatus = d.lane === 'LANE_B' ? 'PENDING_FOUNDER_APPROVAL' : 'PENDING_REVIEW';

    db.run(
      `INSERT INTO engineering_tasks
       (id, task_code, correlation_id, lane, sanitized_problem, scope_reference, affected_module, severity, priority, expected_behavior, acceptance_criteria, reproduction_steps, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'P2', ?, ?, ?, ?, ?)`,
      [
        taskId,
        taskCode,
        crypto.randomUUID(),
        dbLane,
        `[Marketing ${d.issueType}] ${prob.sanitized}`,
        `marketing:${d.affectedRoute}`,
        `marketing:${d.affectedRoute}`,
        d.severity,
        exp.sanitized,
        exp.sanitized,
        repro.sanitized,
        now,
        now,
      ],
    );

    return c.json(
      {
        ok: true,
        taskId,
        taskCode,
        lane: d.lane,
        status: approvalStatus,
        sanitization: {
          hadPii: prob.hadPii || repro.hadPii || exp.hadPii,
          hadInjectionAttempt: prob.hadInjectionAttempt || repro.hadInjectionAttempt || exp.hadInjectionAttempt,
        },
      },
      201,
    );
  });
}
