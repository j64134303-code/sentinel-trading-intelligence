# Point-in-time forecast outcome evaluation

This module evaluates a forecast only after its full future outcome window is observable. It is separate from forecast generation and has no order authority.

## Forecast record contract

Each record identifies the specialist system, asset class, instrument, exact horizon, model and calibration versions, issue/cutoff timestamps, three mutually exclusive probabilities (UP/DOWN/FLAT), a neutral return band, evidence-vintage IDs, estimated costs and a base-rate probability distribution.

The realized outcome must identify the same forecast, begin no earlier than the forecast cutoff, span at least the full horizon, and be available by its realization timestamp. A forecast whose features were available after cutoff is a look-ahead violation and is rejected.

## Scores

- Three-class Brier score and log loss.
- Brier score against an explicit base-rate distribution.
- Directional accuracy only among forecasts that clear the configured probability threshold.
- Abstention rate.
- Ten-bin reliability tables for each of UP, DOWN and FLAT, plus multiclass expected calibration error (ECE).
- 95% Wilson interval for directional accuracy among non-abstained forecasts; it is null when no directional forecasts exist.
- Separate cohorts for each recorded market regime, so a strong trending-market result cannot conceal weak ranging or volatile-market performance.
- Directional return after realized round-trip costs, without assuming an order was placed.

Summaries are grouped by exact system, asset class, symbol, horizon, model version and calibration version. Samples are never pooled across systems or horizons to hide weak performance. Fewer than the configured minimum samples is INSUFFICIENT_EVIDENCE.

## Limits

This is a deterministic evaluation contract, not a trained forecasting model, live data adapter, durable append-only store, bootstrap confidence-interval engine, or trading authorisation. Evaluation records must be persisted immutably by a separately secured store; production promotion also requires repeated chronological walk-forward folds, regime analysis, calibration/reliability plots, confidence intervals, transaction-cost stress, benchmark comparison and independent review. No accuracy or profitability guarantee is implied.
