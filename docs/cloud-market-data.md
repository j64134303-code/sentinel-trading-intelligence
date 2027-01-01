# Phone-independent cloud market data

## Current provider: Biquote (research-only)

The Cloudflare Worker calls Biquote's public read-only market-data API. It requires no Biquote API key or signup. This avoids Twelve Data subscription/key setup and keeps Sentinel phone-independent.

Authenticated Worker endpoints (all require `Authorization: Bearer <SENTINEL_API_ACCESS_TOKEN>`):
- `GET /health`: service health; trading is always disabled.
- `GET /market/forex/quote?symbol=EUR/USD`: validated two-sided indicative quote, timestamp, source and quote age.
- `GET /market/forex/candles?symbol=EUR/USD&interval=M5&count=120`: OHLC research candles.

The Worker accepts M1, M5, M15, M30, H1, H4 and D candles. It drops no open candle silently: the response retains each bar's completion flag. The quote endpoint requests `allowStale=false`, requires an open market, non-stale quote and valid bid/ask/midpoint. All responses are marked `RESEARCH_ONLY` and `executionEligible:false`.

## Data provenance and limits

Biquote documentation identifies the tick source in each response (the user's EUR/USD sample named `arwenprime.com`). This is a third-party aggregated/broker-feed-derived quote, not a quote from Sentinel's eventual broker and not guaranteed executable pricing. Source identity and coverage can vary by symbol. Forex volume is decentralized; the API documents volume as zero for FX/CFD sources, so Sentinel treats it as unknown rather than actual traded volume.

Biquote's terms permit use in products, research, analytics and derived signals, but prohibit redistributing/reselling the raw feed or presenting it as guaranteed tradable prices. Terms and rate limits may change; the Worker makes on-demand calls only and does not poll or schedule scans. Review the provider's current terms before any public display or commercial rollout.

Biquote is one provider group only. It cannot satisfy Sentinel's two-independent-provider confirmation requirement and cannot authorize a trade. No broker credentials, order routes, account mutation routes, or live execution permissions exist in this Worker.

## Cloudflare setup

1. Create a Worker named exactly `sentinel-market-cloud-kenya-7319` from the dashboard starter/Hello World template.
2. Create a Cloudflare API token with Account → Workers Scripts → Edit, scoped to this Worker where the dashboard allows it.
3. Save GitHub Actions repository secrets:
   - `CLOUDFLARE_API_TOKEN`: scoped Cloudflare token.
   - `CLOUDFLARE_ACCOUNT_ID`: Cloudflare account ID.
   - `SENTINEL_API_ACCESS_TOKEN`: random secret of at least 32 characters. Keep it private; never reuse the Cloudflare API token.
4. Open Actions → Deploy Sentinel market cloud → Run workflow. The workflow installs the application bearer token as a Worker secret and deploys the code.

The old `TWELVE_DATA_API_KEY` secret is no longer required by this Worker. It can be left unused; do not create or pay for a Twelve Data account for this integration.

## Verification

A green deployment workflow confirms upload and secret installation, not live market-data availability. After deployment, test health and one EUR/USD quote and candle request with the bearer token. Check the quote timestamp, quote age, source, bid/ask spread and market state. Never put the bearer token in a URL, browser query string, issue, commit or chat.

The Worker does not run scheduled scans, persist observations, connect to a broker or execute orders. Live trading remains disabled.
