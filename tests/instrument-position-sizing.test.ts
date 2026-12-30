import test from "node:test";
import assert from "node:assert/strict";
import { calculateInstrumentPositionSize } from "../src/risk/instrument-position-sizing.ts";
import type { InstrumentSpec } from "../src/market/instruments.ts";

const fxInstrument: InstrumentSpec = {
  symbol:"EURUSD",assetClass:"FOREX",quoteCurrency:"USD",accountCurrency:"KES",
  contractSize:100_000,tickSize:0.0001,tickValue:1,minQuantity:1,quantityStep:1,
  maxLeverage:30,tradingSession:"BROKER_DEFINED",shortSellingAllowed:true,
  fractionalQuantityAllowed:false
};
const base = {
  equity:2_000_000,freeMargin:80_000,riskPct:0.5,entryPrice:1.1,stopPrice:1.095,
  instrument:fxInstrument,quoteToAccountRate:130,tickValuePerQuantityQuote:1,
  marginPerQuantityAccount:4_000,estimatedRoundTripCostPerQuantityAccount:50
};
test("instrument sizing converts quote risk into account currency and respects margin", () => {
  const result = calculateInstrumentPositionSize(base);
  assert.ok(result);
  assert.ok(result!.estimatedStopLossAccount + result!.estimatedRoundTripCostsAccount <= result!.riskBudgetAccount);
  assert.ok(result!.estimatedMarginAccount <= base.freeMargin);
  assert.equal(result!.stopTicks, 50);
  assert.equal(result!.quantity, 1);
});
test("instrument sizing rounds stop distance up to whole ticks", () => {
  const result = calculateInstrumentPositionSize({...base,stopPrice:1.09495});
  assert.equal(result?.stopTicks, 51);
});
test("instrument sizing rejects minimum quantity above risk budget", () => {
  const result = calculateInstrumentPositionSize({...base,riskPct:0.01});
  assert.equal(result?.quantity, 0);
  assert.ok(result?.warnings[0].includes("Minimum tradable"));
});
test("instrument sizing rejects missing currency conversion and invalid margin", () => {
  assert.equal(calculateInstrumentPositionSize({...base,quoteToAccountRate:0}), null);
  assert.equal(calculateInstrumentPositionSize({...base,marginPerQuantityAccount:0}), null);
});
test("fractional shares respect instrument quantity step", () => {
  const stock: InstrumentSpec = {...fxInstrument,symbol:"ABC",assetClass:"INDIVIDUAL_STOCK",quoteCurrency:"USD",accountCurrency:"USD",tickSize:0.01,minQuantity:0.01,quantityStep:0.01,fractionalQuantityAllowed:true,shortSellingAllowed:false,exchange:"NASDAQ",sector:"Technology"};
  const result = calculateInstrumentPositionSize({...base,instrument:stock,equity:10_000,freeMargin:10_000,riskPct:1,entryPrice:100,stopPrice:99,quoteToAccountRate:1,tickValuePerQuantityQuote:0.01,marginPerQuantityAccount:10,estimatedRoundTripCostPerQuantityAccount:0.001});
  assert.ok(result);
  assert.ok(Math.abs(result!.quantity * 100 - Math.round(result!.quantity * 100)) < 1e-6);
});
