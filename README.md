# Sentinel Trading Intelligence

A broker-neutral, safety-first trading intelligence foundation. This repository is independent of NYX.

## Current scope
- Versioned TypeScript trading contracts.
- Multi-asset instrument specifications for Forex, metals, energy, agriculture, stocks, ETFs, indices, crypto, bonds, futures and options.
- Equity fundamentals data validation with source and freshness checks.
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
Live market feeds, deeper equity valuation (DCF, cash-flow forecasting, accounting-quality and peer-normalised models), corporate actions, multi-timeframe independent analysis, news/calendar ingestion, realistic broker-specific fills, broker demo adapter, position monitoring, and operator chat interface. These must be built and tested before any execution capability is considered.