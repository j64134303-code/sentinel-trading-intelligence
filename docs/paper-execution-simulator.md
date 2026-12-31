# Live-feed paper execution simulator

This module provides a deterministic, paper-only IOC execution simulation against a timestamped multi-level order-book snapshot.

## What it models

- Buy orders consume asks; sell orders consume bids.
- Multiple visible levels are walked in price order, up to a configured level limit.
- Every fill applies adverse slippage and commission.
- A bounded limit price is enforced after slippage; the simulator never fills beyond the order's limit.
- Available displayed depth caps fills. Partial fills are represented explicitly and the remaining IOC quantity is cancelled.
- Snapshot identity, symbol, sequence, event/receive chronology, freshness, sorted levels, quantities and policy bounds are validated.
- The book must have been received before order submission, preventing the simulator from using future information.

## What it does not model

This is not a live broker adapter, exchange matching engine or guarantee of executable fills. It does not model queue position, hidden liquidity, market impact beyond the configured adverse-slippage assumption, venue-specific fee schedules, network jitter distribution, exchange rejects, order amendments, or persistence/idempotency across restarts. It must not be used to claim live execution quality. Passive limit orders are intentionally not simulated by this IOC-only module.

## Safety boundary

Every result has `isPaperOnly: true` and `canSubmitLiveOrder: false`. No broker call, order submission, account balance movement or real-money action is possible through this module. A future paper-trading service must add durable order/event storage, live provider adapters, latency observations, reconciliation, and independent operational kill switches before it can be considered an operational paper environment.
