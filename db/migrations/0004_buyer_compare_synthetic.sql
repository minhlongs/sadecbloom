-- SaDecBloom Offer C — Buyer Internal Quote Comparison Tool (SYNTHETIC_ONLY)
-- Strictly internal comparison of buyer-collected quotes; NO marketplace or supplier directory.

CREATE TABLE IF NOT EXISTS buyer_comparison_sheets (
  id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  project_area TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS buyer_comparison_lines (
  id TEXT PRIMARY KEY,
  sheet_id TEXT NOT NULL REFERENCES buyer_comparison_sheets(id) ON DELETE CASCADE,
  source_label TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (source_type IN ('MANUAL_ENTRY', 'Q_TOKEN_IMPORT', 'SYNTHETIC_FIXTURE')),
  plant_name TEXT NOT NULL,
  height_cm INTEGER NOT NULL DEFAULT 0 CHECK (height_cm >= 0),
  canopy_cm INTEGER NOT NULL DEFAULT 0 CHECK (canopy_cm >= 0),
  pot_spec TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  trading_unit TEXT NOT NULL DEFAULT 'chậu',
  unit_price_vnd INTEGER NOT NULL CHECK (unit_price_vnd >= 0),
  shipping_fee_vnd INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee_vnd >= 0),
  landed_total_vnd INTEGER NOT NULL CHECK (landed_total_vnd >= 0),
  landed_unit_vnd INTEGER NOT NULL CHECK (landed_unit_vnd >= 0),
  data_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY' CHECK (data_classification IN ('SYNTHETIC_ONLY')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_buyer_lines_sheet ON buyer_comparison_lines(sheet_id);
