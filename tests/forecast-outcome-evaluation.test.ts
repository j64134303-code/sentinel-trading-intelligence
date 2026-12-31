import test from "node:test";
import assert from "node:assert/strict";
import { evaluateForecastOutcome, summarizeForecastEvaluations, type ThreeWayForecastRecord, type RealizedForecastOutcome } from "../src/forecast/outcome-evaluation.ts";

const cutoff = 1_800_000_000_000;
function forecast(overrides: Partial<ThreeWayForecastRecord> = {}): ThreeWayForecastRecord {
  return {
    forecastId:"fx-m1-001", systemId:"FOREX", assetClass:"FOREX", symbol:"EURUSD",
    horizonMs:60_000, issuedAt:cutoff-1000, cutoffAt:cutoff,
    modelVersion:"fx-model-v3", calibrationVersion:"fx-m1-cal-v2", regimeId:"TRENDING",
    probabilityUp:0.70, probabilityDown:0.20, probabilityFlat:0.10,
    neutralBandBps:2, estimatedRoundTripCostBps:1,
    baseRateUp:0.45, baseRateDown:0.45, baseRateFlat:0.10,
    evidenceIds:["quote-vintage-1","calendar-vintage-4"], ...overrides
  };
}
function outcome(overrides: Partial<RealizedForecastOutcome> = {}): RealizedForecastOutcome {
  return {
    forecastId:"fx-m1-001", windowStartAt:cutoff,
    windowEndAt:cutoff+60_000, realizedAt:cutoff+60_001,
    realizedReturnBps:8, realizedRoundTripCostBps:1, ...overrides
  };
}

test("scores a completed forecast against future realized data and base rate", () => {
  const result = evaluateForecastOutcome(forecast(), outcome());
  assert.equal(result.actual,"UP");
  assert.equal(result.decision,"UP");
  assert.ok(result.brierScore < result.baselineBrierScore);
  assert.equal(result.netDirectionalReturnBps,7);
  assert.equal(result.realizedCostForecastErrorBps,0);
  assert.equal(result.beatBaseRate,true);
  assert.equal(result.isTradeInstruction,false);
});
test("abstains when directional probability is below threshold", () => {
  const result = evaluateForecastOutcome(forecast({probabilityUp:0.45,probabilityDown:0.40,probabilityFlat:0.15}), outcome());
  assert.equal(result.decision,"ABSTAIN");
  assert.equal(result.netDirectionalReturnBps,0);
});
test("classifies small moves as flat and measures three-class probability", () => {
  const result = evaluateForecastOutcome(forecast({probabilityUp:0.10,probabilityDown:0.10,probabilityFlat:0.80}), outcome({realizedReturnBps:1}));
  assert.equal(result.actual,"FLAT");
  assert.equal(result.decision,"ABSTAIN");
});
test("rejects look-ahead, incomplete horizons and mismatched outcome identity", () => {
  assert.throws(()=>evaluateForecastOutcome(forecast({issuedAt:cutoff+1}),outcome()),/Look-ahead/);
  assert.throws(()=>evaluateForecastOutcome(forecast(),outcome({windowEndAt:cutoff+59_999})),/incomplete/);
  assert.throws(()=>evaluateForecastOutcome(forecast(),outcome({forecastId:"other"})),/identity mismatch/);
});
test("rejects malformed probabilities, duplicate evidence and invalid costs", () => {
  assert.throws(()=>evaluateForecastOutcome(forecast({probabilityUp:0.8}),outcome()),/probabilities/);
  assert.throws(()=>evaluateForecastOutcome(forecast({evidenceIds:["same","same"]}),outcome()),/identifiers/);
  assert.throws(()=>evaluateForecastOutcome(forecast(),outcome({realizedRoundTripCostBps:-1})),/cost evidence/);
});
test("summaries never pool different systems, instruments or horizons", () => {
  const a=evaluateForecastOutcome(forecast(),outcome());
  const b=evaluateForecastOutcome(forecast({forecastId:"fx-m5-001",horizonMs:300_000}),outcome({forecastId:"fx-m5-001",windowEndAt:cutoff+300_000,realizedAt:cutoff+300_001}));
  const c=evaluateForecastOutcome(forecast({forecastId:"btc-m1-001",systemId:"CRYPTO",assetClass:"CRYPTO",symbol:"BTCUSD"}),outcome({forecastId:"btc-m1-001"}));
  const summaries=summarizeForecastEvaluations([a,b,c],2);
  assert.equal(summaries.length,3);
  assert.ok(summaries.every(x=>x.status==="INSUFFICIENT_EVIDENCE"));
  assert.ok(summaries.every(x=>x.reliabilityBins.length===30));
  assert.ok(summaries.every(x=>x.multiclassExpectedCalibrationError>=0 && x.multiclassExpectedCalibrationError<=1));
  assert.ok(summaries.every(x=>x.directionalAccuracyWilson95!==null));
});
test("rejects duplicate evaluation and validates minimum sample count", () => {
  const a=evaluateForecastOutcome(forecast(),outcome());
  assert.throws(()=>summarizeForecastEvaluations([a,a]),/Duplicate/);
  assert.throws(()=>summarizeForecastEvaluations([a],0),/positive integer/);
});

test("separates market regimes and reports no false precision for abstention-only cohorts", () => {
  const trend=evaluateForecastOutcome(forecast({forecastId:"trend-1",regimeId:"TRENDING"}),outcome({forecastId:"trend-1"}));
  const range=evaluateForecastOutcome(forecast({forecastId:"range-1",regimeId:"RANGING"}),outcome({forecastId:"range-1"}));
  const summaries=summarizeForecastEvaluations([trend,range],1);
  assert.equal(summaries.length,2);
  assert.deepEqual(new Set(summaries.map(x=>x.regimeId)),new Set(["TRENDING","RANGING"]));
  const abstain=evaluateForecastOutcome(forecast({forecastId:"flat-1",probabilityUp:0.45,probabilityDown:0.40,probabilityFlat:0.15}),outcome({forecastId:"flat-1"}));
  const abstainSummary=summarizeForecastEvaluations([abstain],1)[0];
  assert.equal(abstainSummary.directionalAccuracyWilson95,null);
});
