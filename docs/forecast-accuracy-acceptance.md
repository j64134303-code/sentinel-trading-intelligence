# Forecast accuracy acceptance

Sentinel's desired 95–98% accuracy is an acceptance target, not a promised result.

`assessForecastAccuracy` evaluates completed, explicitly declared out-of-sample forecasts for one exact symbol, asset class, horizon and model version. It reports three-class UP/DOWN/FLAT accuracy, per-class recall, per-regime accuracy and net returns, forecast coverage, a 95% Wilson lower confidence bound, multiclass Brier score, log loss and realised net return after costs.

All observations, including abstentions, remain in the coverage denominator. The evaluator requires minimum sample counts overall and for each outcome class. A target passes only when every configured metric passes. It never authorises orders.

Important limitations:
- The evaluator computes metrics from supplied evidence; it does not authenticate data, model artifacts, or holdout isolation.
- The point-in-time-safe and costs-included declarations must be backed by independent dataset lineage and reproducible execution records.
- A result applies only to the exact identity evaluated. Results cannot be pooled across symbols, asset classes, horizons, regimes or model versions to claim a universal accuracy.
- High directional accuracy is not sufficient by itself: net profitability, drawdown, tail risk, execution quality and stability also require separate validation.
- No accuracy target can be claimed until a sufficiently large, untouched, point-in-time-safe evaluation has passed.
