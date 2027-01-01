# ECB official statistical data adapter

`EcbStatisticalDataProvider` reads bounded CSV observations from the ECB's official SDMX Data API. It is read-only, has request timeouts, validates the requested dataflow/key, row shape, period, numeric value, duplicates and result count, and labels source provenance.

## Critical time and revision limitation

The adapter records the observation period separately from retrieval time. It does **not** pretend the observation period is the public release timestamp. ECB historical values may be revised; the current adapter labels all values `LATEST_REVISED` and `pointInTimeSafe: false`. They must not enter historical forecasting/backtests as if traders knew those exact values at the time. A separate release/vintage-aware intake is required before event-driven live decisions.

## Scope

This is one official macro-statistics source, not a live market-price feed, economic-calendar surprise feed, central-bank expectations feed, or complete market-driver network. It cannot generate signals or authorise orders. Every series key must be explicitly mapped and licensed for its intended use before activation.
