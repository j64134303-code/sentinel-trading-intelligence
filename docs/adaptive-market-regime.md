# Adaptive market-regime intelligence

The original compact regime classifier is retained for compatibility. The new `assessAdaptiveRegime` requires an explicit policy for the exact trading system and timeframe; it does not silently reuse Forex thresholds for crypto, equities, indices, binary products or other markets.

It validates chronological OHLCV bars, computes EMA separation normalised by ATR, path efficiency, ATR/price and a rolling historical volatility percentile. It distinguishes TRENDING, RANGING, VOLATILE, TRANSITIONAL and UNKNOWN and reports directional bias separately. Transitional and unknown states are not forced into a tradeable label.

Thresholds must be calibrated on the instrument, venue and timeframe using training data only, then frozen before held-out evaluation. The volatility percentile is relative to the supplied lookback, not an absolute forecast. This module does not fetch data, forecast future prices, or authorise orders.
