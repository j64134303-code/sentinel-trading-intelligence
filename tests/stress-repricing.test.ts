import test from "node:test";
import assert from "node:assert/strict";
import { assessStressRepricing, type StressRepricingInput } from "../src/portfolio/stress-repricing.ts";

const hash = "a".repeat(64);
const now = 1_800_000_000_000;
const positions = [
  { positionId: "fx-1", symbol: "EURUSD", assetClass: "FOREX" as const, notionalAccount: 10_000 },
  { positionId: "opt-1", symbol: "SPY-CALL", assetClass: "OPTION" as const, notionalAccount: 2_000 }
];
const scenarios = [
  { id: "RATES_UP", inputFingerprint: hash, observedAt: now },
  { id: "GAP_DOWN", inputFingerprint: "b".repeat(64), observedAt: now }
];
const repricings = positions.flatMap((p, i) => scenarios.map((s, j) => ({
  positionId: p.positionId, symbol: p.symbol, assetClass: p.assetClass,
  scenarioId: s.id, modelId: p.assetClass === "OPTION" ? "options-surface-pricer" : "fx-shock-pricer",
  modelVersion: "v1.2.0", observedAt: now, baseValueAccount: p.notionalAccount,
  stressedValueAccount: p.notionalAccount - (i + 1) * (j + 1) * 50,
  inputFingerprint: s.inputFingerprint, evidenceHash: (i + j + 1).toString(16).padStart(64, "0")
})));
const base: StressRepricingInput = {
  equityAccount: 10_000, asOf: now, positions, scenarios, repricings,
  policy: { maxModelAgeMs: 60_000, maxReferenceMarkDeviationPct: 1,
    maxTotalStressLossPct: 10, maxSingleScenarioLossPct: 5,
    maxPositions: 50, maxScenarios: 20 }
};

test("aggregates complete specialist repricing without a universal asset formula", () => {
  const r = assessStressRepricing(base);
  assert.equal(r.status, "CLEAR");
  assert.equal(r.repricingCount, 4);
  assert.equal(r.totalConservativeLossPct, 4.5);
  assert.equal(r.scenarioLossPct.RATES_UP, 1.5);
  assert.equal(r.assetClassLossPct.FOREX, 1.5);
  assert.equal(r.isTradeInstruction, false);
});

test("requires every position to be repriced in every scenario", () => {
  const r = assessStressRepricing({ ...base, repricings: base.repricings.slice(1) });
  assert.equal(r.status, "BLOCK");
  assert.ok(r.reasons.some(x => x.includes("coverage")));
});

test("rejects stale, future, mismatched and unverified repricing evidence", () => {
  const mutations = [
    { observedAt: now - 60_001 },
    { observedAt: now + 1 },
    { inputFingerprint: "c".repeat(64) },
    { evidenceHash: "not-a-hash" },
    { assetClass: "CRYPTO" as const }
  ];
  for (const change of mutations) {
    assert.equal(assessStressRepricing({ ...base, repricings: base.repricings.map((m, i) => i === 0 ? { ...m, ...change } : m) }).status, "BLOCK");
  }
});

test("rejects duplicate repricings and marks outside the portfolio", () => {
  assert.equal(assessStressRepricing({ ...base, repricings: [...base.repricings, base.repricings[0]] }).status, "BLOCK");
  assert.equal(assessStressRepricing({ ...base, repricings: base.repricings.map((m, i) => i === 0 ? { ...m, positionId: "unknown" } : m) }).status, "BLOCK");
});

test("blocks reference mark drift and excessive losses", () => {
  const drift = { ...base, repricings: base.repricings.map((m, i) => i === 0 ? { ...m, baseValueAccount: 11_000 } : m) };
  assert.equal(assessStressRepricing(drift).status, "BLOCK");
  const loss = { ...base, policy: { ...base.policy, maxTotalStressLossPct: 1 } };
  assert.equal(assessStressRepricing(loss).status, "BLOCK");
});

test("handles gains without offsetting losses and blocks malformed policy", () => {
  const gain = { ...base, repricings: base.repricings.map((m, i) => i === 0 ? { ...m, stressedValueAccount: 11_000 } : m) };
  const r = assessStressRepricing(gain);
  assert.equal(r.status, "CLEAR");
  assert.equal(r.totalConservativeLossPct, 4);
  assert.equal(assessStressRepricing({ ...base, policy: { ...base.policy, maxModelAgeMs: 0 } }).status, "BLOCK");
});
