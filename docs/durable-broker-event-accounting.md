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
