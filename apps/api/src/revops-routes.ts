import type { Hono, Context } from 'hono';
import type { LocalSqliteDb } from './db.js';
import {
  newId,
  recordAudit,
  recordOperationalEvent,
  pushNotification,
} from './security.js';
import {
  MarketingLeadIngestSchema,
  CreateOpportunitySchema,
  TransitionOpportunityStageSchema,
  CreateSalesActivitySchema,
  CreateSupportTicketSchema,
  LogSupportTimeSchema,
  PostRevenueLedgerSchema,
  CreateCommercialAgreementSchema,
  CreateSubscriptionSchema,
  UpdateSubscriptionStatusSchema,
  CreateCommercialDocumentSchema,
  CreatePaymentVerificationSchema,
  VerifyPaymentSchema,
  RecordChurnSchema,
  CreateExpansionSchema,
  calculateOfferA1Split,
  calculateBundleAllocation,
  reconcileMrrMovements,
  calculateUnitEconomics,
  evaluateCustomerHealth,
  evaluateRetentionCohort,
  evaluateCommercialPreflight,
  evaluateG4Progress,
  evaluateOpcGuardrails,
  sanitizeForEngineeringTask,
  normalizeDuplicateKey,
  type Role,
} from '@sadecbloom/shared';
import type { AuthUser } from './app.js';

type AppEnv = {
  Variables: {
    user: AuthUser;
  };
};

const SELLER_ONBOARDING_STEPS = [
  'Kiểm tra điều kiện & phê duyệt dữ liệu/pháp lý',
  'Xác nhận thỏa thuận thương mại khi được phê duyệt',
  'Khởi tạo tenant khi Seller MVP sẵn sàng',
  'Cấu hình hồ sơ nhà vườn / cơ sở sỉ',
  'Xác minh tài khoản ngân hàng khi VietQR được phê duyệt',
  'Nhập hoặc chuẩn bị danh mục SKU ban đầu (tối đa 50 SKU)',
  'Chuẩn hóa tên sản phẩm và đơn vị địa phương (chậu, giỏ, cây)',
  'Đào tạo chủ cơ sở / người vận hành',
  'Tạo báo giá hợp lệ đầu tiên',
  'Chủ cơ sở duyệt báo giá',
  'Gửi báo giá thực tế cho khách hàng qua luồng được phép',
  'Xác nhận First Value có bằng chứng',
  'Lên lịch rà soát sau onboarding',
];

function requireRoles(c: Context<AppEnv>, allowed: Role[]): Response | null {
  const user = c.get('user');
  if (!allowed.includes(user.role)) {
    return c.json({ error: 'Không có quyền truy cập chức năng RevOps này.' }, 403);
  }
  return null;
}

function isDecisionApproved(db: LocalSqliteDb, decisionCode: string): boolean {
  const row = db.get<{ status: string }>(
    'SELECT status FROM founder_decisions WHERE decision_code = ?',
    [decisionCode]
  );
  return row?.status === 'APPROVED';
}

function syncSubscriptionEntitlementsToSellerTenant(
  db: LocalSqliteDb,
  leadId: string,
  status: string,
  aiQuotaLimit: number | null
): { synced: boolean; tenantId: string | null; effectiveAiQuota: number; manualQuotesAllowed: boolean } {
  const tenant = db.get<{ id: string; plan_tier: string; monthly_ai_quota: number }>(
    'SELECT id, plan_tier, monthly_ai_quota FROM seller_tenants WHERE lead_id = ?',
    [leadId]
  );
  if (!tenant) {
    return { synced: false, tenantId: null, effectiveAiQuota: 0, manualQuotesAllowed: true };
  }
  const safeQuota = Math.min(250, Math.max(0, aiQuotaLimit ?? 100));
  const isAiActive = status === 'ACTIVE' || status === 'TRIAL' || status === 'RENEWAL_DUE';
  const effectiveAiQuota = isAiActive ? safeQuota : 0;
  const planTier = safeQuota >= 250 ? 'PRO_SYNTHETIC' : 'STARTER_SYNTHETIC';
  const tenantStatus = status === 'CANCELLED' || status === 'EXPIRED' ? 'SUSPENDED' : 'ACTIVE';

  db.run(
    `UPDATE seller_tenants
     SET plan_tier = ?, monthly_ai_quota = ?, status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`,
    [planTier, effectiveAiQuota, tenantStatus, tenant.id]
  );

  const currentPeriod = new Date().toISOString().slice(0, 7);
  db.run(
    `UPDATE seller_quota_periods
     SET quota_limit = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE tenant_id = ? AND period_ym = ?`,
    [effectiveAiQuota, tenant.id, currentPeriod]
  );

  return {
    synced: true,
    tenantId: tenant.id,
    effectiveAiQuota,
    // Never lock customer out of viewing data or creating manual quotes during GRACE_PERIOD
    manualQuotesAllowed: true,
  };
}

function ensureCustomerProfile(
  db: LocalSqliteDb,
  leadId: string,
  ownerId: string | null,
  campaignAttribution = 'DIRECT',
  dataClassification: 'SYNTHETIC_ONLY' | 'ACTUAL_FIELD' = 'SYNTHETIC_ONLY'
): void {
  const existing = db.get<{ lead_id: string }>(
    'SELECT lead_id FROM customer_profiles WHERE lead_id = ?',
    [leadId]
  );
  if (!existing) {
    db.run(
      `INSERT INTO customer_profiles (lead_id, assigned_owner_id, campaign_attribution, source_lead_ids_json, data_classification)
       VALUES (?, ?, ?, ?, ?)`,
      [leadId, ownerId, campaignAttribution, JSON.stringify([leadId]), dataClassification]
    );
  }
}

export function registerRevOpsRoutes(app: Hono<AppEnv>, db: LocalSqliteDb): void {
  // --- 1. SC02-B Marketing Lead Ingestion Contract + Local Adapter ---
  app.post('/api/integrations/marketing/v1/leads', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');

    const body = await c.req.json().catch(() => null);
    const parsed = MarketingLeadIngestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu lead marketing không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;
    const dupKey = normalizeDuplicateKey(d.organizationName, d.geographicArea);

    const existing = db.get<{ id: string; lead_code: string }>(
      'SELECT id, lead_code FROM leads WHERE duplicate_key = ?',
      [dupKey]
    );

    if (existing) {
      ensureCustomerProfile(db, existing.id, user.id, d.campaignAttribution, d.dataClassification);
      recordOperationalEvent(db, {
        entityType: 'CUSTOMER',
        entityId: existing.id,
        action: 'marketing.lead_deduplicated',
        actorId: user.id,
        actorRole: user.role,
        summary: `Lead marketing trùng khớp đã gộp vào ${existing.lead_code} (không nhân bản tổ chức)`,
      });
      return c.json({
        leadId: existing.id,
        leadCode: existing.lead_code,
        deduplicated: true,
        integrationMode: 'LOCAL_ADAPTER_V1',
      });
    }

    const leadId = newId('lead');
    const leadCode = `MKT-${Math.floor(1000 + Math.random() * 9000)}`;
    db.transaction(() => {
      db.run(
        `INSERT INTO leads (
          id, lead_code, organization_name, organization_type, business_side,
          public_source_ref, geographic_area, product_segment, duplicate_key, data_classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          leadId,
          leadCode,
          d.organizationName,
          d.organizationType,
          d.businessSide,
          d.publicSourceRef,
          d.geographicArea,
          d.productSegment,
          dupKey,
          d.dataClassification,
        ]
      );
      ensureCustomerProfile(db, leadId, user.id, d.campaignAttribution, d.dataClassification);
      recordOperationalEvent(db, {
        entityType: 'CUSTOMER',
        entityId: leadId,
        action: 'marketing.lead_ingested',
        actorId: user.id,
        actorRole: user.role,
        summary: `Tiếp nhận lead marketing ${leadCode} (${d.campaignAttribution})`,
      });
    });

    return c.json(
      {
        leadId,
        leadCode,
        deduplicated: false,
        integrationMode: 'LOCAL_ADAPTER_V1',
      },
      201
    );
  });

  // --- 2. Customer 360 ---
  app.get('/api/revops/customers', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');

    const baseQuery = `
      SELECT l.id, l.lead_code, l.organization_name, l.business_side, l.geographic_area,
             l.icp_status, l.data_classification, l.assigned_staff_id,
             COALESCE(cp.lifecycle_stage, 'PUBLIC_PROSPECT') AS lifecycle_stage,
             COALESCE(cp.campaign_attribution, 'DIRECT') AS campaign_attribution,
             cp.assigned_owner_id,
             (SELECT health_state FROM customer_health_snapshots h WHERE h.lead_id = l.id ORDER BY h.created_at DESC LIMIT 1) AS health_state
      FROM leads l
      LEFT JOIN customer_profiles cp ON cp.lead_id = l.id
    `;

    const items =
      user.role === 'FIELD_AGENT'
        ? db.all(`${baseQuery} WHERE l.assigned_staff_id = ? OR cp.assigned_owner_id = ? ORDER BY l.created_at DESC`, [
            user.id,
            user.id,
          ])
        : db.all(`${baseQuery} ORDER BY l.created_at DESC`);

    return c.json({ items });
  });

  app.get('/api/revops/customers/:id', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');
    const leadId = c.req.param('id');

    const lead = db.get<Record<string, unknown>>('SELECT * FROM leads WHERE id = ?', [leadId]);
    if (!lead) return c.json({ error: 'Không tìm thấy khách hàng.' }, 404);

    ensureCustomerProfile(
      db,
      leadId,
      (lead.assigned_staff_id as string | null) ?? null,
      'DIRECT',
      (lead.data_classification as 'SYNTHETIC_ONLY' | 'ACTUAL_FIELD') ?? 'SYNTHETIC_ONLY'
    );
    const profile = db.get<Record<string, unknown>>('SELECT * FROM customer_profiles WHERE lead_id = ?', [leadId]);

    if (
      user.role === 'FIELD_AGENT' &&
      lead.assigned_staff_id !== user.id &&
      profile?.assigned_owner_id !== user.id
    ) {
      recordAudit(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'CUSTOMER_360_ACCESS',
        resourceType: 'CUSTOMER',
        resourceId: leadId,
        outcome: 'DENIED',
      });
      return c.json({ error: 'Không có quyền xem hồ sơ khách hàng không được phân công.' }, 403);
    }

    const interviews = db.all('SELECT * FROM interviews WHERE lead_id = ? ORDER BY created_at DESC', [leadId]);
    const wtpObservations = db.all('SELECT * FROM wtp_observations WHERE lead_id = ? ORDER BY created_at DESC', [leadId]);
    const opportunities = db.all('SELECT * FROM opportunities WHERE lead_id = ? ORDER BY created_at DESC', [leadId]);
    const activities = db.all('SELECT * FROM sales_activities WHERE lead_id = ? ORDER BY created_at DESC', [leadId]);
    const pilots = db.all('SELECT * FROM pilot_plans WHERE lead_id = ? ORDER BY created_at DESC', [leadId]);
    const onboarding = db.get<Record<string, unknown>>(
      'SELECT * FROM onboarding_instances WHERE lead_id = ? ORDER BY created_at DESC LIMIT 1',
      [leadId]
    );
    const onboardingSteps = onboarding
      ? db.all('SELECT * FROM onboarding_steps WHERE onboarding_id = ? ORDER BY step_number ASC', [
          String(onboarding.id),
        ])
      : [];
    const csPlan = db.get('SELECT * FROM customer_success_plans WHERE lead_id = ?', [leadId]);
    const supportTickets = db.all('SELECT * FROM support_tickets WHERE lead_id = ? ORDER BY created_at DESC', [leadId]);
    const healthSnapshots = db.all(
      'SELECT * FROM customer_health_snapshots WHERE lead_id = ? ORDER BY created_at DESC LIMIT 10',
      [leadId]
    );
    const subscriptions = db.all('SELECT * FROM subscriptions WHERE lead_id = ? ORDER BY created_at DESC', [leadId]);
    const renewals = db.all('SELECT * FROM renewal_records WHERE lead_id = ? ORDER BY created_at DESC', [leadId]);
    const ledgerEntries = db.all('SELECT * FROM revenue_ledger_entries WHERE lead_id = ? ORDER BY created_at DESC', [
      leadId,
    ]);

    return c.json({
      customer: lead,
      profile,
      interviews,
      wtpObservations,
      opportunities,
      activities,
      pilots,
      onboarding: onboarding ? { ...onboarding, steps: onboardingSteps } : null,
      csPlan: csPlan ?? null,
      supportTickets,
      healthSnapshots,
      subscriptions,
      renewals,
      ledgerEntries,
    });
  });

  // --- 3. Sales Pipeline & Opportunities ---
  app.get('/api/revops/opportunities', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');

    const sql = `
      SELECT o.*, l.organization_name, l.lead_code, l.business_side, u.display_name AS owner_name
      FROM opportunities o
      JOIN leads l ON l.id = o.lead_id
      JOIN users u ON u.id = o.owner_id
    `;
    const items =
      user.role === 'FIELD_AGENT'
        ? db.all(`${sql} WHERE o.owner_id = ? ORDER BY o.updated_at DESC`, [user.id])
        : db.all(`${sql} ORDER BY o.updated_at DESC`);
    return c.json({ items });
  });

  app.post('/api/revops/opportunities', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');

    const body = await c.req.json().catch(() => null);
    const parsed = CreateOpportunitySchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu cơ hội bán hàng không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;
    const lead = db.get<{ id: string; assigned_staff_id: string | null }>(
      'SELECT id, assigned_staff_id FROM leads WHERE id = ?',
      [d.leadId]
    );
    if (!lead) return c.json({ error: 'Không tìm thấy tổ chức/lead.' }, 404);
    if (user.role === 'FIELD_AGENT' && (lead.assigned_staff_id !== user.id || d.ownerId !== user.id)) {
      return c.json({ error: 'Nhân sự chỉ được tạo cơ hội cho khách hàng được phân công cho chính mình.' }, 403);
    }

    const oppId = newId('opp');
    const oppCode = `OPP-${Math.floor(1000 + Math.random() * 9000)}`;
    db.transaction(() => {
      ensureCustomerProfile(db, d.leadId, d.ownerId, 'DIRECT', d.dataClassification);
      db.run(
        `INSERT INTO opportunities (
          id, opportunity_code, lead_id, owner_id, priority, primary_use_case,
          offer_version_id, estimated_one_time_vnd, estimated_recurring_vnd,
          probability_hypothesis, next_action, next_action_deadline, data_classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          oppId,
          oppCode,
          d.leadId,
          d.ownerId,
          d.priority,
          d.primaryUseCase,
          d.offerVersionId ?? null,
          d.estimatedOneTimeVnd,
          d.estimatedRecurringVnd,
          d.probabilityHypothesis,
          d.nextAction,
          d.nextActionDeadline ?? null,
          d.dataClassification,
        ]
      );
      db.run(
        `INSERT INTO opportunity_stage_history (id, opportunity_id, from_stage, to_stage, changed_by, reason)
         VALUES (?, ?, NULL, 'NEW_LEAD', ?, 'Khởi tạo cơ hội')`,
        [newId('osh'), oppId, user.id]
      );
      recordOperationalEvent(db, {
        entityType: 'OPPORTUNITY',
        entityId: oppId,
        action: 'sales.opportunity_created',
        actorId: user.id,
        actorRole: user.role,
        summary: `Tạo cơ hội ${oppCode} (${d.primaryUseCase})`,
      });
    });

    const created = db.get('SELECT * FROM opportunities WHERE id = ?', [oppId]);
    return c.json({ opportunity: created }, 201);
  });

  app.patch('/api/revops/opportunities/:id/stage', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');
    const oppId = c.req.param('id');

    const body = await c.req.json().catch(() => null);
    const parsed = TransitionOpportunityStageSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu chuyển giai đoạn không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;

    const opp = db.get<{
      id: string;
      opportunity_code: string;
      lead_id: string;
      owner_id: string;
      stage: string;
      data_classification: string;
      version: number;
    }>('SELECT * FROM opportunities WHERE id = ?', [oppId]);
    if (!opp) return c.json({ error: 'Không tìm thấy cơ hội.' }, 404);

    if (user.role === 'FIELD_AGENT' && opp.owner_id !== user.id) {
      return c.json({ error: 'Không có quyền cập nhật cơ hội của nhân sự khác.' }, 403);
    }
    if (opp.version !== d.version) {
      return c.json({ error: 'Xung đột phiên bản (concurrent edit detected). Vui lòng tải lại.' }, 409);
    }

    // Evidence gates — drag-and-drop cannot bypass validation
    const stagesRequiringEvidence = new Set([
      'PAIN_CONFIRMED',
      'WTP_VALIDATION',
      'PILOT_INTEREST',
      'PILOT_READY',
      'OFFER_PROPOSED',
      'CLOSED_WON',
    ]);
    if (stagesRequiringEvidence.has(d.toStage) && !d.evidenceRef.trim()) {
      return c.json({ error: `Chuyển sang ${d.toStage} bắt buộc phải có mã bằng chứng (evidenceRef).` }, 400);
    }
    if (d.toStage === 'CLOSED_LOST' && !(d.lostReason ?? '').trim()) {
      return c.json({ error: 'Chuyển sang CLOSED_LOST bắt buộc phải ghi lý do mất deal.' }, 400);
    }
    if (d.toStage === 'ON_HOLD' && !(d.holdReason ?? '').trim()) {
      return c.json({ error: 'Chuyển sang ON_HOLD bắt buộc phải ghi lý do tạm dừng.' }, 400);
    }

    // CLOSED_WON in ACTUAL_FIELD requires COMMERCIAL_PAYMENT approval + FOUNDER role
    if (d.toStage === 'CLOSED_WON' && opp.data_classification === 'ACTUAL_FIELD') {
      if (user.role !== 'FOUNDER' || !isDecisionApproved(db, 'COMMERCIAL_PAYMENT')) {
        recordAudit(db, {
          actorId: user.id,
          actorRole: user.role,
          action: 'OPPORTUNITY_CLOSED_WON_ACTUAL',
          resourceType: 'OPPORTUNITY',
          resourceId: oppId,
          outcome: 'DENIED',
        });
        return c.json(
          { error: 'CLOSED_WON ở chế độ thực tế bị chặn: COMMERCIAL_PAYMENT đang HOLD hoặc thiếu quyền Founder.' },
          403
        );
      }
    }

    // W4 disabled while COMMERCIAL_PAYMENT is HOLD in actual mode
    if (d.wtpLevel === 'W4' && opp.data_classification === 'ACTUAL_FIELD' && !isDecisionApproved(db, 'COMMERCIAL_PAYMENT')) {
      return c.json({ error: 'Mức WTP W4 bị khóa khi COMMERCIAL_PAYMENT đang HOLD.' }, 403);
    }

    db.transaction(() => {
      const res = db.run(
        `UPDATE opportunities
         SET stage = ?, wtp_level = COALESCE(?, wtp_level),
             wtp_evidence_ref = CASE WHEN ? != '' THEN ? ELSE wtp_evidence_ref END,
             lost_reason = COALESCE(?, lost_reason),
             hold_reason = COALESCE(?, hold_reason),
             stage_entered_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
             version = version + 1,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND version = ?`,
        [
          d.toStage,
          d.wtpLevel ?? null,
          d.evidenceRef,
          d.evidenceRef,
          d.lostReason ?? null,
          d.holdReason ?? null,
          oppId,
          d.version,
        ]
      );
      if (res.changes === 0) {
        throw new Error('CONFLICT');
      }
      db.run(
        `INSERT INTO opportunity_stage_history (id, opportunity_id, from_stage, to_stage, changed_by, evidence_ref, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [newId('osh'), oppId, opp.stage, d.toStage, user.id, d.evidenceRef, d.reason]
      );
      recordOperationalEvent(db, {
        entityType: 'OPPORTUNITY',
        entityId: oppId,
        action: 'sales.stage_changed',
        actorId: user.id,
        actorRole: user.role,
        summary: `${opp.opportunity_code}: ${opp.stage} → ${d.toStage}`,
      });
    });

    const updated = db.get('SELECT * FROM opportunities WHERE id = ?', [oppId]);
    return c.json({ opportunity: updated });
  });

  app.patch('/api/revops/opportunities/:id/owner', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const oppId = c.req.param('id');
    const body = (await c.req.json().catch(() => null)) as { ownerId?: string } | null;
    if (!body?.ownerId) return c.json({ error: 'Thiếu ownerId.' }, 400);

    const opp = db.get<{ id: string; lead_id: string }>('SELECT id, lead_id FROM opportunities WHERE id = ?', [oppId]);
    if (!opp) return c.json({ error: 'Không tìm thấy cơ hội.' }, 404);

    db.transaction(() => {
      db.run(
        `UPDATE opportunities SET owner_id = ?, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
        [body.ownerId!, oppId]
      );
      db.run(`UPDATE customer_profiles SET assigned_owner_id = ? WHERE lead_id = ?`, [body.ownerId!, opp.lead_id]);
    });
    return c.json({ ok: true, ownerId: body.ownerId });
  });

  // --- 4. Sales Activities & Follow-ups ---
  app.get('/api/revops/activities', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');
    const items =
      user.role === 'FIELD_AGENT'
        ? db.all('SELECT * FROM sales_activities WHERE owner_id = ? ORDER BY created_at DESC LIMIT 100', [user.id])
        : db.all('SELECT * FROM sales_activities ORDER BY created_at DESC LIMIT 100');
    return c.json({ items });
  });

  app.post('/api/revops/activities', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');

    const body = await c.req.json().catch(() => null);
    const parsed = CreateSalesActivitySchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu hoạt động bán hàng không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;
    if (user.role === 'FIELD_AGENT') {
      if (d.ownerId !== user.id) {
        return c.json({ error: 'Nhân sự không được gán hoạt động cho người khác.' }, 403);
      }
      if (d.opportunityId) {
        const opp = db.get<{ id: string; owner_id: string }>(
          `SELECT id, owner_id FROM opportunities WHERE id = ?`,
          [d.opportunityId]
        );
        if (!opp || opp.owner_id !== user.id) {
          return c.json({ error: 'Nhân sự không có quyền cập nhật cơ hội bán hàng này.' }, 403);
        }
      } else {
        const assigned = db.get<{ id: string }>(
          `SELECT id FROM assignments WHERE lead_id = ? AND staff_id = ? LIMIT 1`,
          [d.leadId, user.id]
        );
        if (!assigned) {
          return c.json({ error: 'Nhân sự chỉ được ghi nhận hoạt động cho vựa được phân công.' }, 403);
        }
      }
    }
    const id = newId('act');

    db.transaction(() => {
      db.run(
        `INSERT INTO sales_activities (
          id, lead_id, opportunity_id, owner_id, activity_type, summary, outcome,
          draft_message, next_action, due_at, founder_decision_requested, data_classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          d.leadId,
          d.opportunityId ?? null,
          d.ownerId,
          d.activityType,
          d.summary,
          d.outcome,
          d.draftMessage,
          d.nextAction,
          d.dueAt ?? null,
          d.founderDecisionRequested ? 1 : 0,
          d.dataClassification,
        ]
      );
      if (d.opportunityId) {
        db.run(
          `UPDATE opportunities
           SET next_action = CASE WHEN ? != '' THEN ? ELSE next_action END,
               next_action_deadline = COALESCE(?, next_action_deadline),
               last_activity_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
               version = version + 1,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
          [d.nextAction, d.nextAction, d.dueAt ?? null, d.opportunityId]
        );
      }
      recordOperationalEvent(db, {
        entityType: 'SALES_ACTIVITY',
        entityId: id,
        action: 'sales.activity_completed',
        actorId: user.id,
        actorRole: user.role,
        summary: `Hoạt động ${d.activityType}: ${d.summary}`,
      });
    });

    const created = db.get('SELECT * FROM sales_activities WHERE id = ?', [id]);
    return c.json({ activity: created }, 201);
  });

  app.get('/api/revops/follow-ups', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');
    const nowIso = new Date().toISOString();
    const baseSql = `
      SELECT a.*, l.organization_name, u.display_name AS owner_name,
             CASE WHEN a.due_at IS NOT NULL AND a.due_at < ? AND a.status = 'OPEN' THEN 1 ELSE 0 END AS is_overdue
      FROM sales_activities a
      JOIN leads l ON l.id = a.lead_id
      JOIN users u ON u.id = a.owner_id
      WHERE a.status IN ('OPEN', 'ESCALATED', 'BLOCKED')
    `;
    const items =
      user.role === 'FIELD_AGENT'
        ? db.all(`${baseSql} AND a.owner_id = ? ORDER BY is_overdue DESC, a.due_at ASC`, [nowIso, user.id])
        : db.all(`${baseSql} ORDER BY is_overdue DESC, a.due_at ASC`, [nowIso]);
    return c.json({ items });
  });

  // --- 5. Versioned Offers ---
  app.get('/api/revops/offers', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const items = db.all('SELECT * FROM offer_versions ORDER BY offer_type ASC, offer_code ASC');
    return c.json({ items });
  });

  // --- 6. Pilot Readiness & Approval ---
  app.post('/api/revops/pilots', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body?.leadId || !body?.opportunityId) {
      return c.json({ error: 'Thiếu leadId hoặc opportunityId.' }, 400);
    }
    const id = newId('plt');
    db.run(
      `INSERT INTO pilot_plans (
        id, lead_id, opportunity_id, support_owner_id, icp_confirmed, discovery_evidence_ref,
        use_case_documented, customer_role_identified, pilot_objective, pilot_scope,
        product_readiness_verified, legal_data_clearance_verified, founder_authorized,
        success_criteria, exit_conditions, data_classification
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        String(body.leadId),
        String(body.opportunityId),
        String(body.supportOwnerId ?? user.id),
        body.icpConfirmed ? 1 : 0,
        String(body.discoveryEvidenceRef ?? ''),
        String(body.useCaseDocumented ?? ''),
        String(body.customerRoleIdentified ?? ''),
        String(body.pilotObjective ?? ''),
        String(body.pilotScope ?? ''),
        body.productReadinessVerified ? 1 : 0,
        body.legalDataClearanceVerified ? 1 : 0,
        body.founderAuthorized && user.role === 'FOUNDER' ? 1 : 0,
        String(body.successCriteria ?? ''),
        String(body.exitConditions ?? ''),
        body.dataClassification === 'ACTUAL_FIELD' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY',
      ]
    );
    return c.json({ pilot: db.get('SELECT * FROM pilot_plans WHERE id = ?', [id]) }, 201);
  });

  app.post('/api/revops/pilots/:id/activate', (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const id = c.req.param('id');
    const pilot = db.get<Record<string, unknown>>('SELECT * FROM pilot_plans WHERE id = ?', [id]);
    if (!pilot) return c.json({ error: 'Không tìm thấy kế hoạch pilot.' }, 404);

    if (
      !pilot.icp_confirmed ||
      !pilot.product_readiness_verified ||
      !pilot.legal_data_clearance_verified ||
      !pilot.founder_authorized
    ) {
      return c.json(
        {
          error:
            'Không thể kích hoạt pilot: thiếu điều kiện bắt buộc (ICP, product readiness, legal/data clearance, hoặc Founder authorization).',
        },
        403
      );
    }

    db.run(`UPDATE pilot_plans SET status = 'ACTIVE', version = version + 1 WHERE id = ?`, [id]);
    return c.json({ pilot: db.get('SELECT * FROM pilot_plans WHERE id = ?', [id]) });
  });

  // --- 7. Onboarding OS & First Value Contract ---
  app.get('/api/revops/onboarding', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');
    const baseSql = `
      SELECT oi.*, l.organization_name, l.lead_code, u.display_name AS owner_name,
             (SELECT COUNT(*) FROM onboarding_steps os WHERE os.onboarding_id = oi.id AND os.status = 'COMPLETED') AS completed_steps,
             (SELECT COUNT(*) FROM onboarding_steps os WHERE os.onboarding_id = oi.id) AS total_steps
      FROM onboarding_instances oi
      JOIN leads l ON l.id = oi.lead_id
      JOIN users u ON u.id = oi.owner_id
    `;
    const items =
      user.role === 'FIELD_AGENT'
        ? db.all(`${baseSql} WHERE oi.owner_id = ? OR l.assigned_staff_id = ? ORDER BY oi.created_at DESC`, [
            user.id,
            user.id,
          ])
        : db.all(`${baseSql} ORDER BY oi.created_at DESC`);
    return c.json({ items });
  });

  app.post('/api/revops/onboarding', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const body = (await c.req.json().catch(() => null)) as {
      leadId?: string;
      ownerId?: string;
      skuCount?: number;
      actualFounderHours?: number;
      actualStaffHours?: number;
      directCashCostVnd?: number;
      dataClassification?: 'SYNTHETIC_ONLY' | 'ACTUAL_FIELD';
    } | null;
    if (!body?.leadId) return c.json({ error: 'Thiếu leadId.' }, 400);

    const id = newId('onb');
    db.transaction(() => {
      db.run(
        `INSERT INTO onboarding_instances (
          id, lead_id, owner_id, status, started_at, sku_count,
          actual_founder_hours, actual_staff_hours, direct_cash_cost_vnd, data_classification
        ) VALUES (?, ?, ?, 'IN_PROGRESS', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?, ?, ?, ?, ?)`,
        [
          id,
          body.leadId!,
          body.ownerId ?? user.id,
          body.skuCount ?? 50,
          body.actualFounderHours ?? 0,
          body.actualStaffHours ?? 0,
          body.directCashCostVnd ?? 0,
          body.dataClassification ?? 'SYNTHETIC_ONLY',
        ]
      );
      SELLER_ONBOARDING_STEPS.forEach((title, idx) => {
        db.run(
          `INSERT INTO onboarding_steps (id, onboarding_id, step_number, title) VALUES (?, ?, ?, ?)`,
          [newId('ost'), id, idx + 1, title]
        );
      });
      recordOperationalEvent(db, {
        entityType: 'ONBOARDING',
        entityId: id,
        action: 'customer.onboarding_started',
        actorId: user.id,
        actorRole: user.role,
        summary: `Bắt đầu onboarding cho lead ${body.leadId}`,
      });
    });

    const instance = db.get('SELECT * FROM onboarding_instances WHERE id = ?', [id]);
    const steps = db.all('SELECT * FROM onboarding_steps WHERE onboarding_id = ? ORDER BY step_number ASC', [id]);
    return c.json({ onboarding: { ...instance, steps } }, 201);
  });

  app.patch('/api/revops/onboarding/:id/steps/:stepNumber', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');
    const id = c.req.param('id');
    const ownerRow = db.get<{ owner_id: string }>('SELECT owner_id FROM onboarding_instances WHERE id = ?', [id]);
    if (!ownerRow) return c.json({ error: 'Không tìm thấy hồ sơ onboarding.' }, 404);
    if (user.role === 'FIELD_AGENT' && ownerRow.owner_id !== user.id) {
      return c.json({ error: 'Không có quyền cập nhật bước onboarding không được phân công.' }, 403);
    }
    const stepNumber = Number(c.req.param('stepNumber'));
    const body = (await c.req.json().catch(() => null)) as {
      status?: string;
      evidenceRef?: string;
      actualFounderHours?: number;
      actualStaffHours?: number;
      directCashCostVnd?: number;
    } | null;

    db.transaction(() => {
      db.run(
        `UPDATE onboarding_steps
         SET status = COALESCE(?, status),
             evidence_ref = COALESCE(?, evidence_ref),
             completed_at = CASE WHEN ? = 'COMPLETED' THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE completed_at END
         WHERE onboarding_id = ? AND step_number = ?`,
        [body?.status ?? null, body?.evidenceRef ?? null, body?.status ?? '', id, stepNumber]
      );
      if (
        body?.actualFounderHours !== undefined ||
        body?.actualStaffHours !== undefined ||
        body?.directCashCostVnd !== undefined
      ) {
        db.run(
          `UPDATE onboarding_instances
           SET actual_founder_hours = COALESCE(?, actual_founder_hours),
               actual_staff_hours = COALESCE(?, actual_staff_hours),
               direct_cash_cost_vnd = COALESCE(?, direct_cash_cost_vnd),
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
          [
            body.actualFounderHours ?? null,
            body.actualStaffHours ?? null,
            body.directCashCostVnd ?? null,
            id,
          ]
        );
      }
    });

    const instance = db.get<{
      actual_founder_hours: number;
      actual_staff_hours: number;
      direct_cash_cost_vnd: number;
    }>('SELECT * FROM onboarding_instances WHERE id = ?', [id]);
    const totalEconomicCostVnd = instance
      ? Math.round((instance.actual_founder_hours + instance.actual_staff_hours) * 100_000) +
        instance.direct_cash_cost_vnd
      : 0;
    return c.json({ ok: true, onboarding: instance, totalEconomicCostVnd });
  });

  app.post('/api/revops/onboarding/:id/first-value', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => null)) as {
      eventType?: string;
      evidenceRef?: string;
    } | null;

    const allowed = new Set(['SHARED_APPROVED_QUOTE', 'SYNTHETIC_SHARED_APPROVED_QUOTE']);
    if (!body?.eventType || !allowed.has(body.eventType) || !(body.evidenceRef ?? '').trim()) {
      return c.json(
        {
          error:
            'First Value không hợp lệ: đăng nhập, bản nháp hoặc PDF giả lập không được tính là First Value. Cần báo giá đã duyệt và gửi thực tế kèm bằng chứng.',
        },
        400
      );
    }

    const onb = db.get<{ id: string; data_classification: string }>(
      'SELECT id, data_classification FROM onboarding_instances WHERE id = ?',
      [id]
    );
    if (!onb) return c.json({ error: 'Không tìm thấy hồ sơ onboarding.' }, 404);

    if (onb.data_classification === 'ACTUAL_FIELD' && body.eventType !== 'SHARED_APPROVED_QUOTE') {
      return c.json({ error: 'Dữ liệu thực tế không được dùng First Value giả lập.' }, 400);
    }

    db.run(
      `UPDATE onboarding_instances
       SET first_value_verified_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           first_value_evidence_ref = ?,
           first_value_type = ?,
           status = 'COMPLETED',
           version = version + 1,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [body.evidenceRef!, body.eventType, id]
    );
    recordOperationalEvent(db, {
      entityType: 'ONBOARDING',
      entityId: id,
      action: 'customer.first_value_verified',
      actorId: user.id,
      actorRole: user.role,
      summary: `Xác nhận First Value (${body.eventType}) cho onboarding ${id}`,
    });

    return c.json({ onboarding: db.get('SELECT * FROM onboarding_instances WHERE id = ?', [id]) });
  });

  // --- 8. Support Desk & Feedback-to-Orca ---
  app.get('/api/revops/support/tickets', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');
    const baseSql = `
      SELECT t.*, l.organization_name,
             COALESCE((SELECT SUM(minutes_spent) FROM support_time_entries ste WHERE ste.ticket_id = t.id), 0) AS total_minutes
      FROM support_tickets t
      JOIN leads l ON l.id = t.lead_id
    `;
    const items =
      user.role === 'FIELD_AGENT'
        ? db.all(`${baseSql} WHERE t.owner_id = ? OR l.assigned_staff_id = ? ORDER BY t.escalated DESC, t.created_at DESC`, [
            user.id,
            user.id,
          ])
        : db.all(`${baseSql} ORDER BY t.escalated DESC, t.created_at DESC`);
    return c.json({ items });
  });

  app.post('/api/revops/support/tickets', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');
    const body = await c.req.json().catch(() => null);
    const parsed = CreateSupportTicketSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu ticket hỗ trợ không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;
    const id = newId('tkt');
    const code = `SUP-${Math.floor(1000 + Math.random() * 9000)}`;
    const isCritical = d.priority === 'P0' || d.priority === 'P1';

    db.transaction(() => {
      db.run(
        `INSERT INTO support_tickets (
          id, ticket_code, lead_id, owner_id, reported_by, category, priority,
          summary, evidence_ref, escalated, data_classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          code,
          d.leadId,
          d.ownerId ?? user.id,
          user.id,
          d.category,
          d.priority,
          d.summary,
          d.evidenceRef,
          isCritical ? 1 : 0,
          d.dataClassification,
        ]
      );
      recordOperationalEvent(db, {
        entityType: 'SUPPORT_TICKET',
        entityId: id,
        action: isCritical ? 'support.ticket_escalated' : 'support.ticket_created',
        actorId: user.id,
        actorRole: user.role,
        summary: `${isCritical ? '[KHẨN] ' : ''}${code} (${d.priority}/${d.category}): ${d.summary}`,
      });
      if (isCritical) {
        const founder = db.get<{ id: string }>(`SELECT id FROM users WHERE role = 'FOUNDER' LIMIT 1`);
        if (founder) {
          pushNotification(db, {
            userId: founder.id,
            dedupeKey: `support-esc-${id}`,
            eventType: 'SUPPORT_ESCALATION',
            title: `Cảnh báo ticket ${d.priority}: ${code}`,
            body: d.summary,
            entityType: 'SUPPORT_TICKET',
            entityId: id,
          });
        }
      }
    });

    return c.json({ ticket: db.get('SELECT * FROM support_tickets WHERE id = ?', [id]) }, 201);
  });

  app.post('/api/revops/support/tickets/:id/time', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT']);
    if (denied) return denied;
    const user = c.get('user');
    const ticketId = c.req.param('id');
    const ticket = db.get<{ id: string; lead_id: string; owner_id: string | null }>(
      'SELECT id, lead_id, owner_id FROM support_tickets WHERE id = ?',
      [ticketId]
    );
    if (!ticket) return c.json({ error: 'Không tìm thấy ticket.' }, 404);
    if (user.role === 'FIELD_AGENT' && ticket.owner_id !== user.id) {
      return c.json({ error: 'Không có quyền ghi nhận thời gian cho ticket không được phân công.' }, 403);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = LogSupportTimeSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu thời gian hỗ trợ không hợp lệ.' }, 400);

    const entryId = newId('ste');
    db.run(
      `INSERT INTO support_time_entries (id, ticket_id, lead_id, staff_id, minutes_spent, hourly_rate_vnd, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [entryId, ticketId, ticket.lead_id, user.id, parsed.data.minutesSpent, parsed.data.hourlyRateVnd, parsed.data.note]
    );
    const costVnd = Math.round((parsed.data.minutesSpent / 60) * parsed.data.hourlyRateVnd);
    return c.json({ id: entryId, minutesSpent: parsed.data.minutesSpent, costVnd }, 201);
  });

  app.post('/api/revops/support/tickets/:id/to-engineering', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const ticketId = c.req.param('id');
    const ticket = db.get<{
      id: string;
      ticket_code: string;
      category: string;
      priority: string;
      summary: string;
      evidence_ref: string;
    }>('SELECT * FROM support_tickets WHERE id = ?', [ticketId]);
    if (!ticket) return c.json({ error: 'Không tìm thấy ticket.' }, 404);

    const { sanitized, hadPii, hadInjectionAttempt } = sanitizeForEngineeringTask(
      `[${ticket.category}] ${ticket.summary}`
    );
    const taskId = newId('eng');
    const taskCode = `REV-ENG-${Math.floor(1000 + Math.random() * 9000)}`;
    const correlationId = newId('cor');

    db.transaction(() => {
      db.run(
        `INSERT INTO engineering_tasks (
          id, task_code, lane, sanitized_problem, evidence_ids_json, scope_reference,
          severity, priority, expected_behavior, acceptance_criteria, affected_module,
          approval_status, delivery_status, correlation_id
        ) VALUES (?, ?, 'LANE_B_PRODUCT_BUSINESS_SECURITY', ?, ?, ?, ?, ?, ?, ?, 'revops', 'PENDING', 'PROPOSED', ?)`,
        [
          taskId,
          taskCode,
          sanitized,
          JSON.stringify([ticket.ticket_code, ticket.evidence_ref].filter(Boolean)),
          `support_ticket:${ticket.ticket_code}`,
          ticket.priority === 'P0' ? 'CRITICAL' : ticket.priority === 'P1' ? 'HIGH' : 'MEDIUM',
          ticket.priority,
          'Khắc phục lỗi quy trình khách hàng đã xác minh bằng fixture giả lập.',
          'Regression test pass, không rò rỉ PII, giữ nguyên ranh giới phân quyền.',
          correlationId,
        ]
      );
      db.run(`UPDATE support_tickets SET engineering_task_id = ?, status = 'WAITING_ENGINEERING' WHERE id = ?`, [
        taskId,
        ticketId,
      ]);
    });

    return c.json(
      {
        task: db.get('SELECT * FROM engineering_tasks WHERE id = ?', [taskId]),
        sanitization: { hadPii, hadInjectionAttempt },
      },
      201
    );
  });

  // --- 9. Customer Health ---
  app.get('/api/revops/health', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR']);
    if (denied) return denied;
    const user = c.get('user');
    const baseSql = `
      SELECT l.id AS lead_id, l.lead_code, l.organization_name,
             COALESCE((SELECT health_state FROM customer_health_snapshots h WHERE h.lead_id = l.id ORDER BY h.created_at DESC LIMIT 1), 'UNKNOWN') AS health_state,
             (SELECT score FROM customer_health_snapshots h WHERE h.lead_id = l.id ORDER BY h.created_at DESC LIMIT 1) AS score,
             (SELECT reasons_json FROM customer_health_snapshots h WHERE h.lead_id = l.id ORDER BY h.created_at DESC LIMIT 1) AS reasons_json
      FROM leads l
    `;
    const items =
      user.role === 'FIELD_AGENT'
        ? db.all(`${baseSql} WHERE l.assigned_staff_id = ? ORDER BY l.created_at DESC`, [user.id])
        : db.all(`${baseSql} ORDER BY l.created_at DESC`);
    return c.json({ items });
  });

  app.post('/api/revops/health/:leadId/evaluate', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const leadId = c.req.param('leadId');
    const body = (await c.req.json().catch(() => ({}))) as {
      hasAdoptionEvidence?: boolean;
      meaningfulQuotes30d?: number;
      expectedMonthlyQuotes?: number;
    };

    const onb = db.get<{ status: string; first_value_verified_at: string | null }>(
      'SELECT status, first_value_verified_at FROM onboarding_instances WHERE lead_id = ? ORDER BY created_at DESC LIMIT 1',
      [leadId]
    );
    const openP0P1 =
      db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM support_tickets WHERE lead_id = ? AND priority IN ('P0', 'P1') AND status NOT IN ('RESOLVED', 'VERIFIED', 'CLOSED')`,
        [leadId]
      )?.cnt ?? 0;
    const supportMinutes30d =
      db.get<{ mins: number }>(
        `SELECT COALESCE(SUM(minutes_spent), 0) AS mins FROM support_time_entries WHERE lead_id = ?`,
        [leadId]
      )?.mins ?? 0;

    const evaluation = evaluateCustomerHealth({
      hasAdoptionEvidence: Boolean(body.hasAdoptionEvidence),
      onboardingCompleted: onb?.status === 'COMPLETED',
      firstValueVerified: Boolean(onb?.first_value_verified_at),
      meaningfulQuotes30d: body.meaningfulQuotes30d ?? 0,
      expectedMonthlyQuotes: body.expectedMonthlyQuotes ?? 20,
      openP0P1Tickets: openP0P1,
      supportMinutes30d,
      renewalDueSoon: false,
    });

    const snapId = newId('hlt');
    db.run(
      `INSERT INTO customer_health_snapshots (id, lead_id, health_state, score, reasons_json)
       VALUES (?, ?, ?, ?, ?)`,
      [snapId, leadId, evaluation.healthState, evaluation.score, JSON.stringify(evaluation.reasons)]
    );

    // Health NEVER auto-changes subscription status
    return c.json({ snapshotId: snapId, evaluation });
  });

  // --- 10. Revenue Ledger, Subscriptions, MRR, Cohorts, Renewals, Churn ---
  app.post('/api/revops/revenue/ledger', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const user = c.get('user');

    const body = await c.req.json().catch(() => null);
    const parsed = PostRevenueLedgerSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Dữ liệu bút toán doanh thu không hợp lệ.', details: parsed.error.flatten() }, 400);
    }
    const d = parsed.data;

    // Authorization barrier: ACTUAL_FIELD payment posting blocked while COMMERCIAL_PAYMENT is HOLD
    if (d.dataClassification === 'ACTUAL_FIELD' && !isDecisionApproved(db, 'COMMERCIAL_PAYMENT')) {
      recordAudit(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'REVENUE_LEDGER_ACTUAL_POST',
        resourceType: 'REVENUE_LEDGER',
        resourceId: d.idempotencyKey,
        outcome: 'DENIED',
      });
      return c.json({ error: 'Ghi nhận thanh toán thực tế bị chặn: COMMERCIAL_PAYMENT đang ở trạng thái HOLD.' }, 403);
    }

    // Idempotency check
    const existing = db.get('SELECT * FROM revenue_ledger_entries WHERE idempotency_key = ?', [d.idempotencyKey]);
    if (existing) {
      return c.json({ entry: existing, idempotentReplay: true }, 200);
    }

    if (d.flowType === 'FLOW_B_PLANT_TRADE') {
      return c.json(
        {
          error:
            'FLOW_B_PLANT_TRADE (tiền mua bán cây giữa người mua và chủ vựa) tuyệt đối không được hạch toán vào sổ cái doanh thu dịch vụ SaDecBloom.',
        },
        400
      );
    }

    if (d.paymentVerificationId) {
      const pv = db.get<{
        verification_status: string;
        flow_type: string;
        lead_id: string;
        data_classification: string;
        received_amount_vnd: number;
      }>(
        'SELECT verification_status, flow_type, lead_id, data_classification, received_amount_vnd FROM payment_verifications WHERE id = ?',
        [d.paymentVerificationId]
      );
      if (!pv) {
        return c.json({ error: 'Không tìm thấy bản ghi xác minh thanh toán (paymentVerificationId).' }, 404);
      }
      if (pv.flow_type === 'FLOW_B_PLANT_TRADE') {
        return c.json({ error: 'Chứng từ thuộc FLOW_B_PLANT_TRADE không được ghi vào doanh thu SaDecBloom.' }, 400);
      }
      if (pv.verification_status !== 'VERIFIED_RECEIVED') {
        return c.json(
          {
            error: `Chứng từ thanh toán đang ở trạng thái ${pv.verification_status} — bắt buộc VERIFIED_RECEIVED mới được ghi sổ cái.`,
          },
          400
        );
      }
      if (pv.lead_id !== d.leadId || pv.data_classification !== d.dataClassification) {
        return c.json(
          { error: 'Chứng từ xác minh thanh toán không khớp tổ chức (leadId) hoặc phân loại dữ liệu (dataClassification).' },
          400
        );
      }
      if (d.amountVnd > pv.received_amount_vnd) {
        return c.json(
          { error: 'Số tiền hạch toán vượt quá số tiền thực nhận đã xác minh trên chứng từ.' },
          400
        );
      }
    }

    const entryId = newId('led');
    let setupVnd = 0;
    let bundledSubVnd = 0;
    let recurringSubVnd = 0;
    let deferredVnd = 0;
    let recognizedVnd = 0;
    let cashVnd = 0;
    let refundVnd = 0;
    let mrrDelta = 0;
    let mrrType: 'NEW_MRR' | 'EXPANSION_MRR' | 'CONTRACTION_MRR' | 'CHURN_MRR' | 'REACTIVATION_MRR' | null = null;

    if (d.entryType === 'PAYMENT_BUNDLE_A1') {
      const months = d.bundledMonths ?? 1;
      const monthlyRate = d.monthlyRateVnd ?? 299_000;
      const alloc = months === 1 && monthlyRate === 299_000
        ? { ...calculateOfferA1Split(d.amountVnd), deferredRevenueVnd: 0, recognizedMonth1TotalVnd: d.amountVnd }
        : calculateBundleAllocation(d.amountVnd, months, monthlyRate);
      setupVnd = alloc.setupRevenueVnd;
      bundledSubVnd = 'recognizedMonth1SubVnd' in alloc ? alloc.recognizedMonth1SubVnd : alloc.bundledSubscriptionVnd;
      deferredVnd = alloc.deferredRevenueVnd;
      recognizedVnd = alloc.recognizedMonth1TotalVnd;
      cashVnd = alloc.cashCollectedVnd;
      mrrDelta = alloc.recurringMrrContributionVnd;
      mrrType = 'NEW_MRR';
    } else if (d.entryType === 'PAYMENT_SUBSCRIPTION') {
      recurringSubVnd = d.amountVnd;
      recognizedVnd = d.amountVnd;
      cashVnd = d.amountVnd;
      const action = d.subscriptionAction ?? 'NEW';
      if (action === 'RENEWAL') {
        // Renewal at same MRR does NOT add NEW_MRR again (fixes double-counting bug)
        mrrDelta = 0;
        mrrType = null;
      } else if (action === 'UPGRADE') {
        mrrDelta = Math.max(0, d.amountVnd - (d.previousMrrVnd ?? 0));
        mrrType = mrrDelta > 0 ? 'EXPANSION_MRR' : null;
      } else if (action === 'DOWNGRADE') {
        mrrDelta = -Math.max(0, (d.previousMrrVnd ?? d.amountVnd) - d.amountVnd);
        mrrType = mrrDelta < 0 ? 'CONTRACTION_MRR' : null;
      } else if (action === 'REACTIVATION') {
        mrrDelta = d.amountVnd;
        mrrType = 'REACTIVATION_MRR';
      } else {
        mrrDelta = d.amountVnd;
        mrrType = 'NEW_MRR';
      }
    } else if (d.entryType === 'REFUND') {
      refundVnd = d.amountVnd;
      recognizedVnd = -d.amountVnd;
      cashVnd = -d.amountVnd;
      mrrDelta = -Math.min(299_000, d.amountVnd);
      mrrType = 'CHURN_MRR';
    } else if (d.entryType === 'DISCOUNT' || d.entryType === 'CREDIT') {
      recognizedVnd = -d.amountVnd;
      cashVnd = 0;
    } else if (d.entryType === 'TAX_RESERVE') {
      recognizedVnd = 0;
      cashVnd = 0;
    }

    db.transaction(() => {
      db.run(
        `INSERT INTO revenue_ledger_entries (
          id, idempotency_key, lead_id, agreement_id, subscription_id, entry_type,
          period_month, contract_value_vnd, setup_revenue_vnd, bundled_subscription_vnd,
          recurring_subscription_vnd, deferred_revenue_vnd, recognized_revenue_vnd, cash_collected_vnd, refund_vnd,
          payment_verification_ref, data_classification, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          entryId,
          d.idempotencyKey,
          d.leadId,
          d.agreementId ?? null,
          d.subscriptionId ?? null,
          d.entryType,
          d.periodMonth,
          d.entryType === 'REFUND' || d.entryType === 'TAX_RESERVE' ? 0 : d.amountVnd,
          setupVnd,
          bundledSubVnd,
          recurringSubVnd,
          deferredVnd,
          recognizedVnd,
          cashVnd,
          refundVnd,
          d.paymentVerificationRef,
          d.dataClassification,
          user.id,
        ]
      );
      if (d.entryType === 'PAYMENT_SUBSCRIPTION' && d.subscriptionAction === 'RENEWAL' && d.subscriptionId) {
        db.run(
          `UPDATE subscriptions
           SET cohort_type = 'RECURRING_SUBSCRIPTION', status = 'ACTIVE', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
          [d.subscriptionId]
        );
        db.run(
          `UPDATE renewal_records
           SET paid_renewal_verified = 1, status = 'VERIFIED_RENEWED', evidence_ref = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE subscription_id = ?`,
          [d.paymentVerificationRef, d.subscriptionId]
        );
      }
      if (mrrType && mrrDelta !== 0) {
        db.run(
          `INSERT INTO mrr_movements (
            id, idempotency_key, lead_id, subscription_id, period_month,
            movement_type, delta_mrr_vnd, cohort_month, data_classification
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId('mrr'),
            `mrr-${d.idempotencyKey}`,
            d.leadId,
            d.subscriptionId ?? null,
            d.periodMonth,
            mrrType,
            mrrDelta,
            d.periodMonth,
            d.dataClassification,
          ]
        );
      }
      recordOperationalEvent(db, {
        entityType: 'REVENUE_LEDGER',
        entityId: entryId,
        action: 'revenue.payment_verified',
        actorId: user.id,
        actorRole: user.role,
        summary: `[${d.dataClassification}] ${d.entryType}: ${d.amountVnd.toLocaleString('vi-VN')} VNĐ`,
      });
    });

    return c.json({ entry: db.get('SELECT * FROM revenue_ledger_entries WHERE id = ?', [entryId]) }, 201);
  });

  app.get('/api/revops/revenue/overview', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'AUDITOR']);
    if (denied) return denied;
    const mode = c.req.query('mode') === 'ACTUAL_FIELD' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY';

    const ledger = db.all<{
      setup_revenue_vnd: number;
      bundled_subscription_vnd: number;
      recurring_subscription_vnd: number;
      deferred_revenue_vnd: number;
      cash_collected_vnd: number;
      refund_vnd: number;
      lead_id: string;
    }>('SELECT * FROM revenue_ledger_entries WHERE data_classification = ?', [mode]);

    const movements = db.all<{ movement_type: string; delta_mrr_vnd: number }>(
      'SELECT movement_type, delta_mrr_vnd FROM mrr_movements WHERE data_classification = ?',
      [mode]
    );
    const mrr = reconcileMrrMovements(0, movements);

    const totalCashCollectedVnd = ledger.reduce((s, r) => s + r.cash_collected_vnd, 0);
    const totalSetupRevenueVnd = ledger.reduce((s, r) => s + r.setup_revenue_vnd, 0);
    const totalDeferredRevenueVnd = ledger.reduce((s, r) => s + r.deferred_revenue_vnd, 0);
    const totalRefundsVnd = ledger.reduce((s, r) => s + r.refund_vnd, 0);
    const netCashByLead = new Map<string, number>();
    for (const r of ledger) {
      netCashByLead.set(r.lead_id, (netCashByLead.get(r.lead_id) ?? 0) + r.cash_collected_vnd);
    }
    const payingCustomers = Array.from(netCashByLead.values()).filter((net) => net > 0).length;

    const acqCash =
      db.get<{ total: number }>(
        `SELECT COALESCE(SUM(approved_vnd), 0) AS total FROM expenses WHERE data_classification = ?`,
        [mode]
      )?.total ?? 0;
    const supportStats =
      db.get<{ total_cost: number; total_minutes: number }>(
        `SELECT COALESCE(SUM(CAST(ste.minutes_spent AS REAL) / 60.0 * ste.hourly_rate_vnd), 0) AS total_cost,
                COALESCE(SUM(ste.minutes_spent), 0) AS total_minutes
         FROM support_time_entries ste
         JOIN support_tickets t ON t.id = ste.ticket_id
         WHERE t.data_classification = ?`,
        [mode]
      ) ?? { total_cost: 0, total_minutes: 0 };
    const onboardingStats =
      db.get<{ total_hours: number; active_count: number }>(
        `SELECT COALESCE(SUM(actual_founder_hours), 0) AS total_hours,
                COALESCE(SUM(CASE WHEN status IN ('NOT_STARTED', 'IN_PROGRESS', 'BLOCKED') THEN 1 ELSE 0 END), 0) AS active_count
         FROM onboarding_instances WHERE data_classification = ?`,
        [mode]
      ) ?? { total_hours: 0, active_count: 0 };

    const loggedOnboardingLaborVnd = Math.round(onboardingStats.total_hours * 100_000);
    const allocatedFounderLaborVnd =
      loggedOnboardingLaborVnd > 0 ? loggedOnboardingLaborVnd : payingCustomers * 700_000;
    const founderLaborSource = loggedOnboardingLaborVnd > 0 ? 'ACTUAL_LOGGED' : 'HYPOTHESIS_ESTIMATE';

    const unitEconomics = calculateUnitEconomics({
      acquisitionCashExpenseVnd: acqCash,
      acquisitionLaborCostVnd: payingCustomers * 300_000,
      newPayingCustomers: payingCustomers,
      customerRevenueVnd: totalCashCollectedVnd,
      variableCashCostsVnd: Math.round(supportStats.total_cost),
      allocatedFounderLaborVnd,
      monthlyContributionVnd: mrr.closingMrrVnd - Math.round(supportStats.total_cost),
    });

    const g4Tracker = evaluateG4Progress(payingCustomers);
    const avgSupportMinutes = payingCustomers > 0 ? Math.round(supportStats.total_minutes / payingCustomers) : 0;
    const opcGuardrails = evaluateOpcGuardrails({
      aiCostPerCallVnd: 0,
      avgSupportMinutesPerCustomer: avgSupportMinutes,
      activeOnboardings: onboardingStats.active_count,
    });

    // Deterministic Copilot recommendations (zero paid LLM calls)
    const overdueCount =
      db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM sales_activities WHERE status = 'OPEN' AND data_classification = ? AND due_at IS NOT NULL AND due_at < ?`,
        [mode, new Date().toISOString()]
      )?.cnt ?? 0;
    const openCriticalTickets =
      db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM support_tickets WHERE data_classification = ? AND priority IN ('P0', 'P1') AND status NOT IN ('RESOLVED', 'VERIFIED', 'CLOSED')`,
        [mode]
      )?.cnt ?? 0;
    const copilotActions: string[] = [];
    if (overdueCount > 0) copilotActions.push(`Có ${overdueCount} tác vụ follow-up quá hạn cần xử lý ngay.`);
    if (openCriticalTickets > 0)
      copilotActions.push(`Có ${openCriticalTickets} ticket hỗ trợ mức P0/P1 đang chờ xử lý.`);
    if (!isDecisionApproved(db, 'COMMERCIAL_PAYMENT')) {
      copilotActions.push('COMMERCIAL_PAYMENT đang HOLD — mọi bút toán doanh thu hiện ở chế độ SYNTHETIC_ONLY.');
    }

    return c.json({
      mode,
      mrr,
      totalCashCollectedVnd,
      totalSetupRevenueVnd,
      totalDeferredRevenueVnd,
      totalRefundsVnd,
      payingCustomers,
      founderLaborSource,
      unitEconomics,
      g4Tracker,
      opcGuardrails,
      copilotActions,
      ledgerEntries: db.all(
        'SELECT * FROM revenue_ledger_entries WHERE data_classification = ? ORDER BY created_at DESC LIMIT 50',
        [mode]
      ),
    });
  });

  // --- SC05 First Revenue Closure Routes (Preflight, Agreements, Subscriptions, Documents, Payment Verifications) ---

  app.get('/api/revops/commercial/preflight', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const rows = db.all<{ decision_code: string; status: string }>(
      'SELECT decision_code, status FROM founder_decisions'
    );
    const map: Record<string, string> = {};
    for (const r of rows) map[r.decision_code] = r.status;
    return c.json(evaluateCommercialPreflight(map));
  });

  app.get('/api/revops/agreements', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const mode = c.req.query('mode') === 'ACTUAL_FIELD' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY';
    return c.json({
      mode,
      items: db.all(
        'SELECT * FROM commercial_agreements WHERE data_classification = ? ORDER BY created_at DESC',
        [mode]
      ),
    });
  });

  app.post('/api/revops/agreements', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const body = await c.req.json().catch(() => null);
    const parsed = CreateCommercialAgreementSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu thỏa thuận thương mại không hợp lệ.', issues: parsed.error.issues }, 400);

    const d = parsed.data;
    if (d.dataClassification === 'ACTUAL_FIELD' && !isDecisionApproved(db, 'CONTRACT_EXECUTION')) {
      recordAudit(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'revops.agreement_blocked_hold',
        resourceType: 'COMMERCIAL_AGREEMENT',
        resourceId: d.leadId,
        outcome: 'DENIED',
        metadata: { reason: 'CONTRACT_EXECUTION đang HOLD' },
      });
      return c.json({ error: 'CONTRACT_EXECUTION đang HOLD — cấm tạo thỏa thuận thương mại ACTUAL_FIELD.' }, 403);
    }
    if (d.discountVnd > 0 && (!d.discountAuthorized || user.role !== 'FOUNDER')) {
      return c.json({ error: 'Chiết khấu chưa được Founder phê duyệt bị từ chối.' }, 403);
    }

    const id = newId('agr');
    const code = `AGR-${id.slice(4).toUpperCase()}`;
    db.run(
      `INSERT INTO commercial_agreements (
        id, agreement_code, lead_id, opportunity_id, offer_version_id, status,
        contract_value_vnd, setup_allocation_vnd, bundled_subscription_vnd, recurring_monthly_vnd, data_classification
      ) VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?)`,
      [
        id,
        code,
        d.leadId,
        d.opportunityId ?? null,
        d.offerVersionId,
        Math.max(0, d.contractValueVnd - d.discountVnd),
        d.setupAllocationVnd,
        d.bundledSubscriptionVnd,
        d.recurringMonthlyVnd,
        d.dataClassification,
      ]
    );
    return c.json({ agreement: db.get('SELECT * FROM commercial_agreements WHERE id = ?', [id]) }, 201);
  });

  app.post('/api/revops/agreements/:id/authorize', (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const user = c.get('user');
    const id = c.req.param('id');
    const existing = db.get<{ id: string; data_classification: string }>(
      'SELECT id, data_classification FROM commercial_agreements WHERE id = ?',
      [id]
    );
    if (!existing) return c.json({ error: 'Không tìm thấy thỏa thuận thương mại.' }, 404);
    if (existing.data_classification === 'ACTUAL_FIELD' && !isDecisionApproved(db, 'CONTRACT_EXECUTION')) {
      return c.json({ error: 'CONTRACT_EXECUTION đang HOLD — cấm duyệt thỏa thuận ACTUAL_FIELD.' }, 403);
    }
    db.run(
      `UPDATE commercial_agreements
       SET status = 'ACTIVE', authorized_by = ?, authorized_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [user.id, id]
    );
    return c.json({ agreement: db.get('SELECT * FROM commercial_agreements WHERE id = ?', [id]) });
  });

  app.get('/api/revops/subscriptions', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const mode = c.req.query('mode') === 'ACTUAL_FIELD' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY';
    return c.json({
      mode,
      items: db.all(
        'SELECT * FROM subscriptions WHERE data_classification = ? ORDER BY created_at DESC',
        [mode]
      ),
    });
  });

  app.post('/api/revops/subscriptions', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const body = await c.req.json().catch(() => null);
    const parsed = CreateSubscriptionSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu thuê bao không hợp lệ.', issues: parsed.error.issues }, 400);

    const d = parsed.data;
    if (d.dataClassification === 'ACTUAL_FIELD' && !isDecisionApproved(db, 'LIVE_SUBSCRIPTIONS')) {
      return c.json({ error: 'LIVE_SUBSCRIPTIONS đang HOLD — cấm kích hoạt thuê bao ACTUAL_FIELD.' }, 403);
    }

    const id = newId('sub');
    db.run(
      `INSERT INTO subscriptions (
        id, lead_id, agreement_id, offer_version_id, status, mrr_vnd, ai_quota_limit,
        current_period_start, current_period_end, cohort_month, cohort_type, data_classification
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        d.leadId,
        d.agreementId,
        d.offerVersionId,
        d.status,
        d.mrrVnd,
        d.aiQuotaLimit,
        d.currentPeriodStart,
        d.currentPeriodEnd,
        d.cohortMonth,
        d.cohortType,
        d.dataClassification,
      ]
    );
    const entitlementSync = syncSubscriptionEntitlementsToSellerTenant(db, d.leadId, d.status, d.aiQuotaLimit);
    return c.json(
      { subscription: db.get('SELECT * FROM subscriptions WHERE id = ?', [id]), entitlementSync },
      201
    );
  });

  app.patch('/api/revops/subscriptions/:id/status', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = UpdateSubscriptionStatusSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu cập nhật thuê bao không hợp lệ.', issues: parsed.error.issues }, 400);

    const existing = db.get<{
      id: string;
      lead_id: string;
      ai_quota_limit: number | null;
      cohort_type: string;
      version: number;
      data_classification: string;
    }>('SELECT id, lead_id, ai_quota_limit, cohort_type, version, data_classification FROM subscriptions WHERE id = ?', [id]);
    if (!existing) return c.json({ error: 'Không tìm thấy thuê bao.' }, 404);
    if (existing.data_classification === 'ACTUAL_FIELD' && !isDecisionApproved(db, 'LIVE_SUBSCRIPTIONS')) {
      return c.json({ error: 'LIVE_SUBSCRIPTIONS đang HOLD.' }, 403);
    }
    if (existing.version !== parsed.data.version) {
      return c.json({ error: 'Xung đột phiên bản thuê bao (Optimistic Lock).' }, 409);
    }

    const nextQuota = parsed.data.aiQuotaLimit ?? existing.ai_quota_limit ?? 100;
    const nextCohortType = parsed.data.cohortType ?? existing.cohort_type;
    db.run(
      `UPDATE subscriptions
       SET status = ?, cohort_type = ?, ai_quota_limit = ?, version = version + 1,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [parsed.data.status, nextCohortType, nextQuota, id]
    );
    const entitlementSync = syncSubscriptionEntitlementsToSellerTenant(db, existing.lead_id, parsed.data.status, nextQuota);
    return c.json({ subscription: db.get('SELECT * FROM subscriptions WHERE id = ?', [id]), entitlementSync });
  });

  app.get('/api/revops/documents', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const mode = c.req.query('mode') === 'ACTUAL_FIELD' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY';
    return c.json({
      mode,
      items: db.all(
        'SELECT * FROM commercial_documents WHERE data_classification = ? ORDER BY created_at DESC',
        [mode]
      ),
    });
  });

  app.post('/api/revops/documents', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const body = await c.req.json().catch(() => null);
    const parsed = CreateCommercialDocumentSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu chứng từ thương mại không hợp lệ.', issues: parsed.error.issues }, 400);

    const d = parsed.data;
    if (
      d.dataClassification === 'ACTUAL_FIELD' &&
      (!isDecisionApproved(db, 'CONTRACT_EXECUTION') || !isDecisionApproved(db, 'COMMERCIAL_PAYMENT'))
    ) {
      return c.json(
        { error: 'CONTRACT_EXECUTION / COMMERCIAL_PAYMENT đang HOLD — cấm phát hành chứng từ ACTUAL_FIELD.' },
        403
      );
    }
    if ((d.isTaxInvoice || d.documentType === 'TAX_INVOICE') && !isDecisionApproved(db, 'FD-05')) {
      return c.json(
        { error: 'FD-05 chưa xác minh pháp nhân & HĐĐT — cấm phát hành hóa đơn thuế (isTaxInvoice = true).' },
        403
      );
    }

    const id = newId('doc');
    const code = `DOC-${id.slice(4).toUpperCase()}`;
    const watermark =
      d.dataClassification === 'SYNTHETIC_ONLY'
        ? 'SYNTHETIC_NON_PAYABLE | DRAFT_SYNTHETIC_NON_TAX_DOCUMENT'
        : 'DRAFT_NON_TAX_DOCUMENT';

    db.run(
      `INSERT INTO commercial_documents (
        id, document_code, agreement_id, lead_id, document_type, is_tax_invoice,
        watermark_label, amount_vnd, tax_treatment, status, data_classification, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
      [
        id,
        code,
        d.agreementId,
        d.leadId,
        d.documentType,
        d.isTaxInvoice ? 1 : 0,
        watermark,
        d.amountVnd,
        d.taxTreatment,
        d.dataClassification,
        user.id,
      ]
    );
    return c.json({ document: db.get('SELECT * FROM commercial_documents WHERE id = ?', [id]) }, 201);
  });

  app.get('/api/revops/payments/verifications', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'AUDITOR']);
    if (denied) return denied;
    const mode = c.req.query('mode') === 'ACTUAL_FIELD' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY';
    return c.json({
      mode,
      items: db.all(
        'SELECT * FROM payment_verifications WHERE data_classification = ? ORDER BY created_at DESC',
        [mode]
      ),
    });
  });

  app.post('/api/revops/payments/verifications', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const body = await c.req.json().catch(() => null);
    const parsed = CreatePaymentVerificationSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu xác minh thanh toán không hợp lệ.', issues: parsed.error.issues }, 400);

    const d = parsed.data;
    if (d.dataClassification === 'ACTUAL_FIELD' && !isDecisionApproved(db, 'COMMERCIAL_PAYMENT')) {
      return c.json({ error: 'COMMERCIAL_PAYMENT đang HOLD — cấm ghi nhận thanh toán ACTUAL_FIELD.' }, 403);
    }
    const duplicate = db.get<{ id: string }>(
      'SELECT id FROM payment_verifications WHERE transaction_ref = ?',
      [d.transactionRef]
    );
    if (duplicate) {
      return c.json({ error: 'Mã giao dịch (transactionRef) đã tồn tại — từ chối trùng lặp.', existingId: duplicate.id }, 409);
    }

    const id = newId('payv');
    db.run(
      `INSERT INTO payment_verifications (
        id, lead_id, agreement_id, offer_version_id, flow_type, expected_amount_vnd, received_amount_vnd,
        receiving_account_ref, transaction_ref, evidence_ref, verification_status, data_classification, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION', ?, ?)`,
      [
        id,
        d.leadId,
        d.agreementId ?? null,
        d.offerVersionId ?? null,
        d.flowType,
        d.expectedAmountVnd,
        d.receivedAmountVnd,
        d.receivingAccountRef,
        d.transactionRef,
        d.evidenceRef,
        d.dataClassification,
        user.id,
      ]
    );
    return c.json({ verification: db.get('SELECT * FROM payment_verifications WHERE id = ?', [id]) }, 201);
  });

  app.post('/api/revops/payments/verifications/:id/verify', async (c) => {
    const denied = requireRoles(c, ['FOUNDER']);
    if (denied) return denied;
    const user = c.get('user');
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = VerifyPaymentSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu xác nhận chứng từ không hợp lệ.', issues: parsed.error.issues }, 400);

    const existing = db.get<{ id: string; data_classification: string; flow_type: string }>(
      'SELECT id, data_classification, flow_type FROM payment_verifications WHERE id = ?',
      [id]
    );
    if (!existing) return c.json({ error: 'Không tìm thấy bản ghi xác minh thanh toán.' }, 404);
    if (existing.data_classification === 'ACTUAL_FIELD' && !isDecisionApproved(db, 'COMMERCIAL_PAYMENT')) {
      return c.json({ error: 'COMMERCIAL_PAYMENT đang HOLD.' }, 403);
    }

    db.run(
      `UPDATE payment_verifications
       SET verification_status = ?, received_amount_vnd = ?, evidence_ref = ?, dispute_reason = ?,
           verified_by = ?, verified_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [
        parsed.data.verificationStatus,
        parsed.data.receivedAmountVnd,
        parsed.data.evidenceRef,
        parsed.data.disputeReason,
        user.id,
        id,
      ]
    );
    return c.json({ verification: db.get('SELECT * FROM payment_verifications WHERE id = ?', [id]) });
  });

  app.get('/api/revops/revenue/cohorts', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'AUDITOR']);
    if (denied) return denied;
    const mode = c.req.query('mode') === 'ACTUAL_FIELD' ? 'ACTUAL_FIELD' : 'SYNTHETIC_ONLY';

    const subs = db.all<{
      cohort_month: string;
      lead_id: string;
      mrr_vnd: number;
      status: string;
    }>('SELECT cohort_month, lead_id, mrr_vnd, status FROM subscriptions WHERE data_classification = ?', [mode]);

    const byMonth = new Map<string, typeof subs>();
    for (const s of subs) {
      const arr = byMonth.get(s.cohort_month) ?? [];
      arr.push(s);
      byMonth.set(s.cohort_month, arr);
    }

    const currentYm = new Date().toISOString().slice(0, 7);
    const cohorts = Array.from(byMonth.entries()).map(([cohortMonth, list]) => {
      const renewals = db.all<{ meaningful_usage_verified: number; paid_renewal_verified: number }>(
        `SELECT meaningful_usage_verified, paid_renewal_verified FROM renewal_records WHERE lead_id IN (${list
          .map(() => '?')
          .join(',')})`,
        list.map((x) => x.lead_id)
      );
      const meaningfulUsageCount = renewals.filter((r) => r.meaningful_usage_verified === 1).length;
      const paidRenewalCount = renewals.filter((r) => r.paid_renewal_verified === 1).length;
      const bothCount = renewals.filter((r) => r.meaningful_usage_verified === 1 && r.paid_renewal_verified === 1).length;
      const openingMrr = list.reduce((s, x) => s + x.mrr_vnd, 0);
      const retainedMrr = list.filter((x) => x.status === 'ACTIVE').reduce((s, x) => s + x.mrr_vnd, 0);

      // Cohort requires >= 3 months to mature for G6
      const isMatured = cohortMonth < currentYm && cohortMonth.slice(0, 4) <= currentYm.slice(0, 4) &&
        (Number(currentYm.slice(0, 4)) - Number(cohortMonth.slice(0, 4))) * 12 +
          (Number(currentYm.slice(5, 7)) - Number(cohortMonth.slice(5, 7))) >= 3;

      return evaluateRetentionCohort({
        cohortMonth,
        isMatured,
        originalCohortSize: list.length,
        meaningfulUsageCount,
        paidRenewalCount,
        bothUsageAndRenewalCount: bothCount,
        openingRecurringMrrVnd: openingMrr,
        retainedRecurringMrrVnd: retainedMrr,
        existingCohortExpansionMrrVnd: 0,
      });
    });

    return c.json({ mode, cohorts });
  });

  app.get('/api/revops/renewals', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const items = db.all(
      `SELECT r.*, l.organization_name, s.mrr_vnd, s.status AS subscription_status
       FROM renewal_records r
       JOIN leads l ON l.id = r.lead_id
       JOIN subscriptions s ON s.id = r.subscription_id
       ORDER BY r.renewal_due_date ASC`
    );
    return c.json({ items });
  });

  app.post('/api/revops/renewals/:id/remind', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const id = c.req.param('id');
    const rec = db.get<{ id: string; lead_id: string; owner_id: string; renewal_due_date: string }>(
      'SELECT * FROM renewal_records WHERE id = ?',
      [id]
    );
    if (!rec) return c.json({ error: 'Không tìm thấy lịch gia hạn.' }, 404);

    // Creates internal task only — NEVER sends external messages
    const actId = newId('act');
    db.transaction(() => {
      db.run(`UPDATE renewal_records SET status = 'REMINDER_CREATED', version = version + 1 WHERE id = ?`, [id]);
      db.run(
        `INSERT INTO sales_activities (id, lead_id, owner_id, activity_type, summary, draft_message, due_at)
         VALUES (?, ?, ?, 'RENEWAL_REVIEW', ?, ?, ?)`,
        [
          actId,
          rec.lead_id,
          rec.owner_id,
          `Nhắc nội bộ gia hạn trước hạn ${rec.renewal_due_date} (chỉ tạo tác vụ nội bộ, không tự gửi tin nhắn)`,
          'Bản nháp trao đổi gia hạn — cần nhân sự/Founder duyệt trước khi liên hệ thủ công.',
          rec.renewal_due_date,
        ]
      );
    });
    recordOperationalEvent(db, {
      entityType: 'RENEWAL',
      entityId: id,
      action: 'subscription.renewal_due',
      actorId: user.id,
      actorRole: user.role,
      summary: `Tạo tác vụ nhắc gia hạn nội bộ ${actId} (không gửi tin nhắn tự động)`,
    });
    return c.json({ ok: true, internalTaskId: actId, externalMessageSent: false });
  });

  app.post('/api/revops/churn', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const body = await c.req.json().catch(() => null);
    const parsed = RecordChurnSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu churn không hợp lệ.' }, 400);
    const d = parsed.data;
    const id = newId('chr');

    db.transaction(() => {
      db.run(
        `INSERT INTO churn_events (
          id, lead_id, subscription_id, churn_type, reason_code,
          customer_confirmed_reason, staff_interpretation, lost_mrr_vnd, data_classification, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          d.leadId,
          d.subscriptionId ?? null,
          d.churnType,
          d.reasonCode,
          d.customerConfirmedReason,
          d.staffInterpretation,
          d.lostMrrVnd,
          d.dataClassification,
          user.id,
        ]
      );
      if (d.subscriptionId) {
        db.run(`UPDATE subscriptions SET status = 'CANCELLED', version = version + 1 WHERE id = ?`, [
          d.subscriptionId,
        ]);
      }
      if (d.lostMrrVnd > 0) {
        const ym = new Date().toISOString().slice(0, 7);
        db.run(
          `INSERT INTO mrr_movements (
            id, idempotency_key, lead_id, subscription_id, period_month,
            movement_type, delta_mrr_vnd, cohort_month, data_classification
          ) VALUES (?, ?, ?, ?, ?, 'CHURN_MRR', ?, ?, ?)`,
          [newId('mrr'), `churn-${id}`, d.leadId, d.subscriptionId ?? null, ym, -d.lostMrrVnd, ym, d.dataClassification]
        );
      }
      db.run(`UPDATE customer_profiles SET lifecycle_stage = 'CUSTOMER_CHURNED' WHERE lead_id = ?`, [d.leadId]);
      recordOperationalEvent(db, {
        entityType: 'CHURN',
        entityId: id,
        action: 'subscription.churn_recorded',
        actorId: user.id,
        actorRole: user.role,
        summary: `Ghi nhận churn (${d.reasonCode}) — mất ${d.lostMrrVnd.toLocaleString('vi-VN')} VNĐ MRR`,
      });
    });

    return c.json({ churn: db.get('SELECT * FROM churn_events WHERE id = ?', [id]) }, 201);
  });

  // --- 11. P2 Lightweight Expansion & Referral ---
  app.get('/api/revops/expansion', (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD', 'AUDITOR']);
    if (denied) return denied;
    const items = db.all(
      `SELECT e.*, l.organization_name FROM expansion_opportunities e JOIN leads l ON l.id = e.lead_id ORDER BY e.created_at DESC`
    );
    return c.json({ items });
  });

  app.post('/api/revops/expansion', async (c) => {
    const denied = requireRoles(c, ['FOUNDER', 'FIELD_LEAD']);
    if (denied) return denied;
    const user = c.get('user');
    const body = await c.req.json().catch(() => null);
    const parsed = CreateExpansionSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Dữ liệu mở rộng/giới thiệu không hợp lệ.' }, 400);
    const d = parsed.data;
    const id = newId('exp');
    db.run(
      `INSERT INTO expansion_opportunities (id, lead_id, opportunity_type, referred_org_name, hypothesis, evidence_ref, data_classification, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, d.leadId, d.opportunityType, d.referredOrgName, d.hypothesis, d.evidenceRef, d.dataClassification, user.id]
    );
    return c.json({ expansion: db.get('SELECT * FROM expansion_opportunities WHERE id = ?', [id]) }, 201);
  });
}
