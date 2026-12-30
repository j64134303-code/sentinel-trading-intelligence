# Sentinel Trading Intelligence

A broker-neutral, safety-first trading intelligence foundation. This repository is independent of NYX.

## Current scope
- Versioned TypeScript trading contracts.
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
Live market feeds, multi-timeframe independent analysis, news/calendar ingestion, backtesting, walk-forward validation, broker demo adapter, position monitoring, and operator chat interface. These must be built and tested before any execution capability is considered.