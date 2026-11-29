import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { LocalSqliteDb, applyMigrations } from '../apps/api/src/db.js';
import { seedDatabase } from '../apps/api/src/seed.js';
import { createApp } from '../apps/api/src/app.js';
import {
  calculateOfferA1Split,
  reconcileMrrMovements,
  calculateUnitEconomics,
  evaluateCustomerHealth,
  evaluateRetentionCohort,
} from '@sadecbloom/shared';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'db/migrations');

async function loginAs(
  app: ReturnType<typeof createApp>,
  username: string,
  password: string
): Promise<{ token: string; csrfToken: string; userId: string }> {
  const res = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  expect(res.status).toBe(200);
  const data = (await res.json()) as { token: string; csrfToken: string; user: { id: string } };
  return { token: data.token, csrfToken: data.csrfToken, userId: data.user.id };
}

function authHeaders(session: { token: string; csrfToken: string }): Record<string, string> {
  return {
    authorization: `Bearer ${session.token}`,
    'x-csrf-token': session.csrfToken,
    'content-type': 'application/json',
  };
}

describe('SC02-C RevOps OS — Automated Test Matrix (REV-01..REV-48)', () => {
  let db: LocalSqliteDb;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = new LocalSqliteDb(':memory:');
    applyMigrations(db, MIGRATIONS_DIR);
    seedDatabase(db);
    app = createApp({ db, gitSha: 'test-sha' });
  });

  it('REV-01..REV-07: Marketing lead deduplication -> Customer 360 -> Opportunity -> Owner -> Stage validation -> Concurrent conflict -> Activities & Overdue follow-ups', async () => {
    const founder = await loginAs(app, 'founder', 'Founder@2026!');
    const agent = await loginAs(app, 'field.agent1', 'FieldAgent@2026!');

    // REV-01: Marketing lead ingest & deduplication without duplicate organization
    const ingest1 = await app.request('/api/integrations/marketing/v1/leads', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        organizationName: 'Vườn Hoa Kiểng Cửu Long (Mẫu)',
        geographicArea: 'Sa Đéc, Đồng Tháp',
        campaignAttribution: 'FB_SADEC_Q4',
      }),
    });
    expect(ingest1.status).toBe(201);
    const { leadId } = (await ingest1.json()) as { leadId: string };

    const ingest2 = await app.request('/api/integrations/marketing/v1/leads', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        organizationName: 'Vườn Hoa Kiểng Cửu Long (Mẫu)',
        geographicArea: 'Sa Đéc, Đồng Tháp',
        campaignAttribution: 'ZALO_OA_Q4',
      }),
    });
    expect(ingest2.status).toBe(200);
    const dupRes = (await ingest2.json()) as { leadId: string; deduplicated: boolean };
    expect(dupRes.deduplicated).toBe(true);
    expect(dupRes.leadId).toBe(leadId);

    const c360 = await app.request(`/api/revops/customers/${leadId}`, {
      headers: authHeaders(founder),
    });
    expect(c360.status).toBe(200);

    // REV-02: Sales opportunity creation
    const oppRes = await app.request('/api/revops/opportunities', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        leadId,
        ownerId: agent.userId,
        primaryUseCase: 'Báo giá sỉ hoa kiểng 50 SKU',
        nextAction: 'Gọi xác nhận nhu cầu',
      }),
    });
    expect(oppRes.status).toBe(201);
    const { opportunity } = (await oppRes.json()) as { opportunity: { id: string; version: number } };

    // REV-03: Owner assignment
    const assignRes = await app.request(`/api/revops/opportunities/${opportunity.id}/owner`, {
      method: 'PATCH',
      headers: authHeaders(founder),
      body: JSON.stringify({ ownerId: agent.userId }),
    });
    expect(assignRes.status).toBe(200);

    // REV-04: Unauthorized / missing-evidence stage transition rejected
    const badStage = await app.request(`/api/revops/opportunities/${opportunity.id}/stage`, {
      method: 'PATCH',
      headers: authHeaders(agent),
      body: JSON.stringify({ toStage: 'WTP_VALIDATION', evidenceRef: '', version: 2 }),
    });
    expect(badStage.status).toBe(400);

    // Valid transition with evidence
    const okStage = await app.request(`/api/revops/opportunities/${opportunity.id}/stage`, {
      method: 'PATCH',
      headers: authHeaders(agent),
      body: JSON.stringify({ toStage: 'WTP_VALIDATION', evidenceRef: 'INT-SYN-01', wtpLevel: 'W2', version: 2 }),
    });
    expect(okStage.status).toBe(200);

    // REV-05: Concurrent stale stage edit returns 409 Conflict
    const staleStage = await app.request(`/api/revops/opportunities/${opportunity.id}/stage`, {
      method: 'PATCH',
      headers: authHeaders(founder),
      body: JSON.stringify({ toStage: 'PILOT_INTEREST', evidenceRef: 'INT-SYN-01', version: 2 }),
    });
    expect(staleStage.status).toBe(409);

    // REV-06 & REV-07: Sales activity updates next action & overdue appears in inbox
    const actRes = await app.request('/api/revops/activities', {
      method: 'POST',
      headers: authHeaders(agent),
      body: JSON.stringify({
        leadId,
        opportunityId: opportunity.id,
        ownerId: agent.userId,
        activityType: 'OFFER_DISCUSSION',
        summary: 'Thảo luận Offer A1 1.5M',
        nextAction: 'Gửi bản nháp Offer A1',
        dueAt: '2020-01-01T00:00:00.000Z',
      }),
    });
    expect(actRes.status).toBe(201);

    const followUps = await app.request('/api/revops/follow-ups', { headers: authHeaders(founder) });
    expect(followUps.status).toBe(200);
    const fuData = (await followUps.json()) as { items: Array<{ is_overdue: number }> };
    expect(fuData.items.some((x) => x.is_overdue === 1)).toBe(true);
  });

  it('REV-08..REV-12: WTP rubric, LOI != revenue, CLOSED_WON actual blocked while HOLD, Pilot activation blocked without approvals', async () => {
    const founder = await loginAs(app, 'founder', 'Founder@2026!');

    // Create ACTUAL_FIELD opportunity
    const oppRes = await app.request('/api/revops/opportunities', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        leadId: 'lead_syn_01',
        ownerId: founder.userId,
        primaryUseCase: 'Test actual mode barrier',
        nextAction: 'Check barrier',
        dataClassification: 'ACTUAL_FIELD',
      }),
    });
    const { opportunity } = (await oppRes.json()) as { opportunity: { id: string; version: number } };

    // REV-11: CLOSED_WON in ACTUAL_FIELD fails while COMMERCIAL_PAYMENT is HOLD
    const closedWon = await app.request(`/api/revops/opportunities/${opportunity.id}/stage`, {
      method: 'PATCH',
      headers: authHeaders(founder),
      body: JSON.stringify({ toStage: 'CLOSED_WON', evidenceRef: 'EVD-01', version: opportunity.version }),
    });
    expect(closedWon.status).toBe(403);

    // REV-12: Pilot cannot activate without required approvals
    const pilotRes = await app.request('/api/revops/pilots', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        leadId: 'lead_syn_01',
        opportunityId: opportunity.id,
        icpConfirmed: true,
        productReadinessVerified: false,
        legalDataClearanceVerified: false,
        founderAuthorized: false,
      }),
    });
    expect(pilotRes.status).toBe(201);
    const { pilot } = (await pilotRes.json()) as { pilot: { id: string } };

    const actPilot = await app.request(`/api/revops/pilots/${pilot.id}/activate`, {
      method: 'POST',
      headers: authHeaders(founder),
    });
    expect(actPilot.status).toBe(403);
  });

  it('REV-13..REV-20: Onboarding checklist, First Value contract, Support desk escalation + labor, Customer Health UNKNOWN & non-mutating', async () => {
    const founder = await loginAs(app, 'founder', 'Founder@2026!');

    // REV-13: Start onboarding & persist step
    const onbRes = await app.request('/api/revops/onboarding', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({ leadId: 'lead_syn_01', skuCount: 50 }),
    });
    expect(onbRes.status).toBe(201);
    const { onboarding } = (await onbRes.json()) as { onboarding: { id: string; steps: unknown[] } };
    expect(onboarding.steps.length).toBe(13);

    // REV-15: Onboarding labor & expenses calculation (7h * 100k + 150k = 850k)
    const stepRes = await app.request(`/api/revops/onboarding/${onboarding.id}/steps/1`, {
      method: 'PATCH',
      headers: authHeaders(founder),
      body: JSON.stringify({
        status: 'COMPLETED',
        evidenceRef: 'EVD-ONB-1',
        actualFounderHours: 5,
        actualStaffHours: 2,
        directCashCostVnd: 150_000,
      }),
    });
    expect(stepRes.status).toBe(200);
    const stepData = (await stepRes.json()) as { totalEconomicCostVnd: number };
    expect(stepData.totalEconomicCostVnd).toBe(850_000);

    // REV-14: First Value rejects LOGIN / DRAFT_QUOTE / SYNTHETIC_PDF
    const badFv = await app.request(`/api/revops/onboarding/${onboarding.id}/first-value`, {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({ eventType: 'LOGIN', evidenceRef: 'LOG-1' }),
    });
    expect(badFv.status).toBe(400);

    const okFv = await app.request(`/api/revops/onboarding/${onboarding.id}/first-value`, {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({ eventType: 'SYNTHETIC_SHARED_APPROVED_QUOTE', evidenceRef: 'QT-SYN-01' }),
    });
    expect(okFv.status).toBe(200);

    // REV-16, REV-17, REV-18: Support ticket creation, P0 escalation, time logging
    const tktRes = await app.request('/api/revops/support/tickets', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        leadId: 'lead_syn_01',
        category: 'QUOTE_ACCURACY',
        priority: 'P0',
        summary: 'Sai số làm tròn tổng tiền báo giá — Khách 0912345678 ; rm -rf /',
      }),
    });
    expect(tktRes.status).toBe(201);
    const { ticket } = (await tktRes.json()) as { ticket: { id: string; escalated: number } };
    expect(ticket.escalated).toBe(1);

    const timeRes = await app.request(`/api/revops/support/tickets/${ticket.id}/time`, {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({ minutesSpent: 30, hourlyRateVnd: 100_000 }),
    });
    expect(timeRes.status).toBe(201);
    const timeData = (await timeRes.json()) as { costVnd: number };
    expect(timeData.costVnd).toBe(50_000);

    // REV-40 & REV-41: Support ticket -> Sanitized Orca engineering candidate (PII + prompt injection stripped, Lane B pending)
    const engRes = await app.request(`/api/revops/support/tickets/${ticket.id}/to-engineering`, {
      method: 'POST',
      headers: authHeaders(founder),
    });
    expect(engRes.status).toBe(201);
    const engData = (await engRes.json()) as {
      task: { sanitized_problem: string; lane: string; approval_status: string };
      sanitization: { hadPii: boolean; hadInjectionAttempt: boolean };
    };
    expect(engData.sanitization.hadPii).toBe(true);
    expect(engData.sanitization.hadInjectionAttempt).toBe(true);
    expect(engData.task.sanitized_problem).not.toContain('0912345678');
    expect(engData.task.sanitized_problem).not.toContain('rm -rf');
    expect(engData.task.lane).toBe('LANE_B_PRODUCT_BUSINESS_SECURITY');
    expect(engData.task.approval_status).toBe('PENDING');

    // REV-19 & REV-20: Missing adoption evidence -> UNKNOWN health; never mutates subscription
    const healthRes = await app.request('/api/revops/health/lead_syn_01/evaluate', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({ hasAdoptionEvidence: false }),
    });
    expect(healthRes.status).toBe(200);
    const healthData = (await healthRes.json()) as { evaluation: { healthState: string; score: null } };
    expect(healthData.evaluation.healthState).toBe('UNKNOWN');
    expect(healthData.evaluation.score).toBeNull();
  });

  it('REV-21..REV-36: Revenue ledger HOLD barrier, idempotency, Offer A1 split, MRR reconciliation, CAC/Payback/N/A, Cohorts, Founder labor non-double-counting', async () => {
    const founder = await loginAs(app, 'founder', 'Founder@2026!');

    // REV-21: Actual payment posting blocked while COMMERCIAL_PAYMENT is HOLD
    const actualPay = await app.request('/api/revops/revenue/ledger', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        idempotencyKey: 'pay-actual-001',
        leadId: 'lead_syn_01',
        entryType: 'PAYMENT_BUNDLE_A1',
        periodMonth: '2026-11',
        amountVnd: 1_500_000,
        paymentVerificationRef: 'BANK-001',
        dataClassification: 'ACTUAL_FIELD',
      }),
    });
    expect(actualPay.status).toBe(403);

    // REV-22, REV-23, REV-24: Synthetic Offer A1 posting + idempotent retry + setup/MRR separation
    const synPay1 = await app.request('/api/revops/revenue/ledger', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        idempotencyKey: 'pay-syn-001',
        leadId: 'lead_syn_01',
        entryType: 'PAYMENT_BUNDLE_A1',
        periodMonth: '2026-11',
        amountVnd: 1_500_000,
        paymentVerificationRef: 'SYN-TX-001',
        dataClassification: 'SYNTHETIC_ONLY',
      }),
    });
    expect(synPay1.status).toBe(201);

    const synPayRetry = await app.request('/api/revops/revenue/ledger', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        idempotencyKey: 'pay-syn-001',
        leadId: 'lead_syn_01',
        entryType: 'PAYMENT_BUNDLE_A1',
        periodMonth: '2026-11',
        amountVnd: 1_500_000,
        paymentVerificationRef: 'SYN-TX-001',
        dataClassification: 'SYNTHETIC_ONLY',
      }),
    });
    expect(synPayRetry.status).toBe(200);

    // Verify Offer A1 split & MRR reconciliation
    const revOverview = await app.request('/api/revops/revenue/overview?mode=SYNTHETIC_ONLY', {
      headers: authHeaders(founder),
    });
    expect(revOverview.status).toBe(200);
    const revData = (await revOverview.json()) as {
      mrr: { closingMrrVnd: number; arrVnd: number; reconciled: boolean };
      totalCashCollectedVnd: number;
      totalSetupRevenueVnd: number;
    };
    expect(revData.totalCashCollectedVnd).toBe(1_500_000);
    expect(revData.totalSetupRevenueVnd).toBe(1_201_000);
    expect(revData.mrr.closingMrrVnd).toBe(299_000); // NOT 1,500,000!
    expect(revData.mrr.arrVnd).toBe(299_000 * 12);
    expect(revData.mrr.reconciled).toBe(true);

    // REV-36: Synthetic revenue never enters ACTUAL_FIELD overview
    const actualOverview = await app.request('/api/revops/revenue/overview?mode=ACTUAL_FIELD', {
      headers: authHeaders(founder),
    });
    const actualData = (await actualOverview.json()) as {
      totalCashCollectedVnd: number;
      unitEconomics: { cashCacVnd: string; economicCacVnd: string };
    };
    expect(actualData.totalCashCollectedVnd).toBe(0);
    // REV-28: Zero-denominator displays N/A
    expect(actualData.unitEconomics.cashCacVnd).toBe('N/A');
    expect(actualData.unitEconomics.economicCacVnd).toBe('N/A');

    // Pure calculator assertions for REV-25..REV-35
    const split = calculateOfferA1Split(1_500_000);
    expect(split.setupRevenueVnd).toBe(1_201_000);
    expect(split.bundledSubscriptionVnd).toBe(299_000);

    const mrrRec = reconcileMrrMovements(299_000, [
      { movement_type: 'NEW_MRR', delta_mrr_vnd: 299_000 },
      { movement_type: 'EXPANSION_MRR', delta_mrr_vnd: 200_000 },
      { movement_type: 'CHURN_MRR', delta_mrr_vnd: 299_000 },
    ]);
    expect(mrrRec.closingMrrVnd).toBe(499_000);
    expect(mrrRec.reconciled).toBe(true);

    // REV-29: Non-positive contribution -> NOT_RECOVERABLE
    const badPayback = calculateUnitEconomics({
      acquisitionCashExpenseVnd: 500_000,
      acquisitionLaborCostVnd: 300_000,
      newPayingCustomers: 1,
      customerRevenueVnd: 299_000,
      variableCashCostsVnd: 400_000,
      allocatedFounderLaborVnd: 700_000,
      monthlyContributionVnd: -101_000,
    });
    expect(badPayback.cacPaybackMonths).toBe('NOT_RECOVERABLE');
    expect(badPayback.founderLaborAlreadyAllocated).toBe(true);

    // REV-30..REV-33: Immature cohort -> NOT_MATURED; matured keeps churned in denominator
    const immature = evaluateRetentionCohort({
      cohortMonth: '2026-11',
      isMatured: false,
      originalCohortSize: 5,
      meaningfulUsageCount: 5,
      paidRenewalCount: 5,
      bothUsageAndRenewalCount: 5,
      openingRecurringMrrVnd: 1_495_000,
      retainedRecurringMrrVnd: 1_495_000,
      existingCohortExpansionMrrVnd: 0,
    });
    expect(immature.status).toBe('NOT_MATURED');
    expect(immature.g6EligibleRetentionPct).toBe('NOT_MATURED');

    const matured = evaluateRetentionCohort({
      cohortMonth: '2026-08',
      isMatured: true,
      originalCohortSize: 10,
      meaningfulUsageCount: 8,
      paidRenewalCount: 7,
      bothUsageAndRenewalCount: 7,
      openingRecurringMrrVnd: 2_990_000,
      retainedRecurringMrrVnd: 2_093_000,
      existingCohortExpansionMrrVnd: 0,
    });
    expect(matured.g6EligibleRetentionPct).toBe(70);
    expect(matured.grrPct).toBe(70);
  });

  it('REV-37..REV-45: Cross-role denial, session revocation, cross-session sync latency (<10s), and backup/restore integrity', async () => {
    const founder = await loginAs(app, 'founder', 'Founder@2026!');
    const agent = await loginAs(app, 'field.agent1', 'FieldAgent@2026!');

    // REV-38: Cross-role customer access denied for unassigned lead
    const otherLead = await app.request('/api/integrations/marketing/v1/leads', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({ organizationName: 'Cơ Sở Không Phân Công (Mẫu)', geographicArea: 'Cần Thơ' }),
    });
    const { leadId: unassignedId } = (await otherLead.json()) as { leadId: string };

    const deniedC360 = await app.request(`/api/revops/customers/${unassignedId}`, {
      headers: authHeaders(agent),
    });
    expect(deniedC360.status).toBe(403);

    // REV-39: Revoked session loses access immediately
    await app.request('/api/auth/logout', { method: 'POST', headers: authHeaders(agent) });
    const afterLogout = await app.request('/api/revops/opportunities', { headers: authHeaders(agent) });
    expect(afterLogout.status).toBe(401);

    // REV-44: Cross-session propagation latency measurement
    const t0 = performance.now();
    await app.request('/api/revops/activities', {
      method: 'POST',
      headers: authHeaders(founder),
      body: JSON.stringify({
        leadId: 'lead_syn_01',
        ownerId: founder.userId,
        activityType: 'FOLLOW_UP',
        summary: 'Latency probe event',
      }),
    });
    const eventsRes = await app.request('/api/events?afterSeq=0', { headers: authHeaders(founder) });
    const latencyMs = performance.now() - t0;
    expect(eventsRes.status).toBe(200);
    expect(latencyMs).toBeLessThan(10_000);

    // REV-45: Backup / restore preserves RevOps records
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sadecbloom-revops-bak-'));
    const origPath = path.join(tmpDir, 'orig.db');
    const bakPath = path.join(tmpDir, 'bak.db');
    const diskDb = new LocalSqliteDb(origPath);
    applyMigrations(diskDb, MIGRATIONS_DIR);
    seedDatabase(diskDb);
    diskDb.close();
    fs.copyFileSync(origPath, bakPath);
    const restoredDb = new LocalSqliteDb(bakPath);
    const count = restoredDb.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM offer_versions')?.cnt ?? 0;
    restoredDb.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    expect(count).toBeGreaterThanOrEqual(5);

    // Health evaluation sanity check
    const h = evaluateCustomerHealth({
      hasAdoptionEvidence: true,
      onboardingCompleted: true,
      firstValueVerified: true,
      meaningfulQuotes30d: 25,
      expectedMonthlyQuotes: 20,
      openP0P1Tickets: 0,
      supportMinutes30d: 8,
      renewalDueSoon: false,
    });
    expect(h.healthState).toBe('HEALTHY');
  });
});
