import test from "node:test";
import assert from "node:assert/strict";
import { assessQuoteConsensus, normalizeQuote, DEFAULT_QUOTE_POLICY, type RawQuote } from "../src/market/market-data.ts";
const now = 1_800_000_000_000;
const quote = (providerId: string, providerGroup: string, mid = 100, eventAt = now): RawQuote => ({
  providerId, providerGroup, symbol: "EURUSD", bid: mid - 0.005, ask: mid + 0.005, eventAt, receivedAt: now
});
test("normalizes quote and computes midpoint and spread", () => {
  const result = normalizeQuote(quote("a", "venue-a"), now);
  assert.equal(result.errors.length, 0);
  assert.equal(result.quote?.mid, 100);
  assert.ok(Math.abs((result.quote?.spreadBps ?? 0) - 1) < 1e-8);
});
test("rejects crossed, stale and future quotes", () => {
  assert.ok(normalizeQuote({ ...quote("a", "a"), ask: 99 }, now).errors.length > 0);
  assert.ok(normalizeQuote(quote("a", "a", 100, now - 10_000), now).errors.some(x => x.includes("stale")));
  assert.ok(normalizeQuote({ ...quote("a", "a"), eventAt: now + 5_000 }, now).errors.some(x => x.includes("future")));
});
test("requires independent provider groups, not merely multiple provider names", () => {
  const result = assessQuoteConsensus([quote("a1", "same-vendor"), quote("a2", "same-vendor")], "EURUSD", now);
  assert.equal(result.safe, false);
  assert.ok(result.reasons.some(x => x.includes("independent")));
});
test("accepts synchronized independent sources within deviation policy", () => {
  const result = assessQuoteConsensus([quote("a", "vendor-a"), quote("b", "vendor-b", 100.001)], "EURUSD", now);
  assert.equal(result.safe, true);
  assert.equal(result.independentGroups, 2);
});
test("rejects wrong symbol, duplicate provider and divergent quote", () => {
  const result = assessQuoteConsensus([
    quote("a", "vendor-a"),
    quote("a", "vendor-a"),
    { ...quote("b", "vendor-b", 101), symbol: "GBPUSD" }
  ], "EURUSD", now);
  assert.equal(result.safe, false);
  assert.equal(result.accepted.length, 1);
  assert.ok(result.rejected.length >= 2);
});
test("fails closed when provider clocks are not synchronized", () => {
  const result = assessQuoteConsensus([quote("a", "vendor-a"), quote("b", "vendor-b", 100, now - 5_000)], "EURUSD", now);
  assert.equal(result.safe, false);
  assert.ok(result.reasons.some(x => x.includes("synchronized")));
});
test("invalid policy cannot produce an accepted quote", () => {
  const result = normalizeQuote(quote("a", "a"), now, { ...DEFAULT_QUOTE_POLICY, minimumIndependentGroups: 1 });
  assert.ok(result.errors.some(x => x.includes("policy")));
});
