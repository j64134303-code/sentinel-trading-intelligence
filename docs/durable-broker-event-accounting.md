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

## Specialist settlement and margin integration

The authenticated broker stream now also accepts two specialist event families:

- `SPECIALIST_SETTLEMENT`: an append-only event with a settlement classification, one or more signed integer minor-unit cashflow legs (each with its own ISO currency), and an optional explicitly evidenced asset delivery delta. This supports Forex's two-currency settlement, spot principal legs, cash-settled CFD adjustments, futures variation, perpetual funding, option expiry cash settlement, physical option delivery obligations, bond coupon/maturity cashflows, borrow, financing, taxes and separately evidenced corporate actions. The source event is the accounting authority; calculation modules do not silently mutate balances.
- `MARGIN_REQUIREMENT_UPDATED`: stores the venue/instrument initial and maintenance margin evidence separately from cash. It never debits cash or records an expense. A margin reservation or release requires its own authenticated cash/encumbrance event and must not be inferred from a requirement update.

Both event families pass through the same account identity, authentication, provenance, sequence, chronology, freshness, fingerprint, transaction and replay controls. Cash legs are posted atomically into the same currency cash projection, and the specialist settlement record is retained with the source event ID. Exact replay cannot post a second cash movement. Conflicting event-ID reuse or malformed settlement evidence halts the account.

Physical option delivery is not invented by the expiry calculator: the accounting event must carry an explicit asset delta supported by authenticated venue delivery evidence. Margin requirement evidence is not equivalent to a margin call, reserved cash or a broker balance movement.

The durable adapter remains a SQL contract, not a live database connection. The migration's event-type constraint must be applied with the updated migration before deployment. Broker fill accounting still uses the existing linear same-currency position reducer; specialist cash settlement is connected, but specialist positions for inverse/quanto, options, futures and bonds still require product-specific position projection and broker reconciliation before being considered complete.

## Specialist position reconciliation and currency precision

`SPECIALIST_POSITION_RECONCILED` stores a broker-authenticated, venue-specific specialist position record in the same account projection. The record preserves product kind, signed quantity, quote currency, average price, observation time and the product's explicit contract terms (for example Forex lot units and both currencies, futures multiplier and expiry, perpetual funding interval, option right/strike/exercise/settlement/expiry, or bond face value/coupon/day-count/maturity). A newer event replaces only the same instrument at the same venue. It does not mutate the generic linear position reducer or create cash movements.

Broker snapshot reconciliation can compare these specialist records, including contract evidence, instead of comparing only generic linear positions. Missing, extra or differing specialist records halt reconciliation. The reconciliation result still never authorises new exposure.

`src/portfolio/currency-precision.ts` converts major-unit cashflows to integer minor units only when the caller supplies the currency's explicit minor-unit digit count and the amount is exactly representable. It rejects silent rounding and missing currency precision. This is not FX conversion; cross-currency conversion still requires the independently authenticated FX evidence and policy in the specialist accounting layer.

## Calculator-to-ledger adapters

`src/execution/specialist-settlement-event.ts` is the explicit bridge between specialist calculation outputs and the ordered broker ledger:

- Forex and spot fill calculations are translated into signed cash legs and, for spot, an explicit asset delivery delta.
- Futures variation, perpetual funding, CFD cash settlement, option expiry, bond coupon/maturity, borrow, financing, taxes and corporate-action cashflows can use the generic specialist settlement builder.
- All major-unit amounts require explicit currency precision and exact conversion to integer minor units. A missing precision or any amount that would need rounding is rejected.
- Verified venue margin requirements use a separate builder and produce a margin-only event, never a cash movement.

These builders require an already authenticated broker/provider context. They do not authenticate a provider, submit orders, create a broker connection, or claim that a calculated cashflow has settled. The durable event store remains the final ordered, idempotent, transaction-backed write boundary.

## Production ingress and PostgreSQL runtime boundary

The production ingress path is now explicitly composed:

1. `authenticateBrokerWebhook` verifies HMAC-SHA256 over the exact raw request body and signed timestamp. The configured credential binds one broker ID and one account ID; payload identity cannot select another account.
2. The verifier rejects disabled credentials, unknown key IDs, weak/missing secrets, stale timestamps, oversized bodies, malformed signatures, invalid JSON and account-identity mismatches. It replaces untrusted authentication flags, provenance and receipt time with verifier-controlled values.
3. `ingestAuthenticatedBrokerWebhook` passes only verified events to the accounting writer. Invalid signatures never reach the database. A transaction failure is returned as persistence unavailable, not as a successful accounting update.
4. `PostgresBrokerAccountingStore` keeps raw event insertion, cursor advancement and accounting projection update in one transaction.
5. `NodePostgresAccountingDatabase` is the concrete transaction wrapper for a node-postgres `Pool`; it uses one checked-out client for BEGIN/COMMIT and rolls back on callback or commit failure.
6. `provisionBrokerAccountingAccount` safely creates a pristine zero-sequence cursor and projection under one transaction. It refuses to reset an existing cursor or repair a partially advanced account by guess.

### Signed webhook contract

The HTTP adapter must preserve the exact raw request bytes (as a byte array or unchanged UTF-8 string) and pass these headers to the verifier. The verifier authenticates the original bytes before strict UTF-8 decoding and JSON parsing:

- `x-sentinel-key-id`: configured credential key identifier.
- `x-sentinel-timestamp`: Unix timestamp in milliseconds (13 decimal digits).
- `x-sentinel-signature`: `sha256=` followed by the 64-character hexadecimal HMAC-SHA256.

The signed message is `timestamp + "." + rawBody`. Credentials support overlapping key IDs for controlled rotation. Secrets must be at least 32 UTF-8 bytes and injected at runtime from a secret manager or protected environment binding. Never commit secrets, log raw signatures or bodies, or accept a broker/account identity supplied by an untrusted client as the routing authority. The configured credential's broker/account identity is authoritative.

The event stream also requires safe integer millisecond event timestamps. Its ordered per-account sequence and event-ID fingerprint checks are the durable replay controls; a timestamp window alone is not treated as replay protection.

### Deployment and activation checklist

This repository now contains the integration code and migration definitions, but it has not been deployed or connected to a live broker or database. Before activating an account:

1. Provision a TLS-verified PostgreSQL instance and a dedicated database. Use a migration owner, a separate one-time provisioning role, and a restricted runtime role. Do not use a superuser as the application connection.
2. Apply migrations in order: `001_sentinel_risk_control.sql`, `002_sentinel_broker_events.sql`, `003_sentinel_broker_accounting.sql`, then `004_sentinel_broker_integrity.sql`. Validate migration results and backup/restore before any live account.
3. Grant the runtime role only the SELECT/INSERT/UPDATE privileges needed for the cursor and projection; grant SELECT/INSERT only on raw events. Migration 004 also installs a trigger rejecting raw-event UPDATE/DELETE. Keep schema ownership and migration credentials separate.
4. Provision each broker/account exactly once with `provisionBrokerAccountingAccount`, using a reviewed zero-sequence initial state. Do not run provisioning against an account with existing broker history.
5. Inject the broker's webhook secret through a secret manager. Bind each credential to one broker/account pair; use overlapping key IDs for rotation and revoke compromised keys immediately.
6. Implement the HTTP framework adapter to pass the exact raw body and three signed headers to `ingestAuthenticatedBrokerWebhook`. Apply request-size limits, HTTPS, network controls, rate limits and alerting. Do not acknowledge success until the database transaction commits.
7. Start in broker sandbox/demo mode. Reconcile opening cash, positions, open orders and sequence/cursor state against an authenticated broker snapshot before allowing any strategy evaluation. Any mismatch remains HALTED.
8. Keep order submission disabled. A successful ingestion or reconciliation is not permission to trade; live execution requires a separate explicit approval, provider authorisation, risk review and operational sign-off.

No broker vendor has been selected or authenticated in this repository, no PostgreSQL host or credentials have been supplied, and no cloud runtime has been deployed. Consequently, this is a tested integration boundary and deployment runbook—not a claim of live production connectivity.

## Durable broker snapshot reconciliation

Broker account snapshots now have a separate HMAC verification boundary in `authenticateBrokerSnapshot`. It verifies the exact raw bytes and signed timestamp, binds broker/account identity to the configured credential, enforces body-size and freshness limits, and replaces untrusted authentication/provenance/receipt-time fields. The HTTP adapter must pass the unchanged request body and the same key-id, timestamp and signature headers used by the broker webhook verifier.

`PostgresBrokerReconciliationStore` locks the event cursor and accounting projection, derives expected positions, orders, cash and specialist contract positions from that durable projection, then compares them with the authenticated broker snapshot. Cash, equity, margin and unknown-order exposure are supplied separately as independently calculated risk/valuation metrics; they are never inferred from broker-provided snapshot values or the incomplete fill projection. A reconciliation result is written to the append-only `sentinel_broker_reconciliation` audit table. If any comparison fails, the account projection is marked HALTED in the same transaction. Duplicate snapshot IDs and sequences are rejected by application checks and database uniqueness constraints.

Apply migration `005_sentinel_broker_reconciliation.sql` after migrations 001–004. The runtime role requires SELECT/INSERT on the reconciliation audit table and no UPDATE/DELETE/TRUNCATE privileges. A RECONCILED result still has `permitsNewExposure: false`; it is an audit comparison only, not an execution authorisation. A HALT is durable and is not automatically cleared by a later matching snapshot.

The snapshot sequence must follow the provider integration contract and be monotonic in the same account event sequence domain used by Sentinel. If a broker supplies an independent snapshot counter, the vendor adapter must map it to a verified account watermark rather than pretending the counters are interchangeable.

The authenticated snapshot and durable reconciliation code are implemented, but no broker provider, live PostgreSQL database, HTTP deployment or independently trusted equity/margin valuation feed is connected yet.

`loadExecutionReadiness` reads the latest durable reconciliation while locking the account cursor and projection. It returns HALT when there is no reconciliation, the latest check is stale, broker events have advanced since the check, the projection is malformed, or the account is already halted. Even a clear result explicitly has `permitsNewExposure: false`; it is not an order-safety approval. The independent valuation input has its own `maxValuationAgeMs` freshness limit, separate from the broker snapshot's `maxSnapshotAgeMs`. Stale or future-dated valuation evidence is itself persisted as HALT.
