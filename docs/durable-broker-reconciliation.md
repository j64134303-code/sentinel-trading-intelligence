# Durable accounting to broker snapshot reconciliation

`reconcileDurableBrokerProjection` connects the durable broker accounting projection to the existing exact broker snapshot comparison.

## Sources of expected state

- Positions and orders are derived from the persisted accounting projection, not manually reconstructed.
- Sentinel's internal `ACKNOWLEDGED` order state is normalised to the broker snapshot's `OPEN` state.
- Cash, equity and used margin must come from a separately verified valuation ledger with a trusted provenance reference.
- Snapshot sequence and replay IDs are tracked separately from the broker event stream sequence. Providers may use different sequence domains; do not assume they are interchangeable.
- Unknown broker order exposure remains an explicit blocker.

## Critical accounting boundary

The current event accounting reducer does not yet book fill principal into cash or derive full equity and margin. Therefore this bridge deliberately refuses to infer account valuation from the partial cash/fee projection. A valuation source must independently account for trade principal, fees, financing, settlement, currency conversion, margin and all other applicable movements before it can be marked independently verified.

The function is a deterministic comparison layer. It does not itself persist snapshot IDs or update the last-snapshot sequence. The caller must store accepted snapshot watermarks transactionally and provide them on the next call. Snapshot authentication must already have been performed by a trusted broker adapter.

## Failure behaviour

Any position/order mismatch, unknown exposure, missing or unverified valuation, stale/replayed snapshot, identity mismatch or malformed state returns HALT. A clean comparison still sets `permitsNewExposure: false`; reconciliation is not permission to trade, resume an account, overwrite ledger state, or auto-close positions.

No live broker or valuation provider is connected. This bridge is covered by automated tests only.
