import { z } from 'zod';

// --- SC02-C RevOps Enums ---

export const LIFECYCLE_STAGES = [
  'PUBLIC_PROSPECT',
  'QUALIFIED_PROSPECT',
  'PILOT_CANDIDATE',
  'PILOT_ACTIVE',
  'CUSTOMER_SETUP_ONLY',
  'CUSTOMER_RECURRING',
  'CUSTOMER_CHURNED',
  'ARCHIVED',
] as const;
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];

export const OPPORTUNITY_STAGES = [
  'NEW_LEAD',
  'QUALIFICATION',
  'DISCOVERY',
  'PAIN_CONFIRMED',
  'WTP_VALIDATION',
  'PILOT_INTEREST',
  'PILOT_READY',
  'OFFER_PROPOSED',
  'DECISION_PENDING',
  'CLOSED_WON',
  'CLOSED_LOST',
  'ON_HOLD',
] as const;
export type OpportunityStage = (typeof OPPORTUNITY_STAGES)[number];

export const ACTIVITY_TYPES = [
  'DISCOVERY',
  'CALL_ATTEMPT',
  'MANUAL_ZALO_CONTACT',
  'MEETING',
  'PRODUCT_DEMO',
  'OFFER_DISCUSSION',
  'FOLLOW_UP',
  'OBJECTION',
  'PILOT_INTEREST',
  'CONTRACT_REVIEW',
  'RENEWAL_REVIEW',
  'CUSTOMER_SUCCESS_CHECK',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const SUPPORT_CATEGORIES = [
  'BUG',
  'UX_ISSUE',
  'DOMAIN_DATA',
  'ONBOARDING',
  'QUOTE_ACCURACY',
  'ACCOUNT_ACCESS',
  'BILLING_QUESTION',
  'FEATURE_REQUEST',
  'SECURITY',
  'PRIVACY',
  'GENERAL_SUPPORT',
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const SUPPORT_PRIORITIES = ['P0', 'P1', 'P2', 'P3'] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

export const SUPPORT_STATUSES = [
  'OPEN',
  'TRIAGED',
  'ASSIGNED',
  'IN_PROGRESS',
  'WAITING_CUSTOMER',
  'WAITING_ENGINEERING',
  'RESOLVED',
  'VERIFIED',
  'CLOSED',
] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const HEALTH_STATES = ['UNKNOWN', 'HEALTHY', 'WATCH', 'AT_RISK', 'CRITICAL'] as const;
export type HealthState = (typeof HEALTH_STATES)[number];

export const CHURN_REASONS = [
  'NO_RECURRING_NEED',
  'SEASONAL_DEMAND',
  'PRICE',
  'PRODUCT_RELIABILITY',
  'AI_ACCURACY',
  'SLOW_WORKFLOW',
  'ONBOARDING_FRICTION',
  'SUPPORT_QUALITY',
  'COMPETITOR',
  'MANUAL_ZALO_PREFERRED',
  'BUSINESS_CLOSED',
  'UNKNOWN',
] as const;
export type ChurnReason = (typeof CHURN_REASONS)[number];

// --- Zod Validation Schemas ---

export const MarketingLeadIngestSchema = z.object({
  organizationName: z.string().trim().min(2).max(160),
  organizationType: z.string().trim().min(2).max(80).default('WHOLESALE_NURSERY'),
  businessSide: z.enum(['SELLER', 'BUYER', 'BOTH']).default('SELLER'),
  geographicArea: z.string().trim().min(2).max(100).default('Sa Đéc, Đồng Tháp'),
  productSegment: z.string().trim().min(2).max(120).default('Hoa kiểng sỉ'),
  campaignAttribution: z.string().trim().min(1).max(120).default('MARKETING_HOMEPAGE_V1'),
  publicSourceRef: z.string().trim().min(2).max(300).default('marketing://synthetic-homepage'),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const CreateOpportunitySchema = z.object({
  leadId: z.string().min(1),
  ownerId: z.string().min(1),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  primaryUseCase: z.string().trim().min(2).max(300),
  offerVersionId: z.string().optional(),
  estimatedOneTimeVnd: z.number().int().min(0).default(1_500_000),
  estimatedRecurringVnd: z.number().int().min(0).default(299_000),
  probabilityHypothesis: z.number().int().min(0).max(100).default(20),
  nextAction: z.string().trim().min(2).max(300),
  nextActionDeadline: z.string().optional(),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const TransitionOpportunityStageSchema = z.object({
  toStage: z.enum(OPPORTUNITY_STAGES),
  evidenceRef: z.string().max(300).default(''),
  reason: z.string().max(400).default(''),
  lostReason: z.string().max(200).optional(),
  holdReason: z.string().max(200).optional(),
  wtpLevel: z.enum(['W0', 'W1', 'W2', 'W3', 'W4']).optional(),
  version: z.number().int().positive(),
});

export const CreateSalesActivitySchema = z.object({
  leadId: z.string().min(1),
  opportunityId: z.string().optional(),
  ownerId: z.string().min(1),
  activityType: z.enum(ACTIVITY_TYPES),
  summary: z.string().trim().min(2).max(400),
  outcome: z.string().max(400).default(''),
  draftMessage: z.string().max(1000).default(''),
  nextAction: z.string().max(300).default(''),
  dueAt: z.string().optional(),
  founderDecisionRequested: z.boolean().default(false),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const CreateSupportTicketSchema = z.object({
  leadId: z.string().min(1),
  ownerId: z.string().optional(),
  category: z.enum(SUPPORT_CATEGORIES),
  priority: z.enum(SUPPORT_PRIORITIES).default('P2'),
  summary: z.string().trim().min(3).max(400),
  evidenceRef: z.string().max(300).default(''),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const LogSupportTimeSchema = z.object({
  minutesSpent: z.number().int().min(1).max(600),
  hourlyRateVnd: z.number().int().min(0).max(1_000_000).default(100_000),
  note: z.string().max(300).default(''),
});

export const PostRevenueLedgerSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(128),
  leadId: z.string().min(1),
  agreementId: z.string().optional(),
  subscriptionId: z.string().optional(),
  paymentVerificationId: z.string().optional(),
  entryType: z.enum(['PAYMENT_BUNDLE_A1', 'PAYMENT_SUBSCRIPTION', 'REFUND', 'CREDIT', 'DISCOUNT', 'TAX_RESERVE']),
  subscriptionAction: z.enum(['NEW', 'RENEWAL', 'UPGRADE', 'DOWNGRADE', 'REACTIVATION']).optional(),
  previousMrrVnd: z.number().int().min(0).optional(),
  bundledMonths: z.number().int().min(1).max(12).optional(),
  monthlyRateVnd: z.number().int().min(0).optional(),
  flowType: z.enum(['FLOW_A_SERVICE_REVENUE', 'FLOW_B_PLANT_TRADE']).default('FLOW_A_SERVICE_REVENUE'),
  periodMonth: z.string().regex(/^\d{4}-\d{2}$/),
  amountVnd: z.number().int().positive(),
  paymentVerificationRef: z.string().trim().min(2).max(200),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const CreateCommercialAgreementSchema = z.object({
  leadId: z.string().min(1),
  opportunityId: z.string().optional(),
  offerVersionId: z.string().min(1),
  contractValueVnd: z.number().int().min(0),
  setupAllocationVnd: z.number().int().min(0).default(0),
  bundledSubscriptionVnd: z.number().int().min(0).default(0),
  recurringMonthlyVnd: z.number().int().min(0).default(0),
  discountVnd: z.number().int().min(0).default(0),
  discountAuthorized: z.boolean().default(false),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const CreateSubscriptionSchema = z.object({
  leadId: z.string().min(1),
  agreementId: z.string().min(1),
  offerVersionId: z.string().min(1),
  status: z.enum(['DRAFT', 'PENDING_AUTHORIZATION', 'TRIAL', 'ACTIVE', 'RENEWAL_DUE', 'GRACE_PERIOD', 'EXPIRED', 'CANCELLED']).default('ACTIVE'),
  mrrVnd: z.number().int().min(0).default(299_000),
  aiQuotaLimit: z.number().int().min(1).max(250).default(100),
  currentPeriodStart: z.string().min(4),
  currentPeriodEnd: z.string().min(4),
  cohortMonth: z.string().regex(/^\d{4}-\d{2}$/),
  cohortType: z.enum(['FIRST_PAYING', 'RECURRING_SUBSCRIPTION', 'BUNDLED_SUBSCRIPTION']).default('BUNDLED_SUBSCRIPTION'),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const UpdateSubscriptionStatusSchema = z.object({
  status: z.enum(['DRAFT', 'PENDING_AUTHORIZATION', 'TRIAL', 'ACTIVE', 'RENEWAL_DUE', 'GRACE_PERIOD', 'EXPIRED', 'CANCELLED']),
  cohortType: z.enum(['FIRST_PAYING', 'RECURRING_SUBSCRIPTION', 'BUNDLED_SUBSCRIPTION']).optional(),
  aiQuotaLimit: z.number().int().min(1).max(250).optional(),
  version: z.number().int().positive(),
});

export const CreateCommercialDocumentSchema = z.object({
  agreementId: z.string().min(1),
  leadId: z.string().min(1),
  documentType: z.enum(['ORDER_FORM_DRAFT', 'PRO_FORMA_PAYMENT_REQUEST', 'NON_TAX_RECEIPT_DRAFT', 'TAX_INVOICE']),
  isTaxInvoice: z.boolean().default(false),
  amountVnd: z.number().int().min(0),
  taxTreatment: z.string().max(120).default('UNVERIFIED_RESERVE_7PCT'),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const CreatePaymentVerificationSchema = z.object({
  leadId: z.string().min(1),
  agreementId: z.string().optional(),
  offerVersionId: z.string().optional(),
  flowType: z.enum(['FLOW_A_SERVICE_REVENUE', 'FLOW_B_PLANT_TRADE']).default('FLOW_A_SERVICE_REVENUE'),
  expectedAmountVnd: z.number().int().positive(),
  receivedAmountVnd: z.number().int().min(0).default(0),
  receivingAccountRef: z.string().trim().min(2).max(160).default('SYNTHETIC_NON_PAYABLE_ACCOUNT'),
  transactionRef: z.string().trim().min(4).max(128),
  evidenceRef: z.string().trim().max(300).default(''),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const VerifyPaymentSchema = z.object({
  verificationStatus: z.enum(['VERIFIED_RECEIVED', 'PARTIALLY_RECEIVED', 'DISPUTED', 'REFUNDED', 'CANCELLED']),
  receivedAmountVnd: z.number().int().min(0),
  evidenceRef: z.string().trim().min(2).max(300),
  disputeReason: z.string().max(300).default(''),
});

export const RecordChurnSchema = z.object({
  leadId: z.string().min(1),
  subscriptionId: z.string().optional(),
  churnType: z.enum(['VOLUNTARY', 'INVOLUNTARY', 'EXPIRY', 'LOST_PILOT', 'DOWNGRADE']),
  reasonCode: z.enum(CHURN_REASONS),
  customerConfirmedReason: z.string().max(300).default(''),
  staffInterpretation: z.string().max(300).default(''),
  lostMrrVnd: z.number().int().min(0).default(0),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

export const CreateExpansionSchema = z.object({
  leadId: z.string().min(1),
  opportunityType: z.enum(['UPGRADE_SELLER_PRO', 'ADDITIONAL_CATALOG', 'BUYER_PROCUREMENT_INTEREST', 'REFERRAL']),
  referredOrgName: z.string().max(160).default(''),
  hypothesis: z.string().trim().min(3).max(400),
  evidenceRef: z.string().max(300).default(''),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'ACTUAL_FIELD']).default('SYNTHETIC_ONLY'),
});

// --- Pure Domain Calculators (Economic Truth & Deterministic Rules) ---

export interface OfferA1Allocation {
  totalBundleVnd: number;
  setupRevenueVnd: number;
  bundledSubscriptionVnd: number;
  cashCollectedVnd: number;
  recurringMrrContributionVnd: number;
}

/**
 * Offer A1 management allocation:
 * Total bundle: 1,500,000 VND -> Setup: 1,201,000 VND + Bundled 1-month sub: 299,000 VND.
 * Cash collected is 1,500,000 VND (never double-counted with the 299k bundled sub).
 * Setup fee is NEVER counted as recurring MRR.
 */
export function calculateOfferA1Split(totalBundleVnd = 1_500_000): OfferA1Allocation {
  const bundledSubscriptionVnd = Math.min(299_000, totalBundleVnd);
  const setupRevenueVnd = Math.max(0, totalBundleVnd - bundledSubscriptionVnd);
  return {
    totalBundleVnd,
    setupRevenueVnd,
    bundledSubscriptionVnd,
    cashCollectedVnd: totalBundleVnd,
    recurringMrrContributionVnd: bundledSubscriptionVnd,
  };
}

export interface MrrReconciliation {
  openingMrrVnd: number;
  newMrrVnd: number;
  expansionMrrVnd: number;
  contractionMrrVnd: number;
  churnMrrVnd: number;
  reactivationMrrVnd: number;
  closingMrrVnd: number;
  arrVnd: number;
  reconciled: boolean;
}

export function reconcileMrrMovements(
  openingMrrVnd: number,
  movements: Array<{ movement_type: string; delta_mrr_vnd: number }>
): MrrReconciliation {
  let newMrrVnd = 0;
  let expansionMrrVnd = 0;
  let contractionMrrVnd = 0;
  let churnMrrVnd = 0;
  let reactivationMrrVnd = 0;

  for (const m of movements) {
    switch (m.movement_type) {
      case 'NEW_MRR':
        newMrrVnd += m.delta_mrr_vnd;
        break;
      case 'EXPANSION_MRR':
        expansionMrrVnd += m.delta_mrr_vnd;
        break;
      case 'CONTRACTION_MRR':
        contractionMrrVnd += Math.abs(m.delta_mrr_vnd);
        break;
      case 'CHURN_MRR':
        churnMrrVnd += Math.abs(m.delta_mrr_vnd);
        break;
      case 'REACTIVATION_MRR':
        reactivationMrrVnd += m.delta_mrr_vnd;
        break;
    }
  }

  const closingMrrVnd =
    openingMrrVnd + newMrrVnd + expansionMrrVnd + reactivationMrrVnd - contractionMrrVnd - churnMrrVnd;

  return {
    openingMrrVnd,
    newMrrVnd,
    expansionMrrVnd,
    contractionMrrVnd,
    churnMrrVnd,
    reactivationMrrVnd,
    closingMrrVnd,
    arrVnd: closingMrrVnd * 12,
    reconciled:
      openingMrrVnd + newMrrVnd + expansionMrrVnd + reactivationMrrVnd - contractionMrrVnd - churnMrrVnd ===
      closingMrrVnd,
  };
}

export interface UnitEconomicsResult {
  cashCacVnd: number | 'N/A';
  economicCacVnd: number | 'N/A';
  cashContributionVnd: number;
  economicContributionVnd: number;
  cacPaybackMonths: number | 'N/A' | 'NOT_RECOVERABLE';
  founderLaborAlreadyAllocated: boolean;
}

export function calculateUnitEconomics(input: {
  acquisitionCashExpenseVnd: number;
  acquisitionLaborCostVnd: number;
  newPayingCustomers: number;
  customerRevenueVnd: number;
  variableCashCostsVnd: number;
  allocatedFounderLaborVnd: number;
  monthlyContributionVnd: number;
}): UnitEconomicsResult {
  const cashCacVnd =
    input.newPayingCustomers > 0
      ? Math.round(input.acquisitionCashExpenseVnd / input.newPayingCustomers)
      : 'N/A';
  const economicCacVnd =
    input.newPayingCustomers > 0
      ? Math.round((input.acquisitionCashExpenseVnd + input.acquisitionLaborCostVnd) / input.newPayingCustomers)
      : 'N/A';

  const cashContributionVnd = input.customerRevenueVnd - input.variableCashCostsVnd;
  const economicContributionVnd = cashContributionVnd - input.allocatedFounderLaborVnd;

  let cacPaybackMonths: number | 'N/A' | 'NOT_RECOVERABLE' = 'N/A';
  if (typeof economicCacVnd === 'number') {
    if (input.monthlyContributionVnd <= 0) {
      cacPaybackMonths = 'NOT_RECOVERABLE';
    } else {
      cacPaybackMonths = Number((economicCacVnd / input.monthlyContributionVnd).toFixed(2));
    }
  }

  return {
    cashCacVnd,
    economicCacVnd,
    cashContributionVnd,
    economicContributionVnd,
    cacPaybackMonths,
    founderLaborAlreadyAllocated: input.allocatedFounderLaborVnd > 0,
  };
}

export interface HealthEvaluation {
  healthState: HealthState;
  score: number | null;
  reasons: string[];
}

export function evaluateCustomerHealth(input: {
  hasAdoptionEvidence: boolean;
  onboardingCompleted: boolean;
  firstValueVerified: boolean;
  meaningfulQuotes30d: number;
  expectedMonthlyQuotes: number;
  openP0P1Tickets: number;
  supportMinutes30d: number;
  renewalDueSoon: boolean;
}): HealthEvaluation {
  if (!input.hasAdoptionEvidence) {
    return {
      healthState: 'UNKNOWN',
      score: null,
      reasons: ['Chưa đủ dữ liệu sử dụng thực tế (adoption evidence) để đánh giá sức khỏe khách hàng.'],
    };
  }

  let score = 100;
  const reasons: string[] = [];

  if (!input.onboardingCompleted) {
    score -= 20;
    reasons.push('Onboarding chưa hoàn tất.');
  }
  if (!input.firstValueVerified) {
    score -= 25;
    reasons.push('Chưa đạt First Value (chưa có báo giá hợp lệ được gửi cho khách thực).');
  }
  if (input.expectedMonthlyQuotes > 0 && input.meaningfulQuotes30d < input.expectedMonthlyQuotes * 0.5) {
    score -= 20;
    reasons.push(`Tần suất báo giá thấp (${input.meaningfulQuotes30d}/${input.expectedMonthlyQuotes} báo giá/30 ngày).`);
  }
  if (input.openP0P1Tickets > 0) {
    score -= 30;
    reasons.push(`Đang có ${input.openP0P1Tickets} ticket mức P0/P1 chưa xử lý xong.`);
  }
  if (input.supportMinutes30d > 20) {
    score -= 15;
    reasons.push(`Gánh nặng hỗ trợ cao (${input.supportMinutes30d} phút/tháng > ngưỡng OPC 20 phút).`);
  }
  if (input.renewalDueSoon) {
    reasons.push('Sắp đến hạn gia hạn — cần chuẩn bị buổi rà soát gia hạn.');
  }

  score = Math.max(0, Math.min(100, score));
  let healthState: HealthState = 'HEALTHY';
  if (score < 40 || input.openP0P1Tickets >= 2) healthState = 'CRITICAL';
  else if (score < 60) healthState = 'AT_RISK';
  else if (score < 80) healthState = 'WATCH';

  if (reasons.length === 0) {
    reasons.push('Onboarding hoàn tất, đã đạt First Value và sử dụng ổn định.');
  }

  return { healthState, score, reasons };
}

export interface CohortEvaluation {
  cohortMonth: string;
  cohortSize: number;
  status: 'NOT_MATURED' | 'MATURED';
  meaningfulUsageCount: number;
  paidRenewalCount: number;
  g6EligibleRetentionPct: number | 'NOT_MATURED' | 'N/A';
  grrPct: number | 'NOT_MATURED' | 'N/A';
  nrrPct: number | 'NOT_MATURED' | 'N/A';
}

export function evaluateRetentionCohort(input: {
  cohortMonth: string;
  isMatured: boolean;
  originalCohortSize: number;
  meaningfulUsageCount: number;
  paidRenewalCount: number;
  bothUsageAndRenewalCount: number;
  openingRecurringMrrVnd: number;
  retainedRecurringMrrVnd: number;
  existingCohortExpansionMrrVnd: number;
}): CohortEvaluation {
  if (!input.isMatured) {
    return {
      cohortMonth: input.cohortMonth,
      cohortSize: input.originalCohortSize,
      status: 'NOT_MATURED',
      meaningfulUsageCount: input.meaningfulUsageCount,
      paidRenewalCount: input.paidRenewalCount,
      g6EligibleRetentionPct: 'NOT_MATURED',
      grrPct: 'NOT_MATURED',
      nrrPct: 'NOT_MATURED',
    };
  }

  const g6EligibleRetentionPct =
    input.originalCohortSize > 0
      ? Number(((input.bothUsageAndRenewalCount / input.originalCohortSize) * 100).toFixed(1))
      : 'N/A';

  const grrPct =
    input.openingRecurringMrrVnd > 0
      ? Number(((Math.min(input.retainedRecurringMrrVnd, input.openingRecurringMrrVnd) / input.openingRecurringMrrVnd) * 100).toFixed(1))
      : 'N/A';

  const nrrPct =
    input.openingRecurringMrrVnd > 0
      ? Number((((input.retainedRecurringMrrVnd + input.existingCohortExpansionMrrVnd) / input.openingRecurringMrrVnd) * 100).toFixed(1))
      : 'N/A';

  return {
    cohortMonth: input.cohortMonth,
    cohortSize: input.originalCohortSize,
    status: 'MATURED',
    meaningfulUsageCount: input.meaningfulUsageCount,
    paidRenewalCount: input.paidRenewalCount,
    g6EligibleRetentionPct,
    grrPct,
    nrrPct,
  };
}

// --- SC05 First Revenue Closure Pure Calculators ---

export interface BundleAllocation {
  totalBundleVnd: number;
  bundledMonths: number;
  monthlyRateVnd: number;
  setupRevenueVnd: number;
  bundledSubscriptionTotalVnd: number;
  recognizedMonth1SubVnd: number;
  recognizedMonth1TotalVnd: number;
  deferredRevenueVnd: number;
  cashCollectedVnd: number;
  recurringMrrContributionVnd: number;
}

/**
 * General bundle allocation supporting both Offer A1 (1 month bundled -> 0 deferred)
 * and Offer A (3 months bundled -> 2 months deferred = 598,000 VND).
 */
export function calculateBundleAllocation(
  totalBundleVnd = 1_500_000,
  bundledMonths = 1,
  monthlyRateVnd = 299_000
): BundleAllocation {
  const safeMonths = Math.max(1, Math.floor(bundledMonths));
  const bundledSubscriptionTotalVnd = Math.min(totalBundleVnd, safeMonths * monthlyRateVnd);
  const setupRevenueVnd = Math.max(0, totalBundleVnd - bundledSubscriptionTotalVnd);
  const recognizedMonth1SubVnd = Math.min(bundledSubscriptionTotalVnd, monthlyRateVnd);
  const deferredRevenueVnd = Math.max(0, bundledSubscriptionTotalVnd - recognizedMonth1SubVnd);
  return {
    totalBundleVnd,
    bundledMonths: safeMonths,
    monthlyRateVnd,
    setupRevenueVnd,
    bundledSubscriptionTotalVnd,
    recognizedMonth1SubVnd,
    recognizedMonth1TotalVnd: setupRevenueVnd + recognizedMonth1SubVnd,
    deferredRevenueVnd,
    cashCollectedVnd: totalBundleVnd,
    recurringMrrContributionVnd: recognizedMonth1SubVnd,
  };
}

export interface CommercialPreflightItem {
  code: string;
  label: string;
  status: 'READY' | 'HOLD' | 'UNKNOWN' | 'BLOCKED';
  detail: string;
}

export interface CommercialPreflightResult {
  overallStatus: 'READY_FOR_LIVE_COMMERCIAL' | 'BLOCKED';
  readyCount: number;
  totalCount: number;
  blockers: string[];
  items: CommercialPreflightItem[];
}

export function evaluateCommercialPreflight(decisions: Record<string, string>): CommercialPreflightResult {
  const isApproved = (code: string) => decisions[code] === 'APPROVED';
  const items: CommercialPreflightItem[] = [
    {
      code: 'A_G0_SOURCE_RESEARCH',
      label: 'G0 Source Research (FD-01)',
      status: isApproved('FD-01') ? 'READY' : 'HOLD',
      detail: isApproved('FD-01') ? 'Đã đồng bộ 2 PDF gốc.' : 'Thiếu 2 PDF gốc (PDF_SYNC_REQUIRED).',
    },
    {
      code: 'B_G0_FINANCIAL_RECONCILIATION',
      label: 'G0 Financial Reconciliation (FD-02)',
      status: isApproved('FD-02') ? 'READY' : 'HOLD',
      detail: isApproved('FD-02') ? 'Đã đối soát kinh tế học (<= 649 VNĐ/call).' : 'Chưa chốt cấu trúc Offer (FD-02).',
    },
    {
      code: 'C_G0_LEGAL_CLEARANCE',
      label: 'G0 Legal Clearance (FD-04)',
      status: isApproved('FD-04') ? 'READY' : 'HOLD',
      detail: isApproved('FD-04') ? 'Đã có legal clearance.' : 'Chưa có ý kiến luật sư Việt Nam cho L1–L5.',
    },
    {
      code: 'D_G1_DISCOVERY',
      label: 'G1 Customer Discovery (FD-03)',
      status: isApproved('FD-03') ? 'READY' : 'HOLD',
      detail: isApproved('FD-03') ? 'Đã mở APPROVED_DAY_1.' : 'DAY1_NOT_AUTHORIZED (0/30 phỏng vấn).',
    },
    {
      code: 'E_G2_AI_BENCHMARK',
      label: 'G2 AI Speech Benchmark',
      status: isApproved('G2_AI_BENCHMARK') ? 'READY' : 'HOLD',
      detail: isApproved('G2_AI_BENCHMARK') ? 'Đã đạt WER < 5% và chi phí <= 649 VNĐ/call.' : 'Chưa đo benchmark thực tế (0/100 mẫu).',
    },
    {
      code: 'F_SELLER_PRODUCT_READINESS',
      label: 'Seller Product Readiness',
      status: isApproved('FOUNDER_ACCEPTANCE') ? 'READY' : 'HOLD',
      detail: isApproved('FOUNDER_ACCEPTANCE') ? 'Đã ký FOUNDER_ACCEPTANCE.' : 'Chờ UAT 5 phút & vá GAP-01 PDF tiếng Việt.',
    },
    {
      code: 'G_G3_PILOT_EVIDENCE',
      label: 'G3 Pilot Usage Proof',
      status: isApproved('G3_PILOT') ? 'READY' : 'HOLD',
      detail: isApproved('G3_PILOT') ? 'Đạt >= 5 vựa pilot / 20 báo giá.' : '0/5 vựa pilot thực tế.',
    },
    {
      code: 'H_LEGAL_ENTITY_INVOICING',
      label: 'Pháp nhân & Hóa đơn Điện tử (FD-05)',
      status: isApproved('FD-05') ? 'READY' : 'UNKNOWN',
      detail: isApproved('FD-05') ? 'Đã xác minh pháp nhân & HĐĐT.' : 'FD-05 UNKNOWN — cấm xuất hóa đơn thuế thật.',
    },
    {
      code: 'I_APPROVED_OFFER',
      label: 'Gói chào bán được duyệt (LIVE_COMMERCIAL_OFFERS)',
      status: isApproved('LIVE_COMMERCIAL_OFFERS') ? 'READY' : 'HOLD',
      detail: isApproved('LIVE_COMMERCIAL_OFFERS') ? 'Offer đã được phê duyệt thương mại.' : 'Chỉ ở mức giả thuyết (APPROVED_HYPOTHESIS).',
    },
    {
      code: 'J_PAYMENT_AUTHORIZATION',
      label: 'Phê duyệt Thu tiền (COMMERCIAL_PAYMENT)',
      status: isApproved('COMMERCIAL_PAYMENT') && isApproved('CONTRACT_EXECUTION') ? 'READY' : 'HOLD',
      detail:
        isApproved('COMMERCIAL_PAYMENT') && isApproved('CONTRACT_EXECUTION')
          ? 'Đã mở khóa thu tiền và ký kết hợp đồng.'
          : 'COMMERCIAL_PAYMENT hoặc CONTRACT_EXECUTION đang HOLD.',
    },
    {
      code: 'K_DATA_PROCESSING',
      label: 'Phê duyệt Xử lý Dữ liệu (REAL_CUSTOMER_DATA)',
      status: isApproved('REAL_CUSTOMER_DATA') ? 'READY' : 'HOLD',
      detail: isApproved('REAL_CUSTOMER_DATA') ? 'Đã được phép xử lý dữ liệu khách thật.' : 'Chỉ cho phép SYNTHETIC_ONLY.',
    },
    {
      code: 'L_RECEIVING_ACCOUNT',
      label: 'Tài khoản Ngân hàng Nhận tiền SaDecBloom',
      status: isApproved('VERIFIED_RECEIVING_ACCOUNT') ? 'READY' : 'BLOCKED',
      detail: isApproved('VERIFIED_RECEIVING_ACCOUNT') ? 'Đã xác minh tài khoản doanh nghiệp.' : 'Chưa cấu hình tài khoản nhận tiền thật của SaDecBloom.',
    },
    {
      code: 'M_SUPPORT_CAPACITY',
      label: 'Năng lực Hỗ trợ & Onboarding (OPC)',
      status: isApproved('OPC_SUPPORT_CAPACITY') ? 'READY' : 'HOLD',
      detail: isApproved('OPC_SUPPORT_CAPACITY') ? 'Đủ năng lực hỗ trợ < 20 phút/khách/tháng.' : 'Founder-only (trần WIP <= 5 ca onboarding đồng thời).',
    },
  ];

  const blockers = items.filter((i) => i.status !== 'READY').map((i) => `${i.code}: ${i.detail}`);
  const readyCount = items.length - blockers.length;
  return {
    overallStatus: blockers.length === 0 ? 'READY_FOR_LIVE_COMMERCIAL' : 'BLOCKED',
    readyCount,
    totalCount: items.length,
    blockers,
    items,
  };
}

export interface G4ProgressEvaluation {
  independentPayingCustomers: number;
  targetCustomers: number;
  status: 'KILL_OR_PIVOT_REVIEW' | 'HOLD_REASSESS' | 'ELIGIBLE_FOR_FOUNDER_G4_REVIEW';
  autoGatePassAllowed: false;
  recommendation: string;
}

export function evaluateG4Progress(independentPayingCustomers: number): G4ProgressEvaluation {
  if (independentPayingCustomers <= 0) {
    return {
      independentPayingCustomers: 0,
      targetCustomers: 3,
      status: 'KILL_OR_PIVOT_REVIEW',
      autoGatePassAllowed: false,
      recommendation: '0 khách hàng độc lập trả phí — dừng mở rộng Seller BUILD và kích hoạt rà soát PIVOT/KILL tại Ngày 30.',
    };
  }
  if (independentPayingCustomers < 3) {
    return {
      independentPayingCustomers,
      targetCustomers: 3,
      status: 'HOLD_REASSESS',
      autoGatePassAllowed: false,
      recommendation: `${independentPayingCustomers}/3 khách hàng độc lập trả phí — giữ HOLD/REASSESS, không tự động mở rộng.`,
    };
  }
  return {
    independentPayingCustomers,
    targetCustomers: 3,
    status: 'ELIGIBLE_FOR_FOUNDER_G4_REVIEW',
    autoGatePassAllowed: false,
    recommendation: `Đạt ${independentPayingCustomers}/3 khách hàng độc lập trả phí — đủ điều kiện trình Founder duyệt Cổng G4 (không tự động PASS).`,
  };
}

export interface OpcGuardrailsEvaluation {
  aiCostPerCallVnd: number;
  aiCostCeilingVnd: number;
  aiCostBreached: boolean;
  avgSupportMinutesPerCustomer: number;
  supportCeilingMinutes: number;
  supportBreached: boolean;
  activeOnboardings: number;
  wipCapOnboardings: number;
  wipBreached: boolean;
  warnings: string[];
}

export function evaluateOpcGuardrails(input: {
  aiCostPerCallVnd: number;
  avgSupportMinutesPerCustomer: number;
  activeOnboardings: number;
  aiCostCeilingVnd?: number;
  supportCeilingMinutes?: number;
  wipCapOnboardings?: number;
}): OpcGuardrailsEvaluation {
  const aiCostCeilingVnd = input.aiCostCeilingVnd ?? 649;
  const supportCeilingMinutes = input.supportCeilingMinutes ?? 20;
  const wipCapOnboardings = input.wipCapOnboardings ?? 5;

  const aiCostBreached = input.aiCostPerCallVnd > aiCostCeilingVnd;
  const supportBreached = input.avgSupportMinutesPerCustomer > supportCeilingMinutes;
  const wipBreached = input.activeOnboardings > wipCapOnboardings;

  const warnings: string[] = [];
  if (aiCostBreached) {
    warnings.push(`Chi phí AI (${input.aiCostPerCallVnd} VNĐ/call) vượt trần ${aiCostCeilingVnd} VNĐ/call cho Cash CM >= 70%.`);
  }
  if (supportBreached) {
    warnings.push(`Thời gian hỗ trợ (${input.avgSupportMinutesPerCustomer} phút/khách/tháng) vượt trần ${supportCeilingMinutes} phút.`);
  }
  if (wipBreached) {
    warnings.push(`Số ca onboarding đang mở (${input.activeOnboardings}) vượt trần WIP ${wipCapOnboardings} ca của Founder.`);
  }

  return {
    aiCostPerCallVnd: input.aiCostPerCallVnd,
    aiCostCeilingVnd,
    aiCostBreached,
    avgSupportMinutesPerCustomer: input.avgSupportMinutesPerCustomer,
    supportCeilingMinutes,
    supportBreached,
    activeOnboardings: input.activeOnboardings,
    wipCapOnboardings,
    wipBreached,
    warnings,
  };
}

