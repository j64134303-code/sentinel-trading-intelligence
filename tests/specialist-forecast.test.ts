import test from "node:test";
import assert from "node:assert/strict";
import { assessSpecialistForecast } from "../src/forecast/specialist.ts";
import type { ModelForecast } from "../src/forecast/ensemble.ts";
import type { MarketFeature } from "../src/market/asset-profiles.ts";

const now = 1_800_000_000_000;
const forecasts: ModelForecast[] = [
  { modelId:"fx-a", independenceGroup:"macro", symbol:"EURUSD", horizonMs:3_600_000, probabilityUp:0.7, brierScore:0.16, calibrationSamples:300, generatedAt:now },
  { modelId:"fx-b", independenceGroup:"price-action", symbol:"EURUSD", horizonMs:3_600_000, probabilityUp:0.68, brierScore:0.18, calibrationSamples:250, generatedAt:now }
];
const fxFeatures: MarketFeature[] = ["MACRO_CURRENCY_EVENTS","SESSION_LIQUIDITY","ROLLOVER_AND_SWAP_COST","LIQUIDITY_AND_SPREAD"];
const fxCosts = ["bid-ask spread","commission","swap/rollover","slippage","currency conversion"];

test("Forex specialist only assesses forecasts after FX-specific evidence and costs pass", () => {
  const result = assessSpecialistForecast({assetClass:"FOREX",symbol:"EURUSD",horizonMs:3_600_000,availableFeatures:fxFeatures,verifiedCostInputs:fxCosts,forecasts,now});
  assert.equal(result.evidenceReady,true);
  assert.equal(result.forecast.direction,"UP");
  assert.equal(result.isTradeInstruction,false);
});

test("missing FX rollover evidence and cost blocks forecast", () => {
  const result = assessSpecialistForecast({assetClass:"FOREX",symbol:"EURUSD",horizonMs:3_600_000,availableFeatures:fxFeatures.filter(x=>x!=="ROLLOVER_AND_SWAP_COST"),verifiedCostInputs:fxCosts.filter(x=>x!=="swap/rollover"),forecasts,now});
  assert.equal(result.evidenceReady,false);
  assert.equal(result.forecast.direction,"UNAVAILABLE");
  assert.ok(result.missingFeatures.includes("ROLLOVER_AND_SWAP_COST"));
  assert.ok(result.missingCostInputs.includes("swap/rollover"));
});

test("Bitcoin requires extra issuance, network, perpetual and venue evidence", () => {
  const result = assessSpecialistForecast({assetClass:"CRYPTO",symbol:"BTCUSD",horizonMs:3_600_000,availableFeatures:["EXCHANGE_ORDER_BOOK","FUNDING_AND_BASIS","ON_CHAIN_ACTIVITY","TOKEN_CONTRACT_AND_NETWORK_RISK","VENUE_AND_COUNTERPARTY_RISK","LIQUIDITY_AND_SPREAD"],verifiedCostInputs:["maker/taker fees","spread","slippage and market impact","funding payments","borrow costs where applicable","network and withdrawal fees"],forecasts:[],now});
  assert.equal(result.evidenceReady,false);
  assert.deepEqual(result.missingFeatures.filter(x=>x.startsWith("BTC_")),["BTC_ISSUANCE_AND_HALVING","BTC_NETWORK_AND_MINER_FLOWS","BTC_PERPETUAL_BASIS","BTC_CROSS_VENUE_LIQUIDITY"]);
});

test("other crypto does not inherit Bitcoin-only evidence requirements", () => {
  const result = assessSpecialistForecast({assetClass:"CRYPTO",symbol:"ETHUSD",horizonMs:3_600_000,availableFeatures:["EXCHANGE_ORDER_BOOK","FUNDING_AND_BASIS","ON_CHAIN_ACTIVITY","TOKEN_CONTRACT_AND_NETWORK_RISK","VENUE_AND_COUNTERPARTY_RISK","LIQUIDITY_AND_SPREAD"],verifiedCostInputs:["maker/taker fees","spread","slippage and market impact","funding payments","borrow costs where applicable","network and withdrawal fees"],forecasts:[],now});
  assert.equal(result.evidenceReady,true);
  assert.equal(result.forecast.direction,"UNAVAILABLE");
});

test("specialist assessment can never become an order instruction", () => {
  const result = assessSpecialistForecast({assetClass:"FOREX",symbol:"EURUSD",horizonMs:3_600_000,availableFeatures:fxFeatures,verifiedCostInputs:fxCosts,forecasts,now});
  assert.equal(result.isTradeInstruction,false);
  assert.equal(result.forecast.isTradeInstruction,false);
});
