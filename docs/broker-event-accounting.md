# Broker event accounting projection

The deterministic projection in `src/execution/broker-accounting.ts` consumes broker events only after the caller has accepted them through the ordered stream-integrity gate and committed the raw event plus stream cursor atomically.

## Projected records

- Broker orders: acknowledgement, cumulative fill quantity, partial/full fill, cancellation and rejection.
- Immutable fill records: one record per accepted fill event.
- Net positions: signed direction, quantity, weighted average entry price and position-level realised P&L while the position remains open.
- Realised P&L records: retained separately so a fully closed position does not erase realised results.
- Currency cash projection: fees debit the relevant currency in minor units; referenced cash adjustments are signed.
- Fee records and applied-event fingerprints: exact replay is harmless; conflicting replay halts.

## Deliberate limits

This is a pure projection, not a production ledger or broker integration. It does not authenticate a broker, persist state, coordinate multiple workers, or guarantee atomicity. Production must use a transaction that locks the per-account cursor, verifies the sequence and event fingerprint, appends the raw event, advances the cursor, and updates accounting projections in one commit.

The initial position arithmetic supports only linear same-currency instruments where quantity multiplied by price is meaningful. It does not apply contract multipliers, tick values, FX conversion, inverse/quanto crypto contracts, options Greeks/payoffs, futures variation margin, bond accrued interest, dividends, financing, corporate actions, settlement, or venue-specific netting. Position adjustments are therefore halted pending a verified specialist adapter. A fill that closes and reverses a position in one event is halted; it must be represented by explicit close/open accounting under a product-specific adapter.

Cash amounts are minor currency units; fill prices and realised P&L are price units. They must never be added together without a verified currency and valuation conversion layer. Cash adjustments require an external adjustment reference and should only be accepted after independent broker reconciliation. Negative cash is preserved as evidence of a liability; it is not silently clipped to zero.

## Safety boundary

Unknown orders, unknown broker outcomes, sequence gaps, conflicting event IDs, overfills, invalid transitions, currency mismatches and unsupported adjustments must halt the projection and trigger reconciliation. A successful projection does not authorise a new order, resume a halted system, or establish profitability. No live broker adapter or order submission is connected.
