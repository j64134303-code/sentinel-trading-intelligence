import test from "node:test";
import assert from "node:assert/strict";
import { calculateInstrumentPositionSize } from "../src/risk/instrument-position-sizing.ts";
import type { InstrumentSpec } from "../src/market/instruments.ts";

const instrument: InstrumentSpec = {
 symbol:"EURUSD",assetClass:"FOREX",quoteCurrency:"USD",accountCurrency:"USD",
 contractSize:100_000,tickSize:0.0001,tickValue:1,minQuantity:1,quantityStep:1,
 maxLeverage:30,tradingSession:"BROKER_DEFINED",shortSellingAllowed:true,
 fractionalQuantityAllowed:false
};
const input = {
 equity:10_000,freeMargin:5_000,riskPct:1,entryPrice:1.1,stopPrice:1.095,
 instrument,quoteToAccountRate:1,tickValuePerQuantityQuote:1,
 marginPerQuantityAccount:100,estimatedRoundTripCostPerQuantityAccount:2
};
test("negative execution-cost estimate is rejected rather than silently clamped",()=>{
 assert.equal(calculateInstrumentPositionSize({...input,estimatedRoundTripCostPerQuantityAccount:-1}),null);
});
test("non-fractional instruments reject fractional minimum or quantity steps",()=>{
 assert.equal(calculateInstrumentPositionSize({...input,instrument:{...instrument,minQuantity:0.1}}),null);
 assert.equal(calculateInstrumentPositionSize({...input,instrument:{...instrument,quantityStep:0.1}}),null);
});
test("valid cost and integer contract sizing remains within risk and margin",()=>{
 const result=calculateInstrumentPositionSize(input);
 assert.ok(result);
 assert.ok(result!.estimatedStopLossAccount+result!.estimatedRoundTripCostsAccount<=result!.riskBudgetAccount);
 assert.ok(result!.estimatedMarginAccount<=input.freeMargin);
});
