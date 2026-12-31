# OANDA Practice live connection verification

This is a manually triggered, read-only integration check against the official OANDA v20 **Practice** endpoint.

## Required GitHub Actions secrets

Configure these in **Settings → Secrets and variables → Actions → New repository secret**:

- `OANDA_PRACTICE_TOKEN`: an OANDA Practice API token.
- `OANDA_PRACTICE_ACCOUNT_ID`: the exact Practice account ID authorized by that token.

Optional repository variable:

- `OANDA_PRACTICE_INSTRUMENT`: defaults to `EUR_USD`; use an instrument enabled on the Practice account.

Never paste credentials into chat, source files, workflow YAML, issues, or logs. Do not use a Live token here.

## Run

Open the repository Actions tab, select **OANDA Practice Read-only Connection Test**, choose **Run workflow**, and run it on `main`.

The test verifies account discovery, exact account identity, account summary, a two-sided bid/ask quote, and completed hourly candles. It deliberately does not print account identifiers or balances.

## Safety boundary

The workflow only calls GET/read methods against the Practice host. It cannot place, amend, or cancel orders. A successful run proves the configured Practice credentials and selected read endpoints worked at that moment; it does not prove strategy profitability, demo order execution, or live-account readiness.
