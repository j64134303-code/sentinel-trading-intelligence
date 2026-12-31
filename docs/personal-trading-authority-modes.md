# Personal trading authority: automatic and approval modes

## Product requirement

Sentinel is intended to trade for its owner, not require the owner to manually interpret charts or place every order. The owner can choose between two modes. Both use the same market intelligence, strategy evaluation, independent risk guardian, account reconciliation and hard limits.

### Automatic mode

Sentinel may advance a proposal to an execution adapter only when trading authority is explicitly enabled; the emergency kill switch is off; the independent risk guardian approves; market data is fresh; account balances and positions are reconciled; the instrument is on the owner's allowlist; per-trade risk, estimated notional and daily drawdown remain within owner-set limits; and the proposal has valid protective stop/target geometry and has not expired.

Automatic mode is not unlimited discretion. It cannot change the owner's hard limits, enable itself, bypass a kill switch, trade an unapproved instrument or treat stale/unreconciled state as safe.

### Approval-required mode

Sentinel presents the exact proposed instrument, side, quantity, entry, stop, target, estimated maximum loss, notional, evidence references and expiry. It waits for explicit owner approval. Approval is bound to the exact proposal ID, revision and canonical fingerprint. Any material change invalidates the approval. Approval expires and cannot override any risk, freshness, account or kill-switch check.

### Shared controls

- Switching modes is an authenticated owner action and is audited.
- Both modes share one risk guardian and account-level limits.
- Closing/reducing existing exposure is a separate controlled workflow; this module gates new trade proposals only.
- No strategy can raise its own risk limits.
- No trade is promised profitable. Performance must be established through chronological out-of-sample tests, realistic costs, demo execution and independently reconciled records.
- The owner must be able to pause trading and revoke automatic authority.
- Credentials must be stored in a secure secret manager, never in chat, source code or client-side settings.

## Implementation status

The TypeScript module implements a deterministic proposal-authorization boundary for both modes and has unit tests. It does not connect to a broker, send orders, persist owner preferences, authenticate a user-interface approval, or certify a live account. Its maySubmitOrder flag is intentionally always false: a separate live execution release gate and venue adapter do not yet exist. Do not describe either mode as live until those components and end-to-end demo tests pass.
