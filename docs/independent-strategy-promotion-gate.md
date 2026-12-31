# Independent strategy promotion gate

The promotion gate is a fail-closed research control. It assesses whether a specific strategy version, market and timeframe has enough independent evidence to enter a monitored demo stage. It does not approve live trading or grant order authority.

## Required evidence

- A distinct, fingerprinted chronological holdout dataset whose start is strictly after the end of training data.
- An explicit independence declaration and at least two identified data-source groups, with observation counts used to measure concentration.
- Passing walk-forward validation with predeclared minimum fold count, trade count, profitable-fold consistency and median drawdown limits.
- Separate regime assessments. Every supplied regime must meet its own minimum sample count, pass status and positive net expectancy; a strong regime cannot conceal a failed one.
- Cost stress at or above the configured multiplier, explicitly covering commission, spread, slippage, funding and borrow. Stressed net return must remain positive.

## Walk-forward window discipline

Held-out test folds must not overlap: stepBars must be at least testBars. Training remains expanding and chronological. The backtest receives the immediately preceding bar as signal context, but entries are placed after that signal bar. Test folds are never used to train the strategy for the same fold.

## Status meanings

- ELIGIBLE_FOR_DEMO: the evidence clears this research gate; only a monitored demo evaluation may follow.
- INCONCLUSIVE: required evidence is absent, too small, not chronologically verified, or the walk-forward assessment has not passed.
- BLOCKED: a defined policy threshold fails, such as negative stressed return, excessive source concentration, or a failing regime.

## Boundaries

The strategy registry now requires an ELIGIBLE_FOR_DEMO gate status before a WALK_FORWARD strategy can enter DEMO. The gate result must be verified and bound to the exact strategy ID/version, market and timeframe by a trusted workflow; a caller-supplied status string alone is not a secure approval record. The evidence object is an application contract, not proof that a dataset fingerprint, source independence or cost model is truthful. Those facts must be verified by trusted ingestion and immutable audit infrastructure. The current gate does not fetch market data, train models, persist approvals or connect to a broker. It cannot guarantee future performance.
