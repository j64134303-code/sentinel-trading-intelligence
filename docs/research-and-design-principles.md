# Research and design principles

Sentinel borrows engineering patterns, not trading claims or copied strategies, from established open-source systems such as Freqtrade.

## Practices worth adopting
- Explicit entry, exit, sizing, stop and order lifecycle callbacks.
- Separate backtesting, dry-run/forward testing and live operation.
- Clear monitoring, logs, APIs and operational controls.
- Strategy versioning and measurable promotion criteria.
- Independent risk checks before execution.

## Failure modes to actively test against
1. Look-ahead bias: historical calculations must never read future candles.
2. Optimisation overfit: parameter tuning must be separated from untouched out-of-sample data.
3. Unrealistic fills: model spread, commissions, slippage, latency, partial fills and rejected orders.
4. Backtest/live divergence: compare signal timing and fill assumptions in forward tests.
5. Data defects: reject stale, duplicated, missing, reordered or divergent prices.
6. Strategy decay: monitor expectancy, drawdown and regime dependence; suspend deteriorating strategies.
7. Operational failures: handle broker timeouts, unknown order state, reconnects and duplicate submission safely.
8. Risk concentration: assess correlated exposure across instruments and accounts.
9. Unsafe scaling: no martingale, loss-chasing, hidden leverage or automatic risk escalation.
10. False certainty: a model score is not a calibrated probability unless validated as one.

## Promotion policy
A strategy moves through research, backtest, out-of-sample, walk-forward, demo and approval. Passing a software test is not evidence of profitability. Live execution remains disabled until broker-specific controls, reconciliation, security and demo evidence are independently reviewed.

## Reference reading
- Freqtrade Strategy Quickstart: https://www.freqtrade.io/en/stable/strategy-101/
- Freqtrade Backtesting: https://www.freqtrade.io/en/stable/backtesting/
- Freqtrade Lookahead Analysis: https://www.freqtrade.io/en/latest/lookahead-analysis/
- Freqtrade Bot Basics: https://www.freqtrade.io/en/stable/bot-basics/