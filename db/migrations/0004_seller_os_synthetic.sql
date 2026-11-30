-- SC03 Seller Product OS (LANE 1: Local Synthetic MVP)
-- Strictly isolated multi-tenant Seller domain tables.
-- Does NOT alter internal users/admin tables or actual Gate/Revenue counters.

PRAGMA foreign_keys = ON;

-- 1. Seller Tenants & Users (Isolated from internal Admin/Field users)
CREATE TABLE IF NOT EXISTS seller_tenants (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  business_name TEXT NOT NULL,
  area TEXT NOT NULL DEFAULT 'Sa Dec, Dong Thap',
  phone_masked TEXT,
  plan_tier TEXT NOT NULL DEFAULT 'STARTER_SYNTHETIC' CHECK (plan_tier IN ('STARTER_SYNTHETIC', 'PRO_SYNTHETIC')),
  monthly_ai_quota INTEGER NOT NULL DEFAULT 100 CHECK (monthly_ai_quota >= 0),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  lead_id TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seller_users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  phone_e164 TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('SELLER_OWNER', 'SELLER_OPERATOR', 'SELLER_VIEWER')),
  otp_dev_code TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(tenant_id, phone_e164)
);

CREATE INDEX IF NOT EXISTS idx_seller_users_phone ON seller_users(phone_e164);

CREATE TABLE IF NOT EXISTS seller_sessions (
  id TEXT PRIMARY KEY,
  seller_user_id TEXT NOT NULL REFERENCES seller_users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_seller_sessions_token ON seller_sessions(token_hash);

-- 2. Seller Beneficiary Profiles (VietQR Direct-to-Seller Contract)
CREATE TABLE IF NOT EXISTS seller_beneficiary_profiles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL UNIQUE REFERENCES seller_tenants(id) ON DELETE CASCADE,
  bank_code TEXT NOT NULL DEFAULT 'SYNTHETIC_BANK',
  bank_name TEXT NOT NULL DEFAULT 'Ngân hàng Mô phỏng (Không thanh toán)',
  account_number_masked TEXT NOT NULL DEFAULT '0000-SYNTHETIC-0000',
  account_holder TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'SYNTHETIC_NON_PAYABLE' CHECK (mode IN ('SYNTHETIC_NON_PAYABLE', 'DISABLED')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seller_beneficiary_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  UNIQUE(tenant_id, version)
);

-- 3. Private Catalog Engine & Floriculture Domain Model
CREATE TABLE IF NOT EXISTS seller_catalog_products (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  local_name TEXT NOT NULL,
  trade_name TEXT,
  scientific_name TEXT,
  cultivar TEXT,
  flower_color TEXT,
  pot_spec TEXT,
  canopy_diameter_cm INTEGER,
  plant_height_cm INTEGER,
  root_ball_spec TEXT,
  bud_stage TEXT,
  trading_unit TEXT NOT NULL CHECK (trading_unit IN ('cap', 'chau', 'cay', 'bau', 'gio', 'thung')),
  min_order_qty INTEGER NOT NULL DEFAULT 1 CHECK (min_order_qty >= 1),
  confirmed_unit_price_vnd INTEGER CHECK (confirmed_unit_price_vnd IS NULL OR confirmed_unit_price_vnd >= 0),
  price_confirmed_at TEXT,
  availability_status TEXT NOT NULL DEFAULT 'SELLER_DECLARED_AVAILABLE' CHECK (availability_status IN ('SELLER_DECLARED_AVAILABLE', 'LIMITED', 'OUT_OF_SEASON', 'UNCONFIRMED')),
  availability_updated_at TEXT NOT NULL,
  delivery_terms TEXT,
  primary_media_id TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(tenant_id, sku)
);

CREATE INDEX IF NOT EXISTS idx_seller_catalog_tenant ON seller_catalog_products(tenant_id, archived_at);

CREATE TABLE IF NOT EXISTS seller_product_aliases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES seller_catalog_products(id) ON DELETE CASCADE,
  alias_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(tenant_id, product_id, alias_text)
);

-- 4. Private Media Assets (Tenant ACL, SHA-256 Dedup, EXIF Stripped)
CREATE TABLE IF NOT EXISTS seller_media_assets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('PHOTO', 'AUDIO_SYNTHETIC_FIXTURE')),
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  sha256_hash TEXT NOT NULL,
  exif_stripped INTEGER NOT NULL DEFAULT 1 CHECK (exif_stripped IN (0, 1)),
  exif_captured_at TEXT,
  storage_key TEXT NOT NULL,
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_seller_media_tenant_hash ON seller_media_assets(tenant_id, sha256_hash);

-- 5. Quote Drafts, Lines, Immutable Issued Snapshots & Access Tokens
CREATE TABLE IF NOT EXISTS seller_quote_drafts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  quote_code TEXT NOT NULL,
  buyer_label TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT_PENDING_SELLER_APPROVAL' CHECK (
    status IN (
      'DRAFT_PENDING_SELLER_APPROVAL',
      'NEEDS_SELLER_INPUT',
      'READY_FOR_APPROVAL',
      'APPROVED',
      'ISSUED',
      'EXPIRED',
      'REVOKED',
      'SUPERSEDED'
    )
  ),
  source_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source_mode IN ('MANUAL', 'SYNTHETIC_VOICE', 'SYNTHETIC_PHOTO', 'SYNTHETIC_VOICE_PHOTO', 'DUPLICATED')),
  duplicated_from_quote_id TEXT,
  shipping_mode TEXT NOT NULL DEFAULT 'UNSPECIFIED' CHECK (shipping_mode IN ('UNSPECIFIED', 'EXPLICIT_ZERO', 'CONFIRMED_FEE')),
  shipping_fee_vnd INTEGER CHECK (shipping_fee_vnd IS NULL OR shipping_fee_vnd >= 0),
  discount_type TEXT NOT NULL DEFAULT 'NONE' CHECK (discount_type IN ('NONE', 'FIXED_VND', 'PERCENT')),
  discount_value INTEGER NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  tax_note TEXT NOT NULL DEFAULT 'Chưa bao gồm VAT (không tự động áp thuế)',
  deposit_percent INTEGER NOT NULL DEFAULT 0 CHECK (deposit_percent >= 0 AND deposit_percent <= 100),
  validity_days INTEGER NOT NULL DEFAULT 3 CHECK (validity_days >= 1 AND validity_days <= 30),
  seller_notes TEXT,
  goods_subtotal_vnd INTEGER,
  discount_amount_vnd INTEGER NOT NULL DEFAULT 0,
  grand_total_vnd INTEGER,
  has_unresolved_fields INTEGER NOT NULL DEFAULT 0 CHECK (has_unresolved_fields IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(tenant_id, quote_code)
);

CREATE INDEX IF NOT EXISTS idx_seller_quote_drafts_tenant ON seller_quote_drafts(tenant_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS seller_quote_draft_lines (
  id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES seller_quote_drafts(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  line_order INTEGER NOT NULL DEFAULT 1,
  catalog_product_id TEXT REFERENCES seller_catalog_products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  original_source_phrase TEXT,
  specs_text TEXT,
  quantity INTEGER CHECK (quantity IS NULL OR quantity > 0),
  trading_unit TEXT CHECK (trading_unit IS NULL OR trading_unit IN ('cap', 'chau', 'cay', 'bau', 'gio', 'thung')),
  unit_price_vnd INTEGER CHECK (unit_price_vnd IS NULL OR unit_price_vnd >= 0),
  line_subtotal_vnd INTEGER CHECK (line_subtotal_vnd IS NULL OR line_subtotal_vnd >= 0),
  price_source TEXT NOT NULL DEFAULT 'SELLER_MANUAL' CHECK (price_source IN ('SELLER_MANUAL', 'CATALOG_SUGGESTION', 'SYNTHETIC_EXTRACTION')),
  missing_fields_json TEXT NOT NULL DEFAULT '[]',
  ambiguous_fields_json TEXT NOT NULL DEFAULT '[]',
  needs_seller_input INTEGER NOT NULL DEFAULT 0 CHECK (needs_seller_input IN (0, 1)),
  seller_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (seller_confirmed IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_seller_quote_lines_quote ON seller_quote_draft_lines(quote_id, line_order);

CREATE TABLE IF NOT EXISTS seller_quote_issued_snapshots (
  id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES seller_quote_drafts(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version >= 1),
  snapshot_json TEXT NOT NULL,
  snapshot_sha256 TEXT NOT NULL,
  goods_subtotal_vnd INTEGER NOT NULL CHECK (goods_subtotal_vnd >= 0),
  grand_total_vnd INTEGER,
  beneficiary_snapshot_json TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_reason TEXT,
  idempotency_key TEXT,
  UNIQUE(quote_id, version),
  UNIQUE(tenant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS seller_quote_access_tokens (
  id TEXT PRIMARY KEY,
  snapshot_id TEXT NOT NULL REFERENCES seller_quote_issued_snapshots(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_preview TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_seller_quote_tokens_hash ON seller_quote_access_tokens(token_hash);

-- 6. AI Extraction Jobs, Usage & Atomic Monthly Quota Periods
CREATE TABLE IF NOT EXISTS seller_extraction_jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  quote_id TEXT REFERENCES seller_quote_drafts(id) ON DELETE SET NULL,
  provider_mode TEXT NOT NULL DEFAULT 'SYNTHETIC_LOCAL_ADAPTER' CHECK (provider_mode IN ('SYNTHETIC_LOCAL_ADAPTER')),
  input_kind TEXT NOT NULL CHECK (input_kind IN ('VOICE_SYNTHETIC', 'PHOTO_SYNTHETIC', 'VOICE_PHOTO_SYNTHETIC')),
  status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'FAILED', 'TIMEOUT', 'MALFORMED_OUTPUT')),
  latency_ms INTEGER NOT NULL DEFAULT 0,
  estimated_cost_vnd INTEGER NOT NULL DEFAULT 0,
  result_json TEXT,
  error_code TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seller_quota_periods (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  period_ym TEXT NOT NULL,
  quota_limit INTEGER NOT NULL CHECK (quota_limit >= 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  failed_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  estimated_cost_vnd INTEGER NOT NULL DEFAULT 0 CHECK (estimated_cost_vnd >= 0),
  updated_at TEXT NOT NULL,
  UNIQUE(tenant_id, period_ym)
);

-- 7. Quote Activity Events (Zalo Manual Share Tracking) & Sanitized Product Feedback
CREATE TABLE IF NOT EXISTS seller_quote_activity (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  quote_id TEXT NOT NULL REFERENCES seller_quote_drafts(id) ON DELETE CASCADE,
  snapshot_id TEXT REFERENCES seller_quote_issued_snapshots(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'LINK_COPIED',
      'SHARE_SHEET_OPENED',
      'SELLER_REPORTED_SENT',
      'VERIFIED_SENT',
      'PDF_DOWNLOADED',
      'BUYER_LINK_VIEWED',
      'QUOTE_REVOKED'
    )
  ),
  actor_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seller_product_feedback (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES seller_tenants(id) ON DELETE CASCADE,
  quote_id TEXT,
  category TEXT NOT NULL CHECK (
    category IN (
      'ASR_ERROR',
      'PRICE_AMBIGUITY',
      'UNIT_AMBIGUITY',
      'CATALOG_MISMATCH',
      'PHOTO_EXTRACTION_ERROR',
      'QUOTE_CALCULATION_ERROR',
      'PDF_RENDER_ERROR',
      'ZALO_SHARE_FRICTION',
      'SYNC_FAILURE',
      'ONBOARDING_FRICTION',
      'PERFORMANCE_ISSUE',
      'SECURITY_INCIDENT',
      'QUOTA_ISSUE'
    )
  ),
  sanitized_summary TEXT NOT NULL,
  orca_candidate_json TEXT NOT NULL,
  orca_dispatch_status TEXT NOT NULL DEFAULT 'ORCA_AUTO_DISPATCH_UNVERIFIED',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Record explicit Founder Gate 1 authorization for LANE 1 ONLY.
-- Keeps FD-06 (Field/Prod Seller MVP), FD-04 (Real Audio), REAL_CUSTOMER_DATA, COMMERCIAL_PAYMENT as HOLD/PENDING.
INSERT OR IGNORE INTO founder_decisions (
  id, decision_code, category, title, status, authorization_source, scope_summary, decided_at
) VALUES (
  'fd-seller-local-synthetic',
  'SELLER_LOCAL_SYNTHETIC_BUILD',
  'ADMIN_DECISION',
  'SC03 Lane 1 — Local Synthetic Seller MVP Build (0 real data, 0 paid API, 0 deploy)',
  'APPROVED',
  'FOUNDER_GATE1_ATOZ',
  'Explicitly authorized by Founder at /ak-atoz Gate 1 for local synthetic prototype & verification only. Does not imply G1/G2 PASS or Field/Prod release.',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
