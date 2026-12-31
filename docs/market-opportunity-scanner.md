# Market opportunity scanner

The scanner is deterministic and explainable. It screens validated OHLC candles and a current bid/ask quote using EMA(9)/EMA(21) alignment, a five-candle breakout/breakdown confirmation, ATR-based stop distance, spread ceiling and quote freshness.

It returns WATCH with proposed entry, stop-loss and take-profit levels only when all checks pass. Otherwise it returns NO_TRADE with reasons. WATCH is not an order and is not a guarantee of profitability.

The heuristic score is a ranking aid, not a probability, win rate or expected return. The scanner deliberately does not calculate a position size: that requires account-specific contract specifications, leverage, currency conversion, margin, fees, slippage and a separately approved risk budget. No order placement is implemented.

## Account separation

Use separate credential records and environment labels for broker practice and live accounts. A live account may be monitored read-only; never reuse practice credentials against a live endpoint or vice versa. The live connector must not expose order mutation methods.

## Current limitations

- No broker has been connected in production.
- No real market quotes have been retrieved by this repository yet.
- Unit tests use synthetic fixtures and prove code behavior only.
- The heuristic has not been backtested or forward-tested and must not be described as profitable or validated.
