# Cross-system rolling event-reaction validation

## Scope
This validator is deliberately generic across the platform's supported systems: FX, binary options, sports markets, crypto, shares, ETFs, indices, metals, energy, agriculture, bonds, futures and options. It does not pool them. Each result is locked to an exact symbol, asset-class/system identifier, event category, holding horizon, reaction window and model version. A one-minute result cannot be reused for a monthly or yearly horizon.

## Validation layers
- Expanding rolling-origin folds: each fold fits only on earlier observations and scores a later untouched window. A simultaneous event cluster is kept together at a fold boundary.
- Regime stability: trend, volatility and other supplied regimes are evaluated separately. A regime with too few samples is not silently treated as passing.
- Cluster controls: simultaneous releases share a cluster identity; a dominant cluster makes evidence inconclusive. Overlapping reaction windows are only accepted within the same contiguous cluster.
- Matched non-event controls: event returns are compared with matched non-event returns after each side's supplied costs. This reduces, but does not eliminate, background-market confounding.
- Multiple-hypothesis guard: the result reports a Bonferroni-adjusted family-wise alpha based on the declared number of hypotheses. It is a threshold disclosure, not a significance test or a guarantee against data mining.

## Multiple-testing correction
The validator aggregates matched event-minus-control net returns within each simultaneous-event cluster, applies a one-sided exact binomial sign test to the cluster effects, then applies Bonferroni correction using the configured number of hypotheses. The result exposes the raw sign-test p-value, Bonferroni-adjusted p-value, family-wise alpha and pass/fail outcome. This is a conservative direction-of-effect test, not a test of effect size; it assumes independent clusters and does not replace pre-registration or control of researcher degrees of freedom. If clusters are dependent or hypothesis counts are understated, the adjustment can still be misleading.

## Important limitations
The current implementation uses simple linear regression, threshold-based fold/regime checks and a cluster-level sign test. It does not yet calculate cluster-robust confidence intervals, bootstrap uncertainty, propensity matching, causal effects or a full correction across all adaptive research choices. The adjusted alpha is surfaced for the later inference layer and must not be misrepresented as a p-value result. Matched controls are supplied evidence and require point-in-time matching on volatility, liquidity, session, market regime and calendar conditions. Cluster labels, regime labels and control quality require independently verifiable provenance.

This research gate is not a trade signal, strategy approval, probability of profit or order authority. A ROBUST result only preserves an already eligible human review; it never creates an opportunity or submits an order. No live feed or production learning pipeline is connected by this module.
