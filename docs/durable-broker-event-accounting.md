# Durable broker event accounting

The PostgreSQL adapter in src/execution/postgres-broker-accounting-store.ts provides one transaction boundary for three operations:

1. Lock and validate the broker/account event cursor.
2. Append the authenticated raw event with a SHA-256 payload fingerprint and advance the cursor.
3. Persist the deterministic order, fill, position, fee, cash and realised-P&L projection.

If any database write fails, the transaction must roll back all three changes. Exact event replay returns the prior projection without applying the fill or fee twice. Conflicting replay, sequence gaps, stale/future events, malformed cursor state, and cursor/projection disagreement fail closed.

## Setup

Apply migrations in order: 002_sentinel_broker_events.sql, then 003_sentinel_broker_accounting.sql. Provision one cursor row for each broker/account before ingestion. The first accounting state is created by the adapter only when that cursor is still at sequence zero. If events already exist but the projection row is missing, the adapter refuses to reconstruct it by guess.

The injected SQL driver must implement a real database transaction with rollback and row locks. Do not use a mock, autocommit wrapper, or a driver that silently runs the callback as separate transactions. The application must provide a trusted authenticated BrokerEvent and an initial zero-sequence AccountingState for first-time account provisioning.

## Operational limits

This adapter is implemented against a small SQL-driver contract and has not been connected to a deployed PostgreSQL database, broker account, secret manager, or production service. Migration execution, database role grants, connection pooling, transaction isolation, failover, backup/restore and operational alerting remain deployment work.

The accounting projection still supports only linear same-currency position arithmetic. It does not infer contract multipliers, FX conversion, inverse/quanto contracts, options, futures variation margin, financing, dividends, corporate actions, settlement or venue-specific netting. Unsupported position adjustments halt pending a verified specialist adapter. A successful commit is not permission to submit orders or resume a halted account.
