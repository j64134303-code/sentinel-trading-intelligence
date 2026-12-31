import test from "node:test";
import assert from "node:assert/strict";
import { evaluateFinalTradeExecutionGate } from "../src/execution/final-trade-execution-gate.ts";
import type { FinalTradeExecutionGateInput } from "../src/execution/final-trade-execution-gate.ts";

const now = 100_000;
const base: FinalTradeExecutionGateInput = {
  authorization: {
    binding: {tradeId:"trade-1",systemId:"sys-a",systemVersion:"1",strategyId:"strat-a",strategyVersion:"1",accountId:"demo-a",accountSystemId:"sys-a",accountMode:"DEMO",requestedMode:"DEMO",market:"FOREX",instrument:"EURUSD",timeframe:"M5",riskProfileId:"risk-a",riskProfileSystemId:"sys-a",signalSystemId:"sys-a",signalStrategyId:"strat-a",signalStrategyVersion:"1"},
    systemPolicy: {systemId:"sys-a",systemVersion:"1",strategyId:"strat-a",strategyVersion:"1",accountId:"demo-a",accountSystemId:"sys-a",accountMode:"DEMO",allowedMarkets:["FOREX"],allowedInstruments:["EURUSD"],allowedTimeframes:["M5"],riskProfileId:"risk-a",riskProfileSystemId:"sys-a",strategyEnabled:true,strategyQuarantined:false,strategyStage:"DEMO",liveExecutionEnabled:false},
    proposal: {proposalId:"trade-1",revision:1,accountId:"demo-a",strategyId:"strat-a",symbol:"EURUSD",side:"BUY",quantity:1000,entryPrice:1.1,stopLossPrice:1.09,takeProfitPrice:1.12,estimatedMaxLoss:10,estimatedNotional:1100,riskPctOfEquity:0.5,createdAt:99_000,expiresAt:110_000,evidenceIds:["quote-1"]},
    authorityPolicy: {mode:"APPROVAL_REQUIRED",enabled:true,killSwitchActive:false,riskGuardianPassed:true,marketDataFresh:true,accountReconciled:true,maxRiskPctPerTrade:1,maxEstimatedNotional:2000,maxDailyDrawdownPct:3,currentDailyDrawdownPct:0.5,allowedSymbols:["EURUSD"]},
    now
  },
  safety: {orderState:"APPROVED",explicitApproval:true,strategyQuarantined:false,globalKillSwitchActive:false,brokerState:"RECONCILED",marketDataIntegrity:"VALID",accountDrawdownPct:1,maxAccountDrawdownPct:5,evaluatedAt:now,now,maxStateAgeMs:2000}
};

test("final gate requires exact proposal approval and still never permits submission",()=>{
  const result=evaluateFinalTradeExecutionGate(base);
  assert.equal(result.allowed,false);
  assert.ok(result.reasons.includes("Exact trade proposal is awaiting user approval"));
});
test("cross-system identity fails at the final boundary",()=>{
  const result=evaluateFinalTradeExecutionGate({...base,authorization:{...base.authorization,binding:{...base.authorization.binding,signalSystemId:"sys-b"}}});
  assert.equal(result.allowed,false);
  assert.ok(result.reasons.some(reason=>reason.includes("System/strategy/account identity gate failed")));
});
test("stale safety state blocks the final boundary",()=>{
  const result=evaluateFinalTradeExecutionGate({...base,safety:{...base.safety,evaluatedAt:now-5000}});
  assert.equal(result.allowed,false);
  assert.ok(result.reasons.includes("Safety state is stale, future-dated or invalid"));
});
