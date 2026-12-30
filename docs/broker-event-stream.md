# Ordered broker event stream

The broker event stream integrity gate accepts only authenticated events for the registered broker/account identity, with a strictly contiguous sequence, unique event identity, valid chronology and bounded receive age. It recognises order acknowledgements, partial/full fills, cancellations, rejections, fees and referenced cash/position adjustments.

An identical replay is idempotent. Reuse of an event ID with changed content, a sequence gap, a sequence replay, stale/future data, invalid fill/fee data or backwards chronology halts acceptance. A gap must be repaired from broker-authoritative history or a fresh reconciled snapshot; Sentinel must not guess the missing event or continue as if the stream were complete.

## Important boundaries
This is a deterministic stream-integrity gate, not a complete broker accounting reducer. It does not independently update positions, balances, realised P&L, fees, margin or order state. Accepted events must be persisted with their raw authenticated payload and cursor update in one atomic transaction before being treated as durable. The in-memory state object is not safe across restarts, multiple workers or failover. Production needs provider-specific sequence semantics, bounded durable deduplication, transactional event storage, heartbeat/dead-man monitoring, event replay/recovery, and a separate accounting reducer reconciled against broker snapshots.

No broker is connected and no orders are submitted.
