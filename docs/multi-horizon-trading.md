# Multi-horizon trading intelligence

Sentinel separates chart/analysis timeframe from intended holding period or contract expiry. Its duration assessment recognises exact one-minute (60s), four-minute (240s), five-minute (300s), ten-minute (600s), other intraday, hourly, daily, weekly, monthly and yearly holding horizons. Custom durations are accepted within the bounded one-year maximum. A one-minute candle is not automatically a one-minute trade.

The multi-timeframe market study accepts minute bars (M1, M2, M3, M4, M5, M10, M15, M30), hourly bars (H1, H2, H4, H8), daily (D1), weekly (W1), monthly (MN1) and yearly (Y1) series. Monthly and yearly bars must be calendar-aligned by the eventual data adapter; their approximate durations are used only for default freshness checks, never as substitutes for exchange calendars.

A strategy must be validated for the exact holding period and the exact analysis timeframe/regime. Higher-timeframe context can inform a short-term setup, but cannot replace the execution-resolution data needed for that setup. The horizon gate checks signal age, feed and execution latency, independent source count, venue support, expected movement after round-trip costs and slippage, and (for binary contracts) exact expiry matching. Initial short-horizon thresholds are conservative policy bounds, not evidence every provider or instrument can meet them; production thresholds must be calibrated per venue, instrument and system.

Longer horizons need their own controls: overnight/weekend gaps, financing and rollover, corporate actions, dividends, macroeconomic regime changes, contract expiry/roll, liquidity cycles, and data survivorship. Yearly analysis also needs point-in-time fundamentals and historical constituent/issuer data where relevant. These are not interchangeable with intraday controls.

Binary options have fixed expiry and payout/settlement mechanics; spot/CFD/crypto positions need stop, spread, fill, financing and exit controls. All assessments are for review only and never authorise or submit an order.

## Cross-horizon context engine

`src/market/timeframe-context.ts` compares a chosen execution timeframe with independently assessed lower and higher timeframes. It reports higher-timeframe consensus, lower-timeframe flow, countertrend execution and material disagreement among higher timeframes. A conflicted higher-timeframe picture or insufficient higher-timeframe history is not silently converted into a directional signal.

`assessContextualMarketOpportunity()` connects this context check to the existing market-opportunity and exact-holding-period gates. All gates must agree before an opportunity is marked eligible for human review. Countertrend setups wait by default; enabling countertrend review requires an explicit policy and does not bypass risk, strategy-validation or execution controls. The result never authorises an order.

This is a context filter, not a prediction guarantee. Consensus is a transparent vote over validated timeframe views, not an independent probability of success. Production calibration must account for correlated timeframes, market-specific session calendars, asynchronous bar closes, calendar month/year boundaries, missing data and regime transitions. The engine deliberately does not treat multiple correlated chart intervals as independent data sources.
