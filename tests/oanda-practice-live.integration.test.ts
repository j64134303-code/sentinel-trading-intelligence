import test from "node:test";
import assert from "node:assert/strict";
import { OandaReadOnlyClient } from "../src/execution/oanda-readonly-client.ts";
import { OandaMarketDataProvider } from "../src/market/oanda-market-data-provider.ts";

test("real OANDA Practice connection: account, quote and candles (read-only)", { skip: !process.env.OANDA_PRACTICE_TOKEN || !process.env.OANDA_PRACTICE_ACCOUNT_ID }, async () => {
  const token = process.env.OANDA_PRACTICE_TOKEN;
  const accountId = process.env.OANDA_PRACTICE_ACCOUNT_ID;
  const instrument = process.env.OANDA_PRACTICE_INSTRUMENT ?? "EUR_USD";

  assert.ok(token && token.length >= 16, "Configure the OANDA_PRACTICE_TOKEN GitHub Actions secret");
  assert.ok(accountId && /^[A-Za-z0-9_-]{3,128}$/.test(accountId), "Configure the OANDA_PRACTICE_ACCOUNT_ID GitHub Actions secret");
  assert.match(instrument, /^[A-Z0-9_]{3,32}$/, "OANDA_PRACTICE_INSTRUMENT must be a valid OANDA instrument");

  const client = new OandaReadOnlyClient({ environment: "PRACTICE", token });
  const accounts = await client.listAccounts();
  assert.ok(accounts.some((account) => account.id === accountId), "The configured account was not returned by the Practice token");

  const summary = await client.readAccountSummary(accountId);
  assert.equal(summary.id, accountId, "Account summary identity mismatch");
  assert.ok(Number.isFinite(Number(summary.NAV)) && Number(summary.NAV) > 0, "Account NAV is invalid");

  const provider = new OandaMarketDataProvider({ environment: "PRACTICE", token });
  const now = Date.now();
  const quote = await provider.quote(accountId, instrument, now);
  assert.equal(quote.symbol, instrument);
  assert.ok(quote.bid > 0 && quote.ask >= quote.bid, "Practice bid/ask is invalid");
  assert.ok(Number.isFinite(quote.eventAt) && quote.eventAt > 0, "Practice quote timestamp is invalid");

  const candles = await provider.candles(instrument, "H1", 60);
  assert.ok(candles.length >= 30, "OANDA returned too few hourly candles");
  assert.ok(candles.some((candle) => candle.complete), "OANDA returned no completed hourly candles");
  assert.ok(candles.every((candle) => candle.time > 0 && candle.high >= candle.low), "OANDA candle validation failed");

  // Deliberately do not print account identifiers, balances, NAV, or credentials.
  process.stdout.write("OANDA PRACTICE VERIFIED: account identity, account summary, two-sided quote and hourly candles passed. Read-only; no orders submitted.\n");
});
