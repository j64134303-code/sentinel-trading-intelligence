# Strategy performance analytics

This module converts a closed, chronologically ordered trade ledger into descriptive performance evidence. It is deliberately separate from strategy selection, allocation and execution.

## Measures
- Gross P&L, total recorded costs, net P&L and net return.
- Equity-curve maximum drawdown after each closed trade.
- Win rate with a 95% Wilson interval (descriptive binomial interval).
- Average win/loss, expectancy per trade, profit factor and payoff ratio.
- Trade-level Sharpe and Sortino diagnostics.
- Optional same-window benchmark excess return.

## Fail-closed rules
Malformed or duplicate trade IDs, overlapping/out-of-order trades, non-finite values, negative costs, inconsistent gross-minus-costs P&L, invalid benchmarks, excessive history size and invalid policy block the report. A below-minimum sample is INCONCLUSIVE, never PASS. A drawdown above policy is FAIL.

## Statistical limits
Sharpe and Sortino are explicitly per-trade, not annualized. Trades can have unequal holding periods and serial dependence; these metrics must not be compared across unlike strategies or interpreted as annualized risk-adjusted returns. The Wilson interval covers win rate only, not expectancy or profitability. A no-loss sample returns a null profit factor rather than infinity. Zero-variance or insufficient samples return null risk ratios.

The module relies on the completeness of supplied closed-trade records. It does not reconstruct missing fills, funding, swaps, borrow, taxes, dividends, corporate actions or cash flows. Benchmark return must cover the same period, currency and cash-flow convention. PASS means only that this configured descriptive assessment passed; it does not authorize capital allocation or live execution.
