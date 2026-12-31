# Historical event reconstruction

## Purpose
Reconstruct what the market actually showed before, during and after one historical event for one exact instrument and asset class. This complements event-risk screening and event-reaction model validation; it does not replace either.

## Evidence contract
Every quote observation has a unique ID, exact instrument and asset class, phase, observed timestamp, availability timestamp, bid/ask, independent source groups and immutable vintage ID. The event itself also has a release timestamp and an availability timestamp. The replay is evaluated as of an explicit cutoff. Future or not-yet-available observations, stale quotes, wrong instruments, duplicate IDs, invalid spreads, and weak provenance are rejected. Missing phases return INCONCLUSIVE rather than being filled or assumed neutral.

## Reconstruction
The caller predefines PRE_EVENT, RELEASE and POST_EVENT windows. For each phase the engine calculates median mid-price, median spread, observation count and coverage timestamps. It then reports pre-to-release, pre-to-post and release-to-post price changes, plus spread expansion/contraction. Medians reduce sensitivity to isolated ticks but do not remove sampling or venue bias.

## Interpretation
Use this replay to ask what was observable before the catalyst, how price and liquidity reacted, whether the move persisted or reversed, and whether spread expansion made the apparent move untradeable. Compare across separate instruments only through an explicitly designed cross-market study. Keep each event vintage and source lineage immutable.

## Limits
The engine is descriptive, not causal. Concurrent releases, positioning, market regime, liquidity, venue differences and unrelated news can explain some or all of a move. Phase windows must be fixed before inspecting results. The replay does not train a model, forecast returns, authorise orders or establish profitability. Production use still needs licensed historical quote archives, point-in-time release calendars and independently verified source lineage.
