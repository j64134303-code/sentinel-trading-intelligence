import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBoundTradeAuthorization } from "../src/execution/bound-trade-authorization.ts";
import type { BoundTradeAuthorizationInput } from "../src/execution/bound-trade-authorization.ts";

const now = 100_000;
const base: BoundTradeAuthorizationInput = {
  binding: {
    tradeId:"proposal-1",systemId:"trend-system",systemVersion:"1.2.0",strategyId:"ema-breakout",
    strategyVersion:"3.1.0",accountId:"demo-1",accountSystemId:"trend-system",accountMode:"DEMO",
    requestedMode:"DEMO",market:"FOREX",instrument:"EURUSD",timeframe:"M5",riskProfileId:"trend-risk",
    riskProfileSystemId:"trend-system",signalSystemId:"trend-system",signalStrategyId:"ema-breakout",
    signalStrategyVersion:"3.1.0"
  },
  systemPolicy: {
    systemId:"trend-system",systemVersion:"1.2.0",strategyId:"ema-breakout",strategyVersion:"3.1.0",
    accountId:"demo-1",accountSystemId:"trend-system",accountMode:"DEMO",allowedMarkets:["FOREX"],
    allowedInstruments:["EURUSD"],allowedTimeframes:["M5"],riskProfileId:"trend-risk",
    riskProfileSystemId:"trend-system",strategyEnabled:true,strategyQuarantined:false,
    strategyStage:"DEMO",liveExecutionEnabled:false
  },
  proposal: {
    proposalId:"proposal-1",revision:1,accountId:"demo-1",strategyId:"ema-breakout",symbol:"EURUSD",
    side:"BUY",quantity:1000,entryPrice:1.1,stopLossPrice:1.095,takeProfitPrice:1.11,
    estimatedMaxLoss:5,estimatedNotional:1100,riskPctOfEquity:0.5,createdAt:99_000,
    expiresAt:110_000,evidenceIds:["quote-1","risk-1"]
  },
  authorityPolicy: {
    mode:"APPROVAL_REQUIRED",enabled:true,killSwitchActive:false,riskGuardianPassed:true,
    marketDataFresh:true,accountReconciled:true,maxRiskPctPerTrade:1,maxEstimatedNotional:2000,
    maxDailyDrawdownPct:3,currentDailyDrawdownPct:0.5,allowedSymbols:["EURUSD"]
  },
  now
};

test("identity and risk gates both pass but proposal still awaits explicit approval",()=>{
  const r=evaluateBoundTradeAuthorization(base);
  assert.equal(r.status,"AWAITING_APPROVAL");
  assert.equal(r.maySubmitOrder,false);
});
test("cross-system signal is blocked before risk authorization",()=>{
  const r=evaluateBoundTradeAuthorization({...base,binding:{...base.binding,signalSystemId:"other-system"}});
  assert.equal(r.status,"BLOCKED");
  assert.equal(r.maySubmitOrder,false);
});
test("proposal cannot silently switch strategy, account or instrument",()=>{
  for(const proposal of [
    {...base.proposal,strategyId:"other-strategy"},
    {...base.proposal,accountId:"other-account"},
    {...base.proposal,symbol:"GBPUSD"},
    {...base.proposal,proposalId:"other-trade"}
  ]) assert.equal(evaluateBoundTradeAuthorization({...base,proposal}).status,"BLOCKED");
});
test("stale market data and kill switch still block an identity-valid trade",()=>{
  assert.equal(evaluateBoundTradeAuthorization({...base,authorityPolicy:{...base.authorityPolicy,marketDataFresh:false}}).status,"BLOCKED");
  assert.equal(evaluateBoundTradeAuthorization({...base,authorityPolicy:{...base.authorityPolicy,killSwitchActive:true}}).status,"BLOCKED");
});
test("live read-only account cannot become an executable proposal",()=>{
  const binding={...base.binding,accountMode:"LIVE_READ_ONLY" as const,requestedMode:"LIVE_READ_ONLY" as const};
  const systemPolicy={...base.systemPolicy,accountMode:"LIVE_READ_ONLY" as const};
  assert.equal(evaluateBoundTradeAuthorization({...base,binding,systemPolicy}).status,"BLOCKED");
});
