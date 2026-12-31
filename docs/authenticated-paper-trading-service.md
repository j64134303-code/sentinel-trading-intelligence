# Authenticated paper-trading orchestration

`SentinelPaperTradingService` composes the registered authenticated quote intake, independent-provider consensus, signed depth-book verification, top-of-book reconciliation, conservative IOC simulator, and a journal contract.

## Required sequence

1. Each provider quote is verified by `AuthenticatedMarketFeedIntake`; the registered provider group is assigned by the server-side registration, not trusted from the incoming message.
2. The service requires the configured minimum independent provider groups and assesses synchronized quote consensus for the requested symbol.
3. The depth book must come from one of those authenticated providers, match its event time, receive time and sequence, and carry its own signature over the canonical depth payload.
4. The best bid/ask must reconcile to that provider's authenticated quote within a configured deviation bound.
5. The book must have arrived before order submission. The paper simulator then applies bounded IOC fills, depth limits, adverse slippage and commission.
6. Only non-rejected results are passed to the journal. Journal failure is reported as unconfirmed; it is never represented as a durable execution.

## Journal adapter contract

A production journal implementation must atomically insert the complete result under a unique order ID and compare a canonical payload fingerprint on duplicate IDs. An identical retry may return `DUPLICATE`; a different payload for an existing order ID must be treated as an integrity conflict and must not be silently accepted. The repository currently defines this contract but does not connect it to a deployed PostgreSQL paper-trading journal.

## Operational boundaries

- This service does not create strategy signals or authorise strategies.
- It does not place broker orders or move money.
- It does not persist provider-intake sequence state across process restarts; the existing intake implementation is in-memory.
- It does not itself run a continuous feed consumer or reconnect loop.
- The journal interface is not a concrete database adapter yet.
- A valid simulated fill is not evidence of a real fill, profitability or 99% accuracy.
- Provider independence and signature key custody must be established by trusted operator provisioning outside this pure application layer.

Before a continuous paper-trading deployment, add durable provider sequence/rate-limit state, a transactional paper order/fill journal with idempotency and audit, provider-specific signed depth adapters, feed reconnect/heartbeat controls, clock synchronisation monitoring, and monitored service deployment.
