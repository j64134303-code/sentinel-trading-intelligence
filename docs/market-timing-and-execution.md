# Market timing, opportunity selection and execution intelligence

Sentinel separates *market observation*, *opportunity qualification*, *execution planning* and *order authorisation*. A signal is not an order.

The adaptive regime classifier in `src/market/adaptive-regime.ts` requires an explicit policy for each trading system and timeframe. It validates chronological OHLCV history and combines ATR-normalised EMA separation, path efficiency and relative volatility percentile. It reports trend direction separately and keeps uncertain states transitional/unknown. Thresholds must be calibrated on training data and frozen before held-out tests.\n\n## When to trade

The opportunity window checks fresh independent sources, source divergence, session state, regime suitability, volatility range, event risk, liquidity, spread, expected move after round-trip fees/funding/slippage, model agreement, reward/risk, strategy lifecycle and out-of-sample/forward evidence. It returns BLOCK for malformed or stale evidence, WAIT for a weak or unsuitable opportunity, and ELIGIBLE_FOR_REVIEW only when the complete evidence passes. This is not a prediction guarantee or an execution approval.

System-specific evidence is mandatory:
- Forex: session and macro windows are provided by the FX calendar/session adapter.
- Binary options: payout, expiry and settlement source must be verified; expected value must account for payout asymmetry and loss probability in a dedicated calibrated model before any future release.
- Betting: event, operator, market status and odds must be verified; no implied guaranteed returns.
- Crypto: venue health, funding cost and liquidation buffer.
- Shares, ETFs and indices: venue session, earnings blackout and current corporate actions/constituent evidence.
- Metals, energy and agriculture: inventory, delivery and expiry evidence.
- Other derivatives require their own contract, settlement and margin evidence through specialist risk controls.

## Execution planning

The planner refuses stale or internally inconsistent quotes, wide spreads, excessive slippage, inadequate visible depth, excessive depth participation, invalid lot increments and venues without bounded-price order support. Buy limits round down and sell limits round up so tick rounding does not make the limit more aggressive than the requested cap. Resting GTC proposals include a mandatory maximum resting time/cancel deadline. It can propose passive limit, aggressive limit or marketable IOC limit styles based on urgency. It never proposes an unbounded market order as a fallback. The result has `allowedToSubmit: false`; the existing order safety gate and future durable gateway remain mandatory.

Execution costs and depth estimates are only as reliable as the venue data and calibrated models supplied. Real adapters must model queue position, hidden liquidity, partial fills, latency, market impact, fees, funding, borrow, taxes, auction rules, price bands, tick/lot sizes and venue-specific time-in-force semantics. No simulated fill should be treated as a live fill.

## Competitive lessons

- NautilusTrader: strong event-driven architecture, distinct risk/execution engines, multi-asset venue adapters and research-to-live parity. Lesson: use a unified event model but keep risk checks on the submission path. Its own documentation notes that live venue, transport, timing, persistence and reconciliation differ from backtests.
- QuantConnect LEAN: modular research/backtesting/live engine, broad brokerage/data integrations and corporate-action-aware universe/portfolio tooling. Lesson: make providers and models pluggable and account for survivorship/corporate actions.
- Freqtrade: accessible crypto strategy workflow, backtesting plus real-time dry-run, and lookahead/recursive analysis tools. Lesson: test for leakage and compare backtest behaviour with forward simulation; assumed fills can be misleading.
- Hummingbot: exchange-native market data and modular strategy/executor/controller separation. Lesson: keep venue-specific execution logic separate from strategy selection.

Sentinel's intended differentiator is a cross-asset intelligence and risk layer that adapts to each instrument rather than forcing one strategy or one cost model onto all markets. This is a design objective, not a proven performance advantage. Do not claim superiority until independent, reproducible, net-of-cost benchmarks support it.

## Validation still required

The new modules are pure decision/planning components, not live feeds, trained models, brokers or a live order router. Validate every asset class with realistic historical data, out-of-sample and walk-forward periods, realistic fees/market impact, stress tests, paper trading and reconciliation. Compare expectancy, profit factor, drawdown, turnover, tail loss and calibration—not win rate alone. Keep live submission disabled until a separately reviewed production gateway, durable kill-switch state, secrets management, venue adapters, monitoring and recovery are implemented and approved.
