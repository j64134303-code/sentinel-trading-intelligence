# Emergency exit and account circuit breaker

Sentinel's emergency-exit assessment is a fail-closed account-protection decision layer. It is separate from strategy signals and can veto all new entries.

## Triggers

- Explicit operator emergency activation.
- Daily realised/unrealised loss limit breach.
- Account drawdown limit breach.
- Free-margin reserve breach.
- Broker account-state count mismatch or stale snapshot.
- Broker connectivity failure.
- Invalid/stale market evidence.
- Unmanaged positions or pending orders whose strategy ownership is unknown.

## Protective intents

A tripped assessment emits intents to halt new entries, cancel eligible pending entry orders, request position reduction/closure, require operator review, and require fresh reconciliation before reset.

## Critical execution boundary

The current implementation is a pure, tested decision module. It does **not** call OANDA or any other broker, cancel orders, close positions, persist a kill-switch state, or guarantee an exit price. The current OANDA adapter is intentionally read-only. Therefore this feature is not yet an operational live emergency exit and must not be described as one.

Before operational use, Sentinel needs durable, strongly consistent kill-switch state; authenticated operator controls; broker write permissions and a separately reviewed order-management adapter; idempotent cancel/close requests; instrument-specific close semantics; partial-fill and rejected-order handling; retry/backoff and connection-loss recovery; post-action broker reconciliation; alerting; and end-to-end practice-account tests. A failed or unconfirmed close must remain visibly unresolved and keep the account halted. Live trading stays disabled until those controls pass.
