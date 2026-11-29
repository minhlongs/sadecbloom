import { z } from 'zod';

export const ROLES = [
  'FOUNDER',
  'FIELD_LEAD',
  'FIELD_AGENT',
  'AUDITOR',
  'ENGINEERING_AGENT',
] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const ICP_STATUSES = [
  'PUBLIC_CANDIDATE',
  'PUBLIC_SOURCE_VERIFIED',
  'PRELIMINARY_ICP_QUALIFIED',
  'FIELD_ICP_CONFIRMED',
  'DISQUALIFIED',
  'ARCHIVED',
] as const;
export type IcpStatus = (typeof ICP_STATUSES)[number];

export const ASSIGNMENT_STATUSES = [
  'DRAFT',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'SUBMITTED',
  'NEEDS_REVISION',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const WTP_LEVELS = ['W0', 'W1', 'W2', 'W3'] as const;
export type WtpLevel = (typeof WTP_LEVELS)[number];

export const EVIDENCE_CLASSIFICATIONS = [
  'VERIFIED',
  'PARTIALLY_VERIFIED',
  'ESTIMATE',
  'ASSUMPTION',
  'FORECAST',
  'UNVERIFIED',
  'CONTRADICTED',
] as const;

export const EVIDENCE_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'ACCEPTED',
  'REJECTED',
  'SUPERSEDED',
] as const;

export const FEEDBACK_CATEGORIES = [
  'BUG',
  'UX_FRICTION',
  'MISSING_FIELD',
  'DOMAIN_VOCABULARY',
  'WORKFLOW_PAIN',
  'FEATURE_REQUEST',
  'PRICE_OBJECTION',
  'SECURITY_CONCERN',
  'DATA_QUALITY_ISSUE',
  'COMMERCIAL_INSIGHT',
] as const;

export const TASK_LANES = [
  'LANE_A_ADMIN_MAINTENANCE',
  'LANE_B_PRODUCT_BUSINESS_SECURITY',
] as const;
export type TaskLane = (typeof TASK_LANES)[number];

export const TASK_DELIVERY_STATUSES = [
  'NEW',
  'TRIAGED',
  'NEEDS_EVIDENCE',
  'PROPOSED',
  'APPROVED',
  'QUEUED',
  'ACKNOWLEDGED',
  'IN_PROGRESS',
  'IMPLEMENTED',
  'TEST_FAILED',
  'AUDIT_REQUIRED',
  'READY_FOR_FOUNDER_REVIEW',
  'CLOSED',
  'REJECTED',
  'BLOCKED',
] as const;

export const DATA_CLASSIFICATIONS = ['SYNTHETIC_ONLY', 'ACTUAL_FIELD'] as const;
export type DataClassification = (typeof DATA_CLASSIFICATIONS)[number];

export const DECISION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED'] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

// --- Validation Schemas ---

export const LoginSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(6).max(128),
});

export const CreateStaffSchema = z.object({
  username: z.string().trim().min(3).max(48).regex(/^[a-z0-9._-]+$/),
  displayName: z.string().trim().min(2).max(100),
  role: z.enum(ROLES),
  password: z.string().min(8).max(128),
  dataClassification: z.enum(['SYNTHETIC_ONLY', 'INTERNAL_OPERATIONAL']).default('SYNTHETIC_ONLY'),
});

export const UpdateStaffStatusSchema = z.object({
  status: z.enum(USER_STATUSES),
  version: z.number().int().positive(),
});

export const CreateLeadSchema = z.object({
  leadCode: z.string().trim().min(2).max(40),
  organizationName: z.string().trim().min(2).max(160),
  organizationType: z.string().trim().min(2).max(80),
  businessSide: z.enum(['SELLER', 'BUYER', 'BOTH']),
  publicSourceRef: z.string().trim().min(2).max(300),
  geographicArea: z.string().trim().min(2).max(100),
  productSegment: z.string().trim().min(2).max(120),
  wholesaleEvidence: z.string().max(400).default(''),
  yearRoundEvidence: z.string().max(400).default(''),
  icpStatus: z.enum(ICP_STATUSES).default('PUBLIC_CANDIDATE'),
  qualificationRationale: z.string().max(500).default(''),
  dataClassification: z.enum(DATA_CLASSIFICATIONS).default('SYNTHETIC_ONLY'),
});

export const CreateAssignmentSchema = z.object({
  leadId: z.string().min(1),
  staffId: z.string().min(1),
  objective: z.string().trim().min(3).max(300),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  deadline: z.string().optional(),
  scriptVersion: z.string().default('v1.0'),
  checklist: z.array(z.string().max(160)).default([]),
  expenseLimitVnd: z.number().int().min(0).max(5_000_000).default(100_000),
});

export const UpdateAssignmentStatusSchema = z.object({
  status: z.enum(ASSIGNMENT_STATUSES),
  blockerNote: z.string().max(400).optional(),
  revisionRequest: z.string().max(400).optional(),
  reviewOutcome: z.string().max(400).optional(),
  version: z.number().int().positive(),
});

export const CreateInterviewSchema = z.object({
  assignmentId: z.string().optional(),
  leadId: z.string().min(1),
  interviewDate: z.string().min(8).max(40),
  method: z.enum(['IN_PERSON', 'PHONE', 'ZALO_TEXT', 'VIDEO']),
  durationMinutes: z.number().int().min(0).max(480),
  completed: z.boolean().default(true),
  isFollowUp: z.boolean().default(false),
  respondentRoleCategory: z.string().trim().min(2).max(80),
  quotesLast7d: z.string().max(40).default('UNKNOWN'),
  typicalSkusPerQuote: z.string().max(40).default('UNKNOWN'),
  currentQuoteChannel: z.string().max(80).default('UNKNOWN'),
  currentSoftwareCategory: z.string().max(80).default('UNKNOWN'),
  softwareSpendRange: z.string().max(80).default('UNKNOWN'),
  reportedQuoteDurationMin: z.string().max(40).default('UNKNOWN'),
  observedQuoteDurationMin: z.string().max(40).default('NOT_OBSERVED'),
  priceErrorExperience: z.string().max(120).default('UNKNOWN'),
  quantitySpecError: z.string().max(120).default('UNKNOWN'),
  commercialImpact: z.string().max(200).default('UNKNOWN'),
  topThreePain: z.boolean().default(false),
  wtpCategory: z.enum(WTP_LEVELS).default('W0'),
  offerTested: z.enum(['NONE', 'A1', 'B', 'C']).default('NONE'),
  objectionCategory: z.string().max(120).default('NONE'),
  nonIdentifyingNotes: z.string().max(2000).default(''),
  scriptVersion: z.string().default('v1.0'),
  idempotencyKey: z.string().max(128).optional(),
});

export const CreateWtpSchema = z.object({
  interviewId: z.string().min(1),
  leadId: z.string().min(1),
  offerCode: z.enum(['A1', 'B', 'C']),
  wtpLevel: z.enum(WTP_LEVELS),
  decisionMakerAvailable: z.boolean().default(false),
  priceObjection: z.string().max(300).default(''),
  featureObjection: z.string().max(300).default(''),
  pilotInterest: z.boolean().default(false),
  supportingEvidenceRef: z.string().max(300).default(''),
});

export const ReviewEvidenceSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'SUPERSEDED']),
  classification: z.enum(EVIDENCE_CLASSIFICATIONS),
  verificationMethod: z.string().trim().min(2).max(200),
  reviewOutcome: z.string().trim().min(2).max(500),
  version: z.number().int().positive(),
});

export const CreateExpenseSchema = z.object({
  assignmentId: z.string().optional(),
  trancheCode: z.enum(['TRANCHE_A', 'TRANCHE_B']).default('TRANCHE_A'),
  category: z.enum(['TRAVEL', 'PHONE_DATA', 'PRINTING', 'REFRESHMENT', 'OTHER_APPROVED']),
  submittedVnd: z.number().int().positive().max(10_000_000),
  reason: z.string().trim().min(3).max(400),
  idempotencyKey: z.string().max(128).optional(),
});

export const ReviewExpenseSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'MARK_PAID']),
  approvedVnd: z.number().int().min(0).optional(),
  rejectionReason: z.string().max(400).optional(),
  version: z.number().int().positive(),
});

export const CreateFeedbackSchema = z.object({
  assignmentId: z.string().optional(),
  interviewId: z.string().optional(),
  leadId: z.string().optional(),
  category: z.enum(FEEDBACK_CATEGORIES),
  observedIssue: z.string().trim().min(5).max(1500),
  frequencyEstimate: z.number().int().min(1).max(1000).default(1),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  userImpact: z.string().max(500).default(''),
  existingWorkaround: z.string().max(500).default(''),
  suggestedOutcome: z.string().max(500).default(''),
  evidenceRef: z.string().max(200).default(''),
  idempotencyKey: z.string().max(128).optional(),
});

export const CreateEngineeringTaskSchema = z.object({
  feedbackId: z.string().optional(),
  lane: z.enum(TASK_LANES),
  sanitizedProblem: z.string().trim().min(5).max(1500),
  evidenceIds: z.array(z.string()).default([]),
  scopeReference: z.string().trim().min(2).max(200),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  priority: z.enum(['P0', 'P1', 'P2', 'P3']).default('P2'),
  expectedBehavior: z.string().trim().min(5).max(1000),
  acceptanceCriteria: z.string().trim().min(5).max(1000),
  reproductionSteps: z.string().max(1000).default(''),
  affectedModule: z.string().trim().min(2).max(120),
  allowedFiles: z.array(z.string().max(200)).default([]),
  securityImplications: z.string().max(400).default('NONE'),
  requiredTests: z.array(z.string().max(200)).default([]),
  rollbackRequirement: z.string().max(300).default('git revert'),
});

// --- Sanitization & Prompt-Injection Guard ---

const PII_PATTERNS: RegExp[] = [
  /\b0[35789]\d{8}\b/g, // VN mobile numbers
  /\b\+84\d{9}\b/g,
  /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
  /\b\d{12}\b/g, // CCCD 12 digits
];

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /system\s*prompt/gi,
  /rm\s+-rf\b/gi,
  /\$\([^)]+\)/g,
  /`[^`]+`/g,
  /;\s*(curl|wget|bash|sh|nc|python|node)\b/gi,
];

export function redactPii(input: string): string {
  let out = input;
  for (const re of PII_PATTERNS) {
    out = out.replace(re, '[REDACTED_PII]');
  }
  return out;
}

export function detectPromptInjection(input: string): boolean {
  return INJECTION_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(input);
  });
}

export function sanitizeForEngineeringTask(input: string): {
  sanitized: string;
  hadPii: boolean;
  hadInjectionAttempt: boolean;
} {
  const afterPii = redactPii(input);
  const hadPii = afterPii !== input;
  const hadInjectionAttempt = detectPromptInjection(afterPii);
  let sanitized = afterPii;
  for (const re of INJECTION_PATTERNS) {
    sanitized = sanitized.replace(re, '[STRIPPED_UNTRUSTED_DIRECTIVE]');
  }
  return { sanitized: sanitized.trim(), hadPii, hadInjectionAttempt };
}

export function normalizeDuplicateKey(orgName: string, area: string): string {
  return `${orgName}|${area}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9|]+/g, '')
    .trim();
}

export * from './seller.js';

export * from './marketing.js';


export * from './revops.js';
