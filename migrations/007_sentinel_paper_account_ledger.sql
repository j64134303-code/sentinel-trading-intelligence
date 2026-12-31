-- Private, durable paper account state. Never expose this schema through the Data API.
CREATE SCHEMA IF NOT EXISTS sentinel_private;
REVOKE ALL ON SCHEMA sentinel_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA sentinel_private TO service_role;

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
ALTER TABLE sentinel_private.paper_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sentinel_private.paper_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON sentinel_private.paper_accounts TO service_role;

CREATE TABLE IF NOT EXISTS sentinel_private.paper_account_events (
  account_id TEXT NOT NULL REFERENCES sentinel_private.paper_accounts(account_id),
  account_sequence BIGINT NOT NULL CHECK (account_sequence > 0),
  order_id TEXT NOT NULL CHECK (length(trim(order_id)) > 0),
  result_fingerprint TEXT NOT NULL CHECK (result_fingerprint ~ '^[0-9a-f]{64}
  order_payload JSONB NOT NULL,
  execution_result JSONB NOT NULL,
  instrument_payload JSONB NOT NULL,
  state_after JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, account_sequence),
  UNIQUE (account_id, order_id),
  CHECK (execution_result->>'orderId' = order_id),
  CHECK (execution_result->>'isPaperOnly' = 'true'),
  CHECK (execution_result->>'canSubmitLiveOrder' = 'false'),
  CHECK (jsonb_typeof(instrument_payload) = 'object'),
  CHECK (jsonb_typeof(state_after) = 'object')
);
ALTER TABLE sentinel_private.paper_account_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sentinel_private.paper_account_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON sentinel_private.paper_account_events TO service_role;

CREATE OR REPLACE FUNCTION sentinel_private.reject_paper_account_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sentinel paper account events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS paper_account_events_no_update_delete ON sentinel_private.paper_account_events;
CREATE TRIGGER paper_account_events_no_update_delete
BEFORE UPDATE OR DELETE ON sentinel_private.paper_account_events
FOR EACH ROW EXECUTE FUNCTION sentinel_private.reject_paper_account_event_mutation();
DROP TRIGGER IF EXISTS paper_account_events_no_truncate ON sentinel_private.paper_account_events;
CREATE TRIGGER paper_account_events_no_truncate
BEFORE TRUNCATE ON sentinel_private.paper_account_events
FOR EACH STATEMENT EXECUTE FUNCTION sentinel_private.reject_paper_account_event_mutation();

COMMENT ON SCHEMA sentinel_private IS
'Private Sentinel trading state. Do not expose through Supabase Data API.';
COMMENT ON TABLE sentinel_private.paper_accounts IS
'Durable isolated paper-only account state. Not a broker balance or real-money account.';
COMMENT ON TABLE sentinel_private.paper_account_events IS
'Append-only paper account execution events. No live order or settlement authority.';
),
  state_fingerprint TEXT NOT NULL CHECK (state_fingerprint ~ '^[0-9a-f]{64}
  order_payload JSONB NOT NULL,
  execution_result JSONB NOT NULL,
  instrument_payload JSONB NOT NULL,
  state_after JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, account_sequence),
  UNIQUE (account_id, order_id),
  CHECK (execution_result->>'orderId' = order_id),
  CHECK (execution_result->>'isPaperOnly' = 'true'),
  CHECK (execution_result->>'canSubmitLiveOrder' = 'false'),
  CHECK (jsonb_typeof(instrument_payload) = 'object'),
  CHECK (jsonb_typeof(state_after) = 'object')
);
ALTER TABLE sentinel_private.paper_account_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sentinel_private.paper_account_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON sentinel_private.paper_account_events TO service_role;

CREATE OR REPLACE FUNCTION sentinel_private.reject_paper_account_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sentinel paper account events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS paper_account_events_no_update_delete ON sentinel_private.paper_account_events;
CREATE TRIGGER paper_account_events_no_update_delete
BEFORE UPDATE OR DELETE ON sentinel_private.paper_account_events
FOR EACH ROW EXECUTE FUNCTION sentinel_private.reject_paper_account_event_mutation();
DROP TRIGGER IF EXISTS paper_account_events_no_truncate ON sentinel_private.paper_account_events;
CREATE TRIGGER paper_account_events_no_truncate
BEFORE TRUNCATE ON sentinel_private.paper_account_events
FOR EACH STATEMENT EXECUTE FUNCTION sentinel_private.reject_paper_account_event_mutation();

COMMENT ON SCHEMA sentinel_private IS
'Private Sentinel trading state. Do not expose through Supabase Data API.';
COMMENT ON TABLE sentinel_private.paper_accounts IS
'Durable isolated paper-only account state. Not a broker balance or real-money account.';
COMMENT ON TABLE sentinel_private.paper_account_events IS
'Append-only paper account execution events. No live order or settlement authority.';
),
  order_payload JSONB NOT NULL,
  execution_result JSONB NOT NULL,
  instrument_payload JSONB NOT NULL,
  state_after JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, account_sequence),
  UNIQUE (account_id, order_id),
  CHECK (execution_result->>'orderId' = order_id),
  CHECK (execution_result->>'isPaperOnly' = 'true'),
  CHECK (execution_result->>'canSubmitLiveOrder' = 'false'),
  CHECK (jsonb_typeof(instrument_payload) = 'object'),
  CHECK (jsonb_typeof(state_after) = 'object')
);
ALTER TABLE sentinel_private.paper_account_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sentinel_private.paper_account_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON sentinel_private.paper_account_events TO service_role;

CREATE OR REPLACE FUNCTION sentinel_private.reject_paper_account_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sentinel paper account events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS paper_account_events_no_update_delete ON sentinel_private.paper_account_events;
CREATE TRIGGER paper_account_events_no_update_delete
BEFORE UPDATE OR DELETE ON sentinel_private.paper_account_events
FOR EACH ROW EXECUTE FUNCTION sentinel_private.reject_paper_account_event_mutation();
DROP TRIGGER IF EXISTS paper_account_events_no_truncate ON sentinel_private.paper_account_events;
CREATE TRIGGER paper_account_events_no_truncate
BEFORE TRUNCATE ON sentinel_private.paper_account_events
FOR EACH STATEMENT EXECUTE FUNCTION sentinel_private.reject_paper_account_event_mutation();

COMMENT ON SCHEMA sentinel_private IS
'Private Sentinel trading state. Do not expose through Supabase Data API.';
COMMENT ON TABLE sentinel_private.paper_accounts IS
'Durable isolated paper-only account state. Not a broker balance or real-money account.';
COMMENT ON TABLE sentinel_private.paper_account_events IS
'Append-only paper account execution events. No live order or settlement authority.';
