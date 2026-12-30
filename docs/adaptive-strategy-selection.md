# Adaptive strategy selection

The selector compares candidate strategies only within the requested trading system, current regime and timeframe. It filters out unapproved/disabled strategies, stale validation, weak out-of-sample expectancy, inadequate trade samples, excessive drawdown, deteriorating forward results, poor calibration, weak current signal agreement, excessive correlation and net edge that does not exceed estimated costs.

It ranks only candidates that pass every gate. It returns WAIT if none qualify or if the top candidates are indistinguishable. It never converts a ranking into an order: `orderSubmitted:false`.

A higher score is a transparent ranking heuristic, not a probability of profit. The selector does not train models, fetch market data, estimate true causal edge, or validate the truthfulness of supplied evidence. Evidence provenance and protected policy storage must be enforced by the future production service. Historical performance can decay; revalidation and monitoring remain mandatory.
