# OANDA v20 read-only connector

This connector is the first external broker integration foundation. It supports explicit PRACTICE and LIVE_READ_ONLY environments and exposes only three read operations: account discovery, account summary, and pricing. It has no order submission, modification, cancellation, funds transfer, or withdrawal method.

## Official endpoints

- Practice REST API: https://api-fxpractice.oanda.com
- Live REST API: https://api-fxtrade.oanda.com
- Official API guide: https://developer.oanda.com/rest-live-v20/introduction/

The connector uses HTTPS Bearer-token authentication and GET requests only. OANDA access depends on the account type and OANDA division; a valid account and API entitlement are required. Availability in a user's jurisdiction must be confirmed with OANDA.

## Configuration

Inject the API token at runtime from a protected secret store. Never commit it, place it in a browser bundle, print it in logs, or paste it into chat.

Construct a client with:
- `environment: "PRACTICE"` for a demo account; or
- `environment: "LIVE_READ_ONLY"` for live-account observation only.
- `token`: runtime-injected OANDA API token.
- optional `timeoutMs`: 100–30,000 ms.

The client validates account identifiers, instrument lists, account identity, numeric account fields, bid/ask liquidity, HTTP errors, rate limits and timeouts. It never retries automatically. Credentials are not included in errors.

## Current boundary

This connector is code-only until credentials are configured in a protected runtime and a real account request succeeds. Unit tests use mocked HTTP responses and do not prove a live OANDA connection, account eligibility, market availability or order execution.

Live environment access is read-only. All order execution remains disabled. Trade recommendations must be generated separately by Sentinel's validated opportunity and risk pipeline; a price response alone is not a recommendation.
