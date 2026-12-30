# Cross-market macro intelligence

Sentinel's macro engine estimates how validated macro-factor shocks may transmit into a specific instrument over a specific holding horizon. It is a factor-exposure and scenario engine—not a news summariser, causal oracle, trained forecasting model or trade instruction.

## Factor network

The factor vocabulary covers:
- Monetary policy expectations, real yields, inflation expectations and central-bank liquidity.
- US dollar strength and currency conditions.
- Global growth, China growth and employment.
- Credit spreads and fiscal stress.
- Energy and broader commodity supply shocks.
- Global liquidity, risk appetite, volatility and geopolitical risk.

Illustrative transmission pathways to investigate (not fixed laws):
- Policy-rate repricing can move front-end yields, currency differentials, discount rates and funding costs.
- Real-yield changes can affect precious metals and long-duration assets, but safe-haven demand, central-bank purchases and positioning can dominate.
- USD repricing can alter FX pairs, dollar-denominated commodity prices, foreign-currency debt burdens and global funding conditions.
- Energy supply shocks can affect inflation expectations, transport costs, producer margins, commodity curves and rate expectations.
- Growth surprises can shift cyclical equities, industrial commodities, credit spreads and sovereign yields.
- Credit stress and volatility shocks can create correlated deleveraging, liquidity withdrawal and cross-asset contagion.
- Crypto can respond to global liquidity and risk appetite, but venue flows, leverage, token-specific events, network incidents and crypto-native positioning can overwhelm macro signals.

These are hypotheses to measure, not deterministic directional rules. The same shock can have different effects by country, instrument, regime and horizon.

## How the engine works

1. Each macro observation has a factor name, current and prior standardised shock, observation timestamp, explicit data-vintage identifier and independent source-group provenance.
2. Each instrument has factor exposures bound to the exact symbol, asset class, holding horizon, model version and one joint calibration-group ID. Exposure includes current and prior beta, sample count, calibration time, validation time and regime ID. Betas from another symbol, horizon, model version or calibration group are rejected.
3. Required factors must have fresh observations and validated exposures. Duplicate factors, stale inputs, insufficient independent source groups, under-sampled/stale calibration, extreme out-of-model shocks and inconsistent vintages fail closed. A rapid but still in-range macro repricing is a caution requiring review rather than automatically discarded as impossible.
4. Contributions are computed as standardised factor shock multiplied by the calibrated instrument return sensitivity in basis points per one-sigma move. The aggregate is a conditional model estimate, not a forecast guarantee.
5. Factor contributions that offset one another reduce confidence. A changed regime ID or material beta drift creates a caution and the guarded opportunity pipeline returns WAIT.
6. Explicit stress scenarios reprice the instrument using supplied factor shocks and validated exposures. Missing factor exposure or out-of-policy scenario shock blocks the scenario assessment.
7. The guarded opportunity integration requires matching symbol, asset class and holding horizon. A macro block blocks the opportunity; macro caution withholds review. The result never authorises an order.

## Asset-class distinctions

- **Forex:** model relative rate expectations, real-rate differentials, inflation/employment surprises, USD and currency-specific fiscal/central-bank risks. A broad USD factor is not a substitute for both currencies' own policy and local risks.
- **Bitcoin and crypto:** add global liquidity, real yields, USD and risk appetite, but retain separate spot/perpetual basis, funding, liquidation, venue concentration, network and token-event intelligence. Macro does not replace crypto-native evidence.
- **Precious metals:** distinguish real yields, USD, official-sector demand, physical flows and safe-haven/geopolitical demand.
- **Energy:** distinguish demand/growth from supply disruptions, inventories, weather, transport and curve/delivery effects.
- **Agriculture:** weather, crop conditions, inventory-to-use, export policy and seasonal calendars are often more important than generic global growth.
- **Stocks and ETFs:** separate discount-rate, earnings/growth, sector, credit and liquidity exposures; ETFs require constituent and holdings look-through.
- **Indices:** account for breadth and concentration; an index-level macro beta can conceal very different constituent exposures.
- **Bonds:** separate nominal rates, real rates, inflation compensation, curve slope, duration, convexity, credit and fiscal risk.
- **Futures:** distinguish underlying macro drivers from contract month, basis, roll, inventory and delivery.
- **Options:** macro factors affect both underlying price and volatility surface; this module is only one input and must not replace option-specific Greeks, skew, term structure, exercise and assignment risk.
- **Binary options and sports betting:** do not treat as ordinary macro asset classes. Their product, payout, settlement, jurisdiction and event-integrity gates remain separate.

## Competitor lessons and failure controls

The architecture borrows factor decomposition and scenario analysis from institutional portfolio risk practice, but guards against common failures:
- A single global beta is not applied to every asset or horizon.
- Historical relationships are regime-dependent and can reverse.
- Macro observations are point-in-time; revised data must not be backfilled into historical decisions.
- Source labels alone do not prove independence.
- Missing required factor coverage is not treated as zero exposure.
- Correlated macro factors are not counted as independent votes; confidence is deliberately reduced when contributions offset.
- A scenario is conditional sensitivity, not a probability or prediction.
- The engine does not infer causality from correlation and does not allocate capital.

## Remaining production requirements

The module is currently a deterministic, tested calculation framework. It is not connected to a live economic calendar, yield curve, central-bank expectations, inflation, growth, credit, commodity, FX or crypto data feed. Production requires:
- Point-in-time data vintages and revision history.
- Signed/provider-authenticated provenance and independently governed source groups.
- Country, currency, sector and instrument-specific factor mappings.
- Rolling and regime-conditioned exposure estimation, robust standard errors and uncertainty intervals.
- Out-of-sample and walk-forward calibration by instrument and holding horizon.
- Factor collinearity and multiple-testing controls.
- Event surprise normalisation, market expectation consensus and release-time handling.
- Missing-data, holiday, time-zone and market-close alignment.
- Scenario calibration, independent model validation and monitoring for beta drift.
- Durable model registry and versioned policy approval.

All outputs remain review-only. Live order submission remains disabled.
