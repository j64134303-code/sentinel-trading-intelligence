import test from "node:test";
import assert from "node:assert/strict";
import { calculatePositionSize } from "../src/risk/position-sizing.ts";
import { transitionOrder, maySubmitOrder } from "../src/execution/order-state.ts";
import { canPromoteStrategy } from "../src/strategy/registry.ts";
import { assessMultiTimeframe } from "../src/market/multi-timeframe.ts";
import { assessStructure } from "../src/market/structure.ts";
import { estimateExecutionCost } from "../src/execution/cost-model.ts";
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
