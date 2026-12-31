-- Durable paper account state and append-only accounting events.
-- This ledger is isolated from broker accounts and live orders.
CREATE TABLE IF NOT EXISTS sentinel_paper_accounts (
  account_id TEXT PRIMARY KEY CHECK (length(trim(account_id)) > 0),
  account_sequence BIGINT NOT NULL DEFAULT 0 CHECK (account_sequence >= 0),
  account_state JSONB NOT NULL,
  halted BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(account_state) = 'object'),
  CHECK (account_state->>'accountId' = account_id),
  CHECK ((account_state->>'sequence')::BIGINT = account_sequence),
  CHECK ((account_state->>'halted')::BOOLEAN = halted)
);

CREATE TABLE IF NOT EXISTS sentinel_paper_account_events (
  account_id TEXT NOT NULL REFERENCES sentinel_paper_accounts(account_id),
  account_sequence BIGINT NOT NULL CHECK (account_sequence > 0),
  order_id TEXT NOT NULL CHECK (length(trim(order_id)) > 0),
  result_fingerprint TEXT NOT NULL CHECK (result_fingerprint ~ '^[0-9a-f]{64}$'),
  order_payload JSONB NOT NULL,
  execution_result JSONB NOT NULL,
  state_after JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, account_sequence),
  UNIQUE (account_id, order_id),
  CHECK (execution_result->>'orderId' = order_id),
  CHECK (execution_result->>'isPaperOnly' = 'true'),
  CHECK (execution_result->>'canSubmitLiveOrder' = 'false'),
  CHECK (jsonb_typeof(state_after) = 'object')
);

CREATE OR REPLACE FUNCTION sentinel_reject_paper_account_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sentinel paper account events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS sentinel_paper_account_events_no_update ON sentinel_paper_account_events;
CREATE TRIGGER sentinel_paper_account_events_no_update
BEFORE UPDATE OR DELETE ON sentinel_paper_account_events
FOR EACH ROW EXECUTE FUNCTION sentinel_reject_paper_account_event_mutation();

COMMENT ON TABLE sentinel_paper_accounts IS
'Durable isolated paper-only account state. It is not a broker balance or real-money account.';
COMMENT ON TABLE sentinel_paper_account_events IS
'Append-only idempotent paper account execution events. No live order or settlement authority.';
