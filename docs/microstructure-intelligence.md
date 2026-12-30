# Venue-aware microstructure intelligence

Sentinel now has a venue-model-aware microstructure assessment in `src/market/microstructure-intelligence.ts`, integrated into the guarded opportunity pipeline.

## Market models are not interchangeable

- **Central limit order book (CLOB):** requires bid/ask depth, matching best quote, sequenced updates and a verified quote-currency-to-USD conversion before depth comparisons.
- **OTC quote stream:** analyses the broker's bid/ask and feed timing only. It does not invent a consolidated global Forex order book or market-wide depth.
- **Dealer market:** a dealer quote is not a central order book; the assessment carries an explicit caveat.
- **Auction market:** book metrics are not sufficient to infer auction imbalance. Venue phase-specific indicative prices and imbalance feeds remain a separate integration requirement.

## Measurements and protections

The validator calculates spread in basis points, visible depth in USD, depth imbalance, size-weighted microprice, aggressor-classified trade-flow imbalance, reference-price divergence and (when event-level updates are supplied) cancellation-to-addition ratio.

It rejects stale or delayed snapshots, inconsistent event/receive timestamps, crossed quotes/books, unsorted or invalid levels, quote/book mismatch, missing or discontinuous sequence numbers, insufficient depth, excessive intended-order participation, missing conversion rates, duplicate/invalid trades, invalid event streams and excessive reference divergence.

Cancellation-heavy event flow is only a review signal. It is not proof of spoofing, layering or manipulative intent. Trade-flow imbalance is only computed from classified aggressor-side volume; unknown aggressors are excluded. The current depth estimate is visible displayed depth, not hidden liquidity, queue priority or guaranteed executable size.

## Integration and limits

The guarded opportunity path combines the existing horizon, timeframe context and specialist asset evidence with microstructure checks. A hard microstructure failure blocks the opportunity; caution findings remain visible. This stage still only permits review and never authorises or submits an order.

Production adapters must supply venue-authenticated sequence semantics, snapshots plus incremental updates, checksum validation where offered, reconnect snapshot/replay, clock synchronisation, symbol/contract metadata, source ownership and currency conversion. The module does not connect to a live exchange or broker and its thresholds require venue-specific calibration. OTC FX depth cannot be inferred from one broker's quote stream.
