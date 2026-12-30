import test from "node:test";
import assert from "node:assert/strict";
import { analyzeEquityFundamentals } from "../src/market/equity-analysis.ts";
import type { FundamentalSnapshot } from "../src/market/instruments.ts";

const data: FundamentalSnapshot = {
  symbol:"ACME",observedAt:950,fiscalPeriod:"FY2026-Q3",source:"verified-feed",
  revenueGrowthPct:15,earningsGrowthPct:18,debtToEquity:.4,freeCashFlow:120,
  priceToEarnings:18,priceToSales:3
};
const sector = {sector:"Industrials",medianPriceToEarnings:24,medianPriceToSales:4,sampleSize:18,observedAt:950};

test("equity analysis scores growth, financial quality and sector-relative valuation", () => {
  const result = analyzeEquityFundamentals(data,sector,1000,1000);
  assert.equal(result.isTradeSignal,false);
  assert.equal(result.assessment,"ATTRACTIVE");
  assert.ok((result.compositeScore ?? 0) > 65);
  assert.equal(result.coverage,1);
});

test("missing fundamentals produce inconclusive assessment rather than invented scores", () => {
  const result = analyzeEquityFundamentals({...data,freeCashFlow:undefined},sector,1000,1000);
  assert.equal(result.assessment,"INCONCLUSIVE");
  assert.equal(result.compositeScore,null);
  assert.ok(result.warnings.some(w => w.includes("incomplete")));
});

test("stale or poorly sampled sector references fail closed", () => {
  const result = analyzeEquityFundamentals(data,{...sector,sampleSize:2,observedAt:1},1000,10);
  assert.equal(result.assessment,"INCONCLUSIVE");
  assert.equal(result.compositeScore,null);
});

test("high leverage and negative free cash flow are not hidden by growth", () => {
  const result = analyzeEquityFundamentals({
    ...data,revenueGrowthPct:80,earningsGrowthPct:90,debtToEquity:4,freeCashFlow:-50
  },sector,1000,1000);
  assert.equal(result.assessment,"WEAK");
  assert.ok(result.warnings.some(w => w.includes("Negative free cash flow")));
  assert.ok(result.warnings.some(w => w.includes("High leverage")));
});

test("valuation compares against sector multiples, not a universal stock threshold", () => {
  const expensive = analyzeEquityFundamentals({...data,priceToEarnings:60,priceToSales:12},sector,1000,1000);
  const cheaper = analyzeEquityFundamentals({...data,priceToEarnings:12,priceToSales:2},sector,1000,1000);
  assert.ok((cheaper.relativeValuationScore ?? 0) > (expensive.relativeValuationScore ?? 0));
});
