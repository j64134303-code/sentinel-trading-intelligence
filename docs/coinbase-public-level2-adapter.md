# Coinbase Exchange Public Level 2 Adapter

This adapter reconstructs one Coinbase Exchange product's public aggregated Level 2 book from protocol messages. It is a parser/state machine, not a running WebSocket client.

## Protocol handling

- Requests the public `level2` and `heartbeat` channels for one explicit product.
- Requires a full `snapshot` before applying `l2update` messages.
- Treats L2 update sizes as absolute replacement quantities; zero removes a level.
- Applies a batch atomically and validates the resulting non-crossed book.
- Tracks heartbeat sequence continuity separately from L2 updates. It does not pretend the L2 update payload carries a per-update sequence number.
- Halts and clears the local book on malformed messages, heartbeat sequence gaps, stale book/heartbeat, or socket disconnect. A new full snapshot is required to recover.
- Exposes sorted depth levels and marks the result as public unauthenticated TLS market data, never as a signed message.

## Trust boundary

Coinbase's public Exchange WebSocket endpoint is `wss://ws-feed.exchange.coinbase.com`. The WebSocket client/host must enforce TLS certificate validation and endpoint identity. The parser itself does not open a socket, validate TLS, verify a certificate, or cryptographically authenticate individual messages.

Do not pass this public feed into `AuthenticatedMarketFeedIntake` as `SIGNED_MESSAGE`, and do not weaken that existing signed-feed requirement. Public data is not independent confirmation from another vendor, and multiple Coinbase channels are not independent providers.

## Integration status

The adapter currently has no network runtime, durable feed cursor, automatic reconnect/backoff, operational metrics, or deployment. Its output is deliberately not a `PaperBookSnapshot` and cannot be submitted to the existing signed-depth paper trading service. A separately designed public-feed paper path must explicitly model this weaker transport trust, require independent quote sources for consensus, and remain paper-only.

Official protocol references:
- https://docs.cdp.coinbase.com/exchange/websocket-feed/overview
- https://docs.cdp.coinbase.com/exchange/websocket-feed/channels
