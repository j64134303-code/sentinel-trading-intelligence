-- Durable paper execution journal. This table records simulations only.
-- It is intentionally separate from broker orders and broker accounting.
CREATE TABLE IF NOT EXISTS sentinel_paper_execution_journal (
  order_id TEXT PRIMARY KEY CHECK (length(trim(order_id)) > 0),
  result_fingerprint TEXT NOT NULL CHECK (result_fingerprint ~ '^[0-9a-f]{64}$'),
  execution_result JSONB NOT NULL,
  execution_status TEXT NOT NULL CHECK (execution_status IN ('NO_FILL', 'PARTIAL_FILL', 'FILLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (execution_result->>'orderId' = order_id),
  CHECK (execution_result->>'isPaperOnly' = 'true'),
  CHECK (execution_result->>'canSubmitLiveOrder' = 'false'),
  CHECK (execution_result->>'status' = execution_status)
);

CREATE OR REPLACE FUNCTION sentinel_reject_paper_journal_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sentinel paper execution journal is append-only';
END;
$$;

DROP TRIGGER IF EXISTS sentinel_paper_journal_no_update ON sentinel_paper_execution_journal;
CREATE TRIGGER sentinel_paper_journal_no_update
BEFORE UPDATE OR DELETE ON sentinel_paper_execution_journal
FOR EACH ROW EXECUTE FUNCTION sentinel_reject_paper_journal_mutation();

COMMENT ON TABLE sentinel_paper_execution_journal IS
'Append-only, idempotent paper simulation results. Never represents a broker order or live fill.';
