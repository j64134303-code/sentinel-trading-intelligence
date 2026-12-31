# Free Global Resource Audit for Sentinel

Audit date: 2026-12-31

This is a research catalogue, not a claim that every source is production-ready or commercially licensed. Free tiers, endpoints, quotas, market coverage, and terms can change. Re-check the provider's own documentation and terms before every integration or deployment.

## Adoption rules

1. Prefer official exchange, regulator, central-bank, government, and issuer sources for facts they publish.
2. Preserve source identity, legal entity, upstream vendor, timestamp, revision/vintage, licence/terms, and retrieval time. Two APIs that redistribute the same upstream feed are one source group, not independent confirmation.
3. Never treat a free tier as guaranteed uptime, institutional depth, exchange-certified timestamps, or commercial redistribution rights.
4. Separate delayed/historical research data from live decision data. Label each dataset with its actual delay and permitted use.
5. Store raw immutable observations and point-in-time revisions. Never backfill a revised macro value into a historical simulation as if it were known then.
6. Use rate limits, caching, backoff, provider health checks, checksums, and clear outage states. No silent substitution of missing data.
7. Add a provider only after schema, provenance, freshness, sequence, licensing, and failure-mode tests pass.
8. No live trading authority is granted by any data integration.

## High-value free and open resources

### Trading engines and execution research

| Resource | Useful capability | Sentinel adoption decision |
|---|---|---|
| NautilusTrader — https://nautilustrader.io/docs/latest/ | Event-driven multi-asset engine; shared architecture for backtest, sandbox and live; simulated execution and reconciliation concepts. | Benchmark event ordering, clock, order-book, fill, fee, latency and recovery semantics. Do not transplant its runtime without a measured need; Sentinel's core remains TypeScript. |
| QuantConnect LEAN — https://github.com/QuantConnect/Lean | Open-source event-driven research and trading engine; multi-asset models; Apache-2.0 repository licence. | Benchmark asset models, brokerage abstractions, portfolio accounting and test design. Review dependencies and each data-provider licence separately. |
| Freqtrade — https://www.freqtrade.io/ | Open-source crypto research/backtesting framework and strategy tooling. | Use as a crypto-specific benchmark; do not assume its assumptions fit FX, equities, options or other venues. Review project licence before copying code. |
| Hummingbot — https://hummingbot.org/ | Open-source crypto market-making and connector concepts. | Benchmark venue connector resilience, order-book handling and market-making risk; do not import market-making strategies without venue-specific validation. |
| hftbacktest — https://github.com/nkaz001/hftbacktest | Order-book/tick-level execution simulation research. | Benchmark queue, latency and fill assumptions; verify current maintenance and licence before adoption. |

Official references:
- NautilusTrader overview and architecture: https://nautilustrader.io/docs/latest/concepts/overview/ and https://nautilustrader.io/docs/latest/concepts/architecture/
- NautilusTrader backtesting and live differences: https://nautilustrader.io/docs/latest/concepts/backtesting/ and https://nautilustrader.io/docs/latest/concepts/live/
- LEAN source and licence: https://github.com/QuantConnect/Lean and https://github.com/QuantConnect/Lean/blob/master/LICENSE

### Free public data and research sources

| Source | Data/use | Important limitation |
|---|---|---|
| Coinbase Exchange public WebSocket — https://docs.cdp.coinbase.com/exchange/websocket-feed/overview | Public real-time crypto trades, ticker and Level 2 order-book channels; no authentication for the public market-data feed. | Coinbase venue only, not global crypto consensus. Handle sequence gaps, reconnects, snapshots and market-data terms. |
| SEC EDGAR APIs — https://www.sec.gov/search-filings/edgar-application-programming-interfaces | Public submissions and XBRL company facts; SEC says data.sec.gov APIs require no API key. | US issuer coverage; filing publication time is not the same as period-end/economic event time. Use a descriptive User-Agent and comply with fair-access rules. |
| FRED / ALFRED — https://fred.stlouisfed.org/docs/api/fred/ | Macroeconomic time series and historical data vintages/revisions. | API key required. Preserve vintage/release dates; macro series have different frequencies and publication lags. |
| U.S. Treasury Fiscal Data — https://fiscaldata.treasury.gov/api-documentation/ | Official US debt, cash, receipts/outlays, auction and yield-related datasets. | US government scope; understand each dataset's publication schedule and units. |
| U.S. EIA Open Data — https://www.eia.gov/opendata/ | Energy, petroleum, natural gas, electricity and inventory/outlook datasets. | Mostly US-centric; scheduled releases and revisions matter. Free API key may be required for some endpoints. |
| ECB Data Portal — https://data.ecb.europa.eu/ | Euro-area rates, FX reference rates, banking and macroeconomic series. | Official reference/statistical data, not executable FX quotes or tick data. |
| World Bank Indicators — https://datahelpdesk.worldbank.org/knowledgebase/topics/125589-developer-information | Long-horizon country and development indicators. | Low frequency; useful for structural research, not intraday signals. |
| IMF Data — https://www.imf.org/en/Data | International macro/financial datasets. | Coverage and update cadence vary by dataset; verify terms and metadata. |
| Bank of Canada Valet API — https://www.bankofcanada.ca/valet/docs | Exchange rates, interest rates and economic data. | Official Canadian data; daily reference rates are not live execution quotes. |
| Signal Lab catalogue — https://signal-lab.qdt.ai/free-datasets | Discovery index for thousands of free/free-tier finance, macro, energy, agriculture and alternative-data sources. | Discovery only, not an authoritative source. Independently verify each provider, licence, limits, and upstream provenance. |

### Market-data APIs to evaluate, not blindly trust

- Alpha Vantage: https://www.alphavantage.co/documentation/ — free access is rate-limited; its free tier is not a substitute for institutional real-time feeds.
- Twelve Data: https://twelvedata.com/documentation — free credits and symbol/endpoint limits apply; check plan and exchange licensing.
- yfinance: https://github.com/ranaroussi/yfinance — useful for exploratory historical research, but it is an unofficial Yahoo Finance interface; do not assume commercial redistribution rights, guaranteed availability, or real-time quality.
- Public exchange feeds: evaluate only for the venue and products actually covered. A crypto exchange feed cannot validate a forex quote, and a single venue cannot establish market-wide consensus.

## Research and model-quality resources

- Bailey et al., Probability of Backtest Overfitting: https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2326253
- Deflated Sharpe Ratio: https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2460551
- López de Prado, Advances in Financial Machine Learning (book/reference; not assumed free): use published papers and open material where legally available.
- QuantStats: https://github.com/ranaroussi/quantstats — performance and drawdown analysis; verify licence and metrics against independent calculations.
- Riskfolio-Lib: https://github.com/dcajasn/Riskfolio-Lib — portfolio optimisation and risk measures; use as an offline benchmark, not an autonomous risk authority.
- QuantLib: https://www.quantlib.org/ — derivatives and fixed-income pricing primitives; instrument conventions and model assumptions still require specialist review.
- scikit-learn: https://scikit-learn.org/ — standard ML validation and preprocessing tools; use time-aware validation and prevent leakage.
- MLflow: https://mlflow.org/ — experiment tracking/model lineage; self-hosting has operational costs even when software is free.

## Recommended integration order

1. **Free public crypto feed pilot:** Coinbase public WebSocket for one venue, read-only, with snapshot recovery, sequence-gap detection, heartbeat monitoring, raw event persistence, and no live order path. This tests the live ingestion lifecycle without broker credentials.
2. **Official macro/filings research:** FRED/ALFRED, SEC EDGAR, ECB, Treasury and EIA adapters with vintage-aware storage and release calendars. Treat each as a separate evidence domain.
3. **Historical benchmark harness:** compare Sentinel's own event-driven backtest semantics with NautilusTrader/LEAN and specialist tools using identical point-in-time datasets, fee assumptions, spread, slippage, latency and corporate-action treatment.
4. **Independent data-source registry:** map every provider to its actual upstream owner and venue. Count independence by underlying source, not API brand.
5. **Durable paper operation:** persist feed events, sequence cursors, decisions, paper orders, fills, fees and checkpoints transactionally; recover and reconcile after restart before any long-running paper trial.
6. **Strategy evidence:** pre-register hypotheses, keep chronological untouched holdouts, control multiple testing, stress realistic costs, evaluate calibration and net returns by exact market/instrument/timeframe/regime, and quarantine deteriorating models.

## What free resources cannot provide

Free sources do not guarantee global consolidated order books, institutional FX liquidity, full-depth exchange feeds across all asset classes, reliable tick history for every market, exchange redistribution rights, production SLAs, low-latency co-location, or a profitable strategy. Some instruments require licensed feeds or broker/exchange agreements. Sentinel must report coverage gaps and abstain rather than fabricate or extrapolate.

## Current Sentinel boundary

This catalogue does not connect any provider, change strategy decisions, enable live trading, or claim predictive accuracy. Provider adapters must be implemented and tested individually. Existing paper execution remains simulation-only; no broker order submission is enabled.
