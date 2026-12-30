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
