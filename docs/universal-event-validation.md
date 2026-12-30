# Universal cross-system event research validation

## Scope
This validator is system-aware across Forex, binary options, sports betting, crypto, shares/stocks, ETFs, indices, precious metals, energy, agriculture, bonds, futures and options. It does not pool observations across systems, instruments, asset classes, event categories, holding horizons or reaction windows. A system's sample contract is deliberately generic enough for specialist data adapters, while exact identity matching prevents accidental cross-market reuse.

## Validation controls
- Repeated chronological rolling-origin folds: each fold fits only on its earlier training window and evaluates on the immediately later, untouched validation window.
- Regime stability: forward directional performance and net reaction are reported separately for each supplied regime; weak or undersampled regimes cannot be hidden by a strong aggregate.
- Event clustering: each event carries a cluster ID; a concentration limit rejects samples dominated by one event cluster.
- Matched non-event controls: the predicted event response must beat both a zero-reaction baseline and the matched-control residual baseline.
- Point-in-time integrity: outcomes and matched controls must be available only after the complete reaction window; event windows cannot overlap; event IDs and vintages are retained.
- Multiple-testing caution: reported confidence level applies a conservative Bonferroni adjustment based on the configured hypothesis count. It is not a substitute for a registered research plan or independent replication.
- Exact identity: system, symbol, asset class, category, holding horizon, reaction window and model version must match.

## Interpretation
INSUFFICIENT history/regime coverage returns INCONCLUSIVE. Identity, chronology, data or cluster-integrity defects return REJECTED. Weak walk-forward, matched-control or regime results also return REJECTED. VALIDATED means only that the supplied research evidence passed configured diagnostics; it does not establish causality, profitability, strategy approval or execution permission. Both learnedReactionIsTradeSignal and orderAuthorised are always false.

## Production requirements
Every system still needs its own verified historical provider adapters, point-in-time consensus and event vintages, event taxonomy, venue-aware prices and costs, settlement/payout conventions, independently governed regime and cluster definitions, robust matched-control construction, signed provenance, reproducible experiment registry, and independent walk-forward replication. Binary options and sports betting require jurisdiction/operator/product legality and verified settlement data; this research module does not make either product lawful or suitable. No live feed, broker, betting operator, or order gateway is connected by this module.
