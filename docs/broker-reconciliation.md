# Broker snapshot reconciliation

This module compares a trusted, authenticated broker account snapshot with Sentinel's independently maintained expected account state.

## Checks
- Broker and account identity, authenticated provenance, unique snapshot ID and strictly increasing sequence.
- Observation/receipt chronology and maximum snapshot age.
- Account currency, cash, equity and used margin.
- Exact instrument-level position quantity, side, average price and currency.
- Exact client/broker order identity, status, requested quantity and filled quantity.
- Unknown order exposure remains a blocker until separately resolved.

Any mismatch returns HALT and lists broker-only/internal-only positions and orders. A reconciled result is not an execution authorisation: `permitsNewExposure` remains false.

## Integration boundary
The function does not authenticate a broker connection itself. A production adapter must verify signatures or mutually authenticated transport, bind the account identity to a protected credential, validate provider-specific sequence semantics, and persist snapshots/event watermarks transactionally across restarts and workers. Expected state must be built from the durable internal order/fill/position ledger, including pending and UNKNOWN orders.

Do not resolve discrepancies by guessing, resending, auto-closing, flattening, or silently overwriting internal state. Quarantine the account, preserve raw evidence, request broker-side detail and require an independently authorised reconciliation action. Corporate actions, contract rolls, FX conversions, fees, financing, dividends, settlement and venue-specific position netting require adapter-specific normalisation before exact comparison.

No live broker is connected. No credentials are stored. No order submission is implemented.
