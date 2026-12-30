import test from "node:test";
import assert from "node:assert/strict";
import {assessTradeOutcomeSafety} from "../src/execution/trade-outcome-safety.ts";
const now=1_800_000_000_000;
const policy={maxLossMultipleOfPlannedRisk:1.5,maxAccountDrawdownPct:5,consecutiveLossesBeforeQuarantine:3,wrongPredictionBeforeQuarantine:2};
const base={strategyId:"fx-trend-v1",symbol:"EURUSD",predictedSide:"LONG" as const,realizedReturnPct:-0.2,netPnlAccount:-10,plannedRiskAccount:10,accountDrawdownPct:1,consecutiveStrategyLosses:1,brokerState:"RECONCILED" as const,marketDataIntegrity:"VALID" as const,outcomeObservedAt:now,now};
test("a single wrong prediction creates a review alert and blocks new orders pending review",()=>{
 const r=assessTradeOutcomeSafety(base,policy);
 assert.equal(r.status,"REVIEW");assert.equal(r.predictionWasWrong,true);assert.equal(r.permitsNewOrders,false);assert.equal(r.automaticReversal,false);
 assert.ok(r.actions.includes("REVIEW_MODEL_AND_SIGNAL"));
});
test("repeated wrong predictions quarantine only the strategy",()=>{
 const r=assessTradeOutcomeSafety({...base,consecutiveStrategyLosses:2},policy);
 assert.equal(r.status,"STRATEGY_QUARANTINED");assert.ok(r.actions.includes("BLOCK_NEW_ORDERS_FOR_STRATEGY"));
});
test("unexpected loss beyond planned-risk multiple quarantines strategy",()=>{
 const r=assessTradeOutcomeSafety({...base,netPnlAccount:-20},policy);
 assert.equal(r.status,"STRATEGY_QUARANTINED");
});
test("bad data, unknown broker exposure or drawdown breach halts the system",()=>{
 for(const patch of [{marketDataIntegrity:"INVALID" as const},{brokerState:"UNKNOWN" as const},{accountDrawdownPct:5}]){
  const r=assessTradeOutcomeSafety({...base,...patch},policy);
  assert.equal(r.status,"SYSTEM_HALTED");assert.ok(r.actions.includes("ACTIVATE_GLOBAL_KILL_SWITCH"));
 }
});
test("correct direction with a profitable trade does not invent an incident",()=>{
 const r=assessTradeOutcomeSafety({...base,realizedReturnPct:0.2,netPnlAccount:8},policy);
 assert.equal(r.status,"SAFE");assert.equal(r.predictionWasWrong,false);assert.equal(r.tradeWasLoss,false);
});
test("stale or malformed outcome fails closed",()=>{
 const r=assessTradeOutcomeSafety({...base,outcomeObservedAt:now-400_000},policy);
 assert.equal(r.status,"SYSTEM_HALTED");assert.equal(r.severity,"CRITICAL");
});
