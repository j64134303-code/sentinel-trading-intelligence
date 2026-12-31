-- Provider-neutral PostgreSQL migration for Sentinel's isolated PAPER account ledger.
-- No Supabase-specific roles, Data API, broker credentials, or live-order privileges.
-- Run with a database owner on a dedicated Sentinel database.
BEGIN;

CREATE SCHEMA IF NOT EXISTS sentinel_private;
REVOKE ALL ON SCHEMA sentinel_private FROM PUBLIC;

CREATE TABLE IF NOT EXISTS sentinel_private.paper_accounts (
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

CREATE TABLE IF NOT EXISTS sentinel_private.paper_account_events (
  account_id TEXT NOT NULL REFERENCES sentinel_private.paper_accounts(account_id),
  account_sequence BIGINT NOT NULL CHECK (account_sequence > 0),
  order_id TEXT NOT NULL CHECK (length(trim(order_id)) > 0),
  result_fingerprint TEXT NOT NULL CHECK (result_fingerprint ~ '^[0-9a-f]{64}$'),
  state_fingerprint TEXT NOT NULL CHECK (state_fingerprint ~ '^[0-9a-f]{64}$'),
  order_payload JSONB NOT NULL CHECK (jsonb_typeof(order_payload) = 'object'),
  execution_result JSONB NOT NULL CHECK (jsonb_typeof(execution_result) = 'object'),
  instrument_payload JSONB NOT NULL CHECK (jsonb_typeof(instrument_payload) = 'object'),
  state_after JSONB NOT NULL CHECK (jsonb_typeof(state_after) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, account_sequence),
  UNIQUE (account_id, order_id),
  CHECK (order_payload->>'orderId' = order_id),
  CHECK (execution_result->>'orderId' = order_id),
  CHECK (execution_result->>'isPaperOnly' = 'true'),
  CHECK (execution_result->>'canSubmitLiveOrder' = 'false'),
  CHECK ((state_after->>'accountId') = account_id),
  CHECK ((state_after->>'sequence')::BIGINT = account_sequence)
);

REVOKE ALL ON TABLE sentinel_private.paper_accounts FROM PUBLIC;
REVOKE ALL ON TABLE sentinel_private.paper_account_events FROM PUBLIC;

CREATE OR REPLACE FUNCTION sentinel_private.reject_paper_account_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sentinel paper account events are append-only';
END;
$$;
REVOKE ALL ON FUNCTION sentinel_private.reject_paper_account_event_mutation() FROM PUBLIC;

DROP TRIGGER IF EXISTS paper_account_events_no_update_delete ON sentinel_private.paper_account_events;
CREATE TRIGGER paper_account_events_no_update_delete
BEFORE UPDATE OR DELETE ON sentinel_private.paper_account_events
FOR EACH ROW EXECUTE FUNCTION sentinel_private.reject_paper_account_event_mutation();

DROP TRIGGER IF EXISTS paper_account_events_no_truncate ON sentinel_private.paper_account_events;
CREATE TRIGGER paper_account_events_no_truncate
BEFORE TRUNCATE ON sentinel_private.paper_account_events
FOR EACH STATEMENT EXECUTE FUNCTION sentinel_private.reject_paper_account_event_mutation();

COMMENT ON SCHEMA sentinel_private IS
'Private Sentinel paper-trading state. Never expose through a public API.';
COMMENT ON TABLE sentinel_private.paper_accounts IS
'Durable isolated paper-only account state. Not a broker balance or real-money account.';
COMMENT ON TABLE sentinel_private.paper_account_events IS
'Append-only paper account execution events. No live order or settlement authority.';

COMMIT;
