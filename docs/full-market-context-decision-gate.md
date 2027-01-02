# Full market-context decision gate

The full-context decision route is the conservative integration point for market-driver, adaptive-regime, swing-structure/liquidity, venue microstructure, and portfolio risk evidence.

## Required binding

- One instrument and one decision timestamp across quote, driver, microstructure, and portfolio evidence.
- A regime policy bound to the expected trading system and timeframe.
- Chronological OHLC candles sufficient for regime and structure analysis.
- Fresh microstructure evidence. OTC/dealer quote streams are not treated as a consolidated central order book.
- Calibrated, provenance-backed market-driver evidence.
- A portfolio snapshot evaluated at the same timestamp.

## Decision behavior

The route fails closed on missing, stale, mismatched, uncalibrated, or non-ready evidence. Transitional regimes and directional conflicts produce WAIT. It delegates final signal/risk checks to the existing core decision engine and portfolio guardian.

This route is a decision assessment only. It never submits orders and does not establish forecast accuracy. It does not claim that market-driver associations prove causality. Only chronological out-of-sample and forward evaluation can establish predictive performance.
