-- SaDecBloom SC02-B Marketing Full-Stack OS Migration
-- Additive migration on top of 0001_initial_schema.sql (SQLite / Cloudflare D1 compatible)

ALTER TABLE leads ADD COLUMN funnel_channel TEXT NOT NULL DEFAULT 'DIRECT_FIELD';
ALTER TABLE leads ADD COLUMN campaign_id TEXT;
ALTER TABLE leads ADD COLUMN utm_source TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN utm_medium TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN utm_campaign TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN utm_content TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN utm_term TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN marketing_stage TEXT NOT NULL DEFAULT 'PUBLIC_LEAD';
ALTER TABLE leads ADD COLUMN inbound_submission_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS mkt_authorization_flags (
  flag_key TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'HOLD' CHECK (status IN ('AUTHORIZED', 'HOLD', 'REVOKED')),
  scope_note TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mkt_campaigns (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  channel TEXT NOT NULL,
  icp TEXT NOT NULL,
  objective TEXT NOT NULL,
  offer_version TEXT NOT NULL DEFAULT 'HYPOTHESIS_A1_B_C',
  landing_page TEXT NOT NULL,
  creative_ref TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  end_date TEXT,
  owner_id TEXT,
  budget_proposed_vnd INTEGER NOT NULL DEFAULT 0,
  budget_authorized_vnd INTEGER NOT NULL DEFAULT 0,
  actual_cash_spend_vnd INTEGER NOT NULL DEFAULT 0,
  founder_hours INTEGER NOT NULL DEFAULT 0,
  staff_hours INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (
    status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'REJECTED', 'ARCHIVED')
  ),
  utm_source TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  utm_content TEXT NOT NULL DEFAULT '',
  utm_term TEXT NOT NULL DEFAULT '',
  review_outcome TEXT NOT NULL DEFAULT '',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mkt_funnel_submissions (
  id TEXT PRIMARY KEY,
  lead_id TEXT REFERENCES leads(id),
  dedup_candidate_lead_id TEXT REFERENCES leads(id),
  inquiry_type TEXT NOT NULL CHECK (inquiry_type IN ('SELLER_PILOT', 'BUYER_DISCOVERY', 'GENERAL_INQUIRY')),
  organization_name TEXT NOT NULL,
  business_type TEXT NOT NULL DEFAULT '',
  product_segment TEXT NOT NULL DEFAULT '',
  geographic_area TEXT NOT NULL DEFAULT '',
  quotation_frequency TEXT NOT NULL DEFAULT '',
  current_workflow TEXT NOT NULL DEFAULT '',
  main_problem TEXT NOT NULL DEFAULT '',
  preferred_contact_channel TEXT NOT NULL DEFAULT 'ZALO_MANUAL',
  contact_handle_redacted TEXT NOT NULL DEFAULT '[REDACTED]',
  privacy_notice_ack INTEGER NOT NULL DEFAULT 1 CHECK (privacy_notice_ack = 1),
  marketing_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (marketing_opt_in IN (0, 1)),
  utm_source TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  utm_content TEXT NOT NULL DEFAULT '',
  utm_term TEXT NOT NULL DEFAULT '',
  referral_code TEXT NOT NULL DEFAULT '',
  campaign_id TEXT REFERENCES mkt_campaigns(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  dedup_status TEXT NOT NULL DEFAULT 'UNIQUE' CHECK (dedup_status IN ('UNIQUE', 'DEDUP_CANDIDATE', 'DUPLICATE_SUPPRESSED')),
  marketing_stage TEXT NOT NULL DEFAULT 'INBOUND_INTEREST' CHECK (
    marketing_stage IN (
      'PUBLIC_LEAD', 'INBOUND_INTEREST', 'MARKETING_QUALIFIED_LEAD',
      'FIELD_ICP_CONFIRMED', 'ACTUAL_INTERVIEW', 'CREDIBLE_WTP', 'PILOT', 'PAYING_CUSTOMER'
    )
  ),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mkt_content_items (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  body_md TEXT NOT NULL,
  pillar TEXT NOT NULL DEFAULT 'WHOLESALE_QUOTATION',
  content_type TEXT NOT NULL DEFAULT 'ARTICLE' CHECK (
    content_type IN ('ARTICLE', 'SHORT_SCRIPT', 'ZALO_TEMPLATE', 'PILOT_INVITE', 'EDITORIAL_PLAN')
  ),
  audience TEXT NOT NULL DEFAULT 'SELLER',
  channel TEXT NOT NULL DEFAULT 'WEB_ORGANIC',
  search_intent TEXT NOT NULL DEFAULT 'INFORMATIONAL',
  keyword_hypothesis TEXT NOT NULL DEFAULT '',
  cta TEXT NOT NULL DEFAULT '/dang-ky-thu-nghiem',
  related_offer TEXT NOT NULL DEFAULT 'HYPOTHESIS_A1_B',
  evidence_refs_json TEXT NOT NULL DEFAULT '[]',
  claim_verification_status TEXT NOT NULL DEFAULT 'PROTOTYPE' CHECK (
    claim_verification_status IN ('DEMO', 'PROTOTYPE', 'PILOT', 'PLANNED', 'VERIFIED', 'UNVERIFIED')
  ),
  author TEXT NOT NULL DEFAULT 'SaDecBloom Editorial',
  reviewer TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  approval_state TEXT NOT NULL DEFAULT 'DRAFT' CHECK (
    approval_state IN ('IDEA', 'DRAFT', 'FACT_CHECK', 'NEEDS_REVISION', 'APPROVED', 'READY_TO_PUBLISH', 'PUBLISHED', 'ARCHIVED')
  ),
  publication_state TEXT NOT NULL DEFAULT 'LOCAL_PREVIEW_ONLY' CHECK (
    publication_state IN ('UNPUBLISHED', 'LOCAL_PREVIEW_ONLY', 'HOLD_EXTERNAL_AUTH')
  ),
  scheduled_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mkt_seo_pages (
  route_path TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  meta_description TEXT NOT NULL,
  canonical_path TEXT NOT NULL,
  robots_policy TEXT NOT NULL DEFAULT 'noindex, nofollow',
  og_title TEXT NOT NULL,
  og_description TEXT NOT NULL,
  schema_type TEXT NOT NULL DEFAULT 'WebPage',
  is_public INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mkt_analytics_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL CHECK (
    event_name IN (
      'page_view', 'landing_view', 'cta_clicked', 'sample_quote_viewed',
      'form_started', 'form_validation_failed', 'form_submitted',
      'lead_persisted', 'lead_qualified', 'interview_completed',
      'wtp_confirmed', 'pilot_interest_recorded', 'customer_payment_verified',
      'subscription_renewed'
    )
  ),
  category TEXT NOT NULL DEFAULT 'WEBSITE' CHECK (category IN ('WEBSITE', 'BUSINESS_OUTCOME')),
  route_path TEXT NOT NULL,
  utm_source TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  utm_content TEXT NOT NULL DEFAULT '',
  utm_term TEXT NOT NULL DEFAULT '',
  referrer_type TEXT NOT NULL DEFAULT 'DIRECT_UNKNOWN',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mkt_experiments (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  hypothesis TEXT NOT NULL,
  icp TEXT NOT NULL,
  problem TEXT NOT NULL,
  variant_a TEXT NOT NULL,
  variant_b TEXT NOT NULL,
  primary_metric TEXT NOT NULL,
  guardrail_metric TEXT NOT NULL,
  sample_target INTEGER NOT NULL DEFAULT 30,
  test_period TEXT NOT NULL DEFAULT '14 days (proposed)',
  owner TEXT NOT NULL DEFAULT 'Founder',
  approval_state TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (
    approval_state IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED_LOCAL_ONLY', 'PAUSED', 'CONCLUDED')
  ),
  evidence TEXT NOT NULL DEFAULT 'No field evidence yet',
  result TEXT NOT NULL DEFAULT 'INCONCLUSIVE_INSUFFICIENT_SAMPLE',
  decision TEXT NOT NULL DEFAULT 'HOLD',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mkt_referrals (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  partner_label TEXT NOT NULL,
  channel TEXT NOT NULL,
  target_route TEXT NOT NULL DEFAULT '/chu-vua',
  status TEXT NOT NULL DEFAULT 'LOCAL_SYNTHETIC_ONLY',
  commission_status TEXT NOT NULL DEFAULT 'HOLD_UNAPPROVED',
  attributed_leads INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mkt_submissions_created ON mkt_funnel_submissions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mkt_submissions_lead ON mkt_funnel_submissions(lead_id);
CREATE INDEX IF NOT EXISTS idx_mkt_events_name ON mkt_analytics_events(event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mkt_content_slug ON mkt_content_items(slug);
