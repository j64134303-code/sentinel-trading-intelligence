# Event reaction learning and out-of-sample validation

## Purpose
Estimate how one exact instrument and asset class historically responded to one event category, for one holding horizon and one post-release reaction window. This is a research diagnostic, not a trade strategy.

## Evidence contract
Every sample includes event identity/category/importance, exact symbol and asset class, holding horizon, reaction-window duration, release/availability/window-end timestamps, standardised surprise, forward return in basis points, round-trip costs, source groups and immutable vintage ID. The engine rejects identity mixing, stale evidence, future/unavailable outcomes, overlapping reaction windows, duplicate events, weak source provenance and malformed values.

## Chronological holdout
Samples are sorted by release time. The earliest block is used to fit a simple linear model with intercept: forward return = intercept + slope × surprise z-score. The latest configured block is held out untouched. Only the training block estimates model parameters; the holdout reports directional agreement, a Wilson 95% interval, mean absolute error, zero-reaction baseline error, error ratio and net reaction after supplied costs. Insufficient history is INCONCLUSIVE. A model is VALIDATED only when holdout error improves on the baseline by the configured margin and directional agreement clears its threshold. Otherwise it is REJECTED.

## Strict separation
The assessment is keyed by exact symbol, asset class, event category, holding duration, reaction window and model version. Do not pool EURUSD with GBPUSD, equities with FX, CPI with central-bank decisions, or five-minute with monthly horizons. Re-estimate only from point-in-time vintages and preserve every historical model version and holdout boundary.

## Important limitations
A single chronological holdout is an initial validation gate, not full nested walk-forward research. Production must add repeated rolling-origin evaluation, regime-stratified stability, confidence intervals for error/edge, multiple-testing correction, event clustering and simultaneous-release controls, placebo windows, matched non-event baselines, causal-confounding analysis, missing-event survivorship checks, point-in-time consensus histories and independent research review. The linear relationship can miss nonlinear/asymmetric responses. Source-group names do not prove independent provenance. Cost inputs must reflect venue-specific spread, slippage, fees, funding, borrow and latency.

A validated response relationship is not causal proof, a probability of profit, a strategy approval or a trade instruction. The module never authorises orders.
