-- PostgreSQL schema for durable, ordered broker event ingestion.
-- Apply only after security review; runtime role must not UPDATE/DELETE raw events.
CREATE TABLE IF NOT EXISTS sentinel_broker_event_cursors (
  broker_id TEXT NOT NULL CHECK (length(trim(broker_id)) > 0),
  account_id TEXT NOT NULL CHECK (length(trim(account_id)) > 0),
  last_sequence BIGINT NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
  last_occurred_at BIGINT NOT NULL DEFAULT 0 CHECK (last_occurred_at >= 0),
  last_received_at BIGINT NOT NULL DEFAULT 0 CHECK (last_received_at >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (broker_id, account_id)
);

CREATE TABLE IF NOT EXISTS sentinel_broker_events (
  broker_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  event_id TEXT NOT NULL CHECK (length(trim(event_id)) > 0),
  sequence BIGINT NOT NULL CHECK (sequence > 0),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'ORDER_ACKNOWLEDGED','PARTIAL_FILL','FILL','CANCELLED','REJECTED',
    'FEE_CHARGED','POSITION_ADJUSTED','CASH_ADJUSTED','SPECIALIST_SETTLEMENT','MARGIN_REQUIREMENT_UPDATED','SPECIALIST_POSITION_RECONCILED'
  )),
  occurred_at BIGINT NOT NULL CHECK (occurred_at > 0),
  received_at BIGINT NOT NULL CHECK (received_at >= occurred_at),
  provenance_id TEXT NOT NULL CHECK (length(trim(provenance_id)) > 0),
  payload JSONB NOT NULL,
  payload_fingerprint CHAR(64) NOT NULL,
  inserted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (broker_id, account_id, event_id),
  UNIQUE (broker_id, account_id, sequence),
  FOREIGN KEY (broker_id, account_id)
    REFERENCES sentinel_broker_event_cursors (broker_id, account_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS sentinel_broker_events_order_history
ON sentinel_broker_events (broker_id, account_id, sequence DESC);
CREATE INDEX IF NOT EXISTS sentinel_broker_events_received_at
ON sentinel_broker_events (received_at);

-- In one database transaction:
-- 1. SELECT the matching cursor FOR UPDATE.
-- 2. Verify authenticated payload and exact next sequence.
-- 3. INSERT raw event and fingerprint.
-- 4. UPDATE cursor with a compare-and-swap predicate on the prior sequence.
-- 5. Commit both changes together; rollback on any mismatch.
-- Grant the runtime role SELECT/INSERT on events and SELECT/UPDATE on cursors.
-- Deny UPDATE/DELETE/TRUNCATE on raw event rows. Export audit to separately controlled storage.
