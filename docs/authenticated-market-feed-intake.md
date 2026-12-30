# Authenticated market-feed intake

`src/market/authenticated-feed.ts` adds a provider-neutral server-side intake boundary. It accepts messages only from an enabled server-registered provider, derives the independence group from trusted registration (never from the incoming message), verifies a signed/authenticated payload through an injected verifier, restricts symbols, enforces provider rate and receive-latency limits, checks receiver clock skew and sequence continuity, then delegates quote freshness and bid/ask validation to the existing normalizer.

## Security boundary

- The `FeedAuthenticator` must verify the canonical payload using server-held credentials, certificate identity or a trusted edge-authentication assertion. Never accept a client-provided provider group or treat a plain API key string as proof of message integrity.
- For `MTLS_AT_EDGE` and `OAUTH2_AT_EDGE`, the trusted gateway must authenticate the connection and securely bind its verified identity to the provider ID passed to this service.
- Provider registration, independence groups, symbol allowlists and limits must come from protected server configuration.
- Authentication failures halt a provider after the configured consecutive threshold. Sequence gaps, replay, stale/delayed messages, invalid clocks, crossed prices and rate-limit breaches are blocked or quarantined; no fallback price is generated.
- A provider reset requires an approval reference. Production must validate that reference against an independently authenticated operator/approval service.

## Current limitations

The included runtime counters and sequence watermarks are in-memory and therefore are not safe across multiple workers, restarts or failover. Production must move them to shared atomic durable storage, use provider-specific sequence semantics (some feeds sequence per channel or connection, not per symbol), verify signed transport payloads with real key rotation/revocation, and add bounded network timeouts, backpressure, heartbeat/dead-man monitoring, provider outage alerts, rate-limit windows, clock synchronisation, TLS/mTLS termination, secrets management and independent source ownership review.

This is an intake/validation boundary, not a live provider adapter. No external market-data service, credential, feed connection or trading execution is configured. A valid message from one provider is not enough for a multi-source market decision; the existing quote consensus still requires independently governed source groups.
