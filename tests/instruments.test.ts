import test from "node:test";
import assert from "node:assert/strict";
import { canProposeSide, validateFundamentals, validateInstrument, type InstrumentSpec } from "../src/market/instruments.ts";

const stock: InstrumentSpec = {
  symbol:"AAPL",assetClass:"INDIVIDUAL_STOCK",quoteCurrency:"USD",accountCurrency:"USD",
  contractSize:1,tickSize:.01,tickValue:.01,minQuantity:1,quantityStep:1,maxLeverage:1,
  tradingSession:"EXCHANGE",shortSellingAllowed:false,fractionalQuantityAllowed:true,
  exchange:"NASDAQ",sector:"Technology"
};

test("instrument contract supports stocks and exchange-specific constraints", () => {
  assert.deepEqual(validateInstrument(stock,100),[]);
  assert.equal(canProposeSide(stock,"LONG"),true);
  assert.equal(canProposeSide(stock,"SHORT"),false);
});

test("instrument validation rejects missing stock exchange and invalid contract specs", () => {
  const errors = validateInstrument({...stock,exchange:"",tickSize:0},100);
  assert.ok(errors.some(error => error.includes("exchange")));
  assert.ok(errors.some(error => error.includes("tickSize")));
});

test("fundamental validation accepts fresh, source-attributed equity data", () => {
  const errors = validateFundamentals({
    symbol:"AAPL",observedAt:90,fiscalPeriod:"FY2026-Q3",source:"licensed-provider",
    revenueGrowthPct:8,earningsGrowthPct:11,debtToEquity:1.2,freeCashFlow:1000,
    priceToEarnings:24,priceToSales:7,dividendYieldPct:.5
  },stock,100,1000);
  assert.deepEqual(errors,[]);
});

test("fundamental validation rejects stale or mismatched data", () => {
  const errors = validateFundamentals({
    symbol:"MSFT",observedAt:1,fiscalPeriod:"FY2024",source:"provider"
  },stock,100,10);
  assert.ok(errors.some(error => error.includes("does not match")));
  assert.ok(errors.some(error => error.includes("stale")));
});

test("fundamental validation cannot be misapplied to forex", () => {
  const errors = validateFundamentals({
    symbol:"EURUSD",observedAt:90,fiscalPeriod:"N/A",source:"provider"
  },{...stock,symbol:"EURUSD",assetClass:"FOREX"},100,1000);
  assert.ok(errors.some(error => error.includes("only applicable")));
});
