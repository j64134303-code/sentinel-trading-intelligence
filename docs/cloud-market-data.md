# Phone-independent cloud market data

## What this deploys

src/cloudflare/worker.ts is an authenticated Cloudflare Worker. It calls Twelve Data from Cloudflare's server runtime, so neither the user's Android phone nor a Windows MT5 terminal needs to remain online.

Endpoints (all require an Authorization: Bearer token header):
- GET /health: service health only; trading is always reported disabled.
- GET /market/forex/midpoint?symbol=EUR/USD: aggregated midpoint research observation.
- GET /market/forex/candles?symbol=EUR/USD&interval=M5&count=120: historical OHLC research candles.

There are no broker credentials, order routes, account mutation routes, or execution permissions in this Worker. The Twelve Data adapter intentionally returns a midpoint-only observation and does not synthesize bid/ask. It does not implement the executable MarketDataProvider interface and cannot authorize a trade.

Forex volume is decentralized and not supplied as centralized traded volume by this adapter. A zero volume is a documented unknown-value sentinel, not a claim that no trading occurred. Candle completion is derived from UTC candle start plus the selected interval; consumers must still enforce freshness and exclude incomplete bars.

## Current data limits and licensing

Twelve Data's Basic individual plan advertises 8 API credits/minute and 800/day, including forex data. The Basic individual plan is for personal/internal use and is not licensed for showing data to external customers or redistribution. The exact pair, endpoint and current plan permissions must be checked in the Twelve Data dashboard before use. The adapter makes one /quote request for a midpoint and one /time_series request for a candle batch. Avoid polling more frequently than the plan allows.

Twelve Data's forex feed is an aggregated midpoint, not a broker-specific executable bid/ask. Differences from broker quotes are expected. This source can support charts, historical research and preliminary analysis, but not broker execution pricing or multi-source confirmation on its own.

## One-time Cloudflare setup (phone is sufficient)

1. In Cloudflare, open Workers & Pages and create a Worker named exactly sentinel-market-cloud. Deploy the starter/Hello World Worker once. This creates the target Worker so a narrowly scoped deployment token can be used.
2. In Cloudflare API Tokens, create an account token with Workers Scripts: Edit scoped to the sentinel-market-cloud Worker only. Do not grant account-wide Admin if the Worker already exists. The token is for GitHub Actions only.
3. In Cloudflare, copy the account ID (not an API token).
4. Create a Twelve Data account and copy its API key from the dashboard. Do not paste the key into chat or commit it to this repository.
5. In the GitHub repository, open Settings → Secrets and variables → Actions → New repository secret and add:
   - CLOUDFLARE_API_TOKEN: the scoped Cloudflare Workers Editor token.
   - CLOUDFLARE_ACCOUNT_ID: the Cloudflare account ID.
   - TWELVE_DATA_API_KEY: the Twelve Data API key.
   - SENTINEL_API_ACCESS_TOKEN: a randomly generated secret of at least 32 characters. Keep a copy in a password manager; never reuse the Cloudflare token.
6. Open Actions → Deploy Sentinel market cloud → Run workflow. The workflow deploys the Worker and stores both application secrets as Cloudflare Worker secrets.

Cloudflare's current permission guidance says deploying an existing Worker and managing its secrets requires the Worker Editor role; creating a new Worker requires Workers Admin. Creating the starter Worker in the dashboard first allows the deployment token to be scoped to that Worker.

## Verification after deployment

The workflow's green result confirms upload and secret installation, not that a live provider key works. Then call the health endpoint with the bearer token, followed by one midpoint and one candle request for a permitted pair. Verify that the response is RESEARCH_ONLY, that midpoint output contains no bid or ask, and that candles are chronological with incomplete bars flagged. Never put the bearer token into a URL, browser query string, issue, commit, or chat.

The Worker does not yet run scheduled scans, persist observations, or connect to a broker. It is a secure cloud data gateway foundation. The existing multi-provider scanner still requires two independently governed executable quote sources before it can produce any broker-bound opportunity. No trading is enabled.
