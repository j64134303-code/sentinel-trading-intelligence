# System-bound trade authorization

Every trade must be traceable to one exact system and strategy version. The system identity is carried independently through the originating signal, strategy, account ownership, account mode, risk profile, market, instrument and timeframe.

The `validateSystemTradeBinding` gate fails closed on any mismatch, disabled/quarantined strategy, unsupported market/instrument/timeframe, stale strategy version, or unqualified strategy stage. A trade cannot borrow another system's signal, account, risk profile or approval.

## Phase 1 account modes

- `DEMO`: eligible systems may proceed to the separate demo-only authorization and execution gates.
- `LIVE_READ_ONLY`: market/account monitoring and recommendations only; this binding gate denies execution.
- `LIVE_EXECUTION`: denied. Real-money execution is not part of Phase 1, even if a policy is misconfigured to enable it.

This gate does not place orders and does not establish predictive accuracy. It supplements, rather than replaces, the existing strategy promotion, risk guardian, account reconciliation, order safety and explicit-approval controls.

A 95% accuracy target must be measured on genuinely unseen, forward/live-paper observations with costs, slippage, spread and regime coverage. It must never be inferred from a heuristic score or in-sample backtest.
