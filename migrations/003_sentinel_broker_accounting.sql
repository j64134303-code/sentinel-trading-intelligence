-- Durable per-account accounting projection.
-- Raw events, cursor and projection are updated in one application transaction.
CREATE TABLE IF NOT EXISTS sentinel_broker_accounting_state (
  broker_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  last_sequence BIGINT NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
  state_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (broker_id, account_id),
  FOREIGN KEY (broker_id, account_id)
    REFERENCES sentinel_broker_event_cursors (broker_id, account_id)
    ON DELETE RESTRICT
);

-- Runtime role may read and update the projection row, but may not delete it.
-- Raw event table remains append-only under migration 002's permission policy.
-- Provision a cursor row for each broker/account before ingestion.
-- The first accounting projection row is initialized by the store only while
-- the matching cursor sequence is zero. Missing state after sequence advancement
-- is treated as corruption and must be reconciled, never reconstructed by guess.
