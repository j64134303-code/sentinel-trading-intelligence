# OANDA live read-only market data

The Cloudflare Worker exposes authenticated GET-only endpoints backed by the official OANDA v20 account pricing and instrument candles API.

- `GET /market/oanda/quote?instrument=EUR_USD`
- `GET /market/oanda/candles?instrument=EUR_USD&granularity=M5&count=120`
- `GET /market/oanda/scan?instrument=EUR_USD&granularity=M5&count=120`

Both require the Sentinel Worker bearer token. The provider additionally requires three Cloudflare Worker secrets, installed by the deployment workflow from GitHub Actions secrets:

- `OANDA_API_TOKEN`: OANDA API token. Store it only as a GitHub Actions secret; never paste it into chat or commit it.
- `OANDA_ACCOUNT_ID`: the account identifier associated with the pricing permission.
- `OANDA_ENVIRONMENT`: exactly `LIVE_READ_ONLY`. The adapter uses the OANDA live pricing host but exposes only GET operations.

The Worker refuses the OANDA route if any credential is absent or the environment is not explicitly LIVE_READ_ONLY. Quotes are rejected if their source timestamp is older than five seconds or more than 500 ms in the future. The endpoints validate instrument identity, two-sided pricing, OHLC integrity and candle ordering. Upstream authentication, rate limits, invalid responses and outages are returned as failures, not synthetic data.

Every response is labelled `LIVE_READ_ONLY` and `executionEligible:false`. The scan endpoint runs the existing deterministic opportunity scanner over the live broker quote and completed broker candles. It returns only a single-source screening result (NO_TRADE or WATCH), not a probability forecast. It refuses insufficient or stale completed bars. The adapter does not place orders, modify positions, or establish that a price is executable for a proposed order. A single provider is not independent consensus and cannot satisfy the platform's multi-source safety gate by itself.

## Configure

Add the three secrets above in the repository's GitHub Actions secrets settings, then run the manual workflow at `.github/workflows/deploy-market-cloud.yml`. If none are configured, deployment continues without OANDA and health reports the provider as not configured. If only some are configured, deployment fails rather than deploying a partially configured live source.

After deployment, verify `/health` for `providers.oanda=CONFIGURED_LIVE_READ_ONLY`, then call the protected quote and candle endpoints with the existing Sentinel bearer token. A configured status is not proof of successful provider authentication; the quote and candle requests must succeed against OANDA before the source is considered operational.

This connection is a real live read-only market-data integration. It is not a trading integration, and it does not enable live orders.
