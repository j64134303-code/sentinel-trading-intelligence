# Cross-system repeated research validation

This shared research gate applies separately to Forex, binary options, sports betting, crypto, shares/stocks, ETFs, indices, precious metals, energy, agriculture, bonds, futures and options. A result is keyed to one exact system, symbol, holding horizon and model version. Evidence cannot be pooled across systems or horizons to manufacture a pass.

## Controls
- Repeated chronological walk-forward folds; each validation window must follow its own training cutoff and cannot overlap another validation window.
- Net outcomes are evaluated fold by fold, against a zero-prediction error baseline. A positive aggregate cannot conceal a negative fold.
- Regime-specific results are reported and every sufficiently sampled regime must meet the configured floor.
- Event and non-event observations require explicit cluster/match identifiers. Each matched pair must be unique and one-to-one; incomplete or repeated pairs do not increase the effective comparison count.
- Candidate significance is adjusted with Holm's step-down family-wise error procedure across the declared research family. Missing family membership is inconclusive.
- Invalid chronology, duplicated observations, stale evidence and malformed policy fail closed.

## Correct interpretation
This is a reusable validator, not a trained strategy, feed adapter, statistical experiment runner or causal model. It evaluates supplied walk-forward and matched-control evidence. Regime labels, p-values, event clusters and matching logic must be preregistered and traceable to point-in-time data. Holm correction cannot fix undisclosed experiments. A passing result is not a probability of profit and never authorises an order.

## Market-specific evidence remains mandatory
The same validation structure is applied separately, but the underlying evidence and cost model must remain specialist: FX rollover and session liquidity; crypto funding, venue and network risk; equity corporate actions, earnings and borrow; ETF NAV/tracking/creation-redemption; index breadth and futures basis; metal real yields and basis; energy/agriculture inventory, weather, seasonality and delivery; bond duration/convexity/credit; futures rolls and notice dates; option Greeks, volatility surface, exercise and assignment; binary expiry/payout/settlement; and betting odds, event integrity, operator and jurisdiction. The shared validator does not replace these domain controls.

## Still required before production
Authenticated immutable data vintages, independently verified source ownership, point-in-time corporate actions/calendars, realistic fill-level costs, robust cluster- and serial-correlation-aware inference, pre-registered experiment families, independent review, durable audit, production monitoring and broker gateway enforcement. No live execution is enabled.
