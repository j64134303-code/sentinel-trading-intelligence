import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LIMITS } from "../src/contracts/trading.ts";
import { validateCandles, validateSnapshot } from "../src/market/data-quality.ts";
import { ema, atr, rsi } from "../src/market/indicators.ts";
import { decide } from "../src/decision/decision-engine.ts";
import { getMarketDriverRequirements } from "../src/market/market-driver-intelligence.ts";
import type { Candle, DecisionInput, MarketSnapshot } from "../src/contracts/trading.ts";

const now = 1_800_000_000_000;
const candles: Candle[] = Array.from({ length: 40 }, (_, i) => {
  const close = 100 + i * 0.1;
  return { time: now - 40_000 + i * 1_000, open: close - 0.03, high: close + 0.1, low: close - 0.1, close, volume: 100 };
});
const snapshot: MarketSnapshot = {
  symbol: "EURUSD", observedAt: now,
  candles,
  sources: [
    { id: "feed-a", independenceGroup: "vendor-a", bid: 103.89, ask: 103.91, observedAt: now },
    { id: "feed-b", independenceGroup: "vendor-b", bid: 103.89, ask: 103.91, observedAt: now }
  ],
  spreadBps: 1, eventRisk: 0.1
};
const account = { equity: 10_000, freeMargin: 8_000, dailyDrawdownPct: 0.2, aggregateOpenRiskPct: 0, openPositions: 0, proposedRiskPct: 0.25 };
const driverPolicy = {
  minimumIndependentGroups: 2,
  minimumCalibrationSamples: 30,
  maxCalibrationAgeMs: 30 * 24 * 60 * 60 * 1000,
  maxAbsShockZScore: 5,
  maxAbsExposureBpsPerSigma: 500,
  maxObservations: 200
};
const driverRegime = "TEST_REGIME";
const driverRequirements = getMarketDriverRequirements("FOREX").filter(x => x.horizons.includes("INTRADAY"));
const marketDriverEvidence = {
  symbol: snapshot.symbol,
  assetClass: "FOREX" as const,
  horizon: "INTRADAY" as const,
  regimeId: driverRegime,
  now,
  maxAgeMs: 60_000,
  observations: driverRequirements.map((requirement, index) => ({
    driver: requirement.driver,
    valueZScore: 0.1,
    previousZScore: 0,
    observedAt: now - 1_000,
    availableAt: now - 900,
    vintageId: `synthetic-test-vintage-${index}`,
    sourceGroups: ["synthetic-test-source-a", "synthetic-test-source-b"],
    regimeId: driverRegime,
    exposureBpsPerSigma: 0.1,
    calibrationSamples: 100,
    calibratedAt: now - 2_000,
    validatedThrough: now - 1_500,
    calibrationId: `synthetic-test-calibration-${index}`
  }))
};
const base: DecisionInput = { now, snapshot, account, assetClass: "FOREX", marketDriverHorizon: "INTRADAY", marketDriverEvidence, marketDriverPolicy: driverPolicy };
const goodLong = {
  side: "LONG" as const, trendConfirmed: true, structureConfirmed: true, momentumConfirmed: true,
  trapRisk: 0.05, falseBreakoutRisk: 0.05, entryQualityRisk: 0.1,
  stopPrice: 103, targetPrice: 106, rationale: ["Trend and structure align"]
};

test("qualified long is accepted for consideration but never submitted", () => {
  const result = decide({ ...base, long: goodLong });
  assert.equal(result.verdict, "LONG");
  assert.equal(result.orderSubmitted, false);
  assert.ok((result.rewardRisk ?? 0) >= 2);
});
test("stale market snapshot is blocked", () => {
  const stale = { ...snapshot, observedAt: now - 60_000 };
  assert.equal(decide({ ...base, snapshot: stale, long: goodLong }).verdict, "BLOCK");
});
test("one price source is blocked", () => {
  const one = { ...snapshot, sources: [snapshot.sources[0]] };
  assert.equal(decide({ ...base, snapshot: one, long: goodLong }).verdict, "BLOCK");
});
test("conflicting long and short setups wait", () => {
  const short = { ...goodLong, side: "SHORT" as const, stopPrice: 104.5, targetPrice: 100 };
  assert.equal(decide({ ...base, long: goodLong, short }).verdict, "WAIT");
});
test("daily drawdown threshold halts", () => {
  assert.equal(decide({ ...base, account: { ...account, dailyDrawdownPct: 2 }, long: goodLong }).verdict, "HALT");
});
test("poor entry quality waits", () => {
  assert.equal(decide({ ...base, long: { ...goodLong, entryQualityRisk: 0.9 } }).verdict, "WAIT");
});
test("aggregate risk breach halts", () => {
  assert.equal(decide({ ...base, account: { ...account, aggregateOpenRiskPct: 1.4 }, long: goodLong }).verdict, "HALT");
});
test("duplicate candle timestamps are rejected", () => {
  const duplicated = [...candles.slice(0, 2), { ...candles[1] }];
  assert.ok(validateCandles(duplicated).some(x => x.includes("timestamps")));
});
test("malformed OHLC is rejected", () => {
  const malformed = [...candles];
  malformed[3] = { ...malformed[3], high: malformed[3].low - 1 };
  assert.ok(validateCandles(malformed).some(x => x.includes("invalid high")));
});
test("EMA, ATR and RSI return finite values on valid series", () => {
  assert.ok(Number.isFinite(ema(candles.map(c => c.close), 10)));
  assert.ok(Number.isFinite(atr(candles, 14)));
  assert.ok(Number.isFinite(rsi(candles.map(c => c.close), 14)));
});
test("price source disagreement is blocked", () => {
  const divergent = { ...snapshot, sources: [snapshot.sources[0], { ...snapshot.sources[1], bid: 104.5, ask: 104.52 }] };
  assert.ok(validateSnapshot(divergent, now, DEFAULT_LIMITS).some(x => x.includes("disagree")));
});
test("bad stop placement cannot pass", () => {
  assert.equal(decide({ ...base, long: { ...goodLong, stopPrice: 104 } }).verdict, "WAIT");
});
test("decision engine waits when market threat analysis detects a volatility shock", () => {
  const shocked = [...candles];
  const last = shocked.length - 1;
  shocked[last] = { ...shocked[last], open: 103.9, high: 105, low: 102.8, close: 104.5 };
  const result = decide({ ...base, snapshot: { ...snapshot, candles: shocked }, long: goodLong });
  assert.equal(result.verdict, "WAIT");
  assert.equal(result.orderSubmitted, false);
  assert.ok(result.reasons.some(reason => reason.toLowerCase().includes("extreme") || reason.toLowerCase().includes("volatility")));
});
test("decision engine blocks when price sources materially diverge", () => {
  const divergent = { ...snapshot, sources: [snapshot.sources[0], { ...snapshot.sources[1], bid: 105, ask: 105.02 }] };
  const result = decide({ ...base, snapshot: divergent, long: goodLong });
  assert.equal(result.verdict, "BLOCK");
  assert.equal(result.orderSubmitted, false);
});

test("decision engine waits during a relevant high-impact event blackout", () => {
  const result = decide({
    ...base,
    long: goodLong,
    eventCalendar: {
      relevantCurrencies: ["USD", "EUR"],
      blackoutBeforeMs: 60_000,
      blackoutAfterMs: 30_000,
      events: [{id:"cpi-us",name:"US inflation release",currency:"USD",impact:"HIGH",scheduledAt:now+30_000}]
    }
  });
  assert.equal(result.verdict,"WAIT");
  assert.equal(result.orderSubmitted,false);
  assert.ok(result.reasons.some(reason=>reason.includes("event blackout")));
});
test("decision engine fails closed on malformed supplied event calendar", () => {
  const result = decide({
    ...base,
    long: goodLong,
    eventCalendar: {
      relevantCurrencies: ["USD"],
      blackoutBeforeMs: 60_000,
      blackoutAfterMs: 30_000,
      events: [{id:"bad",name:"Broken event",currency:"USD",impact:"HIGH",scheduledAt:Number.NaN}]
    }
  });
  assert.equal(result.verdict,"WAIT");
  assert.equal(result.orderSubmitted,false);
});

test("core snapshot rejects multiple feed IDs owned by the same provider group", () => {
  const sameVendor = { ...snapshot, sources: [
    { ...snapshot.sources[0], independenceGroup: "same-vendor" },
    { ...snapshot.sources[1], independenceGroup: "same-vendor" }
  ] };
  const errors = validateSnapshot(sameVendor, now, DEFAULT_LIMITS);
  assert.ok(errors.some(x => x.includes("distinct independent price-source groups")));
  assert.equal(decide({ ...base, snapshot: sameVendor, long: goodLong }).verdict, "BLOCK");
});
test("core snapshot rejects a source with no provider independence identity", () => {
  const missingGroup = { ...snapshot, sources: [
    snapshot.sources[0],
    { ...snapshot.sources[1], independenceGroup: "" }
  ] };
  const errors = validateSnapshot(missingGroup, now, DEFAULT_LIMITS);
  assert.ok(errors.some(x => x.includes("missing its verified independence group")));
});
