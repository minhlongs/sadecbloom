import { z } from 'zod';

export const MARKETING_STAGES = [
  'PUBLIC_LEAD',
  'INBOUND_INTEREST',
  'MARKETING_QUALIFIED_LEAD',
  'FIELD_ICP_CONFIRMED',
  'ACTUAL_INTERVIEW',
  'CREDIBLE_WTP',
  'PILOT',
  'PAYING_CUSTOMER',
] as const;

export type MarketingStage = (typeof MARKETING_STAGES)[number];

export const MARKETING_AUTH_FLAGS = [
  'MARKETING_LOCAL_BUILD',
  'MARKETING_PUBLIC_DEPLOYMENT',
  'MARKETING_REAL_LEAD_CAPTURE',
  'MARKETING_ANALYTICS_ACTIVATION',
  'MARKETING_CAMPAIGN_ACTIVATION',
  'MARKETING_PAID_SPEND',
  'MARKETING_EXTERNAL_MESSAGING',
  'MARKETING_CONTENT_PUBLICATION',
] as const;

export type MarketingAuthFlag = (typeof MARKETING_AUTH_FLAGS)[number];

export const UNSAFE_HTML_PATTERN = /<\s*(script|iframe|object|embed|svg|style|link|meta)\b|on\w+\s*=|javascript:/i;

export function containsUnsafeHtml(input: string): boolean {
  return UNSAFE_HTML_PATTERN.test(input);
}

export const PublicLeadCaptureSchema = z.object({
  inquiryType: z.enum(['SELLER_PILOT', 'BUYER_DISCOVERY', 'GENERAL_INQUIRY']),
  organizationName: z.string().trim().min(2).max(160),
  businessType: z.string().trim().max(120).default(''),
  productSegment: z.string().trim().max(160).default(''),
  geographicArea: z.string().trim().min(2).max(120),
  quotationFrequency: z.string().trim().max(80).default(''),
  currentWorkflow: z.string().trim().max(240).default(''),
  mainProblem: z.string().trim().min(4).max(500),
  preferredContactChannel: z.enum(['ZALO_MANUAL', 'PHONE_CALLBACK', 'EMAIL_FOLLOWUP']).default('ZALO_MANUAL'),
  contactValue: z.string().trim().min(3).max(120),
  privacyNoticeAck: z.literal(true),
  marketingOptIn: z.boolean().default(false),
  syntheticModeAck: z.literal(true).default(true),
  honeypot: z.string().max(0).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  utmSource: z.string().trim().max(80).default(''),
  utmMedium: z.string().trim().max(80).default(''),
  utmCampaign: z.string().trim().max(120).default(''),
  utmContent: z.string().trim().max(120).default(''),
  utmTerm: z.string().trim().max(120).default(''),
  referralCode: z.string().trim().max(80).default(''),
});

export type PublicLeadCaptureInput = z.infer<typeof PublicLeadCaptureSchema>;

export const PublicAnalyticsEventSchema = z
  .object({
    eventName: z.enum([
      'page_view',
      'landing_view',
      'cta_clicked',
      'sample_quote_viewed',
      'form_started',
      'form_validation_failed',
      'form_submitted',
    ]),
    routePath: z.string().trim().min(1).max(160),
    utmSource: z.string().trim().max(80).default(''),
    utmMedium: z.string().trim().max(80).default(''),
    utmCampaign: z.string().trim().max(120).default(''),
    utmContent: z.string().trim().max(120).default(''),
    utmTerm: z.string().trim().max(120).default(''),
    referrerType: z.string().trim().max(80).default('DIRECT_UNKNOWN'),
  })
  .strict();

export const CampaignStatusPatchSchema = z
  .object({
    status: z
      .enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'REJECTED', 'ARCHIVED'])
      .optional(),
    actualCashSpendVnd: z.number().int().min(0).max(500_000_000).optional(),
  })
  .strict();

export const ContentStatePatchSchema = z
  .object({
    approvalState: z
      .enum(['IDEA', 'DRAFT', 'FACT_CHECK', 'NEEDS_REVISION', 'APPROVED', 'READY_TO_PUBLISH', 'PUBLISHED', 'ARCHIVED'])
      .optional(),
    publicationState: z.enum(['UNPUBLISHED', 'LOCAL_PREVIEW_ONLY', 'HOLD_EXTERNAL_AUTH', 'PUBLISHED']).optional(),
  })
  .strict();

export const CampaignCreateSchema = z.object({
  code: z.string().trim().min(3).max(60),
  name: z.string().trim().min(3).max(160),
  channel: z.enum(['LOCAL_SADEC', 'ZALO_MANUAL', 'FACEBOOK_DRAFT', 'SHORT_VIDEO', 'GOOGLE_ORGANIC', 'REFERRAL', 'PAID_HYPOTHESIS']),
  icp: z.enum(['SELLER_NURSERY', 'BUYER_CONTRACTOR', 'BOTH']),
  objective: z.string().trim().min(4).max(240),
  offerVersion: z.string().trim().max(80).default('HYPOTHESIS_A1_B_C'),
  landingPage: z.string().trim().min(1).max(160),
  budgetProposedVnd: z.number().int().min(0).max(500_000_000).default(0),
  founderHours: z.number().int().min(0).max(500).default(0),
  staffHours: z.number().int().min(0).max(500).default(0),
  utmSource: z.string().trim().max(80).default(''),
  utmMedium: z.string().trim().max(80).default(''),
  utmCampaign: z.string().trim().max(120).default(''),
  utmContent: z.string().trim().max(120).default(''),
  utmTerm: z.string().trim().max(120).default(''),
});

export const ContentCreateSchema = z.object({
  slug: z.string().trim().min(3).max(120).regex(/^[a-z0-9-]+$/),
  title: z.string().trim().min(4).max(200),
  summary: z.string().trim().min(10).max(400),
  bodyMd: z.string().trim().min(20).max(20_000),
  pillar: z.string().trim().min(2).max(80).default('WHOLESALE_QUOTATION'),
  contentType: z.enum(['ARTICLE', 'SHORT_SCRIPT', 'ZALO_TEMPLATE', 'PILOT_INVITE', 'EDITORIAL_PLAN']).default('ARTICLE'),
  audience: z.enum(['SELLER', 'BUYER', 'BOTH']).default('SELLER'),
  channel: z.string().trim().max(80).default('WEB_ORGANIC'),
  searchIntent: z.string().trim().max(80).default('INFORMATIONAL'),
  keywordHypothesis: z.string().trim().max(160).default(''),
  cta: z.string().trim().max(160).default('/dang-ky-thu-nghiem'),
  relatedOffer: z.string().trim().max(80).default('HYPOTHESIS_A1_B'),
  claimVerificationStatus: z.enum(['DEMO', 'PROTOTYPE', 'PILOT', 'PLANNED', 'VERIFIED', 'UNVERIFIED']).default('PROTOTYPE'),
});

export const MarketingFeedbackToOrcaSchema = z.object({
  issueType: z.enum([
    'BROKEN_CTA',
    'FORM_VALIDATION_FAILURE',
    'MOBILE_UX_PROBLEM',
    'INCORRECT_METADATA',
    'BROKEN_NAVIGATION',
    'CONTENT_INCONSISTENCY',
    'REPEATED_OBJECTION',
    'LOW_QUALITY_LEAD_SOURCE',
    'TRACKING_MISMATCH',
    'CONVERSION_FRICTION',
    'SECURITY_PRIVACY_CONCERN',
  ]),
  affectedRoute: z.string().trim().min(1).max(160),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  problemDescription: z.string().trim().min(8).max(1200),
  reproductionSteps: z.string().trim().min(4).max(1200),
  expectedBehavior: z.string().trim().min(4).max(800),
  lane: z.enum(['LANE_A', 'LANE_B']).default('LANE_A'),
});

export interface SyntheticQuoteLine {
  plantName: string;
  spec: string;
  quantity: number;
  unit: string;
  unitPriceVnd: number;
}

export interface SyntheticQuoteCalculation {
  lines: Array<SyntheticQuoteLine & { lineTotalVnd: number }>;
  subtotalVnd: number;
  shippingNote: string;
  label: 'SYNTHETIC_EXAMPLE';
}

export const DEFAULT_SYNTHETIC_QUOTE_LINES: SyntheticQuoteLine[] = [
  {
    plantName: 'Cúc mâm xôi vàng',
    spec: 'Tán 60cm, nụ đều (ví dụ giả lập)',
    quantity: 600,
    unit: 'cặp',
    unitPriceVnd: 170_000,
  },
];

export function calculateSyntheticQuote(lines: SyntheticQuoteLine[]): SyntheticQuoteCalculation {
  const computed = lines.map((line) => {
    const qty = Math.max(0, Math.trunc(line.quantity));
    const unitPrice = Math.max(0, Math.trunc(line.unitPriceVnd));
    return {
      ...line,
      quantity: qty,
      unitPriceVnd: unitPrice,
      lineTotalVnd: qty * unitPrice,
    };
  });
  const subtotalVnd = computed.reduce((sum, item) => sum + item.lineTotalVnd, 0);
  return {
    lines: computed,
    subtotalVnd,
    shippingNote: 'Phí vận chuyển tách riêng theo chành xe / khoảng cách thực tế (chưa bao gồm trong tiền hàng).',
    label: 'SYNTHETIC_EXAMPLE',
  };
}

export function safeConversionRate(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 10_000) / 100;
}

export function safeUnitCostVnd(totalCostVnd: number, count: number): number | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return Math.round(totalCostVnd / count);
}

export function computeMarketingEconomics(input: {
  cashSpendVnd: number;
  founderHours: number;
  staffHours: number;
  founderHourlyRateVnd: number;
  staffHourlyRateVnd: number;
  validLeads: number;
  qualifiedLeads: number;
  completedInterviews: number;
  payingCustomers: number;
}) {
  const laborCostVnd =
    Math.trunc(input.founderHours) * Math.trunc(input.founderHourlyRateVnd) +
    Math.trunc(input.staffHours) * Math.trunc(input.staffHourlyRateVnd);
  const totalEconomicCostVnd = Math.trunc(input.cashSpendVnd) + laborCostVnd;

  return {
    cashSpendVnd: Math.trunc(input.cashSpendVnd),
    laborCostVnd,
    totalEconomicCostVnd,
    cashCplVnd: safeUnitCostVnd(input.cashSpendVnd, input.validLeads),
    economicCplVnd: safeUnitCostVnd(totalEconomicCostVnd, input.validLeads),
    cashCpqlVnd: safeUnitCostVnd(input.cashSpendVnd, input.qualifiedLeads),
    economicCpqlVnd: safeUnitCostVnd(totalEconomicCostVnd, input.qualifiedLeads),
    costPerInterviewVnd: safeUnitCostVnd(totalEconomicCostVnd, input.completedInterviews),
    cashCacVnd: safeUnitCostVnd(input.cashSpendVnd, input.payingCustomers),
    economicCacVnd: safeUnitCostVnd(totalEconomicCostVnd, input.payingCustomers),
    g5TargetCustomers: 15,
    g5MaxCacVnd: 1_500_000,
  };
}

export function stripPiiFromUtm(value: string): string {
  const cleaned = value.trim().slice(0, 120);
  if (/(@|\b0\d{8,10}\b|\+84\d{8,10})/.test(cleaned)) {
    return '[REDACTED_PII]';
  }
  return cleaned.replace(/[^a-zA-Z0-9._-]/g, '_');
}
