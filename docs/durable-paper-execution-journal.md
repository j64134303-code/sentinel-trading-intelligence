# Durable Paper Execution Journal

The Postgres paper journal persists complete simulated execution results in an append-only table, separate from broker orders and broker accounting.

## Guarantees implemented

- A unique order ID is enforced by the database primary key, across service instances and restarts.
- The full paper execution result and SHA-256 fingerprint are inserted atomically.
- Exact replay of the same result returns `DUPLICATE`.
- Reuse of an order ID with different result content throws and fails closed.
- Database transaction failure propagates; the caller must not report a durable execution.
- Only results explicitly marked `isPaperOnly: true` and `canSubmitLiveOrder: false` can be recorded.
- SQL constraints and a mutation-blocking trigger protect the journal from ordinary update/delete operations.

## Deployment requirements

Apply `migrations/006_sentinel_paper_execution_journal.sql` using a trusted migration role. Runtime credentials should have INSERT and SELECT only on this table; do not grant ownership, trigger/function alteration, UPDATE, DELETE, TRUNCATE, or schema privileges. The trigger is defence in depth, not a replacement for least-privilege database roles.

The TypeScript store accepts a transaction-capable PostgreSQL adapter. It does not include a database driver, connect to a hosted database, create credentials, or deploy the migration. A real driver must guarantee transaction rollback and unique-key concurrency semantics.

## Boundaries and remaining work

This is an append-only execution-result journal, not yet a full paper account ledger. It does not persist paper session metadata, feed cursors, open positions, cash/equity, checkpoints, or restart reconciliation. Those are subsequent requirements before continuous paper operation.

It has no broker integration and cannot submit live orders. Passing unit tests does not prove a deployed database, provider feed, or production operations are ready.
