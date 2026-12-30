-- PostgreSQL migration: shared durable risk-control state and append-only audit.
-- Run under a dedicated migration role. Runtime role should receive SELECT/INSERT/UPDATE
-- only on the state/events required below; deny UPDATE/DELETE on the event table.
CREATE TABLE IF NOT EXISTS sentinel_risk_control_state (
  singleton_id SMALLINT PRIMARY KEY CHECK (singleton_id = 1),
  version BIGINT NOT NULL CHECK (version >= 0),
  global_halt BOOLEAN NOT NULL,
  paused_systems JSONB NOT NULL CHECK (jsonb_typeof(paused_systems) = 'array'),
  quarantined_strategies JSONB NOT NULL CHECK (jsonb_typeof(quarantined_strategies) = 'array'),
  updated_at BIGINT NOT NULL CHECK (updated_at >= 0)
);
INSERT INTO sentinel_risk_control_state
(singleton_id,version,global_halt,paused_systems,quarantined_strategies,updated_at)
VALUES (1,0,FALSE,'[]'::jsonb,'[]'::jsonb,0)
ON CONFLICT (singleton_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS sentinel_risk_control_events (
  sequence BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  state_version BIGINT NOT NULL UNIQUE CHECK (state_version > 0),
  event_json JSONB NOT NULL,
  previous_hash CHAR(64) NOT NULL,
  event_hash CHAR(64) NOT NULL UNIQUE,
  occurred_at BIGINT NOT NULL,
  actor TEXT NOT NULL CHECK (length(trim(actor)) > 0)
);
CREATE INDEX IF NOT EXISTS sentinel_risk_control_events_occurred_at
ON sentinel_risk_control_events (occurred_at);

-- Operationally enforce append-only audit for the application role:
-- REVOKE UPDATE, DELETE, TRUNCATE ON sentinel_risk_control_events FROM sentinel_runtime;
-- GRANT SELECT, INSERT ON sentinel_risk_control_events TO sentinel_runtime;
-- GRANT SELECT, UPDATE ON sentinel_risk_control_state TO sentinel_runtime;
-- A database owner can still alter data; export/replicate audit to separately controlled storage.
