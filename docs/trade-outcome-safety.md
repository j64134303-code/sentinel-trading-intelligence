# Trade outcome safety response

The outcome monitor compares a recorded directional prediction with the realized market return and closed net P&L. It emits a structured operator alert and a fail-closed safety disposition.

## Response levels
- REVIEW: a wrong prediction or net loss creates an incident record, model/signal review and blocks new orders pending review.
- STRATEGY_QUARANTINED: repeated directional errors or loss beyond the configured multiple of planned risk blocks that strategy and requires human review.
- SYSTEM_HALTED: suspect/invalid market data, unknown/disconnected broker state, hard account drawdown breach or malformed/stale outcome activates the global kill-switch response and requires broker reconciliation.

## Safety guarantees and limits
- No automatic revenge trade, position reversal, or claim that an order was cancelled.
- Unfilled-order cancellation is an instruction to the downstream broker-control workflow and must occur only after broker confirmation; this pure assessment function sends no broker command.
- The module does not independently flatten open positions. Human-approved, broker-aware emergency position management must be separately implemented and tested.
- The output never authorizes new orders. A strategy quarantine and global kill switch must be enforced by the actual order gateway and persistent control store before production.
- The prediction horizon, benchmark/market-return source, fees, slippage, financing and corporate actions must be validated by upstream systems.
