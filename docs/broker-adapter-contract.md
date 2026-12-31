# Provider-neutral broker adapter contract

The versioned contract lives in `src/execution/broker-adapter-contract.ts`.

## Design

A provider adapter translates provider-specific REST, WebSocket, webhook or FIX messages into Sentinel's normalized, versioned broker event and account snapshot contracts. Provider SDK objects, credentials and raw secrets must not leak into shared portfolio or decision logic.

Authentication is declared per provider: HMAC webhook, OAuth2, API key, mutual TLS or FIX session. A provider that only supports REST/OAuth is valid; it is not required to implement webhook or FIX behaviour.

## Mandatory adapter declarations

Each adapter declares:
- Stable broker identity and contract version.
- Actual transports and authentication methods.
- Supported asset classes.
- Account snapshot, event, fill, fee, cash movement, specialist-position, open-order and independent-valuation capabilities.
- Sequence semantics: contiguous sequence, durable watermark, or no event stream.
- `orderSubmission: false`.

Invalid combinations fail descriptor validation. For example, fills and fees require event support; event support requires a sequence or durable watermark; HMAC webhook and FIX session authentication require their matching transport.

## Runtime boundary

Before reads, callers validate that the account's broker identity matches the adapter, the credential reference is an opaque server-side reference, the request timestamp is valid, and timeout is bounded. Secrets and access tokens are never part of the adapter descriptor or read context.

Adapter methods are read-only:
- `readAccountSnapshot`
- `readEvents`
- `checkConnection`

There is deliberately no submit, amend or cancel method. This prevents a provider connector from becoming a trading authority. Future execution must be a separately reviewed gateway, and must call durable reconciliation readiness and the order safety gate immediately before any approved command. That gateway does not exist in this build.

## Fail-closed behaviour

- Unsupported capability -> explicit unsupported result; never infer capability.
- Missing event sequence/watermark -> event ingestion is not accepted.
- Account mismatch -> reject before provider read.
- Authentication failure, rate limit, timeout or provider outage -> no trading readiness.
- Provider payloads must be mapped and validated before entering the normalized event/snapshot ingestion path.
- Retries are permitted only for idempotent reads, with bounded backoff and provider rate-limit respect.
- Do not log credentials, access tokens, signatures, raw private account payloads or unnecessary personal data.

## Tests and limits

`tests/broker-adapter-contract.test.ts` covers provider capability declarations, OAuth/REST without webhook assumptions, sequence requirements, account scoping, bounded timeouts, secure credential references and the prohibition on adapter order authority.

This is a contract and validation layer, not a connected provider. No broker credentials, live account, sandbox account, database or deployment are configured by this change. Provider-specific adapters and conformance tests remain separate work.
