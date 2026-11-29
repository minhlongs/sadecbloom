-- SaDecBloom Sales & Customer Success OS (SC02-C) — Migration 0002
-- Additive extension on top of 0001_initial_schema.sql (single authoritative DB, zero duplicate CRM/Auth/Gates)
PRAGMA foreign_keys = ON;

-- 1. Customer 360 Profile (1:1 with leads — one company, one authoritative identity)
CREATE TABLE IF NOT EXISTS customer_profiles (
  lead_id TEXT PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
  lifecycle_stage TEXT NOT NULL DEFAULT 'PUBLIC_PROSPECT' CHECK (lifecycle_stage IN (
    'PUBLIC_PROSPECT', 'QUALIFIED_PROSPECT', 'PILOT_CANDIDATE', 'PILOT_ACTIVE',
    'CUSTOMER_SETUP_ONLY', 'CUSTOMER_RECURRING', 'CUSTOMER_CHURNED', 'ARCHIVED'
  )),
  source_lead_ids_json TEXT NOT NULL DEFAULT '[]',
  campaign_attribution TEXT NOT NULL DEFAULT 'DIRECT',
  assigned_owner_id TEXT REFERENCES users(id),
  public_source_score INTEGER,
  field_qualification_score INTEGER,
  commercial_readiness_score INTEGER,
  score_rationale_json TEXT NOT NULL DEFAULT '[]',
  opt_out INTEGER NOT NULL DEFAULT 0 CHECK (opt_out IN (0, 1)),
  communication_preference TEXT NOT NULL DEFAULT 'UNSPECIFIED',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_customer_profiles_stage ON customer_profiles(lifecycle_stage);
CREATE INDEX IF NOT EXISTS idx_customer_profiles_owner ON customer_profiles(assigned_owner_id);

-- 2. Versioned Offers (extends existing offers table without mutating historical evidence)
CREATE TABLE IF NOT EXISTS offer_versions (
  id TEXT PRIMARY KEY,
  offer_code TEXT NOT NULL,
  version_tag TEXT NOT NULL,
  name TEXT NOT NULL,
  offer_type TEXT NOT NULL CHECK (offer_type IN ('APPROVED_HYPOTHESIS', 'UNVALIDATED_SCENARIO')),
  one_time_vnd INTEGER NOT NULL DEFAULT 0 CHECK (one_time_vnd >= 0),
  setup_allocation_vnd INTEGER NOT NULL DEFAULT 0 CHECK (setup_allocation_vnd >= 0),
  bundled_subscription_vnd INTEGER NOT NULL DEFAULT 0 CHECK (bundled_subscription_vnd >= 0),
  recurring_monthly_vnd INTEGER NOT NULL DEFAULT 0 CHECK (recurring_monthly_vnd >= 0),
  ai_quota_hypothesis INTEGER,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  terms_summary TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(offer_code, version_tag)
);

-- 3. Sales Pipeline Opportunities
CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  opportunity_code TEXT NOT NULL UNIQUE,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  stage TEXT NOT NULL DEFAULT 'NEW_LEAD' CHECK (stage IN (
    'NEW_LEAD', 'QUALIFICATION', 'DISCOVERY', 'PAIN_CONFIRMED', 'WTP_VALIDATION',
    'PILOT_INTEREST', 'PILOT_READY', 'OFFER_PROPOSED', 'DECISION_PENDING',
    'CLOSED_WON', 'CLOSED_LOST', 'ON_HOLD'
  )),
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  primary_use_case TEXT NOT NULL DEFAULT '',
  pain_evidence_ref TEXT NOT NULL DEFAULT '',
  wtp_evidence_ref TEXT NOT NULL DEFAULT '',
  wtp_level TEXT NOT NULL DEFAULT 'W0' CHECK (wtp_level IN ('W0', 'W1', 'W2', 'W3', 'W4')),
  offer_version_id TEXT REFERENCES offer_versions(id),
  estimated_one_time_vnd INTEGER NOT NULL DEFAULT 0 CHECK (estimated_one_time_vnd >= 0),
  estimated_recurring_vnd INTEGER NOT NULL DEFAULT 0 CHECK (estimated_recurring_vnd >= 0),
  probability_hypothesis INTEGER NOT NULL DEFAULT 10 CHECK (probability_hypothesis BETWEEN 0 AND 100),
  next_action TEXT NOT NULL DEFAULT '',
  next_action_deadline TEXT,
  last_activity_at TEXT,
  expected_close_date TEXT,
  blocker TEXT NOT NULL DEFAULT '',
  lost_reason TEXT NOT NULL DEFAULT '',
  hold_reason TEXT NOT NULL DEFAULT '',
  evidence_refs_json TEXT NOT NULL DEFAULT '[]',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  stage_entered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_opportunities_lead ON opportunities(lead_id);
CREATE INDEX IF NOT EXISTS idx_opportunities_owner ON opportunities(owner_id);
CREATE INDEX IF NOT EXISTS idx_opportunities_stage ON opportunities(stage);

CREATE TABLE IF NOT EXISTS opportunity_stage_history (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  from_stage TEXT,
  to_stage TEXT NOT NULL,
  changed_by TEXT NOT NULL REFERENCES users(id),
  evidence_ref TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 4. Sales Activities & Follow-up Engine
CREATE TABLE IF NOT EXISTS sales_activities (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  opportunity_id TEXT REFERENCES opportunities(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  activity_type TEXT NOT NULL CHECK (activity_type IN (
    'DISCOVERY', 'CALL_ATTEMPT', 'MANUAL_ZALO_CONTACT', 'MEETING', 'PRODUCT_DEMO',
    'OFFER_DISCUSSION', 'FOLLOW_UP', 'OBJECTION', 'PILOT_INTEREST',
    'CONTRACT_REVIEW', 'RENEWAL_REVIEW', 'CUSTOMER_SUCCESS_CHECK'
  )),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'COMPLETED', 'BLOCKED', 'CANCELLED', 'ESCALATED')),
  summary TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT '',
  draft_message TEXT NOT NULL DEFAULT '',
  next_action TEXT NOT NULL DEFAULT '',
  due_at TEXT,
  completed_at TEXT,
  blocker_note TEXT NOT NULL DEFAULT '',
  founder_decision_requested INTEGER NOT NULL DEFAULT 0 CHECK (founder_decision_requested IN (0, 1)),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_sales_activities_opp ON sales_activities(opportunity_id);
CREATE INDEX IF NOT EXISTS idx_sales_activities_owner ON sales_activities(owner_id, status);

-- 5. Pilot Plans & Readiness Checklist
CREATE TABLE IF NOT EXISTS pilot_plans (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
  support_owner_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED', 'READY_FOR_APPROVAL', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  icp_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (icp_confirmed IN (0, 1)),
  discovery_evidence_ref TEXT NOT NULL DEFAULT '',
  use_case_documented TEXT NOT NULL DEFAULT '',
  customer_role_identified TEXT NOT NULL DEFAULT '',
  pilot_objective TEXT NOT NULL DEFAULT '',
  pilot_scope TEXT NOT NULL DEFAULT '',
  product_readiness_verified INTEGER NOT NULL DEFAULT 0 CHECK (product_readiness_verified IN (0, 1)),
  legal_data_clearance_verified INTEGER NOT NULL DEFAULT 0 CHECK (legal_data_clearance_verified IN (0, 1)),
  founder_authorized INTEGER NOT NULL DEFAULT 0 CHECK (founder_authorized IN (0, 1)),
  success_criteria TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  end_date TEXT,
  exit_conditions TEXT NOT NULL DEFAULT '',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 6. Customer Onboarding OS & First Value Contract
CREATE TABLE IF NOT EXISTS onboarding_instances (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  template_code TEXT NOT NULL DEFAULT 'SELLER_ONBOARDING_V1',
  status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED', 'CANCELLED')),
  planned_hours REAL NOT NULL DEFAULT 7.0,
  actual_founder_hours REAL NOT NULL DEFAULT 0,
  actual_staff_hours REAL NOT NULL DEFAULT 0,
  direct_cash_cost_vnd INTEGER NOT NULL DEFAULT 0 CHECK (direct_cash_cost_vnd >= 0),
  sku_count INTEGER NOT NULL DEFAULT 0 CHECK (sku_count >= 0),
  rework_count INTEGER NOT NULL DEFAULT 0 CHECK (rework_count >= 0),
  started_at TEXT,
  first_value_verified_at TEXT,
  first_value_evidence_ref TEXT NOT NULL DEFAULT '',
  first_value_type TEXT NOT NULL DEFAULT 'NONE' CHECK (first_value_type IN ('NONE', 'SHARED_APPROVED_QUOTE', 'SYNTHETIC_SHARED_APPROVED_QUOTE')),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS onboarding_steps (
  id TEXT PRIMARY KEY,
  onboarding_id TEXT NOT NULL REFERENCES onboarding_instances(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED', 'SKIPPED')),
  self_service INTEGER NOT NULL DEFAULT 0 CHECK (self_service IN (0, 1)),
  evidence_ref TEXT NOT NULL DEFAULT '',
  blocker_note TEXT NOT NULL DEFAULT '',
  completed_at TEXT,
  UNIQUE(onboarding_id, step_number)
);

-- 7. Customer Success Plans
CREATE TABLE IF NOT EXISTS customer_success_plans (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL UNIQUE REFERENCES leads(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  primary_jtbd TEXT NOT NULL DEFAULT '',
  expected_monthly_quotes INTEGER NOT NULL DEFAULT 20 CHECK (expected_monthly_quotes >= 0),
  success_criteria TEXT NOT NULL DEFAULT '',
  last_meaningful_activity_at TEXT,
  meaningful_quotes_30d INTEGER NOT NULL DEFAULT 0 CHECK (meaningful_quotes_30d >= 0),
  training_needs TEXT NOT NULL DEFAULT '',
  risk_reason TEXT NOT NULL DEFAULT '',
  next_recommended_action TEXT NOT NULL DEFAULT '',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 8. Support Desk & Time Tracking
CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  ticket_code TEXT NOT NULL UNIQUE,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  owner_id TEXT REFERENCES users(id),
  reported_by TEXT NOT NULL REFERENCES users(id),
  category TEXT NOT NULL CHECK (category IN (
    'BUG', 'UX_ISSUE', 'DOMAIN_DATA', 'ONBOARDING', 'QUOTE_ACCURACY',
    'ACCOUNT_ACCESS', 'BILLING_QUESTION', 'FEATURE_REQUEST', 'SECURITY', 'PRIVACY', 'GENERAL_SUPPORT'
  )),
  priority TEXT NOT NULL DEFAULT 'P2' CHECK (priority IN ('P0', 'P1', 'P2', 'P3')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN (
    'OPEN', 'TRIAGED', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_CUSTOMER',
    'WAITING_ENGINEERING', 'RESOLVED', 'VERIFIED', 'CLOSED'
  )),
  summary TEXT NOT NULL,
  evidence_ref TEXT NOT NULL DEFAULT '',
  root_cause TEXT NOT NULL DEFAULT '',
  workaround TEXT NOT NULL DEFAULT '',
  reopened_count INTEGER NOT NULL DEFAULT 0 CHECK (reopened_count >= 0),
  escalated INTEGER NOT NULL DEFAULT 0 CHECK (escalated IN (0, 1)),
  engineering_task_id TEXT REFERENCES engineering_tasks(id),
  first_response_at TEXT,
  resolved_at TEXT,
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_lead ON support_tickets(lead_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, priority);

CREATE TABLE IF NOT EXISTS support_time_entries (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  staff_id TEXT NOT NULL REFERENCES users(id),
  minutes_spent INTEGER NOT NULL CHECK (minutes_spent > 0),
  hourly_rate_vnd INTEGER NOT NULL DEFAULT 100000 CHECK (hourly_rate_vnd >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 9. Customer Health Snapshots (UNKNOWN mandatory when insufficient data)
CREATE TABLE IF NOT EXISTS customer_health_snapshots (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  health_state TEXT NOT NULL CHECK (health_state IN ('UNKNOWN', 'HEALTHY', 'WATCH', 'AT_RISK', 'CRITICAL')),
  score INTEGER,
  reasons_json TEXT NOT NULL DEFAULT '[]',
  threshold_version TEXT NOT NULL DEFAULT 'v1.0',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_health_lead ON customer_health_snapshots(lead_id, created_at);

-- 10. Commercial Agreements, Subscriptions, Entitlements, Renewals, Churn
CREATE TABLE IF NOT EXISTS commercial_agreements (
  id TEXT PRIMARY KEY,
  agreement_code TEXT NOT NULL UNIQUE,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  opportunity_id TEXT REFERENCES opportunities(id),
  offer_version_id TEXT NOT NULL REFERENCES offer_versions(id),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_AUTHORIZATION', 'ACTIVE', 'EXPIRED', 'CANCELLED')),
  contract_value_vnd INTEGER NOT NULL CHECK (contract_value_vnd >= 0),
  setup_allocation_vnd INTEGER NOT NULL DEFAULT 0 CHECK (setup_allocation_vnd >= 0),
  bundled_subscription_vnd INTEGER NOT NULL DEFAULT 0 CHECK (bundled_subscription_vnd >= 0),
  recurring_monthly_vnd INTEGER NOT NULL DEFAULT 0 CHECK (recurring_monthly_vnd >= 0),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  authorized_by TEXT REFERENCES users(id),
  authorized_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  agreement_id TEXT NOT NULL REFERENCES commercial_agreements(id),
  offer_version_id TEXT NOT NULL REFERENCES offer_versions(id),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
    'DRAFT', 'PENDING_AUTHORIZATION', 'TRIAL', 'ACTIVE', 'RENEWAL_DUE', 'GRACE_PERIOD', 'EXPIRED', 'CANCELLED'
  )),
  mrr_vnd INTEGER NOT NULL DEFAULT 0 CHECK (mrr_vnd >= 0),
  ai_quota_limit INTEGER,
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  cohort_month TEXT NOT NULL,
  cohort_type TEXT NOT NULL DEFAULT 'BUNDLED_SUBSCRIPTION' CHECK (cohort_type IN (
    'FIRST_PAYING', 'RECURRING_SUBSCRIPTION', 'BUNDLED_SUBSCRIPTION'
  )),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_lead ON subscriptions(lead_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_cohort ON subscriptions(cohort_month, cohort_type);

CREATE TABLE IF NOT EXISTS renewal_records (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id),
  lead_id TEXT NOT NULL REFERENCES leads(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  renewal_due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'REMINDER_CREATED', 'VERIFIED_RENEWED', 'NON_RENEWED', 'CHURNED')),
  customer_decision TEXT NOT NULL DEFAULT 'PENDING',
  meaningful_usage_verified INTEGER NOT NULL DEFAULT 0 CHECK (meaningful_usage_verified IN (0, 1)),
  paid_renewal_verified INTEGER NOT NULL DEFAULT 0 CHECK (paid_renewal_verified IN (0, 1)),
  evidence_ref TEXT NOT NULL DEFAULT '',
  non_renewal_reason TEXT NOT NULL DEFAULT '',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS churn_events (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  subscription_id TEXT REFERENCES subscriptions(id),
  churn_type TEXT NOT NULL CHECK (churn_type IN ('VOLUNTARY', 'INVOLUNTARY', 'EXPIRY', 'LOST_PILOT', 'DOWNGRADE')),
  reason_code TEXT NOT NULL CHECK (reason_code IN (
    'NO_RECURRING_NEED', 'SEASONAL_DEMAND', 'PRICE', 'PRODUCT_RELIABILITY', 'AI_ACCURACY',
    'SLOW_WORKFLOW', 'ONBOARDING_FRICTION', 'SUPPORT_QUALITY', 'COMPETITOR',
    'MANUAL_ZALO_PREFERRED', 'BUSINESS_CLOSED', 'UNKNOWN'
  )),
  customer_confirmed_reason TEXT NOT NULL DEFAULT '',
  staff_interpretation TEXT NOT NULL DEFAULT '',
  lost_mrr_vnd INTEGER NOT NULL DEFAULT 0 CHECK (lost_mrr_vnd >= 0),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  recorded_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 11. Revenue Ledger & MRR Movements (Economic Truth — integer VND, idempotent)
CREATE TABLE IF NOT EXISTS revenue_ledger_entries (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  agreement_id TEXT REFERENCES commercial_agreements(id),
  subscription_id TEXT REFERENCES subscriptions(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'PAYMENT_BUNDLE_A1', 'PAYMENT_SUBSCRIPTION', 'REFUND', 'CREDIT', 'DISCOUNT', 'TAX_RESERVE'
  )),
  period_month TEXT NOT NULL,
  contract_value_vnd INTEGER NOT NULL DEFAULT 0,
  setup_revenue_vnd INTEGER NOT NULL DEFAULT 0,
  bundled_subscription_vnd INTEGER NOT NULL DEFAULT 0,
  recurring_subscription_vnd INTEGER NOT NULL DEFAULT 0,
  deferred_revenue_vnd INTEGER NOT NULL DEFAULT 0,
  recognized_revenue_vnd INTEGER NOT NULL DEFAULT 0,
  cash_collected_vnd INTEGER NOT NULL DEFAULT 0,
  refund_vnd INTEGER NOT NULL DEFAULT 0,
  payment_verification_ref TEXT NOT NULL DEFAULT '',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  recorded_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_period ON revenue_ledger_entries(period_month, data_classification);
CREATE INDEX IF NOT EXISTS idx_ledger_lead ON revenue_ledger_entries(lead_id);

CREATE TABLE IF NOT EXISTS mrr_movements (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  subscription_id TEXT REFERENCES subscriptions(id),
  period_month TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'NEW_MRR', 'EXPANSION_MRR', 'CONTRACTION_MRR', 'CHURN_MRR', 'REACTIVATION_MRR'
  )),
  delta_mrr_vnd INTEGER NOT NULL,
  cohort_month TEXT NOT NULL,
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_mrr_period ON mrr_movements(period_month, data_classification);

-- 12. P2 Lightweight Expansion & Referral Tracking (zero automated rewards/upselling)
CREATE TABLE IF NOT EXISTS expansion_opportunities (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  opportunity_type TEXT NOT NULL CHECK (opportunity_type IN (
    'UPGRADE_SELLER_PRO', 'ADDITIONAL_CATALOG', 'BUYER_PROCUREMENT_INTEREST', 'REFERRAL'
  )),
  referred_org_name TEXT NOT NULL DEFAULT '',
  hypothesis TEXT NOT NULL,
  evidence_ref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'LOGGED' CHECK (status IN ('LOGGED', 'UNDER_REVIEW', 'DEFERRED', 'ARCHIVED')),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
