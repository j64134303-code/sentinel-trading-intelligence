# Cross-market event transmission and price explanation

## Purpose
For a single event and point-in-time factor set, compare how multiple instruments reacted. Each market uses its own asset class, horizon, regime and calibrated factor sensitivities. This avoids assuming that one macro event moves every market in the same direction or magnitude.

## Evidence and calculation
Each factor observation includes a timestamp, availability time, immutable vintage and independent source groups. Each market observation includes its observed return, exact horizon, regime, calibration identity and sample count. For each supplied factor, estimated contribution is factor shock z-score multiplied by the market-specific beta in basis points per sigma. Contributions are summed, then compared with the observed return. The residual is explicitly reported.

## Interpretation
- Common drivers are factors represented across every market in the comparison.
- Divergent markets are those whose observed direction conflicts with estimated contributions or whose unexplained residual is material.
- A large residual means the explanation is incomplete; it is not permission to invent a story.
- Different instruments can react differently to the same event because of their exposures, liquidity, positioning, local supply/demand and market regime.

## Boundaries
This is conditional factor attribution, not causal proof. Betas can be confounded, correlated, unstable and nonlinear. The engine rejects stale/future evidence, weak source provenance, duplicate markets, missing exposures and excessive beta drift. It does not predict the next move, issue a trade signal or authorise orders. Forecasting requires separate chronological walk-forward validation against a base-rate benchmark, exact instrument/horizon calibration, transaction costs and regime stability.
