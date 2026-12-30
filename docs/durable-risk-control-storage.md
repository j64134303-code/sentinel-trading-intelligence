# Durable shared risk-control storage

The PostgreSQL adapter in `src/platform/postgres-risk-control-store.ts` implements the existing `RiskControlStore` contract using a row lock, version compare-and-swap, a single transaction for event append plus state update, and a SHA-256 linked audit chain. Any missing/corrupt state or broken audit chain throws so callers must fail closed.

## Install

Apply `migrations/001_sentinel_risk_control.sql` to a PostgreSQL database. Provide a trusted database-driver implementation of `RiskControlSqlDatabase`; its `transaction` method must guarantee rollback on exceptions and use a primary/read-your-writes connection. Do not use a read replica for risk state.

Construct `PostgresRiskControlStore` with that database adapter and pass it to the existing `enforceSystemRiskAssessment` / `recordRiskControl` functions. All workers must share the same database and state row. The adapter locks the singleton state row before checking the expected version, then appends the event and updates the state atomically.

## Security and operational requirements

- Run migrations with a separate owner role. The runtime role must not own the tables; deny UPDATE/DELETE/TRUNCATE on the audit table.
- Authenticate operators at the service boundary. Never trust a client-supplied actor string or approval ID; derive identity from verified server-side authentication and store approval evidence in a separate governed workflow.
- Restrict network access, use TLS, rotate credentials, keep secrets in deployment secret storage, and audit database access.
- Export the audit chain to separately controlled immutable storage; a database administrator can otherwise rewrite both data and hashes.
- Monitor database unavailability, transaction conflicts, audit verification failures, replication lag and storage capacity. Any uncertainty blocks new exposure.
- Test crash/restart, concurrent writers, transaction rollback, failover, backup restore and disaster recovery before production.
- The in-memory adapter remains test-only. This SQL adapter is an integration component, not a connected database. No database credentials, provider, deployment, broker, or live trading are configured by this change.
