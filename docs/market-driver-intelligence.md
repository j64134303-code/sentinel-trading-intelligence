# Market driver intelligence

Sentinel now has a versioned-in-code research layer that makes each asset class study its own economic, fundamental, physical, positioning, liquidity and market-structure drivers rather than relying on one generic market explanation.

## Coverage

- **Forex:** relative monetary policy, real rates, inflation, employment, growth, fiscal risk, currency strength, positioning, liquidity and carry.
- **Precious metals:** real yields, currencies, inflation, policy, safe-haven/geopolitical demand and physical supply.
- **Energy:** supply/demand, inventories, production, weather, geopolitics, transport/storage, trade policy, curve and expiry.
- **Agriculture:** weather, crop supply, inventories, seasonality, trade policy, logistics and delivery.
- **Individual stocks:** earnings, guidance, cash flow, valuation, sector rotation, corporate actions, dividends and liquidity.
- **ETFs:** fund flows, underlying basket, NAV, tracking, breadth and liquidity.
- **Indices:** constituent breadth, concentration, earnings, rates, sector rotation and volatility.
- **Bonds:** yield curve, real rates, inflation, duration, convexity, credit, fiscal supply and liquidity.
- **Futures:** underlying physical drivers, basis/carry, open interest, expiry, roll and delivery.
- **Options:** implied/realised volatility, skew, term structure, Greeks, dividends, positioning and expiry.
- **Crypto/Bitcoin:** network activity, token supply/unlocks, on-chain flows, governance, regulation, venue/counterparty, funding/basis and liquidity. Bitcoin-specific issuance/miner/halving controls remain in the crypto profile.

## How analysis works

Each driver has an explanation, a transmission path, required evidence and supported holding horizons. Inputs must be point-in-time available, fresh, independently sourced, matched to the instrument/horizon/current regime and supported by enough calibration history. The engine computes conditional historical factor contributions in basis points, then measures gross impact, net impact and disagreement.

A factor contribution is **not causal proof**. Macro relationships change, correlations can reverse and shocks can interact. Missing drivers reduce readiness; stale, duplicated, future-dated, uncalibrated, cross-regime or extreme observations block the assessment. Conflicting drivers are surfaced rather than averaged into false certainty.

## Time horizons

The research taxonomy separates seconds-to-minutes, intraday, days-to-weeks and months-to-years. A driver is only included where the registry says it is relevant. The sensitivity must still be calibrated to the exact instrument, horizon and regime; the engine cannot reuse a daily beta for a one-minute decision.

## Boundaries and next evidence requirements

This is an analytical contract and deterministic validation layer, not a live macro/news/weather/on-chain/fundamental data service, trained causal model, predictive guarantee or trading signal. Production-grade coverage still requires licensed and authoritative data adapters, point-in-time historical vintages, source lineage, instrument-specific regime/horizon calibration, interaction/nonlinear models, structural-break detection, walk-forward and stress validation, and independent research review. No order is authorised.
