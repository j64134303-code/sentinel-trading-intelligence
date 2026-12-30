import test from "node:test";
import assert from "node:assert/strict";
import {assessMarketOpportunity,type MarketOpportunityEvidence,type MarketTimingPolicy} from "../src/market/opportunity-window.ts";
import {planExecution,type ExecutionEvidence,type ExecutionPolicy} from "../src/execution/execution-plan.ts";
const now=1_800_000_000_000;
const policy:MarketTimingPolicy={maxAgeMs:30000,minIndependentSources:2,maxSourceDivergenceBps:5,maxSpreadBps:8,minNetEdgeBps:3,minEdgeToCostRatio:2,minLiquidityScore:60,maxEventRiskScore:60,minModelAgreement:0.7,minOutOfSampleTrades:100,minOutOfSampleExpectancyR:0,maxVolatilityPercentile:90,minRewardRisk:2,maxCryptoFundingCostBps:2,minCryptoLiquidationBufferPct:25,minBinaryPayoutRatio:0.75,minBinaryExpirySeconds:60,minBettingOdds:1.2,maxBettingOdds:10};
const base:MarketOpportunityEvidence={system:"FOREX",symbol:"EURUSD",observedAt:now,now,regime:"TRENDING",regimeSupported:true,sessionOpen:true,independentSources:3,sourceDivergenceBps:1,spreadBps:1,expectedMoveBps:30,roundTripCostBps:4,slippageEstimateBps:2,liquidityScore:90,eventRiskScore:10,volatilityPercentile:50,strategyId:"fx-trend",strategyStage:"APPROVED",outOfSampleExpectancyR:0.2,outOfSampleTrades:250,recentLiveOrDemoExpectancyR:0.1,modelAgreement:0.85,stopDistanceBps:10,targetDistanceBps:25};
test("market window only qualifies when tested edge exceeds all-in costs",()=>{assert.equal(assessMarketOpportunity(base,policy).verdict,"ELIGIBLE_FOR_REVIEW");assert.equal(assessMarketOpportunity({...base,expectedMoveBps:5},policy).verdict,"WAIT");});
test("unsupported regime, stale evidence and unapproved strategy wait",()=>{assert.equal(assessMarketOpportunity({...base,regime:"TRANSITIONAL",regimeSupported:false},policy).verdict,"WAIT");assert.equal(assessMarketOpportunity({...base,observedAt:now-31000},policy).verdict,"BLOCK");assert.equal(assessMarketOpportunity({...base,strategyStage:"RESEARCH"},policy).verdict,"WAIT");});
test("binary and betting require their own settlement and event evidence",()=>{assert.equal(assessMarketOpportunity({...base,system:"BINARY_OPTIONS",binary:{payoutRatio:0.8,expirySeconds:120,settlementSourceVerified:true}},policy).verdict,"ELIGIBLE_FOR_REVIEW");assert.equal(assessMarketOpportunity({...base,system:"SPORTS_BETTING",betting:{decimalOdds:2,eventVerified:true,marketOpen:true,operatorVerified:true}},policy).verdict,"ELIGIBLE_FOR_REVIEW");});
const ep:ExecutionPolicy={maxAgeMs:30000,maxSpreadBps:5,minDepthCoverage:2,maxDepthParticipationPct:25,maxSlippageBps:3,passiveSpreadThresholdBps:2,maxRestingMs:5000};
const ex:ExecutionEvidence={side:"BUY",intent:"OPEN",bid:99.99,ask:100.01,mid:100,observedAt:now,now,spreadBps:2,topOfBookDepthNotional:5000,orderNotional:1000,estimatedSlippageBps:1,maxSlippageBps:2,urgency:"LOW",venueSupportsLimit:true,venueSupportsIOC:true,marketIsOpen:true,priceTick:0.01,quantityStep:0.001,quantity:10};
test("execution planner prefers bounded passive limits and never authorises submission",()=>{const r=planExecution(ex,ep);assert.equal(r.style,"PASSIVE_LIMIT");assert.equal(r.allowedToSubmit,false);assert.equal(r.reduceOnly,false);assert.ok(Math.abs((r.limitPrice??0)-99.99)<1e-8);assert.equal(r.cancelAfterMs,5000);});
test("execution planner refuses stale, illiquid, wide-spread or unbounded execution",()=>{assert.equal(planExecution({...ex,observedAt:now-31000},ep).style,"NO_ORDER");assert.equal(planExecution({...ex,topOfBookDepthNotional:100},ep).style,"NO_ORDER");assert.equal(planExecution({...ex,venueSupportsLimit:false},ep).style,"NO_ORDER");});

test("execution rejects inconsistent quotes, invalid lot steps and excessive depth participation",()=>{
 assert.equal(planExecution({...ex,bid:99.95,ask:100.05,mid:100,spreadBps:10},ep).style,"NO_ORDER");
 assert.equal(planExecution({...ex,quantity:10.0004},ep).style,"NO_ORDER");
 assert.equal(planExecution({...ex,orderNotional:2000},ep).style,"NO_ORDER");
});
test("buy limits round down to avoid exceeding the submitted price cap",()=>{
 const r=planExecution({...ex,urgency:"HIGH",ask:100.015,mid:100.0025,spreadBps:2.5},ep);
 assert.equal(r.style,"MARKETABLE_LIMIT");assert.ok(Math.abs((r.limitPrice??0)-100.01)<1e-8);
});
