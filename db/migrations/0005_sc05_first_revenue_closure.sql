-- SC05 First Revenue Closure: Commercial Documents & Payment Verifications
-- Additive migration (preserves 0001..0004 intact).

CREATE TABLE IF NOT EXISTS commercial_documents (
  id TEXT PRIMARY KEY,
  document_code TEXT NOT NULL UNIQUE,
  agreement_id TEXT NOT NULL REFERENCES commercial_agreements(id),
  lead_id TEXT NOT NULL REFERENCES leads(id),
  document_type TEXT NOT NULL CHECK (document_type IN (
    'ORDER_FORM_DRAFT', 'PRO_FORMA_PAYMENT_REQUEST', 'NON_TAX_RECEIPT_DRAFT', 'TAX_INVOICE'
  )),
  is_tax_invoice INTEGER NOT NULL DEFAULT 0 CHECK (is_tax_invoice IN (0, 1)),
  watermark_label TEXT NOT NULL DEFAULT 'DRAFT_SYNTHETIC_NON_TAX_DOCUMENT',
  amount_vnd INTEGER NOT NULL CHECK (amount_vnd >= 0),
  tax_treatment TEXT NOT NULL DEFAULT 'UNVERIFIED_RESERVE_7PCT',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ISSUED', 'VOIDED')),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_comm_docs_agreement ON commercial_documents(agreement_id);
CREATE INDEX IF NOT EXISTS idx_comm_docs_lead ON commercial_documents(lead_id);

CREATE TABLE IF NOT EXISTS payment_verifications (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  agreement_id TEXT REFERENCES commercial_agreements(id),
  offer_version_id TEXT REFERENCES offer_versions(id),
  flow_type TEXT NOT NULL DEFAULT 'FLOW_A_SERVICE_REVENUE' CHECK (flow_type IN (
    'FLOW_A_SERVICE_REVENUE', 'FLOW_B_PLANT_TRADE'
  )),
  expected_amount_vnd INTEGER NOT NULL CHECK (expected_amount_vnd >= 0),
  received_amount_vnd INTEGER NOT NULL DEFAULT 0 CHECK (received_amount_vnd >= 0),
  currency TEXT NOT NULL DEFAULT 'VND',
  receiving_account_ref TEXT NOT NULL DEFAULT 'SYNTHETIC_NON_PAYABLE_ACCOUNT',
  transaction_ref TEXT NOT NULL UNIQUE,
  evidence_ref TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (verification_status IN (
    'EXPECTED', 'PENDING_VERIFICATION', 'VERIFIED_RECEIVED', 'PARTIALLY_RECEIVED', 'DISPUTED', 'REFUNDED', 'CANCELLED'
  )),
  verified_by TEXT REFERENCES users(id),
  verified_at TEXT,
  dispute_reason TEXT NOT NULL DEFAULT '',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY', 'ACTUAL_FIELD')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_pay_verif_lead ON payment_verifications(lead_id, data_classification);
CREATE INDEX IF NOT EXISTS idx_pay_verif_status ON payment_verifications(verification_status, data_classification);
