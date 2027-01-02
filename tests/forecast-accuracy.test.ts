import test from "node:test";
import assert from "node:assert/strict";
import { assessForecastAccuracy, type ForecastAccuracyEvidence, type ForecastAccuracyPolicy } from "../src/market/forecast-accuracy.ts";
const now = 2_000_000_000_000;
const policy: ForecastAccuracyPolicy = { minimumSamples: 30, minimumSamplesPerClass: 10, minimumSamplesPerRegime: 30, minimumCoverage: 0.8, targetAccuracy: 0.95, targetMinimumRegimeAccuracy: 0.95, targetWilsonLowerBound: 0.95, targetMinimumClassRecall: 0.95, maximumBrierScore: 0.2, maximumLogLoss: 0.7 };
function evidence(): ForecastAccuracyEvidence {
 const samples = Array.from({ length: 90 }, (_, i) => {
  const actual = (["UP", "DOWN", "FLAT"] as const)[i % 3]!;
  const probs = actual === "UP" ? { up: 0.98, down: 0.01, flat: 0.01 } : actual === "DOWN" ? { up: 0.01, down: 0.98, flat: 0.01 } : { up: 0.01, down: 0.01, flat: 0.98 };
  return { id: "s" + i, symbol: "EURUSD", assetClass: "FOREX", horizonSeconds: 300, regimeId: "R1", modelVersion: "m1", forecastAt: now - 500_000 + i * 100, outcomeAt: now - 100_000 + i * 100, probabilities: probs, decision: actual, actual, actualNetBps: 1, evaluationSetId: "holdout-1" };
 });
 return { symbol: "EURUSD", assetClass: "FOREX", horizonSeconds: 300, modelVersion: "m1", now, evaluationSetId: "holdout-1", trainingDataCutoffAt: now - 600_000, pointInTimeSafe: true, costsIncluded: true, samples };
}
test("measures three-class accuracy, coverage, calibration and net outcomes on an untouched holdout", () => {
 const r = assessForecastAccuracy(evidence(), policy);
 assert.equal(r.status, "TARGET_MET");
 assert.equal(r.directionalAccuracyPct, 100);
 assert.equal(r.classRecallPct.UP, 100);
 assert.equal(r.classRecallPct.DOWN, 100);
 assert.equal(r.classRecallPct.FLAT, 100);
 assert.equal(r.orderAuthorised, false);
});
test("rejects a probability forecast whose declared class is not its argmax", () => {
 const e = evidence(); const samples = [...e.samples]; samples[0] = { ...samples[0]!, decision: "DOWN" };
 assert.equal(assessForecastAccuracy({ ...e, samples }, policy).status, "REJECTED");
});
test("rejects look-ahead, wrong identity and missing cost-safe point-in-time declarations", () => {
 const e = evidence(); const samples = [...e.samples]; samples[0] = { ...samples[0]!, forecastAt: now + 1 };
 assert.equal(assessForecastAccuracy({ ...e, samples }, policy).status, "REJECTED");
 assert.equal(assessForecastAccuracy({ ...e, pointInTimeSafe: false }, policy).status, "REJECTED");
 assert.equal(assessForecastAccuracy({ ...e, costsIncluded: false }, policy).status, "REJECTED");
});
test("abstentions reduce coverage and cannot be used to hide hard observations", () => {
 const e = evidence(); const samples = e.samples.map((s, i) => i < 30 ? { ...s, decision: "ABSTAIN" as const } : s);
 const r = assessForecastAccuracy({ ...e, samples }, { ...policy, minimumCoverage: 0.8 });
 assert.equal(r.status, "TARGET_NOT_MET");
 assert.equal(r.coveragePct, 66.66666666666666);
 assert.ok(r.findings.some(x => x.includes("coverage")));
});
test("insufficient class samples remain inconclusive, not passed", () => {
 const e = evidence().samples.slice(0, 20);
 const r = assessForecastAccuracy({ ...evidence(), samples: e }, policy);
 assert.equal(r.status, "INCONCLUSIVE");
});
test("low accuracy and negative net results fail the target", () => {
 const e = evidence(); const samples = e.samples.map((s, i) => {
  if (i % 5 === 0) return { ...s, decision: "ABSTAIN" as const, actualNetBps: -2 };
  if (i % 4 === 1) {
   const wrong = s.actual === "UP" ? "DOWN" as const : s.actual === "DOWN" ? "FLAT" as const : "UP" as const;
   const probabilities = wrong === "UP" ? { up: 0.98, down: 0.01, flat: 0.01 } : wrong === "DOWN" ? { up: 0.01, down: 0.98, flat: 0.01 } : { up: 0.01, down: 0.01, flat: 0.98 };
   return { ...s, decision: wrong, probabilities, actualNetBps: -2 };
  }
  return s;
 });
 const r = assessForecastAccuracy({ ...e, samples }, { ...policy, minimumCoverage: 0.5, targetAccuracy: 0.99 });
 assert.equal(r.status, "TARGET_NOT_MET");
 assert.ok(r.findings.length > 0);
});

test("rejects outcomes recorded before the declared forecast horizon has matured", () => {
 const e = evidence(); const samples = [...e.samples];
 samples[0] = { ...samples[0]!, outcomeAt: samples[0]!.forecastAt + 299_999 };
 assert.equal(assessForecastAccuracy({ ...e, samples }, policy).status, "REJECTED");
});
