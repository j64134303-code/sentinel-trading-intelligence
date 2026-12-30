import test from "node:test";
import assert from "node:assert/strict";
import { assessForecastEnsemble, DEFAULT_FORECAST_POLICY, type ModelForecast } from "../src/forecast/ensemble.ts";

const now = 1_800_000_000_000;
const models: ModelForecast[] = [
  { modelId:"trend-a", independenceGroup:"research-a", symbol:"BTCUSD", horizonMs:3_600_000, probabilityUp:0.72, brierScore:0.16, calibrationSamples:500, generatedAt:now },
  { modelId:"macro-b", independenceGroup:"research-b", symbol:"BTCUSD", horizonMs:3_600_000, probabilityUp:0.68, brierScore:0.18, calibrationSamples:300, generatedAt:now }
];

test("combines independent calibrated forecasts without issuing a trade instruction", () => {
  const result = assessForecastEnsemble(models, "BTCUSD", 3_600_000, now);
  assert.equal(result.direction, "UP");
  assert.ok((result.probabilityUp ?? 0) > 0.6);
  assert.equal(result.isTradeInstruction, false);
});
test("correlated models in one group cannot create false independence", () => {
  const result = assessForecastEnsemble(models.map(x => ({...x, independenceGroup:"same-provider"})), "BTCUSD", 3_600_000, now);
  assert.equal(result.direction, "UNAVAILABLE");
});
test("stale or poorly calibrated forecasts are rejected", () => {
  const result = assessForecastEnsemble(models.map((x,i) => i ? {...x, generatedAt:now-120_000} : {...x, brierScore:0.5}), "BTCUSD", 3_600_000, now);
  assert.equal(result.direction, "UNAVAILABLE");
  assert.equal(result.rejectedModels.length, 2);
});
test("model disagreement suppresses directional output", () => {
  const conflicting = [models[0], {...models[1], probabilityUp:0.25}];
  assert.equal(assessForecastEnsemble(conflicting, "BTCUSD", 3_600_000, now).direction, "NO_EDGE");
});
test("low confidence does not invent a direction", () => {
  const uncertain = models.map(x => ({...x, probabilityUp:0.52}));
  assert.equal(assessForecastEnsemble(uncertain, "BTCUSD", 3_600_000, now).direction, "NO_EDGE");
});
test("invalid policy fails closed", () => {
  assert.equal(assessForecastEnsemble(models, "BTCUSD", 3_600_000, now, {...DEFAULT_FORECAST_POLICY, minIndependentGroups:1}).direction, "UNAVAILABLE");
});
