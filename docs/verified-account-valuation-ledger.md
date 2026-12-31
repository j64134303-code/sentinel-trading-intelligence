# Verified account valuation ledger

This module adds a deterministic valuation and cash-movement projection. It is deliberately separate from the broker-order accounting reducer until each broker/instrument adapter can provide complete, signed accounting evidence.

## Cash movements

The append-only cash ledger accepts authenticated, referenced movements in minor currency units: trade principal, fees, financing, dividends, settlement, tax, deposits, withdrawals, corporate actions and other explicitly classified movements. Replays are idempotent; conflicting IDs, sequence gaps, invalid amounts and unauthenticated events halt the projection.

The provider adapter must supply the actual signed cash movement. Sentinel does not guess fill principal from quantity × price because that is not correct for every product (for example, spot instruments, CFDs, futures, options and inverse/quanto contracts have different cash and margin treatment).

## Position valuation

A specialist valuation adapter supplies verified position marks including quantity, side, average and mark prices, equity contribution, unrealised P&L and required margin in account-currency minor units. Marks require an explicit source and independent-verification flag. The core ledger does not pretend a generic price formula can value every asset class.

## FX conversion

Cross-currency cash requires a fresh, independently verified FX mark into the account currency. Conversion is performed in minor-unit terms; adapters must normalise currency minor-unit scales consistently before providing the rate. Missing or stale FX evidence makes the report incomplete.

## Completeness gate

The report is COMPLETE only when every required instrument has a fresh verified mark and every cash currency has a usable fresh FX conversion. Otherwise it is INCOMPLETE; a halted ledger returns HALT. Incomplete values are not presented as zero. The report does not authorise trading.

## Integration still required

This is a tested pure projection, not a connected broker or pricing integration. Production integration must:
- Persist cash events, valuation marks, FX marks, event fingerprints and sequence watermarks transactionally.
- Bind authenticated provenance to protected broker/provider credentials and independently verify signatures.
- Implement specialist accounting adapters for each supported product, including contract multipliers, option Greeks/settlement, futures variation margin and rolls, bond accrued interest, corporate actions, financing, taxes and venue-specific netting.
- Reconcile cash movements, positions, fees, realised/unrealised P&L and margin against broker statements and independent snapshots.
- Reject missing valuation components, stale data, unknown positions and unsupported accounting models.
- Keep all order submission disabled until separate security, legal, operational and human-approval gates are completed.

A green unit-test suite does not mean these external integrations exist.
