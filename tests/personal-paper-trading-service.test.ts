import test from "node:test";
import assert from "node:assert/strict";
import {AuthenticatedMarketFeedIntake,type FeedProviderRegistration,type AuthenticatedMarketMessage,type FeedAuthenticator} from "../src/market/authenticated-feed.ts";
import {SentinelPaperTradingService,type PaperJournal,type PaperTradingPolicy} from "../src/execution/paper-trading-service.ts";
import {SentinelPersonalPaperTradingService,type PersonalPaperTradeRequest} from "../src/execution/personal-paper-trading-service.ts";
import {fingerprintTradeProposal,type TradeProposal,type TradeApproval,type TradingAuthorityPolicy} from "../src/execution/trading-authority.ts";
import type { TradeRiskContext } from "../src/execution/risk-backed-trading-authority.ts";
import type {PaperBookSnapshot,PaperIOCOrder} from "../src/execution/paper-execution.ts";

const now=10_000;
const proposal:TradeProposal={proposalId:"paper-proposal-1",revision:1,accountId:"account-1",strategyId:"strategy-1",symbol:"EURUSD",side:"BUY",quantity:3,entryPrice:101,stopLossPrice:99,takeProfitPrice:105,estimatedMaxLoss:6,estimatedNotional:303,riskPctOfEquity:0.5,createdAt:9600,expiresAt:11_000,evidenceIds:["quotes-1","forecast-1","risk-1"]};
const authority=(o:Partial<TradingAuthorityPolicy>={}):TradingAuthorityPolicy=>({mode:"AUTOMATIC",enabled:true,killSwitchActive:false,riskGuardianPassed:true,marketDataFresh:true,accountReconciled:true,maxRiskPctPerTrade:1,maxEstimatedNotional:1000,maxDailyDrawdownPct:3,currentDailyDrawdownPct:0.5,allowedSymbols:["EURUSD"],...o});
const registrations:FeedProviderRegistration[]=[
 {providerId:"feed-a",independenceGroup:"vendor-a",authMode:"SIGNED_MESSAGE",enabled:true,allowedSymbols:["EURUSD"],maxMessagesPerMinute:20,maxReceiveLatencyMs:1000,requireSequence:true},
 {providerId:"feed-b",independenceGroup:"vendor-b",authMode:"SIGNED_MESSAGE",enabled:true,allowedSymbols:["EURUSD"],maxMessagesPerMinute:20,maxReceiveLatencyMs:1000,requireSequence:true}
];
const quotes=():AuthenticatedMarketMessage[]=>[
 {providerId:"feed-a",symbol:"EURUSD",bid:99.9,ask:100.1,eventAt:9000,receivedAt:9500,sequence:7,authenticationProof:"signed"},
 {providerId:"feed-b",symbol:"EURUSD",bid:99.9,ask:100.1,eventAt:9000,receivedAt:9500,sequence:7,authenticationProof:"signed"}
];
const depth=():PaperBookSnapshot=>({snapshotId:"depth-1",providerId:"feed-a",providerGroup:"vendor-a",symbol:"EURUSD",eventAt:9000,receivedAt:9500,sequence:7,authenticationProof:"signed",bids:[{price:99.9,quantity:10}],asks:[{price:100.1,quantity:5}]});
const order=(o:Partial<PaperIOCOrder>={}):PaperIOCOrder=>({orderId:proposal.proposalId,strategyId:proposal.strategyId,symbol:proposal.symbol,side:proposal.side,quantity:proposal.quantity,limitPrice:proposal.entryPrice,submittedAt:proposal.createdAt,arrivalAt:9700,...o});
const riskContext:TradeRiskContext={account:{equity:10_000,freeMargin:9_000,dailyDrawdownPct:0.5,aggregateOpenRiskPct:0.2,openPositions:0,proposedRiskPct:0.5},snapshot:{symbol:"EURUSD",observedAt:9_900,candles:[],sources:[{id:"source-a",independenceGroup:"vendor-a",bid:1.0999,ask:1.1001,observedAt:9_900},{id:"source-b",independenceGroup:"vendor-b",bid:1.0999,ask:1.1001,observedAt:9_900}],spreadBps:2,eventRisk:0.1}};
const policy:PaperTradingPolicy={quotePolicy:{maxAgeMs:5000,maxFutureSkewMs:500,maxCrossSourceSkewMs:1500,maxDeviationBps:8,minimumIndependentGroups:2},executionPolicy:{maxBookAgeMs:2000,maxFutureSkewMs:100,maximumLevels:5,adverseSlippageBps:2,commissionBps:1},maxBookQuoteDeviationBps:1};
function setup(journal:PaperJournal={record:async()=> "RECORDED"}) {
 const auth:FeedAuthenticator={verify:async x=>x.proof==="signed"};
 const intake=new AuthenticatedMarketFeedIntake(auth,{quotePolicy:policy.quotePolicy,maxClockSkewMs:500,maxReceiveLatencyMs:1000,maxMessagesPerMinute:20,maxConsecutiveAuthFailures:3},registrations);
 const paper=new SentinelPaperTradingService(intake,auth,journal,policy);
 return new SentinelPersonalPaperTradingService(paper);
}
const request=(o:Partial<PersonalPaperTradeRequest>={}):PersonalPaperTradeRequest=>({proposal,authorityPolicy:authority(),riskContext,order:order(),quotes:quotes(),depth:depth(),now,...o});

test("automatic mode passes a matching proposal through authenticated paper execution",async()=>{
 const r=await setup().evaluate(request());assert.equal(r.status,"PAPER_EVALUATED");
 if(r.status==="PAPER_EVALUATED"){assert.equal(r.authority.status,"AUTO_AUTHORIZED");assert.equal(r.paper.status,"EXECUTED");assert.equal(r.paper.execution?.canSubmitLiveOrder,false);}
});
test("approval mode waits and does not touch the paper journal",async()=>{
 let writes=0;const service=setup({record:async()=>{writes++;return "RECORDED";}});
 const r=await service.evaluate(request({authorityPolicy:authority({mode:"APPROVAL_REQUIRED"})}));
 assert.equal(r.status,"AWAITING_APPROVAL");assert.equal(writes,0);
});
test("approval mode executes only the exact currently approved proposal",async()=>{
 const approval:TradeApproval={proposalId:proposal.proposalId,proposalRevision:1,proposalFingerprint:fingerprintTradeProposal(proposal),approvedBy:"owner",approvedAt:now,approvalExpiresAt:10_500};
 const r=await setup().evaluate(request({authorityPolicy:authority({mode:"APPROVAL_REQUIRED"}),approval}));
 assert.equal(r.status,"PAPER_EVALUATED");
});
test("authority rejection prevents any paper journal write",async()=>{
 let writes=0;const service=setup({record:async()=>{writes++;return "RECORDED";}});
 const r=await service.evaluate(request({authorityPolicy:authority({killSwitchActive:true})}));
 assert.equal(r.status,"AUTHORITY_BLOCKED");assert.equal(writes,0);
});
test("order side, size, symbol, price and identity cannot drift from proposal",async()=>{
 for(const change of [{quantity:2},{side:"SELL" as const},{symbol:"GBPUSD"},{limitPrice:102},{orderId:"other"}]){
  const r=await setup().evaluate(request({order:order(change)}));assert.equal(r.status,"ORDER_MISMATCH");
 }
});
test("stale or rejected market evidence fails closed through paper service",async()=>{
 const q=quotes();q[1]={...q[1],ask:102};
 const r=await setup().evaluate(request({quotes:q}));
 assert.equal(r.status,"PAPER_EVALUATED");
 if(r.status==="PAPER_EVALUATED")assert.equal(r.paper.status,"REJECTED");
});
test("paper journal failure is surfaced and never reported as recorded",async()=>{
 const r=await setup({record:async()=>{throw new Error("db offline");}}).evaluate(request());
 assert.equal(r.status,"PAPER_EVALUATED");
 if(r.status==="PAPER_EVALUATED"){assert.equal(r.paper.status,"REJECTED");assert.equal(r.paper.journal,"NOT_WRITTEN");}
});
test("authority remains fail-closed when risk or account state is unsafe",async()=>{
 for(const change of [{accountReconciled:false},{marketDataFresh:false},{currentDailyDrawdownPct:3}]){
  const r=await setup().evaluate(request({authorityPolicy:authority(change)}));assert.equal(r.status,"AUTHORITY_BLOCKED");
 }
});

test("risk guardian is computed from account and market evidence, not a caller boolean",async()=>{
 const forged=await setup().evaluate(request({authorityPolicy:authority({riskGuardianPassed:true}),riskContext:{...riskContext,account:{...riskContext.account,proposedRiskPct:2}}}));
 assert.equal(forged.status,"AUTHORITY_BLOCKED");
 if(forged.status==="AUTHORITY_BLOCKED")assert.match(forged.reasons.join(" "),/per-trade limit/i);
});
test("risk context blocks stale, future and wrong-symbol snapshots",async()=>{
 for(const snapshot of [
  {...riskContext.snapshot,observedAt:now-40_000},
  {...riskContext.snapshot,observedAt:now+1},
  {...riskContext.snapshot,symbol:"GBPUSD"}
 ]){
  const r=await setup().evaluate(request({riskContext:{...riskContext,snapshot}}));
  assert.equal(r.status,"AUTHORITY_BLOCKED");
 }
});

test("risk guardian requires distinct fresh market sources",async()=>{
 const cases=[
  [],
  [riskContext.snapshot.sources[0],riskContext.snapshot.sources[0]],
  [{...riskContext.snapshot.sources[0],observedAt:now-40_000},riskContext.snapshot.sources[1]],
  [riskContext.snapshot.sources[0],{...riskContext.snapshot.sources[1],bid:1.2,ask:1.2002}]
 ];
 for(const sources of cases){
  const r=await setup().evaluate(request({riskContext:{...riskContext,snapshot:{...riskContext.snapshot,sources}}}));
  assert.equal(r.status,"AUTHORITY_BLOCKED");
 }
});
test("risk guardian rejects malformed candle history and mismatched account risk",async()=>{
 const malformed={time:now,open:1.1,high:1.0,low:1.0,close:1.1};
 const badCandle=await setup().evaluate(request({riskContext:{...riskContext,snapshot:{...riskContext.snapshot,candles:[malformed]}}}));
 assert.equal(badCandle.status,"AUTHORITY_BLOCKED");
 const mismatch=await setup().evaluate(request({riskContext:{...riskContext,account:{...riskContext.account,proposedRiskPct:0.4}}}));
 assert.equal(mismatch.status,"AUTHORITY_BLOCKED");
});
