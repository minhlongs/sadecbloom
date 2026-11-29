-- SaDecBloom Internal Admin OS — Migration 0001
-- Normalized SQLite / Cloudflare D1 compatible schema
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('FOUNDER', 'FIELD_LEAD', 'FIELD_AGENT', 'AUDITOR', 'ENGINEERING_AGENT')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED')),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'INTERNAL_OPERATIONAL', 'RESTRICTED_PII')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS discovery_programs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING_DAY1', 'ACTIVE', 'PAUSED', 'COMPLETED')),
  approved_day_1 TEXT,
  target_interviews INTEGER NOT NULL DEFAULT 30,
  target_pain_wtp INTEGER NOT NULL DEFAULT 10,
  data_classification TEXT NOT NULL DEFAULT 'INTERNAL_OPERATIONAL',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  lead_code TEXT NOT NULL UNIQUE,
  organization_name TEXT NOT NULL,
  organization_type TEXT NOT NULL,
  business_side TEXT NOT NULL CHECK (business_side IN ('SELLER', 'BUYER', 'BOTH')),
  public_source_ref TEXT NOT NULL,
  public_source_verified_at TEXT,
  geographic_area TEXT NOT NULL,
  product_segment TEXT NOT NULL,
  wholesale_evidence TEXT NOT NULL DEFAULT '',
  year_round_evidence TEXT NOT NULL DEFAULT '',
  icp_status TEXT NOT NULL DEFAULT 'PUBLIC_CANDIDATE' CHECK (icp_status IN (
    'PUBLIC_CANDIDATE', 'PUBLIC_SOURCE_VERIFIED', 'PRELIMINARY_ICP_QUALIFIED',
    'FIELD_ICP_CONFIRMED', 'DISQUALIFIED', 'ARCHIVED'
  )),
  qualification_rationale TEXT NOT NULL DEFAULT '',
  assigned_staff_id TEXT REFERENCES users(id),
  next_action TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'NEW' CHECK (stage IN ('NEW', 'CONTACTED', 'MEETING_ARRANGED', 'INTERVIEWED', 'CLOSED')),
  contact_attempts INTEGER NOT NULL DEFAULT 0 CHECK (contact_attempts >= 0),
  meeting_arranged INTEGER NOT NULL DEFAULT 0 CHECK (meeting_arranged IN (0, 1)),
  duplicate_key TEXT NOT NULL,
  duplicate_status TEXT NOT NULL DEFAULT 'UNIQUE' CHECK (duplicate_status IN ('UNIQUE', 'POTENTIAL_DUPLICATE', 'CONFIRMED_DUPLICATE')),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_leads_assigned ON leads(assigned_staff_id);
CREATE INDEX IF NOT EXISTS idx_leads_dup ON leads(duplicate_key);
CREATE INDEX IF NOT EXISTS idx_leads_class ON leads(data_classification);

CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  staff_id TEXT NOT NULL REFERENCES users(id),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  objective TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  deadline TEXT,
  script_version TEXT NOT NULL DEFAULT 'v1.0',
  checklist_json TEXT NOT NULL DEFAULT '[]',
  expense_limit_vnd INTEGER NOT NULL DEFAULT 0 CHECK (expense_limit_vnd >= 0),
  status TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN (
    'DRAFT', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'SUBMITTED',
    'NEEDS_REVISION', 'APPROVED', 'REJECTED', 'CANCELLED'
  )),
  assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  accepted_at TEXT,
  started_at TEXT,
  submitted_at TEXT,
  reviewed_at TEXT,
  reviewed_by TEXT REFERENCES users(id),
  review_outcome TEXT,
  blocker_note TEXT,
  revision_request TEXT,
  delegation_decision_ref TEXT,
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_assignments_staff ON assignments(staff_id);
CREATE INDEX IF NOT EXISTS idx_assignments_lead ON assignments(lead_id);

CREATE TABLE IF NOT EXISTS interviews (
  id TEXT PRIMARY KEY,
  assignment_id TEXT REFERENCES assignments(id),
  lead_id TEXT NOT NULL REFERENCES leads(id),
  staff_id TEXT NOT NULL REFERENCES users(id),
  interview_date TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('IN_PERSON', 'PHONE', 'ZALO_TEXT', 'VIDEO')),
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes >= 0),
  completed INTEGER NOT NULL DEFAULT 1 CHECK (completed IN (0, 1)),
  is_follow_up INTEGER NOT NULL DEFAULT 0 CHECK (is_follow_up IN (0, 1)),
  respondent_role_category TEXT NOT NULL,
  quotes_last_7d TEXT NOT NULL DEFAULT 'UNKNOWN',
  typical_skus_per_quote TEXT NOT NULL DEFAULT 'UNKNOWN',
  current_quote_channel TEXT NOT NULL DEFAULT 'UNKNOWN',
  current_software_category TEXT NOT NULL DEFAULT 'UNKNOWN',
  software_spend_range TEXT NOT NULL DEFAULT 'UNKNOWN',
  reported_quote_duration_min TEXT NOT NULL DEFAULT 'UNKNOWN',
  observed_quote_duration_min TEXT NOT NULL DEFAULT 'NOT_OBSERVED',
  price_error_experience TEXT NOT NULL DEFAULT 'UNKNOWN',
  quantity_spec_error TEXT NOT NULL DEFAULT 'UNKNOWN',
  commercial_impact TEXT NOT NULL DEFAULT 'UNKNOWN',
  top_three_pain INTEGER NOT NULL DEFAULT 0 CHECK (top_three_pain IN (0, 1)),
  wtp_category TEXT NOT NULL DEFAULT 'W0' CHECK (wtp_category IN ('W0', 'W1', 'W2', 'W3')),
  offer_tested TEXT NOT NULL DEFAULT 'NONE' CHECK (offer_tested IN ('NONE', 'A1', 'B', 'C')),
  objection_category TEXT NOT NULL DEFAULT 'NONE',
  non_identifying_notes TEXT NOT NULL DEFAULT '',
  script_version TEXT NOT NULL DEFAULT 'v1.0',
  review_status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (review_status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED')),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  source_provenance TEXT NOT NULL DEFAULT 'FIELD_ENTRY',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  idempotency_key TEXT UNIQUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_interviews_lead ON interviews(lead_id);
CREATE INDEX IF NOT EXISTS idx_interviews_staff ON interviews(staff_id);

CREATE TABLE IF NOT EXISTS interview_revisions (
  id TEXT PRIMARY KEY,
  interview_id TEXT NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL,
  changed_by TEXT NOT NULL REFERENCES users(id),
  change_reason TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(interview_id, revision_number)
);

CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (code IN ('A1', 'B', 'C')),
  name TEXT NOT NULL,
  price_vnd INTEGER NOT NULL CHECK (price_vnd >= 0),
  billing_cycle TEXT NOT NULL,
  description TEXT NOT NULL,
  hypothesis_version TEXT NOT NULL DEFAULT 'v1.0',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS wtp_observations (
  id TEXT PRIMARY KEY,
  interview_id TEXT NOT NULL REFERENCES interviews(id),
  lead_id TEXT NOT NULL REFERENCES leads(id),
  offer_code TEXT NOT NULL REFERENCES offers(code),
  wtp_level TEXT NOT NULL CHECK (wtp_level IN ('W0', 'W1', 'W2', 'W3')),
  decision_maker_available INTEGER NOT NULL DEFAULT 0 CHECK (decision_maker_available IN (0, 1)),
  price_objection TEXT NOT NULL DEFAULT '',
  feature_objection TEXT NOT NULL DEFAULT '',
  pilot_interest INTEGER NOT NULL DEFAULT 0 CHECK (pilot_interest IN (0, 1)),
  supporting_evidence_ref TEXT NOT NULL DEFAULT '',
  approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT,
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_wtp_lead ON wtp_observations(lead_id);

CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN ('INTERVIEW', 'WTP', 'LEAD', 'EXPENSE', 'FEEDBACK')),
  source_id TEXT NOT NULL,
  evidence_type TEXT NOT NULL,
  collection_method TEXT NOT NULL,
  collector_id TEXT NOT NULL REFERENCES users(id),
  summary TEXT NOT NULL,
  classification TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (classification IN (
    'VERIFIED', 'PARTIALLY_VERIFIED', 'ESTIMATE', 'ASSUMPTION', 'FORECAST', 'UNVERIFIED', 'CONTRADICTED'
  )),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'SUPERSEDED')),
  verification_method TEXT,
  reviewer_id TEXT REFERENCES users(id),
  review_outcome TEXT,
  reviewed_at TEXT,
  retention_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (retention_status IN ('ACTIVE', 'REDACTED', 'TOMBSTONED')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_evidence_status ON evidence(status);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  tranche_code TEXT NOT NULL UNIQUE CHECK (tranche_code IN ('TRANCHE_A', 'TRANCHE_B')),
  name TEXT NOT NULL,
  authorized_vnd INTEGER NOT NULL CHECK (authorized_vnd >= 0),
  status TEXT NOT NULL CHECK (status IN ('AUTHORIZED', 'HOLD', 'EXHAUSTED')),
  scope_note TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES users(id),
  assignment_id TEXT REFERENCES assignments(id),
  tranche_code TEXT NOT NULL REFERENCES budgets(tranche_code),
  category TEXT NOT NULL CHECK (category IN ('TRAVEL', 'PHONE_DATA', 'PRINTING', 'REFRESHMENT', 'OTHER_APPROVED')),
  submitted_vnd INTEGER NOT NULL CHECK (submitted_vnd > 0),
  approved_vnd INTEGER NOT NULL DEFAULT 0 CHECK (approved_vnd >= 0),
  paid_vnd INTEGER NOT NULL DEFAULT 0 CHECK (paid_vnd >= 0),
  reason TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED', 'PAID')),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  rejection_reason TEXT,
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  idempotency_key TEXT UNIQUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_expenses_staff ON expenses(staff_id);

CREATE TABLE IF NOT EXISTS work_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  assignment_id TEXT REFERENCES assignments(id),
  session_date TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  activity_type TEXT NOT NULL,
  hourly_economic_rate_vnd INTEGER NOT NULL DEFAULT 0 CHECK (hourly_economic_rate_vnd >= 0),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS founder_decisions (
  id TEXT PRIMARY KEY,
  decision_code TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('CORE_FD', 'ADMIN_DECISION')),
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED')),
  authorization_source TEXT NOT NULL,
  scope_summary TEXT NOT NULL,
  decided_by TEXT REFERENCES users(id),
  decided_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS gate_reviews (
  id TEXT PRIMARY KEY,
  gate_code TEXT NOT NULL UNIQUE CHECK (gate_code IN ('G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9')),
  title TEXT NOT NULL,
  criteria_summary TEXT NOT NULL,
  founder_decision TEXT NOT NULL DEFAULT 'HOLD' CHECK (founder_decision IN ('HOLD', 'PASS', 'FAIL', 'DEFERRED')),
  evidence_refs_json TEXT NOT NULL DEFAULT '[]',
  verification_method TEXT NOT NULL DEFAULT '',
  reviewer_id TEXT REFERENCES users(id),
  decided_by TEXT REFERENCES users(id),
  decided_at TEXT,
  remaining_blockers TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES users(id),
  assignment_id TEXT REFERENCES assignments(id),
  interview_id TEXT REFERENCES interviews(id),
  lead_id TEXT REFERENCES leads(id),
  category TEXT NOT NULL CHECK (category IN (
    'BUG', 'UX_FRICTION', 'MISSING_FIELD', 'DOMAIN_VOCABULARY', 'WORKFLOW_PAIN',
    'FEATURE_REQUEST', 'PRICE_OBJECTION', 'SECURITY_CONCERN', 'DATA_QUALITY_ISSUE', 'COMMERCIAL_INSIGHT'
  )),
  observed_issue TEXT NOT NULL,
  frequency_estimate INTEGER NOT NULL DEFAULT 1 CHECK (frequency_estimate >= 1),
  severity TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  user_impact TEXT NOT NULL DEFAULT '',
  existing_workaround TEXT NOT NULL DEFAULT '',
  suggested_outcome TEXT NOT NULL DEFAULT '',
  evidence_ref TEXT NOT NULL DEFAULT '',
  review_status TEXT NOT NULL DEFAULT 'NEW' CHECK (review_status IN ('NEW', 'TRIAGED', 'CONVERTED_TO_TASK', 'REJECTED', 'DUPLICATE')),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  idempotency_key TEXT UNIQUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS engineering_tasks (
  id TEXT PRIMARY KEY,
  task_code TEXT NOT NULL UNIQUE,
  feedback_id TEXT REFERENCES feedback(id),
  lane TEXT NOT NULL CHECK (lane IN ('LANE_A_ADMIN_MAINTENANCE', 'LANE_B_PRODUCT_BUSINESS_SECURITY')),
  sanitized_problem TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  scope_reference TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  priority TEXT NOT NULL CHECK (priority IN ('P0', 'P1', 'P2', 'P3')),
  expected_behavior TEXT NOT NULL,
  acceptance_criteria TEXT NOT NULL,
  reproduction_steps TEXT NOT NULL DEFAULT '',
  synthetic_fixture_json TEXT NOT NULL DEFAULT '{}',
  affected_module TEXT NOT NULL,
  allowed_files_json TEXT NOT NULL DEFAULT '[]',
  security_implications TEXT NOT NULL DEFAULT 'NONE',
  required_tests_json TEXT NOT NULL DEFAULT '[]',
  rollback_requirement TEXT NOT NULL DEFAULT 'git revert',
  approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'NEW' CHECK (delivery_status IN (
    'NEW', 'TRIAGED', 'NEEDS_EVIDENCE', 'PROPOSED', 'APPROVED', 'QUEUED',
    'ACKNOWLEDGED', 'IN_PROGRESS', 'IMPLEMENTED', 'TEST_FAILED', 'AUDIT_REQUIRED',
    'READY_FOR_FOUNDER_REVIEW', 'CLOSED', 'REJECTED', 'BLOCKED'
  )),
  orca_job_id TEXT,
  orca_adapter_mode TEXT,
  execution_summary TEXT,
  branch_commit_ref TEXT,
  test_results_json TEXT,
  correlation_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS operational_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_id TEXT,
  actor_role TEXT,
  summary TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'FAILED')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS orca_dispatch_replays (
  nonce TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
