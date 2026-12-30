# Competitive benchmark and weakness register

Research snapshot: 2026-12-30. This is a documented capability comparison, not an independently measured ranking of profitability, prediction accuracy or user outcomes. Product capabilities change; verify current venue, jurisdiction and account support before any integration. Sentinel borrows engineering lessons, not proprietary code.

## Comparison principles

Compare like with like: market coverage, data quality, decision horizon, strategy lifecycle, execution realism, risk controls, operations, security and independently measured net performance. A feature list or advertised win rate is not a performance benchmark. No competitor is assumed to be universally best.

## Systems and lessons by ecosystem

| Ecosystem / reference system | Demonstrated design strengths | Weaknesses or limits Sentinel must defend against | Sentinel response |
|---|---|---|---|
| Forex expert-advisor ecosystem: MetaTrader 5 / MQL5 | Mature EA authoring, multi-currency strategy tester, visual testing and parameter optimisation. | Optimisation can select lucky parameters; broker-specific spreads, swaps, execution mode, stop rules and symbol specifications can make a backtest unlike live trading. EA availability is not proof of quality. | Broker-specific capability and cost models; point-in-time quote and swap data; walk-forward and sealed holdout; parameter sensitivity; execution reconciliation; independent account-wide risk veto. |
| Cross-asset quant engine: QuantConnect LEAN | Pluggable data, fee, slippage, fill, margin and brokerage models; event-driven research/backtest/live architecture; corporate actions and multi-asset portfolio concepts. | A configurable simulator can still use wrong assumptions; asynchronous broker fills and live costs differ from simulated fills; broad asset support does not guarantee every broker/product is available. | Model provenance and conservative calibration; live fill truth only from broker events; corporate-action and survivorship checks; explicit instrument/venue capability registry. |
| Crypto strategy and connector framework: Hummingbot | Modular connectors, exchange-specific integrations, reusable controllers/executors, multi-bot operations and CLOB/AMM connector families. | Standard interfaces do not remove exchange-specific rules, outages, rate limits, liquidity fragmentation, custody or smart-contract risk; market-making tactics do not transfer automatically to other assets. | Venue-specific capability and risk profiles; per-venue depth and funding; isolated credentials; shared portfolio risk; no cross-market strategy transfer without new validation. |
| Crypto venue API model: Kraken Exchange APIs | Streaming market data and order events, L2/L3 book support, checksums, trade identifiers, reconnect guidance, rate limits and separate spot/derivatives systems. | A connected stream can still become stale or desynchronised; reconnects and out-of-order events can corrupt a local book; rate limits and distinct venue engines affect execution. | Sequence-aware book reconstruction, checksum validation, stale-feed circuit breakers, reconnect snapshot/replay, rate-limit budgets, venue-specific state reconciliation. |
| Equity and crypto API model: Alpaca Trading API | Paper environment, order IDs and streamed order updates; accessible API-first trading workflows. | Paper fills are not live fills and may omit market impact, queue position, latency slippage, price improvement, regulatory fees and dividends. Product/data entitlements vary. | Paper mode is a test stage, not proof; stress execution assumptions, include corporate actions and full costs, reconcile live broker events before any future release. |
| Options risk and clearing education: OCC/OIC | Clear treatment of exercise style, Greeks, assignment, expiry and product-specific risk disclosure. | Direction-only forecasts omit volatility, time decay, early exercise, assignment, liquidity and gap risks; a correct underlying forecast may still lose on the option. | Dedicated option surface/skew/Greeks/expiry/assignment engine; scenario repricing; early exercise and pin risk; defined maximum loss and contract/settlement checks. |
| Binary options | Yes/no payoff structures are mechanically simple to describe and expiry-specific. | Payout asymmetry creates a high break-even probability; settlement-source disputes, platform conflicts, manipulation and jurisdictional restrictions can dominate the model. US CFTC/SEC investor alert documents fraud concerns. | Separate binary product gate; verify legal jurisdiction, authorised provider, independent settlement feed, payout and exact expiry; calculate break-even and net expected value; default blocked where lawful/provider status cannot be verified. |
| Sports betting / exchange automation | Exchange odds, event states, liquidity and in-play data can be monitored programmatically. | Odds move quickly; stale prices, event suspensions, data latency, integrity incidents, void/settlement rules and operator terms can invalidate apparent edges. Bot use may be restricted by operator terms. | Separate betting engine, event/market identity verification, suspension and integrity feed, timestamp/latency budget, commission and void rules, operator policy checks; never mix betting risk with financial-investment claims. |
| Traditional systematic research and portfolio methods | Factor models, diversified universes, risk decomposition, scenario analysis, benchmark-relative evaluation and independent research review. | Factors crowd and decay; correlations change in crises; survivorship, lookahead, multiple testing and data snooping inflate historical results. | Timestamped point-in-time data, sealed holdout, multiple-testing correction, regime-conditioned stability, tail stress and portfolio-wide exposure limits. |

## Asset-class-specific failure checklist

- **Forex:** OTC fragmentation means there is no single universal order book. Broker quotes are not global market depth. Model sessions, rollover, financing, currency-factor concentration, macro surprises, weekend gaps and broker execution separately.
- **Bitcoin and crypto:** Separate spot, perpetual and dated futures; monitor funding, basis, liquidations, exchange concentration, custody, withdrawals, token unlocks, chain/network incidents, smart-contract risk and fragmented venue liquidity. Bitcoin-specific issuance/halving and miner/network signals supplement—not replace—market data.
- **Precious metals:** Combine real yields, USD, central-bank demand, physical/ETF flows where reliable, futures basis, session liquidity and geopolitical supply risks. Avoid treating gold as simply another FX pair.
- **Energy:** Inventory releases, production outages, weather, shipping, storage, curve shape, contract expiry and delivery/notice rules. Front-month price alone is insufficient.
- **Agriculture:** Weather and crop stages, planting/harvest calendars, stocks-to-use, export policy, seasonality across multiple years and delivery grades/locations. Seasonal patterns can break.
- **Stocks:** Point-in-time fundamentals, filings, earnings, guidance, corporate actions, delistings, borrow availability, sector and index effects, trading halts and liquidity. Avoid survivorship and stale financial statements.
- **ETFs:** NAV premium/discount, tracking error, underlying basket liquidity, holdings freshness, flows, creation/redemption mechanism, distributions and trading hours mismatch.
- **Indices:** Breadth, constituent concentration, index rebalances, futures/cash basis, auctions, halts and constituent-level event risk. Index price alone can hide narrow leadership.
- **Bonds:** Yield curve, duration, convexity, credit spread, issuer/default risk, liquidity, inflation and settlement conventions. Rate duration and credit spread risk must not be conflated.
- **Futures:** Contract multipliers, expiry, first notice, delivery, roll yield, curve shape, open interest, variation margin and limit moves. Continuous back-adjusted series are not tradable contracts.
- **Options:** Full volatility surface, skew, term structure, Greeks, exercise/assignment style, expiry, pin/gamma risk, bid/ask depth, early exercise and underlying event risk. Delta-only analysis is inadequate.
- **Binary options:** Exact contract terms, payout, expiry timestamp, reference source, settlement method, counterparty and legal status. Do not equate binary options with exchange-listed vanilla options.
- **Sports betting:** Event integrity, participant/lineup state, odds source, market suspension, commission, void rules, settlement and operator permission. This is a separate wagering system, not a securities strategy.

## Weakness register: controls and proof required

| Weakness / failure path | Required Sentinel defence | Verification evidence required before promotion |
|---|---|---|
| Backtest sees future data or revised data | Availability timestamps, point-in-time datasets, chronological event replay | Automated leakage tests and manual audit samples |
| Overfitting across many strategies and parameter trials | Trial registry, sealed holdout, walk-forward, sensitivity, multiple-testing adjustment | Full experiment ledger and untouched holdout report |
| Unrealistic fills and omitted costs | Venue-specific fill/fee/slippage/latency/market-impact/financing models | Cost stress tests and broker-vs-simulation reconciliation |
| Stale, duplicated or desynchronised market data | Independent source identity, sequence IDs, checksums, freshness and circuit breakers | Fault injection, reconnect and source-divergence tests |
| Strategy works only in one regime | Regime-conditioned performance, drift monitoring and adaptive quarantine | Multi-regime walk-forward and live/paper monitoring |
| Per-strategy safety but portfolio-level failure | Central portfolio risk, currency/factor/venue/sector concentration, tail scenarios | Concurrent multi-strategy exposure and stress tests |
| Broker/API ambiguity or duplicate order | Idempotency, explicit order state machine, unknown-state exposure reservation and reconciliation | Duplicate, timeout, partial-fill, restart and out-of-order event tests |
| Credential theft or excess permissions | Separate least-privilege keys, no withdrawal permission for trading key, rotation, secret manager, IP restrictions where supported | Security review, key-leak drill and access audit |
| Venue outage, rate limit or kill-switch failure | Circuit breakers, global halt, durable cross-worker control state, alerts and recovery runbooks | Chaos tests, failover and recovery drills |
| Misleading performance marketing | Report expectancy, net costs, drawdown, tail loss, sample size, calibration and confidence intervals | Reproducible independent benchmark; no unsupported win-rate claims |
| Product or jurisdiction is unsupported | Per-product/provider/jurisdiction eligibility gate and customer suitability controls | Legal/compliance sign-off and verified provider capability |
| Human operator misunderstands WAIT/BLOCK | Explainable reasons, clear status, no hidden auto-resume, explicit approval for high-risk changes | Usability tests and audit of operator actions |

## Sentinel architecture decisions

1. Maintain one shared event/data contract and central portfolio risk authority, but distinct market adapters, models, costs, calendars, strategy libraries and risk policies for each system.
2. Treat provider/venue capability as data: supported products, sessions, order types, precision, rate limits, fees, financing, margin, settlement and jurisdictions must be verified per account.
3. Separate signal quality, opportunity qualification, order planning, order authorisation, broker acknowledgement and actual fill. No layer may infer the next state.
4. Require independent evidence provenance. Different labels from one vendor are not independent sources.
5. Add a strategy quarantine mechanism when forward performance, data integrity or execution quality degrades. Never automatically reverse a losing trade or silently loosen risk.
6. Evaluate every timeframe independently. A 1-minute strategy needs latency, feed and fill evidence at that horizon; a yearly strategy needs corporate actions, macro regime, financing and contract-roll treatment.
7. Compare against appropriate baselines: buy-and-hold/benchmark for long-only equities, cash/zero exposure for risk-adjusted comparisons, passive execution benchmarks for execution quality, and simple transparent baselines for each specialist strategy. Compare only matched instruments, periods, costs and risk budgets.
8. Keep all live order submission disabled until production data adapters, durable risk state, authenticated operator controls, broker reconciliation, security, legal eligibility and independent release review are complete.

## Sources

- MetaTrader 5 automated trading: https://www.metatrader5.com/en/automated-trading
- MetaTrader 5 strategy testing: https://www.metatrader5.com/en/terminal/help/algotrading/testing
- QuantConnect LEAN engine: https://www.lean.io/
- QuantConnect live orders and asynchronous fills: https://www.quantconnect.com/docs/v2/writing-algorithms/live-trading/trading-and-orders
- QuantConnect equity corporate actions: https://www.quantconnect.com/docs/v2/writing-algorithms/securities/asset-classes/us-equity/corporate-actions
- Hummingbot documentation: https://hummingbot.org/docs/
- Kraken WebSocket book/checksum: https://docs.kraken.com/exchange/guides/websockets/book-checksum-v2
- Kraken API rate limits: https://docs.kraken.com/exchange/guides/general/ratelimits
- Alpaca paper trading limitations: https://docs.alpaca.markets/us/v1.4.2/docs/paper-trading
- OCC options risk disclosure: https://www.theocc.com/getcontentasset/a151a9ae-d784-4a15-bdeb-23a029f50b70/dfc3d011-8f63-43f6-9ed8-4b444333a1d0/riskstoc.pdf
- CFTC/SEC binary options investor alert: https://www.cftc.gov/LearnAndProtect/AdvisoriesAndArticles/fraudadv_binaryoptions.html
- UK Gambling Commission in-play betting integrity and bot guidance: https://www.gamblingcommission.gov.uk/licensees-and-businesses/guide/in-play-or-in-running-betting
