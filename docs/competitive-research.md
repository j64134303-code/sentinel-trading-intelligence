# Competitive Research Notes — Sentinel

Research snapshot: 2026-12-30

This is an engineering comparison, not an endorsement of any vendor or a claim that their strategies are profitable. Sentinel borrows design lessons, not proprietary code.

## Systems reviewed

### NautilusTrader
Official references:
- https://nautilustrader.io/docs/latest/concepts/overview/
- https://nautilustrader.io/docs/latest/concepts/architecture/
- https://nautilustrader.io/docs/latest/concepts/backtesting/
- https://nautilustrader.io/docs/latest/concepts/live/

Useful strengths:
- Event-driven architecture with a common core for historical simulation, sandbox and live contexts.
- Explicit portfolio, risk engine, execution clients, message bus and state reconciliation.
- Modular adapters and a multi-asset / multi-venue domain model.
- Execution sequencing and fill models are treated as first-class simulation concerns.

Failure modes Sentinel must guard against:
- Backtest/live parity is not perfect: venue rules, network timing, external activity, persistence and reconciliation differ.
- An event-driven engine can still act on bad or delayed market data.
- Adapter coverage does not mean every broker supports every order type or instruction.

Sentinel decisions:
- Keep research, paper and eventual live modes behind the same versioned decision contracts.
- Treat broker capability discovery and reconciliation as mandatory adapter responsibilities.
- Keep a hard risk gate outside individual strategies.

### QuantConnect LEAN
Official references:
- https://www.quantconnect.com/docs/v2/lean-engine/getting-started
- https://www.quantconnect.com/docs/v2/writing-algorithms/live-trading/trading-and-orders
- https://www.quantconnect.com/docs/v2/writing-algorithms/key-concepts/algorithm-engine

Useful strengths:
- Modular engine and brokerage/data integrations.
- Pluggable fill, fee, slippage and margin models.
- Asynchronous order events and order-ticket lifecycle.

Failure modes Sentinel must guard against:
- A simulated fill model can be too optimistic or mismatched to the selected broker.
- Live fills and fees are broker-reported and asynchronous; local assumptions are not authoritative.
- A strategy can look sound while its brokerage model or market data assumptions are wrong.

Sentinel decisions:
- Instrument-specific contract specs and broker-specific cost/fill models must be explicit inputs.
- Never infer a fill from a submitted order; wait for broker events and reconcile.
- Report results with cost and execution assumptions attached.

### Freqtrade
Official references:
- https://www.freqtrade.io/en/latest/lookahead-analysis/
- https://www.freqtrade.io/en/stable/strategy-101/

Useful strengths:
- Dedicated lookahead-bias analysis.
- Separate historical backtesting from real-time dry-run / forward testing.
- Explicit warnings that backtests can be distorted by unrealistic assumptions.

Failure modes Sentinel must guard against:
- Future candle leakage can create fictitious signals and inflated results.
- Backtest assumptions and reported performance can be mistaken for achievable live performance.
- A strategy can overfit historical conditions and decay in new regimes.

Sentinel decisions:
- Add chronological-only evaluation and a future-data leakage test.
- Require out-of-sample, walk-forward and paper forward evidence before strategy promotion.
- Track regime-specific performance and strategy decay rather than optimizing only aggregate returns.

### Hummingbot
Official reference:
- https://hummingbot.org/docs/

Useful strengths:
- Standardized modular connectors across venues.
- Strategy controllers and reusable executors.
- API and dashboard patterns for managing multiple bots.

Failure modes Sentinel must guard against:
- Connector standardization cannot erase venue-specific order semantics, rate limits or liquidity conditions.
- Market-making tactics are not automatically suitable for directional Forex/Gold trading.
- Multi-bot deployment can multiply exposure unless portfolio-level controls are independent.

Sentinel decisions:
- Use broker-neutral adapter interfaces, but maintain explicit per-broker capability matrices.
- Do not copy crypto market-making strategies into Forex/Gold without evidence.
- Centralize exposure and kill-switch decisions across every strategy.

## Cross-platform engineering rules adopted

1. **No lookahead:** a decision at time t may only use data available by t.
2. **Realistic costs:** include spread, commission, swap/financing where relevant, slippage and rejected/partial fills.
3. **Execution truth:** submitted, acknowledged, partially filled, filled, rejected, cancelled and unknown are distinct states.
4. **Research-to-live parity:** keep contracts and decision logic consistent across simulation and paper modes, while explicitly modelling live differences.
5. **Independent risk authority:** strategies may propose; Risk Guardian can veto. Strategies cannot override it.
6. **Out-of-sample discipline:** separate development, validation and untouched test windows; use walk-forward and paper forward tests.
7. **Portfolio view:** assess correlated exposure across symbols and strategies, not only per-trade risk.
8. **Operational resilience:** handle stale data, disconnects, rate limits, restarts, duplicate events and reconciliation.
9. **Evidence over claims:** a green CI run verifies code checks, not trading edge, safety under all market conditions or profitability.
10. **No forced trading:** WAIT is a valid and often preferred decision.

## Research gaps to investigate next

- FX broker-specific execution, swaps, margin, symbol specifications and regulatory constraints.
- Robust statistical validation: multiple-testing bias, parameter sensitivity, bootstrap confidence intervals and deflated Sharpe.
- Macro calendar source quality, event timestamps, revisions and source outages.
- Portfolio risk under changing correlations, currency-factor exposure and gap risk.
- Disaster recovery, credential isolation, auditability and secure deployment.

## Scope note

These references describe platform capabilities and documented limitations. They do not prove that any strategy makes money. Sentinel must validate its own data, costs, execution assumptions and strategy performance independently.


## Deeper validation research: why apparently excellent bots fail

### Backtest realism and execution
NautilusTrader documents a shared event-driven core for backtesting and live trading, plus explicit fill models and reconciliation. LEAN documents configurable fill, slippage, fee and margin models, while warning that simulated reality models may not match actual fills. Freqtrade documents how future candles can leak into indicators and produce fictitious performance.

Primary references:
- https://nautilustrader.io/docs/latest/concepts/backtesting/
- https://nautilustrader.io/docs/latest/concepts/execution/reconciliation/
- https://www.quantconnect.com/docs/v2/writing-algorithms/reality-modeling/key-concepts
- https://www.quantconnect.com/docs/v2/writing-algorithms/live-trading/trading-and-orders
- https://www.freqtrade.io/en/latest/lookahead-analysis/

Sentinel engineering consequences:
- Historical simulation must process events chronologically and expose only data whose availability timestamp is <= decision time.
- Every simulated fill must state its model: market/limit behavior, spread, slippage, fees, financing, latency, partial fills and rejection assumptions.
- Run perturbation tests with worse spreads, slippage and delayed execution; a strategy that only works under ideal fills is fragile.
- Keep a separate lookahead-bias test and a test that compares each historical decision with the information available at that timestamp.
- Persist order/fill events and reconcile after restart before enabling any strategy.

### Statistical overfitting and selection bias
Repeatedly trying many indicators, parameters, symbols and date ranges creates selection bias: the best-looking result may simply be the luckiest candidate. A single holdout period can also be consumed indirectly if it is repeatedly inspected during development.

Research references:
- Bailey et al., “The Probability of Backtest Overfitting” (SSRN): https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2326253
- Bailey and López de Prado, “The Deflated Sharpe Ratio” (SSRN): https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2460551

Sentinel engineering consequences:
- Record every strategy/parameter trial, not only the winner.
- Separate training, validation and a sealed final test period; never tune on the sealed period.
- Use walk-forward evaluation across multiple market regimes and report dispersion across folds.
- Report trade count, expectancy, drawdown, exposure, turnover, costs, tail losses and confidence intervals—not Sharpe alone.
- Adjust interpretation for multiple trials and non-normal returns; do not promote a strategy based on a single attractive metric.
- Test parameter sensitivity: small parameter changes should not destroy all performance.
- Treat insufficient sample size as INCONCLUSIVE, not PASS.

### Macro and event data integrity
Economic calendars can change through revisions, delays, timezone conversions and provider outages. A calendar event timestamp is not proof that a market received the information at that exact instant.

Sentinel engineering consequences:
- Store source, retrieval time, event scheduled time, timezone, revision/version and last successful refresh.
- Fail closed for high-impact event checks when the calendar feed is stale or malformed.
- Keep event-risk rules configurable by instrument and currency exposure; a USD event should not automatically block every unrelated market.
- Never invent a calendar feed or label a static test fixture as live news.

### Evidence ladder for strategy promotion
1. Unit and property tests pass.
2. Chronological backtest with validated data and explicit cost/fill assumptions.
3. Lookahead and data-leakage checks pass.
4. Out-of-sample and walk-forward results meet pre-registered criteria.
5. Stress tests across spread, slippage, latency and regime changes remain acceptable.
6. Paper forward test reconciles all orders and positions.
7. Independent review of risk, operations and security.
8. Only then consider a small, explicitly approved live pilot; no automatic promotion.

A green CI run only verifies software checks. It is not evidence of an edge, profitability or live readiness.

## Specialist market evidence architecture

Sentinel now has a typed specialist-evidence contract for Forex, crypto, precious metals, energy, agriculture, individual equities, ETFs, indices, bonds, futures and options. It validates domain-specific evidence rather than applying one generic indicator checklist:

- Forex: base/quote identity, rate differential, event timing, rollover awareness, session liquidity and currency exposure.
- Crypto: venue and withdrawal health, spot/perpetual basis, funding, order-book depth, on-chain activity, token unlocks, contract/network verification and custody concentration.
- Precious metals: real-yield and dollar context, central-bank demand, spot/futures basis and session liquidity.
- Energy: inventory surprise, production/weather disruption, curve shape, delivery terms and expiry/notice dates.
- Agriculture: crop/weather conditions, stocks-to-use, trade-policy risk, delivery and at least five years of seasonal evidence.
- Equities: financial condition, filings, earnings proximity, corporate actions, sector-relative strength and borrow availability.
- ETFs: NAV premium/discount, tracking difference, flows, underlying liquidity, current holdings and creation/redemption health.
- Indices: advance/decline breadth, constituent breadth/concentration, cash/futures basis and auction/halt risk.
- Bonds: yield, duration, convexity, credit spread, issuer credit and settlement.
- Futures: basis, open interest, roll timing, first notice, delivery eligibility and variation-margin stress.
- Options: implied/realised volatility, volatility percentile, skew, Greeks, exercise style, expiry and assignment risk.

The guarded opportunity pipeline requires the specialist evidence asset class, symbol and timestamp to match the candidate opportunity, and combines it with the existing multi-timeframe and holding-horizon gates. Evidence failures block or wait; the specialist assessment never authorises an order.

This is an evidence-validation framework, not a connected live research terminal. Data adapters, provenance/signature verification, point-in-time historical datasets, corporate-action/contract-roll normalization, market calendars, trained models, robust backtests and independent validation remain necessary before performance claims or any live deployment. Source groups must represent genuinely independent origins; labels alone do not establish independence.
