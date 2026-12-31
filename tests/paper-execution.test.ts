import test from "node:test";
import assert from "node:assert/strict";
import { simulatePaperIOC, type PaperBookSnapshot, type PaperIOCOrder, type PaperExecutionPolicy } from "../src/execution/paper-execution.ts";

const now=10_000;
const order=(overrides:Partial<PaperIOCOrder>={}):PaperIOCOrder=>({
  orderId:"paper-001",strategyId:"fx-scalper-v1",symbol:"EURUSD",side:"BUY",
  quantity:4,limitPrice:101,submittedAt:9_600,arrivalAt:9_700,...overrides
});
const book=(overrides:Partial<PaperBookSnapshot>={}):PaperBookSnapshot=>({
  snapshotId:"book-001",providerId:"feed-a",providerGroup:"vendor-a",symbol:"EURUSD",
  eventAt:9_000,receivedAt:9_500,sequence:7,authenticationProof:"signed-book",
  bids:[{price:99.9,quantity:10},{price:99.8,quantity:10}],
  asks:[{price:100.1,quantity:2},{price:100.2,quantity:5}],
  ...overrides
});
const policy:PaperExecutionPolicy={maxBookAgeMs:2_000,maxFutureSkewMs:100,maximumLevels:5,adverseSlippageBps:2,commissionBps:1};

test("fills IOC across visible ask levels with adverse slippage and fees",()=>{
  const r=simulatePaperIOC(order(),book(),policy,now);
  assert.equal(r.status,"FILLED");
  assert.equal(r.filledQuantity,4);
  assert.equal(r.remainingQuantity,0);
  assert.equal(r.fills.length,2);
  assert.ok(r.averageFillPrice!>100.1);
  assert.ok(r.commission>0);
  assert.equal(r.canSubmitLiveOrder,false);
  assert.equal(r.isPaperOnly,true);
});
test("partially fills only available depth and cancels IOC remainder",()=>{
  const r=simulatePaperIOC(order({quantity:10}),book(),policy,now);
  assert.equal(r.status,"PARTIAL_FILL");
  assert.equal(r.filledQuantity,7);
  assert.equal(r.remainingQuantity,3);
  assert.equal(r.remainderAction,"CANCELLED_IOC");
});
test("does not fill beyond bounded limit after adverse slippage",()=>{
  const r=simulatePaperIOC(order({limitPrice:100.05}),book(),policy,now);
  assert.equal(r.status,"NO_FILL");
  assert.equal(r.filledQuantity,0);
  assert.equal(r.remainderAction,"CANCELLED_IOC");
});
test("sell execution consumes bids and subtracts commission from proceeds",()=>{
  const r=simulatePaperIOC(order({side:"SELL",limitPrice:99.7}),book(),policy,now);
  assert.equal(r.status,"FILLED");
  assert.ok(r.averageFillPrice!<99.9);
  assert.ok(r.totalCostOrProceeds<r.grossNotional);
});
test("rejects look-ahead book snapshots received after order submission",()=>{
  const r=simulatePaperIOC(order(),book({receivedAt:9_650}),policy,now);
  assert.equal(r.status,"REJECTED");
  assert.ok(r.reasons[0].includes("invalid/stale"));
});
test("rejects stale, crossed, unsorted and malformed book evidence",()=>{
  assert.equal(simulatePaperIOC(order(),book({receivedAt:7_000}),policy,now).status,"REJECTED");
  assert.equal(simulatePaperIOC(order(),book({asks:[{price:99,quantity:2}]}),policy,now).status,"REJECTED");
  assert.equal(simulatePaperIOC(order(),book({asks:[{price:100.2,quantity:2},{price:100.1,quantity:3}]}),policy,now).status,"REJECTED");
  assert.equal(simulatePaperIOC(order(),book({bids:[]}),policy,now).status,"REJECTED");
});
test("rejects mismatched symbol and invalid policy",()=>{
  assert.equal(simulatePaperIOC(order(),book({symbol:"GBPUSD"}),policy,now).status,"REJECTED");
  assert.equal(simulatePaperIOC(order(),book(),{...policy,adverseSlippageBps:-1},now).status,"REJECTED");
});
test("never allows live order submission",()=>{
  const r=simulatePaperIOC(order(),book(),policy,now);
  assert.equal(r.canSubmitLiveOrder,false);
  assert.equal(r.isPaperOnly,true);
});
