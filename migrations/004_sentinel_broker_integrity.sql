-- Integrity hardening for the durable broker event stream.
-- Apply after migrations 002 and 003. Review existing rows before validation.

ALTER TABLE sentinel_broker_events
  ADD CONSTRAINT sentinel_broker_events_payload_object
  CHECK (jsonb_typeof(payload) = 'object') NOT VALID;
ALTER TABLE sentinel_broker_events
  ADD CONSTRAINT sentinel_broker_events_payload_envelope
  CHECK (
    payload->>'brokerId' = broker_id AND
    payload->>'accountId' = account_id AND
    payload->>'eventId' = event_id AND
    payload->>'sequence' = sequence::text AND
    payload->>'type' = event_type AND
    payload->>'occurredAt' = occurred_at::text AND
    payload->>'receivedAt' = received_at::text
  ) NOT VALID;
ALTER TABLE sentinel_broker_events
  ADD CONSTRAINT sentinel_broker_events_fingerprint_format
  CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$') NOT VALID;

ALTER TABLE sentinel_broker_accounting_state
  ADD CONSTRAINT sentinel_broker_accounting_state_object
  CHECK (
    jsonb_typeof(state_json) = 'object' AND
    state_json->>'brokerId' = broker_id AND
    state_json->>'accountId' = account_id AND
    state_json->>'lastSequence' = last_sequence::text
  ) NOT VALID;

ALTER TABLE sentinel_broker_events VALIDATE CONSTRAINT sentinel_broker_events_payload_object;
ALTER TABLE sentinel_broker_events VALIDATE CONSTRAINT sentinel_broker_events_payload_envelope;
ALTER TABLE sentinel_broker_events VALIDATE CONSTRAINT sentinel_broker_events_fingerprint_format;
ALTER TABLE sentinel_broker_accounting_state VALIDATE CONSTRAINT sentinel_broker_accounting_state_object;

CREATE OR REPLACE FUNCTION sentinel_reject_broker_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'sentinel_broker_events is append-only; UPDATE and DELETE are forbidden';
END;
$$;

DROP TRIGGER IF EXISTS sentinel_broker_events_append_only ON sentinel_broker_events;
CREATE TRIGGER sentinel_broker_events_append_only
BEFORE UPDATE OR DELETE ON sentinel_broker_events
FOR EACH ROW EXECUTE FUNCTION sentinel_reject_broker_event_mutation();

-- Runtime role permissions must be configured by deployment, not guessed here:
-- GRANT SELECT, INSERT ON sentinel_broker_events TO sentinel_runtime;
-- REVOKE UPDATE, DELETE, TRUNCATE ON sentinel_broker_events FROM sentinel_runtime;
-- GRANT SELECT, INSERT, UPDATE ON sentinel_broker_event_cursors TO sentinel_runtime;
-- GRANT SELECT, INSERT, UPDATE ON sentinel_broker_accounting_state TO sentinel_runtime;
-- Use a separate migration/provisioning role for schema changes and initial account provisioning.
