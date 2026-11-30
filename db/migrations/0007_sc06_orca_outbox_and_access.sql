-- SC06: Cloudflare Private Field Operations & Orca Live Intelligence
-- D1-compatible migration (no BEGIN/COMMIT, no unsupported PRAGMAs)

CREATE TABLE IF NOT EXISTS orca_outbox (
  event_sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  record_revision INTEGER NOT NULL DEFAULT 1,
  environment TEXT NOT NULL DEFAULT 'local_synthetic',
  evidence_classification TEXT NOT NULL DEFAULT 'SYNTHETIC_ONLY',
  payload_json TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'LEASED', 'COMPLETED', 'DEAD_LETTER')),
  lease_owner TEXT,
  lease_expires_at TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_orca_outbox_status_seq
  ON orca_outbox (status, event_sequence);

CREATE INDEX IF NOT EXISTS idx_orca_outbox_lease_expires
  ON orca_outbox (lease_expires_at);

CREATE TABLE IF NOT EXISTS field_pilot_controls (
  control_key TEXT PRIMARY KEY,
  field_capture_suspended INTEGER NOT NULL DEFAULT 0 CHECK (field_capture_suspended IN (0, 1)),
  suspended_reason TEXT NOT NULL DEFAULT '',
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO field_pilot_controls (control_key, field_capture_suspended, suspended_reason)
VALUES ('default', 0, '');

CREATE TABLE IF NOT EXISTS agent_delivery_checkpoints (
  consumer_id TEXT PRIMARY KEY,
  last_acked_sequence INTEGER NOT NULL DEFAULT 0,
  last_event_id TEXT,
  last_receipt_at TEXT,
  bridge_heartbeat_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN service_token_client_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_service_token_client_id
  ON users (service_token_client_id)
  WHERE service_token_client_id IS NOT NULL;

ALTER TABLE idempotency_keys ADD COLUMN request_sha256 TEXT;

