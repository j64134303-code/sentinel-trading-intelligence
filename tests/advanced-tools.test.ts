import test from "node:test";
import assert from "node:assert/strict";
import { calculatePositionSize } from "../src/risk/position-sizing.ts";
import { transitionOrder, maySubmitOrder } from "../src/execution/order-state.ts";
import { canPromoteStrategy } from "../src/strategy/registry.ts";
import { assessMultiTimeframe } from "../src/market/multi-timeframe.ts";
import { assessStructure } from "../src/market/structure.ts";
import { estimateExecutionCost } from "../src/execution/cost-model.ts";
import { assessEventRisk } from "../src/market/event-risk.ts";
import type { Candle } from "../src/contracts/trading.ts";

const candles: Candle[] = Array.from({length:40}, (_,i) => {
  const close = 100 + i * 0.2;
  return {time:1_800_000_000_000 - 40_000 + i*1_000, open:close-.05, high:close+.1, low:close-.1, close};
});
test("position sizing respects budget and rounds down", () => {
  const result = calculatePositionSize({equity:10000,riskPct:.5,entryPrice:100,stopPrice:99,valuePerPriceUnitPerLot:100,lotStep:.01,minLot:.01,maxLot:100,estimatedRoundTripCostPerLot:1});
  assert.ok(result);
  assert.ok(result!.estimatedLoss <= result!.riskBudget);
  assert.equal(result!.lots, .49);
});
test("position sizing refuses invalid and undersized orders", () => {
  assert.equal(calculatePositionSize({equity:0,riskPct:1,entryPrice:100,stopPrice:99,valuePerPriceUnitPerLot:1,lotStep:.01,minLot:.01,maxLot:10}), null);
  const result = calculatePositionSize({equity:10,riskPct:.1,entryPrice:100,stopPrice:99,valuePerPriceUnitPerLot:100,lotStep:.01,minLot:.01,maxLot:10});
  assert.equal(result?.lots, 0);
});
test("order cannot submit before explicit approval", () => {
  assert.equal(maySubmitOrder("APPROVED", false), false);
  assert.equal(maySubmitOrder("APPROVED", true), true);
  assert.throws(() => transitionOrder("DRAFT", "SUBMIT"));
});
test("approval lifecycle is enforced", () => {
  let state = transitionOrder("DRAFT", "REQUEST_APPROVAL");
  state = transitionOrder(state, "APPROVE");
  assert.equal(state, "APPROVED");
  state = transitionOrder(state, "SUBMIT");
  assert.equal(state, "SUBMITTING");
});
test("strategy cannot jump straight to approved", () => {
  const strategy = {id:"trend-pullback",version:"1.0.0",stage:"RESEARCH" as const,markets:["EURUSD"],timeframes:["H1"],createdAt:1};
  assert.equal(canPromoteStrategy(strategy, "APPROVED"), false);
});
test("multi-timeframe assessment rejects duplicate timeframe", () => {
  const result = assessMultiTimeframe([{timeframe:"H1",candles},{timeframe:"H1",candles}]);
  assert.equal(result.alignment, "INSUFFICIENT");
});
test("unknown broker order requires an explicit reconciled outcome", () => {
  assert.throws(() => transitionOrder("UNKNOWN", "ACK" as never));
  assert.equal(transitionOrder("UNKNOWN", "RECONCILE_PARTIAL_FILL"), "PARTIALLY_FILLED");
  assert.equal(transitionOrder("UNKNOWN", "RECONCILE_FILL"), "FILLED");
  assert.equal(transitionOrder("UNKNOWN", "RECONCILE_CANCEL"), "CANCELLED");
});
test("insufficient swing history is unconfirmed, not a range", () => {
  assert.equal(assessStructure(candles).trend, "UNCONFIRMED");
});

test("execution cost model includes spread, two-sided commission and slippage", () => {
  const result = estimateExecutionCost({bid:99,ask:101,quantity:2,contractMultiplier:1,commissionPerSide:1,slippageBpsPerSide:10});
  assert.ok(result);
  assert.equal(result!.spreadCost, 4);
  assert.equal(result!.commissionCost, 2);
  assert.equal(result!.slippageCost, 0.4);
  assert.equal(result!.totalRoundTripCost, 6.4);
});
test("execution cost model rejects invalid quotes and unbounded inputs", () => {
  assert.equal(estimateExecutionCost({bid:102,ask:101,quantity:1,contractMultiplier:1,commissionPerSide:0,slippageBpsPerSide:2}), null);
  assert.equal(estimateExecutionCost({bid:100,ask:101,quantity:1,contractMultiplier:1,commissionPerSide:0,slippageBpsPerSide:10_001}), null);
});

test("high-impact relevant events activate the configured blackout", () => {
  const result = assessEventRisk({now:1_000_000,relevantCurrencies:["USD","EUR"],blackoutBeforeMs:60_000,blackoutAfterMs:30_000,events:[
    {id:"cpi",name:"Inflation release",currency:"USD",impact:"HIGH",scheduledAt:1_030_000},
    {id:"minor",name:"Minor release",currency:"EUR",impact:"LOW",scheduledAt:1_010_000}
  ]});
  assert.equal(result.blocked, true);
  assert.equal(result.activeEvents.length, 1);
});
test("economic event gate fails closed on malformed calendar data", () => {
  const result = assessEventRisk({now:1_000_000,relevantCurrencies:["USD"],blackoutBeforeMs:60_000,blackoutAfterMs:30_000,events:[
    {id:"bad",name:"Bad timestamp",currency:"USD",impact:"HIGH",scheduledAt:Number.NaN}
  ]});
  assert.equal(result.blocked, true);
});
test("irrelevant currency and low-impact events do not trigger high-impact blackout", () => {
  const result = assessEventRisk({now:1_000_000,relevantCurrencies:["EUR"],blackoutBeforeMs:60_000,blackoutAfterMs:30_000,events:[
    {id:"usd",name:"US release",currency:"USD",impact:"HIGH",scheduledAt:1_000_000},
    {id:"eur-low",name:"Low event",currency:"EUR",impact:"LOW",scheduledAt:1_000_000}
  ]});
  assert.equal(result.blocked, false);
});

import { validatePortfolioExposure } from "../src/risk/portfolio-exposure.ts";

test("portfolio guard blocks excessive correlated pair exposure", () => {
  const errors = validatePortfolioExposure(
    [{symbol:"EURUSD",riskPct:.6},{symbol:"GBPUSD",riskPct:.6}],
    {"EURUSD|GBPUSD":.82},
    {maxTotalOpenRiskPct:2,maxCorrelatedPairRiskPct:1,correlationThreshold:.7,requireCompleteCorrelationMatrix:true}
  );
  assert.ok(errors.some(error => error.includes("Correlated exposure")));
});
test("portfolio guard fails closed when required correlation data is missing", () => {
  const errors = validatePortfolioExposure(
    [{symbol:"EURUSD",riskPct:.2},{symbol:"GBPUSD",riskPct:.2}],
    {},
    {maxTotalOpenRiskPct:2,maxCorrelatedPairRiskPct:1,correlationThreshold:.7,requireCompleteCorrelationMatrix:true}
  );
  assert.ok(errors.some(error => error.includes("Correlation is unavailable")));
});
test("portfolio guard rejects total risk and malformed symbols", () => {
  const errors = validatePortfolioExposure(
    [{symbol:"EURUSD",riskPct:1.2},{symbol:"GBPUSD",riskPct:1.1}],
    {"EURUSD|GBPUSD":.2},
    {maxTotalOpenRiskPct:2,maxCorrelatedPairRiskPct:1.5,correlationThreshold:.7,requireCompleteCorrelationMatrix:false}
  );
  assert.ok(errors.some(error => error.includes("Total portfolio")));
});

test("structure identifies equal-high liquidity and a bearish sweep", () => {
  const bars: Candle[] = Array.from({length:9},(_,i)=>({
    time:1_800_000_000_000+i*60_000,open:100,high:102,low:99,close:100.5
  }));
  bars[2] = {...bars[2],high:105};
  bars[5] = {...bars[5],high:105.02};
  bars[8] = {...bars[8],open:104.8,high:106,low:103.5,close:104.5};
  const result = assessStructure(bars,8);
  assert.ok(result.equalHighLiquidity.length > 0);
  assert.equal(result.bearishLiquiditySweep,true);
  assert.ok((result.sweptHighLevel ?? 0) > 105);
});
test("multi-timeframe analysis rejects stale and malformed bars", () => {
  const stale = assessMultiTimeframe([{timeframe:"H1",candles}],{now:candles.at(-1)!.time+10_000_000,maxLatestBarAgeMs:60_000});
  assert.equal(stale.alignment,"INSUFFICIENT");
  assert.ok(stale.reasons.some(reason=>reason.includes("stale")));
  const malformedBars=[...candles];
  malformedBars[10]={...malformedBars[10],high:malformedBars[10].low-1};
  const malformed=assessMultiTimeframe([{timeframe:"H1",candles:malformedBars}]);
  assert.equal(malformed.alignment,"INSUFFICIENT");
  assert.ok(malformed.reasons.some(reason=>reason.includes("invalid high")));
});
