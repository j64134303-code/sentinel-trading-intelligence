import test from "node:test";
import assert from "node:assert/strict";
import {selectAdaptiveStrategy,type StrategyCandidate,type StrategySelectionPolicy} from "../src/strategy/adaptive-selector.ts";
const now=1800000000000;
const policy:StrategySelectionPolicy={now,maxValidationAgeMs:86400000,minOutOfSampleTrades:100,minExpectancyR:0,minProfitFactor:1.1,maxDrawdownPct:10,minCalibrationScore:0.6,minSignalAgreement:0.7,maxCorrelation:0.8,minNetEdgeBps:2,minEdgeToCostRatio:2,maxCandidates:20};
const base:StrategyCandidate={id:"fx-trend",version:"2",system:"FOREX",approved:true,enabled:true,supportedRegimes:["TRENDING"],supportedTimeframes:["H1"],supportedHoldingPeriodsSeconds:[60,240,300,600,3600],outOfSampleTrades:300,outOfSampleExpectancyR:0.2,profitFactor:1.5,maxDrawdownPct:6,recentForwardExpectancyR:0.1,calibrationScore:0.8,estimatedNetEdgeBps:10,estimatedCostBps:3,currentSignalAgreement:0.85,correlationToActiveStrategies:0.2,lastValidatedAt:now-1000};
test("selector chooses only a validated strategy matching system, regime and timeframe",()=>{const r=selectAdaptiveStrategy("FOREX","TRENDING","H1",[base,{...base,id:"crypto-momentum",system:"CRYPTO"}],policy);assert.equal(r.verdict,"SELECT_FOR_REVIEW");assert.equal(r.selected?.id,"fx-trend");assert.equal(r.orderSubmitted,false);assert.equal(r.rejected.length,1);});
test("selector refuses to force a trade when all candidates fail",()=>{const r=selectAdaptiveStrategy("FOREX","RANGING","M5",[base],policy);assert.equal(r.verdict,"WAIT");assert.equal(r.selected,null);});
test("selector rejects stale, negative-forward and poorly calibrated strategies",()=>{for(const candidate of [{...base,lastValidatedAt:now-90000000},{...base,recentForwardExpectancyR:-0.1},{...base,calibrationScore:0.2}])assert.equal(selectAdaptiveStrategy("FOREX","TRENDING","H1",[candidate],policy).verdict,"WAIT");});
test("selector blocks malformed policy and duplicate strategy identities",()=>{assert.equal(selectAdaptiveStrategy("FOREX","TRENDING","H1",[base],{...policy,maxCorrelation:2}).verdict,"BLOCK");assert.equal(selectAdaptiveStrategy("FOREX","TRENDING","H1",[base,base],policy).verdict,"WAIT");});

test("selector requires exact holding-period validation when a duration is requested",()=>{
 assert.equal(selectAdaptiveStrategy("FOREX","TRENDING","H1",[base],policy,60).verdict,"SELECT_FOR_REVIEW");
 assert.equal(selectAdaptiveStrategy("FOREX","TRENDING","H1",[{...base,supportedHoldingPeriodsSeconds:[60]}],policy,300).verdict,"WAIT");
 assert.equal(selectAdaptiveStrategy("FOREX","TRENDING","H1",[base],policy,240).verdict,"SELECT_FOR_REVIEW");
});
