# Sentinel system-by-system acceptance and competitive benchmark

**Assessment date:** 2026-12-31  
**Scope:** Repository-level architecture and public documentation review. This is not a performance comparison, broker certification, security audit, or proof of profitability.

## Executive conclusion

Sentinel has a substantial safety and specialist-analysis foundation, but it is **not yet a complete trading bot and is not live-ready**. The current repository proves selected deterministic rules with automated tests. It does not yet prove that every asset-class engine can independently analyse real markets, produce calibrated forecasts, simulate realistic fills, or operate through a real broker.

The word "perfect" is therefore treated as an engineering target: each system must have a precise job, explicit required evidence, bounded authority, measurable acceptance tests, and a safe failure mode. No system is allowed to silently substitute missing data, borrow another asset class's assumptions, or turn a forecast into an order.

## 1. Competitive benchmark

Reviewed public official documentation:

- NautilusTrader overview and architecture: https://nautilustrader.io/docs/latest/concepts/overview/ and https://nautilustrader.io/docs/latest/concepts/architecture/
- NautilusTrader backtesting and live operation: https://nautilustrader.io/docs/latest/concepts/backtesting/ and https://nautilustrader.io/docs/latest/concepts/live/
- QuantConnect LEAN engine and live order handling: https://www.quantconnect.com/docs/v2/lean-engine/getting-started and https://www.quantconnect.com/docs/v2/writing-algorithms/live-trading/trading-and-orders
- Freqtrade backtesting and forward testing: https://www.freqtrade.io/en/stable/backtesting/ and https://www.freqtrade.io/en/stable/strategy-101/
- Hummingbot connector and controller architecture: https://hummingbot.org/docs/

| Platform | Documented strengths | Sentinel should learn / acceptance requirement |
|---|---|---|
| NautilusTrader | Event-driven multi-asset/multi-venue engine; shared core across backtest, sandbox and live; venue adapters; portfolio, risk and execution reconciliation; detailed fill models and high-resolution data | Build one deterministic event/time model shared by historical replay, paper/demo and live. Add venue-specific adapters, order-book replay, recovery reconciliation and explicit command-outcome handling. |
| QuantConnect LEAN | Modular algorithm engine; broker/data integrations; configurable fee, fill, slippage and margin reality models; asynchronous live order events | Make instrument/venue reality models first-class and test them against broker-reported fills, fees and margin. Treat asynchronous acknowledgements, partial fills and unknown command outcomes as normal states. |
| Freqtrade | Practical crypto workflow for backtesting and dry-run/forward testing; fees included; documented lookahead and recursive-analysis checks; explicit warnings about backtest optimism | Require automated lookahead/leakage checks, indicator warm-up/recursive stability, fee-inclusive reports and a sufficiently long paper-forward test before strategy promotion. |
| Hummingbot | Exchange connector standardisation; modular controller/executor composition; multi-bot operation; CLOB and AMM connector families | Keep exchange-specific order semantics behind capability-declared adapters. Add connector conformance tests, rate-limit handling, order-book integrity and per-venue market-making/DEX execution safeguards. |

### What this comparison does and does not establish

This is an architecture-and-capability benchmark from official documentation, not a claim that Sentinel is more profitable, more accurate, faster, or safer than these projects. Their capabilities vary by release, venue adapter and configuration. No apples-to-apples strategy, latency, drawdown, uptime or execution-quality benchmark has been run.

### Sentinel's current differentiators

- Asset-specific evidence and cost requirements rather than one universal indicator recipe.
- Explicit separation of forecast, strategy selection, portfolio veto, order safety and broker accounting.
- Fail-closed policy registry and product/jurisdiction eligibility gates.
- Authenticated broker event/snapshot foundations, durable account projection, immutable reconciliation audit and automatic halt on discrepancies.
- A clear no-order-submission boundary in the current build.

These are architectural strengths, not proof of complete operation. Some are pure modules or SQL contracts awaiting actual providers, durable infrastructure and integration.

## 2. System acceptance rules

Every system must satisfy all of the following before it can be called complete:

1. **Single responsibility:** a written input/output contract and clear ownership; no hidden overlap or conflicting authority.
2. **Evidence contract:** exact required fields, source independence, timestamps, freshness, revisions, session/calendar rules and provenance.
3. **Domain correctness:** calculations and assumptions match the instrument, venue, contract, settlement and jurisdiction.
4. **Time-horizon correctness:** validate the exact data resolution and intended holding period separately. A one-minute candle is not proof that a one-minute holding strategy works.
5. **Cost realism:** spread, commission, fees, slippage, market impact, funding, borrow, swaps, roll, conversion, taxes and settlement costs where applicable.
6. **Research integrity:** chronological replay, point-in-time data, no lookahead/survivorship leakage, realistic fills, out-of-sample and walk-forward tests, sensitivity, regime splits, multiple-testing controls and calibrated uncertainty.
7. **Operational integrity:** timeout, rate limit, retry only idempotent reads, replay protection, circuit breakers, monitoring, recovery and audit.
8. **Authority limits:** a specialist can report evidence or a candidate; it cannot override the central portfolio/risk guardian or independently submit an order.
9. **Negative tests:** missing, stale, contradictory, malformed, duplicated, future-dated and adversarial data must produce a documented WAIT/BLOCK/HALT outcome.
10. **Evidence-backed status:** distinguish IMPLEMENTED, UNIT_TESTED, INTEGRATION_TESTED, PAPER_VERIFIED and PRODUCTION_VERIFIED. A passing unit-test suite cannot promote a component to production verified.

A component is not complete merely because its file exists or its happy-path test passes.

## 3. Specialist system matrix

| Specialist | Its independent job | Mandatory evidence and domain checks | Current repository assessment |
|---|---|---|---|
| Forex | Analyse currency pairs and relative currency strength; identify only validated opportunities | Central-bank/rate differentials, inflation/jobs, macro calendar, session liquidity, spread, commission, swap/rollover, base/quote exposure, conversion and broker contract terms | Specialist profile, evidence, risk and accounting foundations exist. Live FX feed, full currency model, broker-specific adapter and demo validation are missing. |
| Bitcoin | Analyse BTC spot and derivatives distinctly from other tokens | Issuance/halving context, network/miner flows, cross-venue liquidity, order book, perpetual basis/funding, venue/custody risk and liquidation stress | BTC-specific feature requirements exist in asset profiles. Verified on-chain/venue data and calibrated BTC forecasts are not connected. |
| Other crypto | Analyse each token and venue without assuming all tokens behave alike | Token contract/network/bridge risk, supply/unlocks, on-chain evidence, venue solvency, order book, maker/taker fees, funding, borrow and withdrawal constraints | Specialist profile and product gates exist; provider feeds, token due diligence and live venue adapters are missing. |
| Individual equities | Analyse company quality, value, catalysts and tradability | Point-in-time filings, earnings, cash flow, balance sheet, sector/peer comparisons, corporate actions, dividends, splits, borrow/short rules, exchange session and liquidity | Initial fundamentals screen exists; full DCF, accounting quality, point-in-time datasets, filings/news feeds and corporate-action adjustment remain incomplete. |
| ETFs | Analyse fund structure, tracking, flows and underlying exposure | NAV/premium-discount, holdings, fund flows, tracking error, fees, liquidity, distributions and constituent overlap | Instrument/profile foundations exist; fund-specific live evidence and dedicated validation are not established. |
| Indices | Analyse index exposure and tradable index products correctly | Constituent breadth/concentration, methodology/rebalance, futures/cash basis, session, contract multiplier, expiry and product-specific fees | Instrument and cross-market foundations exist; full index-specific breadth and venue adapters are not established. |
| Precious metals | Analyse metal-specific macro and physical/derivative markets | Real yields, USD, central-bank demand, spot/futures basis, session liquidity, contract and delivery details, spreads and roll | Profile and generic specialist evidence exist; dedicated real feed, term structure and demo verification missing. |
| Energy | Analyse supply/demand and contract curve, not just chart patterns | Inventory, production, weather, transport/storage, geopolitics, term structure, expiry/first notice, delivery, limit moves and roll costs | Required feature declarations exist; authoritative datasets, calendar and contract-specific backtest models are missing. |
| Agriculture | Analyse crop/weather/seasonal supply with year-aware validation | Crop reports, weather, inventories, trade policy, transport, seasonal samples across independent years, expiry and delivery | Required feature declarations exist; validated source integrations and long-cycle seasonal evidence are missing. |
| Bonds | Analyse rates, credit and cashflows with accrued interest | Yield curve, duration/convexity, credit/default, coupon schedule, day-count, accrued interest, clean/dirty price and settlement | Settlement primitives exist, but full bond valuation, credit models and production accounting remain incomplete. |
| Futures | Analyse each contract and curve/roll/expiry risk | Multiplier, tick, expiry, first notice, initial/maintenance margin, variation margin, curve, delivery and venue limits | Some settlement and margin evidence primitives exist; full contract lifecycle, roll engine and broker reconciliation per contract remain incomplete. |
| Options | Analyse nonlinear payoff, volatility and assignment risk | Volatility surface, Greeks, exercise style, expiry, liquidity, assignment, cash/physical settlement and underlying hedging | Expiry settlement primitives exist; pre-expiry pricing/Greeks, vol surface, assignment lifecycle and complete position projection are not complete. |
| CFDs | Analyse broker-specific OTC contract and counterparty exposure | Contract multiplier, cash settlement, financing, spread, margin, stop rules, broker pricing and counterparty | Specialist accounting supports declared cash-settled mechanics; broker-specific specs, price evidence and demo validation are missing. |
| Binary options | Evaluate only where lawful and authorised; never assume provider legitimacy | Jurisdiction, provider authorisation, customer eligibility, payout/fees, expiry, settlement source, conflicts and maximum loss | Eligibility gate exists and README says blocked pending checks. This is not a live or approved product. |
| Betting/exchange markets | Treat as a separate probability/market microstructure domain, not as forex/crypto | Legal availability, market rules, odds, commission, liquidity, suspension, in-play latency, settlement and responsible-use controls | No dedicated specialist system is demonstrated in the current source tree. Must remain unsupported/disabled until built and independently reviewed. |

## 4. Timeframe and holding-period acceptance

Sentinel must treat observation timeframe and intended holding period as separate dimensions.

- **Seconds/sub-minute:** not currently proven. Requires tick/trade/order-book data, clock synchronisation, measured end-to-end latency, queue/fill models, exchange throttles and microstructure replay. Candle-only logic is insufficient.
- **1, 4, 5 and 10 minutes:** explicitly tested per instrument, venue, strategy and holding period. Require fresh feeds, bounded latency, cost-adjusted expected move, slippage/impact models and exact expiry/settlement semantics for binary contracts.
- **Other intraday and hourly:** validate session transitions, overnight financing, event windows, liquidity changes and timeframe alignment.
- **Daily, weekly, monthly, yearly and multi-year:** point-in-time fundamentals, corporate actions, contract rolls, dividends/coupons, financing, survivorship controls, macro-regime shifts and long-horizon calibration.

The repository currently declares multi-timeframe and holding-period concepts, but that does not establish support for every horizon or instrument. Each horizon must pass its own test suite and data-availability checks.

## 5. Cross-system contract and authority

The intended decision path is:

1. Market-data adapters authenticate and validate source observations.
2. Asset specialists produce domain evidence and uncertainty.
3. Market intelligence/regime and event systems add context.
4. Forecast models produce calibrated probabilities for an exact symbol and horizon.
5. Strategy selector checks the system, regime, timeframe, holding period, out-of-sample history, calibration, correlation and net edge after costs.
6. Portfolio intelligence aggregates all exposures and can veto.
7. Specialist risk policy and central risk guardian can veto.
8. Execution planner checks venue/instrument constraints and costs.
9. Order safety checks fresh broker reconciliation, approval, kill switch, strategy quarantine and market-data integrity.
10. A broker adapter, if later approved, submits through an idempotent command boundary and reconciles asynchronous acknowledgements, fills, fees, positions and balances.
11. Durable audit and monitoring observe the full lifecycle.

No specialist, model, strategy or adapter may bypass steps 6–10. A provider adapter must never grant itself trading authority.

## 6. Priority gaps to close before claiming completeness

### P0 — required before any demo/live execution integration
- Implement a provider-neutral adapter contract covering REST polling, signed webhooks, OAuth/API tokens, FIX where supported, snapshots, event watermarks, account identity, rate limits and capability declarations.
- Implement the same deterministic event semantics across historical replay and paper/demo execution.
- Connect durable reconciliation readiness to the only future order gateway; current readiness is not wired to an order-submission service, and no order-submission route exists.
- Execute migrations on a real disposable PostgreSQL instance in CI and test transaction rollback, locking, restart recovery, unique constraints, role grants and backup/restore.
- Add deployment configuration validation, secret-provider integration, health/readiness endpoints and redacted structured audit logs.
- Add real provider sandbox/demo conformance tests before considering a broker adapter verified.

### P1 — required before claiming each specialist is complete
- Live/point-in-time data adapters and source-quality evidence for every supported asset class.
- Full instrument-specific valuation, accounting, financing, settlement and corporate-action lifecycles.
- Dedicated order-book/tick simulation and realistic fill/queue models where short-horizon strategies require them.
- Asset-specific strategy catalogues and calibrated forecast models with held-out evidence.
- Independent benchmark harness reporting net expectancy, profit factor, Sharpe/Sortino, max drawdown, tail loss, turnover, capacity, slippage, fill ratio and calibration. Report confidence intervals and sample sizes; never rank systems on win rate alone.
- Long-running paper-forward tests with operational fault injection and restart/reconciliation drills.

### P2 — quality and scale
- Multi-venue smart routing and venue-specific execution algorithms.
- Distributed observability, alerting, SLOs, capacity tests, chaos tests and recovery exercises.
- Model drift, data drift and strategy decay monitoring with governed rollback/quarantine.
- Full operator review, audit exports, access controls and change approval.

## 7. Release status vocabulary

- **IMPLEMENTED:** code exists; no claim about correctness beyond inspection.
- **UNIT_TESTED:** deterministic tests pass for the covered cases.
- **INTEGRATION_TESTED:** connected components and real infrastructure/provider sandbox pass end-to-end.
- **PAPER_VERIFIED:** sustained forward simulation against live data passes defined operational and performance gates.
- **PRODUCTION_VERIFIED:** approved production environment, provider, monitoring, recovery, security, compliance and human sign-off have passed.

Never use "complete", "perfect", "production-ready" or "live-ready" as synonyms for a green unit-test run.

## 8. Current evidence snapshot

At the assessment point, GitHub Actions run 52941772354 completed successfully on commit fda63ce0a9878e88948fdbd931179b0c2c1ae5fe. The preceding two runs in the recent list failed during iterative changes; the latest run is green. This is repository CI evidence only.

The repository's own README and ecosystem registry explicitly state that broker connectors, real market feeds, production deployment, full live integrations and several specialist capabilities remain incomplete. The new authenticated snapshot and durable reconciliation code is still an adapter-neutral foundation, not a connected broker or deployed database.

**Release conclusion: DEVELOPMENT / NOT LIVE READY.** Keep live order submission disabled until all P0 gates and the applicable specialist's P1 gates are independently evidenced.
