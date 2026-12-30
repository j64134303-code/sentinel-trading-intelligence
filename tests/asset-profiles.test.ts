import test from "node:test";
import assert from "node:assert/strict";
import { getAssetClassProfile, validateAssetClassEvidence, cryptoAssetRiskAdditions } from "../src/market/asset-profiles.ts";

test("Forex has currency macro, session and rollover-specific requirements", () => {
  const p = getAssetClassProfile("FOREX");
  assert.ok(p.requiredFeatures.includes("MACRO_CURRENCY_EVENTS"));
  assert.ok(p.requiredFeatures.includes("ROLLOVER_AND_SWAP_COST"));
  assert.ok(p.specialRiskControls.some(x => x.includes("currency-pair")));
});

test("Bitcoin and crypto use 24/7 venue, funding, on-chain and custody risk analysis", () => {
  const p = getAssetClassProfile("CRYPTO");
  assert.equal(p.marketHours, "24_7");
  assert.ok(p.requiredFeatures.includes("ON_CHAIN_ACTIVITY"));
  assert.ok(p.requiredFeatures.includes("FUNDING_AND_BASIS"));
  assert.ok(p.specialRiskControls.some(x => x.includes("custody")));
  assert.ok(cryptoAssetRiskAdditions("BTC/USDT").some(x => x.includes("halving")));
  assert.deepEqual(cryptoAssetRiskAdditions("ETH/USDT"), []);
});

test("stocks require filings, corporate actions and sector peer context", () => {
  const p = getAssetClassProfile("INDIVIDUAL_STOCK");
  assert.ok(p.requiredFeatures.includes("EARNINGS_AND_FILINGS"));
  assert.ok(p.requiredFeatures.includes("CORPORATE_ACTIONS"));
  assert.ok(p.requiredFeatures.includes("SECTOR_AND_PEER_DATA"));
});

test("options and futures require their own contract risk inputs", () => {
  assert.ok(getAssetClassProfile("OPTION").requiredFeatures.includes("VOLATILITY_SURFACE"));
  assert.ok(getAssetClassProfile("FUTURE").requiredFeatures.includes("EXPIRY_AND_ROLL_SCHEDULE"));
});

test("analysis is not marked ready when any required data or cost input is missing", () => {
  const result = validateAssetClassEvidence("FOREX", ["SESSION_LIQUIDITY"], ["spread"]);
  assert.equal(result.readyForAnalysis, false);
  assert.ok(result.missingFeatures.length > 0);
  assert.ok(result.missingCostInputs.length > 0);
  assert.equal(result.liveExecutionEnabled, false);
});

test("full verified evidence can pass analysis readiness without enabling execution", () => {
  const p = getAssetClassProfile("CRYPTO");
  const result = validateAssetClassEvidence("CRYPTO", p.requiredFeatures, p.mandatoryCostInputs);
  assert.equal(result.readyForAnalysis, true);
  assert.equal(result.liveExecutionEnabled, false);
});


test("agriculture exposes seasonal strategy as an explicit strategy family", () => {
  assert.ok(getAssetClassProfile("AGRICULTURE").preferredStrategyFamilies.includes("SEASONAL"));
});
