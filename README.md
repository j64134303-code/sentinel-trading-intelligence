# Sentinel Trading Intelligence

A broker-neutral, safety-first trading intelligence foundation. This repository is independent of NYX.

## Current scope
- Versioned TypeScript trading contracts.
- Multi-asset instrument specifications for Forex, metals, energy, agriculture, stocks, ETFs, indices, crypto, bonds, futures and options.
- Equity fundamentals data validation with source and freshness checks.
- A 12-domain ecosystem register covering market data, intelligence, fundamentals, news/events, strategies, research/backtesting, portfolio/risk, brokers/execution, monitoring/recovery, security/audit, user experience, and infrastructure/operations.
- A fail-closed release gate: unverified live-critical components block release; unit tests alone can never certify live readiness.
- Operational safety gate covering feed freshness/redundancy, broker authentication and reconciliation, venue sessions, clock skew, security controls, kill switch, manual approval, audit availability, backups and recovery tests. It can permit analysis/preparation only; it never submits orders.
- Initial stock fundamentals analysis: growth, leverage, cash flow and sector-relative valuation scoring, with incomplete/stale evidence failing closed.
- Instrument-specific contract, tick, quantity, leverage, exchange and short-selling constraints.
- Market candle and quote integrity checks.
- Basic EMA, ATR and RSI calculations.
- Conservative risk guardian and decision screening.
- Automated typecheck and test workflow.

## Phone-independent cloud market data

The Cloudflare Worker and Twelve Data research adapter provide a computer-independent, authenticated research-data gateway. It returns aggregated midpoint observations and historical OHLC candles only; it does not create synthetic bid/ask quotes, connect a broker, or execute trades. Deployment requires user-owned Cloudflare and Twelve Data credentials stored as repository/Worker secrets. See [cloud market data setup](docs/cloud-market-data.md). The free Twelve Data plan has usage and personal/internal-use licensing limits; this adapter is not a commercial redistribution service.

## Free global trading-resource audit

See [free global resource audit](docs/free-global-resource-audit.md) for reviewed open-source trading engines, official free market/macro/filings data, free-tier market APIs, research tools, licensing and provenance cautions, and a staged adoption order. The catalogue is research only: no provider is considered integrated or production-safe until its own adapter passes Sentinel's provenance, freshness, sequence, licensing and recovery tests.

## System-by-system quality and competitive benchmark

See [system acceptance matrix and competitive benchmark](docs/system-by-system-acceptance-and-competitive-benchmark.md) for specialist responsibilities, asset-class acceptance requirements, timeframe gates, competitor comparisons, verified gaps and release criteria. It distinguishes implemented code from unit-tested, integration-tested, paper-verified and production-verified capability.

## Independent specialist-system registry

The code-level registry in [specialist-system-registry](src/market/specialist-system-registry.ts) enumerates 14 isolated research domains: Forex, crypto/Bitcoin, equities, ETFs, indices, precious metals, energy, agriculture, bonds, futures, options, CFDs, binary options, and sports-event markets. Each has its own evidence contract, cost inputs and isolation rules. CFDs, binary options and sports markets remain blocked pending separate legal/provider review. This registry is an architecture boundary—not evidence that a provider is connected, that forecasts are calibrated, or that a system is paper-verified. All systems retain `liveExecutionEnabled: false`.

Proposal binding validation requires exact agreement on originating system, strategy, instrument, observation timeframe, holding period, account scope and risk-policy version before downstream evaluation. It does not itself approve a trade.

## Asset-specific market driver intelligence

See [market driver intelligence](docs/market-driver-intelligence.md) for the asset-specific drivers Sentinel is required to study, how those drivers transmit into prices, the evidence needed to assess them, and why sensitivities must be calibrated separately by instrument, horizon and market regime. The assessment engine is deliberately not a causal proof, trade signal or order authorisation.

## Sentinel-owned live trading platform

The long-term product requirement is to build Sentinel as its own trading platform and venue—not a wrapper whose execution depends on another broker or trading platform. Sentinel is to own its product rules, accounts, order protocol, matching engine, execution controls, risk guardian, ledger, user experience and operations. Read-only public/official/licensed data sources may inform Sentinel, but they do not control order execution. An internal match is not an external market trade: real liquidity, eligible participants, lawful settlement and jurisdiction-specific authorisation are separate prerequisites. Until those are satisfied, matching remains explicitly simulated and live order submission stays disabled. The zero-budget strategy prioritises open-source software and free public data without pretending that legal, security, settlement or operational requirements can all be free. See [Sentinel-owned live trading platform](docs/sentinel-owned-live-trading-platform.md).

## Real PostgreSQL integration

The provider-neutral Node PostgreSQL adapter and opt-in real-database integration test are available. See [PostgreSQL provider setup](docs/postgres-provider-setup.md) for a free Neon option, migration instructions, and safe GitHub Actions secret configuration. The integration test requires a dedicated disposable database and remains skipped until its secret is configured.

## Durable paper account ledger

Paper executions can now be applied to an isolated account ledger with quote-currency cash, net positions, average entry, realised P&L events, fees, and initial margin. The PostgreSQL store uses row locking, compare-and-swap sequence checks, idempotent order keys, and append-only account events. Apply migration `007_sentinel_paper_account_ledger.sql` before using the store.

This ledger deliberately does not pretend to calculate full account-currency equity: multi-currency FX conversion and mark-to-market/unrealised P&L must be supplied by independently verified valuation marks. It is paper-only and has no broker order capability. The [accounted paper-trading orchestrator](src/execution/accounted-paper-trading-service.ts) connects the personal approval/automatic gate, paper execution journal, and transactional account store. Dedicated tests cover the ledger and orchestration. See [paper account ledger](src/execution/paper-account-ledger.ts) and [PostgreSQL account store](src/execution/postgres-paper-account-store.ts).

## Personal paper-trading lifecycle

The owner's automatic and approval-required modes now feed a shared paper-trading lifecycle. It rechecks authority, exact approval binding, proposal/order identity, authenticated independent quotes, signed depth reconciliation, look-ahead controls and durable journal acknowledgement before reporting a paper result. This remains paper-only: there is no live broker order path. See [personal paper-trading lifecycle](docs/personal-paper-trading-lifecycle.md).

## Personal trading modes

Sentinel's personal trading design supports both bounded automatic execution and approval-required execution. Both modes share the same intelligence, independent risk guardian, account reconciliation, instrument allowlist, data-freshness checks, daily drawdown limits and emergency stop. Approval is bound to the exact proposal revision and expires; it cannot override a failed safety check. The proposal-authority module is implemented and unit-tested, but it intentionally cannot submit orders. Broker/demo execution, authenticated owner controls, persistent settings and live certification are not implemented. See [personal trading authority modes](docs/personal-trading-authority-modes.md).

## Broker adapter boundary

The provider-neutral, versioned broker adapter contract is documented in [docs/broker-adapter-contract.md](docs/broker-adapter-contract.md). Adapters declare their actual transports, authentication methods, sequence semantics and capabilities. They expose read-only account/event/health methods and cannot submit orders. This is an integration contract only; no broker is connected.

## Coinbase public Level 2 market-data adapter

A fail-closed Coinbase Exchange L2 parser reconstructs snapshot plus absolute-size updates, monitors heartbeat sequence continuity, and invalidates the book on gaps, malformed data, stale state, or disconnect. Public TLS data is explicitly unauthenticated per message and is not allowed through the signed-feed intake. This is a tested protocol adapter only: no running socket, live data connection, persistent feed cursor, or paper-trading integration is deployed. See [Coinbase public Level 2 adapter](docs/coinbase-public-level2-adapter.md).

## Durable paper execution journal

The Postgres paper journal stores simulation results append-only, enforces unique order IDs across restarts, treats exact replays idempotently, and rejects conflicting replays. It is separate from broker accounting and cannot submit live orders. The SQL migration and adapter must still be deployed against a real transaction-capable database before durable operation is available. See [durable paper execution journal](docs/durable-paper-execution-journal.md).

## Authenticated paper-trading orchestration

The authenticated paper-trading service requires independent quote consensus, a separately signed depth book reconciled to its provider quote, no look-ahead data, conservative IOC simulation, and a journal acknowledgement before reporting a recorded result. The journal is currently an adapter contract, not a deployed database service. See [authenticated paper-trading service](docs/authenticated-paper-trading-service.md).

## Paper execution simulation

A conservative IOC paper simulator walks timestamped order-book depth, applies adverse slippage and commissions, enforces bounded limit prices, rejects look-ahead snapshots, and records partial fills with IOC remainder cancellation. It is strictly paper-only and cannot submit live orders. See [paper execution simulator](docs/paper-execution-simulator.md).

## Independent strategy promotion gate

See [independent strategy promotion gate](docs/independent-strategy-promotion-gate.md). Strategy versions must pass non-overlapping chronological walk-forward folds, a separately fingerprinted holdout, source-diversity checks, per-regime sample/performance gates and severe cost stress before becoming eligible for monitored demo evaluation. Passing this gate never authorises live orders.

## Safety boundary
This build is analysis-only. It has no broker connection, cannot submit or close orders, and is not certified for live trading. A LONG/SHORT verdict means only that a candidate passed the current screening rules; it is not a promise of profitability or a command to trade. Uncertain or invalid data must block a setup.

## Verify
Requires Node.js 22.6+.

```sh
npm install
npm run verify
```

GitHub Actions runs the same verification on pushes and pull requests.

## Not yet implemented
Live market feeds, deeper equity valuation (DCF, cash-flow forecasting, accounting-quality and peer-normalised models), corporate actions, production-grade multi-timeframe analysis, news/calendar ingestion, realistic broker-specific fills, broker demo adapter, position monitoring, secure credential lifecycle, incident recovery, deployment observability, operator command centre, and production-grade integrations for all market and broker ecosystems. These must be built and tested before any execution capability is considered.

### Market threat detection

Sentinel now has a dedicated market-threat analysis layer for stale observations, insufficient baselines, abnormal price gaps, extreme candle ranges, volatility shocks, volume anomalies, rejection wicks, spread expansion, source divergence and elevated event risk. Critical threats halt decisioning; high threats force WAIT; caution-level signals are attached to otherwise valid decisions. The decision engine runs this layer before risk approval and never submits orders. This is a first defensive layer, not a substitute for licensed real-time feeds, exchange calendars, news/event verification or instrument-specific microstructure models.


### Liquidity, timeframe integrity and instrument-aware sizing

The structure layer now exposes equal-high/equal-low liquidity pools and possible sweep-and-reclaim events. A sweep is an observation, not an automatic entry signal. Multi-timeframe analysis rejects malformed, insufficient or optionally stale candle histories, and suppresses directional votes where EMA bias conflicts with confirmed swing structure.

Instrument-aware sizing is available as a separate calculation that requires explicit quote-to-account currency conversion, tick value per quantity, margin per quantity, contract tick size and broker quantity rules. Stop distance is rounded up to whole ticks; risk and free-margin limits both cap size. If the broker minimum exceeds either limit, the safe result is zero quantity. The conversion and margin inputs must come from verified instrument/broker specifications; the engine does not guess them. A supplied economic calendar is now evaluated inside the decision engine: relevant high-impact events inside the configured blackout force WAIT, and malformed supplied calendar data also forces WAIT. Calendar ingestion, provider coverage and revision monitoring remain external integration work.


### Provider-neutral market-data intake

A normalized quote-intake layer now validates provider identity and independence group, symbol, bid/ask integrity, event time versus receive time, future-clock skew, staleness and sequence numbers. Consensus assessment requires genuinely distinct provider groups, synchronized event timestamps and prices within a configurable deviation band. Rejected observations remain visible with reasons; a consensus is marked unsafe when any required integrity condition fails. This is an ingestion/validation core only: no live vendor adapters, licensed feed entitlements, failover transport or exchange-certified timestamps are connected yet. Provider groups must be assigned from verified ownership/infrastructure information; two aliases from one vendor must never be counted as independent.


### Historical market-data integrity

A bar-series validator checks fixed-interval alignment, OHLC validity, duplicate/out-of-order timestamps and missing intervals. It reports possible session gaps without silently fabricating candles. Production gap classification still requires authoritative exchange calendars, venue holidays, daylight-saving rules and instrument-specific trading sessions.

### KES deposits and withdrawals (guarded foundation)

A payment-intent lifecycle supports M-Pesa and bank rails in Kenyan shillings. It validates amount limits and verified beneficiary references, requires authenticated provider confirmation, matches amount/currency/intent/provider reference, and requires independent external settlement reconciliation before a movement is considered available to the trading account. Provider confirmation alone never credits funds. Idempotency keys are part of each intent.

This is deliberately not a wallet or custody system. Sentinel does not hold customer money, initiate a live transfer, or make a balance available based on a screenshot, SMS, browser redirect or unverified callback. The intended production design is to route deposits to a properly authorised broker/regulated payment partner and withdrawals back to a verified account owned by the same customer. Live M-Pesa Daraja and bank integrations, provider credentials, callback signature/authentication, KYC/AML, sanctions screening, safeguarding, chargebacks, fees, limits, reconciliation feeds and legal/compliance approval are not connected yet.


### Full-spectrum market timeframes

Multi-timeframe analysis accepts minute, hourly, daily, weekly, monthly and yearly candle series. Holding-period assessment distinguishes 1, 4, 5 and 10 minutes, other intraday durations, hourly, daily, weekly, monthly, yearly and custom multi-year durations. Strategies must pass validation for the exact timeframe and holding period; a timeframe label alone never qualifies a trade. Monthly/yearly bars require calendar-aware data adapters, and long-horizon models must account for financing, gaps, corporate actions, contract rolls and changing macro regimes. These capabilities remain analysis gates, not live execution authorisation.

### Multi-market forecasting and product eligibility

The forecast ensemble accepts outputs from independent model groups only when the symbol and horizon match, forecasts are fresh, calibration history meets the minimum sample threshold and historical Brier error is within policy. Excessive disagreement produces NO_EDGE; weak confidence produces NO_EDGE; insufficient independent evidence produces UNAVAILABLE. Outputs explicitly are not trade instructions. This is an aggregation and safety framework, not a trained predictive model or a live forecast feed. Model research, point-in-time datasets, out-of-sample calibration, drift monitoring and asset-specific validation remain required.

The product eligibility gate records jurisdiction, provider authorisation, product permission, venue, customer eligibility, maximum loss, payout/fees, expiry/settlement and conflict disclosures. Binary options remain blocked from demo access until all checks pass. Live execution is hard-disabled for every product in this foundation. Supported research universe is intended to include spot FX, crypto, equities and listed companies, indices, ETFs, commodities, bonds, futures, options and binary options where legally permitted and supported by an authorised provider. Availability depends on actual provider coverage and local law; the system must not assume every online trading product or company is accessible.


### Fault containment and dependency resilience

A deterministic circuit breaker now supports CLOSED/OPEN/HALF_OPEN states, bounded recovery probes and explicit operator reset. External dependency calls are converted into typed success/failure results; missing responses and thrown exceptions are never replaced with invented market data. Retry policy explicitly forbids retrying non-idempotent operations. This is a reusable resilience primitive; production services still need provider-specific timeouts, rate limits, distributed state, telemetry, alerting and incident runbooks.


### Reconciled KES cash ledger

An append-only ledger projection separates pending deposits, settled cash, reserved withdrawals, available cash, broker-reported cash and any broker-versus-ledger discrepancy. Deposits remain pending until an externally reconciled settlement event is appended. Withdrawals reserve available settled cash before payout; confirmed settlement consumes the reservation, while a failed payout releases it. Identical idempotent replays are harmless and conflicting replays, duplicate movements, out-of-order settlement, amount mismatches and overspending fail closed. This is a deterministic ledger core, not a production database, regulated client-money account or connected broker balance feed; durable storage, access control, signed evidence, concurrency/transaction guarantees and operational reconciliation remain required.



### Specialist market intelligence

Asset-class profiles keep Forex, crypto, Bitcoin, metals, energy, agriculture, individual equities, ETFs, indices, bonds, futures and options distinct. Each profile declares its own required evidence, costs and special risk controls. Bitcoin remains inside the crypto engine but adds explicit issuance/halving, network/miner, perpetual-basis and cross-venue liquidity requirements. Specialist forecasts cannot be assessed until the asset-specific evidence and costs are present. This is a gate around forecast outputs, not a source of trained forecasts or live data.

### Central portfolio intelligence

The central portfolio guard aggregates stop risk, gross notional, single-symbol concentration, asset-class, sector and venue concentration, net and gross currency factors, timestamped correlation clusters, adverse scenario losses, liquidity exit horizon and portfolio drawdown. Multiple legs in the same symbol are combined before concentration checks. Gross currency exposure is checked separately from net exposure so offsetting positions cannot hide a large underlying footprint. Stress losses are added conservatively without assuming diversification benefits.

The portfolio-aware decision entry point requires the portfolio valuation timestamp to match the decision timestamp. Missing required correlation pairs, stale/future/under-sampled correlations, duplicate or unrelated correlation records, malformed exposure evidence, excessive input sizes and invalid policy fail closed. Strategies cannot override the central veto.

This layer consumes correlation and stress estimates; it does not calculate correlations or reprice instruments itself. Production requires synchronised point-in-time return histories, robust factor and tail-dependence models, instrument-specific scenario repricers, authenticated broker positions/equity, verified currency conversion, immutable audit, transactional state and independent security review. A CLEAR assessment is not a trade instruction or proof of safety.


The portfolio layer also includes a pairwise correlation estimator that uses exact shared timestamps only. It never forward-fills or interpolates missing returns, and rejects stale/future/duplicate/non-finite observations, insufficient overlap, zero-variance series and oversized histories. Signed macro-factor net and gross exposures (such as rates, equity beta, duration and volatility) are also aggregated independently from currency exposures. These estimates remain inputs to a risk veto, not predictions or trade signals.


Portfolio accounting includes OPEN positions, PENDING orders and UNKNOWN broker outcomes. An uncertain order is fully counted against risk until reconciliation proves its final state. Every included leg must supply currency/factor exposure and the same complete named stress-scenario set; a missing scenario is not silently treated as zero loss.


### Instrument-specific stress repricing

The portfolio stress repricing aggregator now requires complete, fresh position-by-scenario marks from specialist pricing adapters, validates instrument/scenario/model identity and input fingerprints, checks base marks against reconciled position values, and conservatively aggregates losses by scenario, asset class and position without using gains to offset losses. It deliberately does not pretend that one formula correctly prices every asset class. Specialist pricing models, authenticated evidence, independent verification and calibration remain production requirements. A CLEAR result is not a trade instruction.


### Strategy performance evidence

A trade-ledger performance module now reports gross and net P&L after recorded costs, return, equity-curve drawdown, win rate with a Wilson interval, expectancy, average win/loss, profit factor, payoff ratio, per-trade Sharpe/Sortino diagnostics and optional same-window benchmark excess return. Invalid chronology, duplicate IDs, inconsistent P&L, negative costs and malformed benchmark evidence fail closed; insufficient samples are INCONCLUSIVE, not PASS. The ratios are explicitly not annualized because trade holding periods may differ. This is descriptive evidence only and does not allocate capital or authorize execution.


### Trade outcome safety response

A post-trade safety monitor compares the strategy's predicted direction with the realized market return and closed net P&L. A wrong prediction/loss raises a review alert; repeated errors or a loss beyond the configured planned-risk multiple quarantine that strategy; invalid market data, unknown broker state or a hard account drawdown breach triggers a global halt response and broker reconciliation requirement. It never revenge-trades or automatically reverses a position. The module emits a safety disposition only; downstream persistent kill-switch enforcement, broker reconciliation and human-approved emergency position management must be integrated and verified before production.


### Pre-submission loss-prevention gate

A fail-closed order safety gate now checks the global kill switch, strategy quarantine, broker reconciliation, market-data integrity, drawdown ceiling, freshness of the safety snapshot, approved order lifecycle state and explicit approval. Any unsafe or unavailable condition blocks the request. The gate deliberately returns blocked even when every check passes because broker execution remains disabled in this build. A future broker gateway must invoke it immediately before every submit/amend action with authoritative atomic state; persistent shared controls, concurrency protection, broker reconciliation and independent gateway verification are still required.


### Specialist risk engines and shared suspension controls

Forex, binary options, sports betting, crypto, shares/stocks, ETFs, indexes, precious metals, energy, agriculture, bonds, futures and options now have separate evidence requirements and system-specific risk checks. These specialist checks sit below shared account-level loss and drawdown limits. Missing/stale evidence fails closed; a local failure pauses the affected system, while account-level loss or unsafe global state triggers a global halt. Binary-option and betting checks include provider/jurisdiction verification, maximum-loss or stake caps, payout/odds integrity and market/event status.

A versioned risk-control event contract supports global halts, per-system pauses, strategy quarantines and independently approved resume/clear operations. Specialist assessments can now record their disposition into this shared control state. The included in-memory adapter is test-only, not durable production storage. A production transactional database adapter, immutable audit, authenticated operator approval, notification delivery and mandatory broker-gateway enforcement remain to be implemented and verified. No trading or betting execution is enabled.


### Adaptive market study and execution intelligence

System- and timeframe-specific regime analysis is available in `src/market/adaptive-regime.ts`. It combines ATR-normalised trend separation, path efficiency and relative volatility; unknown or transitional conditions are not forced into a trade. Strategy selection compares only candidates approved for the exact system/regime/timeframe and checks out-of-sample evidence, forward deterioration, calibration, costs and correlation. Market opportunity screening evaluates data freshness, independent sources, sessions, liquidity, event risk, net edge and reward/risk.

The bounded execution planner validates quote consistency, lot steps, spread, slippage and visible depth; it proposes only bounded limit styles, uses conservative tick rounding, and assigns a maximum resting duration to GTC plans. These modules are not connected to a broker and always leave order submission disabled.

### Governed specialist risk policies

Risk policy validation requires a separate approved policy for each trading system. Missing, expired, malformed or overlapping active policies halt assessment; there is no Forex/default fallback. The governed specialist assessment records the policy version and approval reference used. The current resolver is a pure application-layer component: production still requires durable protected storage, authenticated approval, cryptographic provenance, audit history and exclusive gateway enforcement.


### Multi-horizon trading: 1, 4, 5 and 10 minutes

Sentinel now separates analysis candle timeframe from intended holding duration/contract expiry. The horizon gate explicitly recognises 60-second, 240-second, 300-second and 600-second trades, plus other intraday and longer horizons. Short trades require one-minute analysis data, low feed/execution latency, independent sources, a strategy validated for that exact horizon, and expected movement that can cover spread, fees and slippage. Binary-option expiry must exactly match the requested duration. These are review gates only; they do not place orders or claim that every instrument/provider supports every duration.

### Competitive benchmarking and weakness prevention

A cross-ecosystem benchmark now compares Forex expert-advisor platforms, cross-asset quantitative engines, crypto connector frameworks, exchange APIs, equity/crypto paper-trading APIs, options risk references, binary-option risks and sports-betting automation. It records what Sentinel should learn, where assumptions commonly fail, and the evidence required to verify safeguards. See [the competitive benchmark and weakness register](docs/competitive-benchmark-and-weakness-register.md). This is an engineering comparison, not proof Sentinel outperforms any competitor; independent matched net-of-cost testing is required.

### Venue-aware microstructure intelligence

A venue-model-aware microstructure layer now distinguishes central limit order books, OTC quote streams, dealer markets and auctions. It validates feed timing, book sequencing, depth, spread, trade flow and reference divergence, and is integrated into guarded opportunity review. It never invents a global Forex order book or treats cancellation-heavy flow as proof of manipulation. See [microstructure intelligence](docs/microstructure-intelligence.md). Live venue adapters and order submission remain disabled.

### Cross-market macro intelligence

A horizon-specific macro factor engine now evaluates monetary policy, real yields, inflation, USD, growth, credit, supply shocks, global liquidity, risk appetite and other cross-market drivers. It uses calibrated instrument sensitivities, source provenance, regime-drift cautions and explicit stress scenarios, and can withhold a guarded opportunity when macro evidence is unstable. See [cross-market macro intelligence](docs/cross-market-macro-intelligence.md). This is a tested calculation framework, not a live macro data feed or a claim of causal prediction.


### Global event intelligence and release anticipation

Point-in-time event intelligence evaluates central-bank decisions, inflation, employment, GDP, PMI, inventories, supply disruptions, geopolitical events, auctions, earnings, token unlocks, network events and regulatory changes. Events carry instrument and asset-class targeting, scheduled and available timestamps, source provenance and immutable data-vintage identifiers. Where consensus, actuals and historical surprise dispersion are available, Sentinel measures standardised surprise and prior-period revisions. Actuals cannot be consumed before release; revisions cannot rewrite earlier decisions. Configurable pre-event blackout and post-event stabilisation windows vary by event importance. Event intelligence is integrated as a veto/WAIT layer in the guarded opportunity pipeline and never creates a trade instruction. Calendar/news feeds, authenticated provider independence, impact mapping, immutable storage and validated event-reaction models remain production integration work.


### Event reaction learning and validation

Sentinel can evaluate historical market reactions to event surprises for an exact instrument, asset class, event category, holding horizon and post-release reaction window. A chronological training block fits an auditable baseline relationship; the later holdout remains untouched and reports out-of-sample directional agreement, Wilson interval, mean absolute error against a zero-reaction baseline, and net reaction after supplied costs. Insufficient evidence remains inconclusive; weak out-of-sample results are rejected. The optional guarded-opportunity research gate blocks identity mismatches and withholds review when reaction evidence is rejected or insufficient. Learned reactions never create trade instructions or authorise orders. Repeated nested walk-forward validation, regime stability, multiple-testing correction, event-confounder controls and real point-in-time provider data remain required before production research use.


## Universal cross-system event validation

Repeated rolling walk-forward event research now applies a common, system-aware validation contract across all supported trading systems. It keeps system/instrument/category/horizon identities separate; tests regime stability; limits event-cluster dominance; compares event predictions with both zero-reaction and matched non-event controls; enforces point-in-time chronology; and reports a conservative multiple-hypothesis confidence adjustment. This remains research-only: no trade signal, order authority, live feed or provider integration. See `docs/universal-event-validation.md`.


### Cross-system repeated research validation

A shared research-validation gate now evaluates each specialist system independently across repeated chronological walk-forward folds, reports fold- and regime-level net performance, compares event observations with one-to-one matched non-event controls, and applies Holm family-wise multiple-testing correction across a declared candidate family. It supports Forex, binary options, sports betting, crypto, shares/stocks, ETFs, indices, precious metals, energy, agriculture, bonds, futures and options without pooling evidence across systems, instruments or horizons. Missing matched controls, insufficient regimes or missing candidate-family membership remain inconclusive; weak folds or failed regime stability are rejected. The validator consumes supplied evidence and does not generate forecasts, prove causality, or authorise orders. See [cross-system research validation](docs/cross-system-research-validation.md).


### Event reaction robustness extension

The event-reaction research path now has a repeated rolling-origin extension with exact instrument/system/category/horizon identity, regime checks using out-of-sample predictions, simultaneous-event cluster containment, matched non-event comparisons after costs, and a cluster-level one-sided sign test with Bonferroni family-wise correction. All 13 supported trading systems are covered by tests without pooling their samples. This is still research evidence only; cluster independence, provider provenance, control matching and the declared hypothesis family require independent governance. See [event reaction walk-forward validation](docs/event-reaction-walk-forward.md).


### Dedicated specialist risk gates

Specialist risk checks now use separate typed evidence contracts for ETFs (NAV/tracking/holdings/creation-redemption), indexes (breadth/concentration/basis), precious metals (real yields and contract terms), energy and agriculture (inventory/weather/supply and seasonal evidence), futures (first notice, delivery eligibility, roll and variation margin), and options (exercise, assignment, implied volatility, liquidity and maximum loss). Each system pauses independently on its own missing or breached evidence; account-wide loss and stale global evidence still trigger the shared halt. These gates remain non-executing and require authenticated, point-in-time provider adapters before production use.


### Authenticated provider-neutral market-data intake

A server-side feed intake boundary now verifies provider-authenticated messages against protected provider registration, server-owned independence groups and symbol allowlists. It checks receiver clock skew, feed latency, provider rate limits, sequence replay/gaps and quote integrity; repeated authentication failures halt the provider pending approved review. Invalid messages are blocked or quarantined, never replaced with invented prices. See [authenticated market-feed intake](docs/authenticated-market-feed-intake.md). This is not a connected live feed: provider-specific authentication, shared durable sequence/rate state, heartbeats, outage alerting, secrets and real provider adapters remain to be integrated.


### Fail-closed broker account reconciliation

A provider-neutral broker snapshot reconciliation core now compares authenticated account snapshots against Sentinel's expected balances, equity, margin, positions and order/fill state. It detects stale or replayed snapshots, identity mismatches, external/manual broker positions and orders, missing internal records, quantity/status/fill differences and cash or margin discrepancies. Unknown order outcomes remain fully risk-counted and block reconciliation until explicitly resolved. Even a successful reconciliation never authorises new exposure; broker connectivity, durable event sequencing, adapter authentication and live order submission remain unconnected and disabled. See [broker reconciliation](docs/broker-reconciliation.md).


### Ordered broker event integrity

Sentinel now validates authenticated broker event streams for acknowledgements, partial/full fills, cancellations, rejections, fees and referenced account adjustments. It enforces broker/account identity, contiguous sequence numbers, event chronology, freshness and idempotent replay handling. Conflicting replay, sequence gaps or malformed events halt stream acceptance. A PostgreSQL schema for durable per-account cursors and append-only raw event records is included in `migrations/002_sentinel_broker_events.sql`. The TypeScript gate is not yet connected to a production transactional store or a broker adapter, and it does not yet reduce events into live accounting balances/positions. See [broker event stream](docs/broker-event-stream.md).


### Broker event accounting projection

A deterministic broker-event accounting reducer now projects accepted acknowledgements, partial/full fills, cancellations, rejections, fees and referenced cash adjustments into internal order, fill, position, realised-P&L and currency-cash records. Exact replay is idempotent; conflicting replay, unknown orders, overfills, invalid transitions, currency mismatches and unsupported position adjustments halt the projection. This is a pure in-memory projection and is not yet wired to the transactional PostgreSQL event store or any live broker. Initial position arithmetic is limited to linear same-currency instruments; contract multipliers, FX conversion, inverse contracts, options, futures settlement, corporate actions and venue-specific netting require specialist adapters. See [broker event accounting](docs/broker-event-accounting.md).


### Durable broker event accounting boundary

A PostgreSQL transaction adapter now coordinates the raw append-only broker event, per-account stream cursor and accounting projection in one commit. It locks the cursor, verifies event ordering and replay fingerprints, then writes the event and projection atomically; a failed write must roll back the transaction. Migration 003 adds the per-account projection row. This adapter is covered by mock-transaction tests but is not yet connected to a deployed database or live broker. See [durable broker event accounting](docs/durable-broker-event-accounting.md).


### Durable accounting-to-broker reconciliation bridge

A new reconciliation bridge derives expected positions and orders from the durable accounting projection, then compares them against an authenticated broker snapshot. It maps Sentinel's acknowledged order state to the broker's open state and keeps snapshot sequence watermarks distinct from event-stream sequences. Cash, equity and margin require a separately verified valuation ledger: the current fill reducer does not yet book full trade principal or derive complete account valuation, so the bridge will not pretend its partial fee/cash projection is authoritative. Unknown exposure or any mismatch halts; even a clean reconciliation never authorises new exposure. See [durable broker reconciliation](docs/durable-broker-reconciliation.md).


### Verified account valuation and cash-movement ledger

A separate fail-closed ledger now records authenticated cash movements and independently verified position/FX valuation marks. It requires fresh marks for every configured position and fresh FX conversion for every non-account-currency cash balance before reporting a complete account valuation. It does not infer fill principal, derivative margin or cross-currency values from generic formulas; specialist broker/product adapters must supply those verified components. See [verified account valuation ledger](docs/verified-account-valuation-ledger.md).


### Specialist instrument accounting

A product-aware accounting layer now separates Forex lot/base-unit exposure, spot cash principal, CFD settlement, futures daily-variation economics, linear perpetual funding, option exercise/volatility evidence, and bond clean/dirty-price requirements. Fresh authenticated marks, itemised costs and independent FX conversions are required; unsupported models remain INCOMPLETE or HALT rather than being forced through generic arithmetic. The module is tested and documented in `docs/specialist-instrument-accounting.md`. It is not connected to a live broker, pricing provider or durable accounting database; options and bonds intentionally remain incomplete until their specialist evidence engines exist, and margin is not inferred.


### Specialist settlement and valuation primitives

Additional instrument-specific primitives calculate bond accrued coupon and dirty price under explicit ACT/360, ACT/365 or 30E/360 conventions; option intrinsic settlement only after expiry with cash versus physical delivery distinguished; futures daily variation cash from authenticated settlement marks; and validation of fresh authenticated venue margin requirements. They deliberately do not claim pre-expiry option fair value, complex bond pricing, independent margin calculation or delivery execution. See `docs/specialist-settlement.md`. These functions are not yet wired into the durable broker ledger or connected to live venue data; execution remains disabled.


Specialist position reconciliation now has a versioned event path into the account projection and broker snapshot comparison. Currency cashflow conversion uses explicit per-currency minor-unit precision and rejects values that would require silent rounding; it does not invent FX conversion rates. Specialist position evidence remains broker-authenticated input, not a position inferred from a valuation mark.

The specialist settlement event adapter now bridges Forex/spot fills and specialist cashflow calculations into the shared durable event stream using explicit currency precision; verified margin requirements enter as separate non-cash events.

Production integration foundations now include raw-body HMAC broker webhook authentication, account-bound signed ingress, a node-postgres transaction adapter, safe one-time account provisioning, and migration 004 for append-only event integrity. These are implementation foundations only; no broker, PostgreSQL host, credentials or runtime deployment is connected yet. See `docs/durable-broker-event-accounting.md` for the activation runbook.


### Historical event reconstruction

Point-in-time replay of what a specific instrument showed before, during and after an event, including median price moves and spread changes. Missing phases and unavailable historical observations are never invented. See [historical event reconstruction](docs/historical-event-reconstruction.md). The replay is descriptive, not causal proof or a trading signal.


### Cross-market event transmission

Sentinel can compare the same event across multiple instruments using each market's own calibrated factor exposures, report estimated contributions and unexplained residuals, and flag divergent reactions rather than forcing a single narrative. See [cross-market transmission](docs/cross-market-transmission.md). This is evidence-led attribution, not causal proof or a next-move prediction.


### Point-in-time forecast outcome evaluation

A forecast outcome evaluator now scores three-way UP/DOWN/FLAT probabilities only after the complete future horizon is observable. It rejects look-ahead chronology, mismatched identities, incomplete windows, malformed probabilities, missing evidence-vintage IDs and invalid costs. It reports Brier score, log loss, base-rate comparison, abstention, directional accuracy with Wilson confidence intervals, per-class reliability bins, multiclass calibration error, regime-separated cohorts and cost-adjusted hypothetical directional return. Cohorts remain separated by specialist system, asset class, instrument, exact horizon, model and calibration version; insufficient samples are explicitly labelled. This is evaluation infrastructure only, not a trained or live forecast, durable append-only storage, or order authorisation. See [forecast outcome evaluation](docs/forecast-outcome-evaluation.md).
