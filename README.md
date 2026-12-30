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
