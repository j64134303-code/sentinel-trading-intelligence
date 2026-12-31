-- Durable, append-only broker snapshot reconciliation audit.
-- Apply after migrations 002, 003 and 004.
CREATE TABLE IF NOT EXISTS sentinel_broker_reconciliation (
  broker_id TEXT NOT NULL CHECK (length(trim(broker_id)) > 0),
  account_id TEXT NOT NULL CHECK (length(trim(account_id)) > 0),
  snapshot_id TEXT NOT NULL CHECK (length(trim(snapshot_id)) > 0),
  snapshot_sequence BIGINT NOT NULL CHECK (snapshot_sequence > 0),
  account_sequence BIGINT NOT NULL CHECK (account_sequence >= 0),
  status TEXT NOT NULL CHECK (status IN ('RECONCILED','HALT')),
  checked_at BIGINT NOT NULL CHECK (checked_at > 0),
  provenance_id TEXT NOT NULL CHECK (length(trim(provenance_id)) > 0),
  result_json JSONB NOT NULL CHECK (jsonb_typeof(result_json) = 'object'),
  inserted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (broker_id, account_id, snapshot_id),
  UNIQUE (broker_id, account_id, snapshot_sequence),
  FOREIGN KEY (broker_id, account_id)
    REFERENCES sentinel_broker_event_cursors (broker_id, account_id)
    ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sentinel_broker_reconciliation_latest
ON sentinel_broker_reconciliation (broker_id, account_id, checked_at DESC);

CREATE OR REPLACE FUNCTION sentinel_reject_broker_reconciliation_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'sentinel_broker_reconciliation is append-only; UPDATE and DELETE are forbidden';
END;
$$;
DROP TRIGGER IF EXISTS sentinel_broker_reconciliation_append_only ON sentinel_broker_reconciliation;
CREATE TRIGGER sentinel_broker_reconciliation_append_only
BEFORE UPDATE OR DELETE ON sentinel_broker_reconciliation
FOR EACH ROW EXECUTE FUNCTION sentinel_reject_broker_reconciliation_mutation();

-- Runtime role: SELECT, INSERT only. No UPDATE, DELETE, TRUNCATE or schema ownership.
