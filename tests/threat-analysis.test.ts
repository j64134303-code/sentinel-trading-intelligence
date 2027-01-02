import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMarketThreats, threatDecision, DEFAULT_THREAT_CONFIG } from "../src/market/threat-analysis.ts";
import type { Candle, MarketSnapshot } from "../src/contracts/trading.ts";

const now = 1_800_000_000_000;
const candles: Candle[] = Array.from({ length: 30 }, (_, i) => {
  const close = 100 + i * 0.02;
  return { time: now - 30_000 + i * 1_000, open: close - 0.01, high: close + 0.05, low: close - 0.05, close, volume: 100 };
});
const snapshot: MarketSnapshot = {
  symbol: "EURUSD", observedAt: now, candles,
  sources: [
    { id: "a", independenceGroup: "vendor-a", bid: 100.57, ask: 100.59, observedAt: now },
    { id: "b", independenceGroup: "vendor-b", bid: 100.57, ask: 100.59, observedAt: now }
  ],
  spreadBps: 2, eventRisk: 0.1
};

test("normal conditions produce no threat", () => {
  assert.deepEqual(analyzeMarketThreats(snapshot, now), []);
  assert.equal(threatDecision([]), "CLEAR");
});
test("stale feed is critical and halts", () => {
  const threats = analyzeMarketThreats({ ...snapshot, observedAt: now - 60_000 }, now);
  assert.ok(threats.some(t => t.code === "STALE_OBSERVATION" && t.severity === "CRITICAL"));
  assert.equal(threatDecision(threats), "HALT");
});
test("abnormal gap and volatility trigger wait", () => {
  const changed = [...candles];
  changed[29] = { ...changed[29], open: 102, high: 103, low: 101, close: 102.5 };
  const threats = analyzeMarketThreats({ ...snapshot, candles: changed }, now);
  assert.ok(threats.some(t => t.code === "PRICE_GAP"));
  assert.ok(threats.some(t => t.code === "EXTREME_CANDLE_RANGE"));
  assert.equal(threatDecision(threats), "WAIT");
});
test("wide spread and source divergence halt", () => {
  const changed = { ...snapshot, spreadBps: 30, sources: [snapshot.sources[0], { ...snapshot.sources[1], bid: 101, ask: 101.02 }] };
  const threats = analyzeMarketThreats(changed, now);
  assert.ok(threats.some(t => t.code === "SPREAD_EXPANSION"));
  assert.ok(threats.some(t => t.code === "SOURCE_DIVERGENCE"));
  assert.equal(threatDecision(threats), "HALT");
});
test("high event risk blocks new setup consideration", () => {
  const threats = analyzeMarketThreats({ ...snapshot, eventRisk: 0.9 }, now);
  assert.ok(threats.some(t => t.code === "EVENT_RISK"));
  assert.equal(threatDecision(threats), "WAIT");
});
test("insufficient history cannot be treated as clear", () => {
  const threats = analyzeMarketThreats({ ...snapshot, candles: candles.slice(0, 10) }, now);
  assert.ok(threats.some(t => t.code === "INSUFFICIENT_HISTORY"));
  assert.equal(threatDecision(threats), "WAIT");
});
test("invalid configuration fails closed", () => {
  const threats = analyzeMarketThreats(snapshot, now, { ...DEFAULT_THREAT_CONFIG, maxGapMultiple: 0 });
  assert.equal(threatDecision(threats), "HALT");
});
test("volume anomaly and rejection wicks are detected", () => {
  const changed = [...candles];
  changed[29] = { ...changed[29], open: 100.5, high: 100.59, low: 100.5, close: 100.51, volume: 900 };
  const threats = analyzeMarketThreats({ ...snapshot, candles: changed }, now);
  assert.ok(threats.some(t => t.code === "VOLUME_ANOMALY"));
  assert.ok(threats.some(t => t.code === "LONG_UPPER_WICK"));
});
