# Sentinel MT5 local bridge

This is the local companion process required by `Mt5ReadOnlyClient`. It runs beside a logged-in MetaTrader 5 desktop terminal and uses the official MetaTrader5 Python package.

## Safety design

- Binds only to `127.0.0.1`; refuses wildcard/LAN/public bind addresses.
- Requires a bearer token of at least 32 characters, read from `SENTINEL_MT5_BRIDGE_TOKEN`.
- Authenticates every route, including health.
- Implements only GET `/health`, `/account`, `/tick?symbol=...`, and `/candles?symbol=...&timeframe=...&count=...`.
- Rejects POST/PUT/PATCH/DELETE and unknown routes.
- Contains no `order_send`, order modification, close-position, transfer, or withdrawal calls.
- Returns explicit account mode: DEMO, CONTEST, or REAL. Unknown modes fail closed. The Sentinel market-data adapter accepts DEMO only.
- Does not log request paths, query strings, account data, or authorization headers.
- Does not expose CORS or a public network listener.

## Local setup (Windows desktop required)

1. Install MetaTrader 5 from the chosen broker and sign in to a demo account.
2. Install a supported Python version and the official `MetaTrader5` Python package in that Windows environment.
3. Generate a private random token of at least 32 characters and set it as `SENTINEL_MT5_BRIDGE_TOKEN` in the local process environment. Never commit it or send it in chat.
4. Run `python bridge/mt5/sentinel_mt5_bridge.py` from the repository root.
5. Keep the terminal and bridge running on the same machine. Sentinel's TypeScript client should use `http://127.0.0.1:8765` and the same token, held only in secure local configuration.

Do not forward port 8765, bind to 0.0.0.0, or expose this bridge to the internet. A remote hosted Sentinel service cannot call a user's localhost without a separately designed private transport. The current user's Android phone cannot host the desktop terminal/bridge.

## Verification

Run bridge unit tests with:

```powershell
python -m unittest discover -s tests/mt5-bridge -v
```

The tests use a fake MT5 module and local ephemeral HTTP server. They verify authentication, demo-mode serialization, quote and candle validation, chronological OHLC history, invalid requests, loopback binding, and rejection of mutating methods. They do not prove connectivity to a real broker terminal. A real integration test must be performed later on a Windows machine with a broker demo account.

## Current status

The bridge source and mock tests are implemented in the repository. No real terminal, broker account, or live quote has been connected or verified. Historical candle reads request closed bars only; the still-forming bar is excluded. The TypeScript adapter maps MT5 quotes and candles into the shared provider interface and refuses non-DEMO account modes. No demo orders are supported. Live-money trading remains disabled.
