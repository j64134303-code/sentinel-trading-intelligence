import test from "node:test";
import assert from "node:assert/strict";
import {assessEventReactionWalkForward,type EventReactionWalkForwardEvidence,type EventReactionWalkForwardPolicy,type EventReactionFoldSample} from "../src/market/event-reaction-validation.ts";
const now=1_800_000_000_000;
const policy:EventReactionWalkForwardPolicy={minimumTrainingSamples:10,minimumValidationSamples:6,validationWindowSamples:8,maximumFolds:3,minimumFolds:2,minimumRegimeSamples:8,minimumRegimeDirectionalAccuracy:0.6,minimumMeanIncrementalNetBps:0.1,maximumClusterShare:0.2,familywiseAlpha:0.05,numberOfHypotheses:20,maximumAbsoluteSurpriseZScore:4};
function samples(n=50):EventReactionFoldSample[]{
 return Array.from({length:n},(_,i)=>{const z=(i%7-3)/2;return {eventId:"evt-"+i,clusterId:"cluster-"+Math.floor(i/2),regimeId:i<25?"TREND":"VOLATILE",releaseAt:now-(n-i)*10_000,surpriseZScore:z,forwardReturnBps:6*z+1.5,roundTripCostBps:0.2,matchedControlReturnBps:0.2,matchedControlCostBps:0.1};});
}
const evidence=(assetClass="FOREX",symbol="EURUSD",rows=samples()):EventReactionWalkForwardEvidence=>({symbol,assetClass,category:"CPI",horizonSeconds:300,reactionWindowSeconds:1,modelVersion:"wf-v1",now,observedAt:now-1000,samples:rows});
test("rolling-origin validation passes only when every fold and regime is stable against matched controls",()=>{
 const r=assessEventReactionWalkForward(evidence(),policy);
 assert.equal(r.status,"ROBUST",JSON.stringify(r));assert.ok(r.folds.count>=2);assert.equal(r.folds.failed,0);
 assert.ok(r.matchedControl.incrementalNetMeanBps>0);assert.equal(r.multipleTesting.bonferroniAlpha,0.0025);assert.equal(r.multipleTesting.passed,true);assert.ok(r.multipleTesting.bonferroniAdjustedPValue<=0.05);
 assert.equal(r.orderAuthorised,false);assert.equal(r.learnedReactionIsTradeSignal,false);
});
test("same-time events are clustered, but a cluster cannot leak across folds or dominate history",()=>{
 const rows=samples();rows[1]={...rows[1],releaseAt:rows[0].releaseAt};
 const r=assessEventReactionWalkForward(evidence("CRYPTO","BTCUSD",rows),policy);
 assert.notEqual(r.status,"REJECTED");assert.ok(r.clusters.count>0);
 const dominated=rows.map((x,i)=>({...x,clusterId:i<30?"one-large-cluster":"cluster-"+i}));
 assert.equal(assessEventReactionWalkForward(evidence("CRYPTO","BTCUSD",dominated),policy).status,"INCONCLUSIVE");
});
test("a regime reversal or matched-control underperformance rejects the relationship",()=>{
 const rows=samples();for(let i=25;i<rows.length;i++)rows[i]={...rows[i],forwardReturnBps:-6*rows[i].surpriseZScore-1};
 assert.equal(assessEventReactionWalkForward(evidence("INDIVIDUAL_STOCK","ABC",rows),policy).status,"REJECTED");
 const controls=samples().map(x=>({...x,matchedControlReturnBps:10}));
 assert.equal(assessEventReactionWalkForward(evidence("OPTION","ABC-OPT",controls),policy).status,"REJECTED");
});
test("exact system identity is kept separate and missing regime/control evidence fails closed",()=>{
 const r=assessEventReactionWalkForward(evidence("BOND","US10Y"),policy);
 assert.equal(r.identity.assetClass,"BOND");
 const rows=samples();rows[4]={...rows[4],regimeId:""};
 assert.equal(assessEventReactionWalkForward(evidence("ENERGY","WTI",rows),policy).status,"REJECTED");
});
test("short and long horizons use the same engine without pooling identities",()=>{
 const short=assessEventReactionWalkForward({...evidence("FOREX","EURUSD"),horizonSeconds:60},policy);
 const long=assessEventReactionWalkForward({...evidence("AGRICULTURE","CORN"),horizonSeconds:31_536_000},policy);
 assert.equal(short.identity.horizonSeconds,60);assert.equal(long.identity.horizonSeconds,31_536_000);
});

test("the same exact-identity validator covers every supported system without pooling",()=>{
 const systems=["FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX","PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"];
 for(const system of systems){const r=assessEventReactionWalkForward(evidence(system,"TEST-"+system),policy);assert.equal(r.identity.assetClass,system);assert.equal(r.status,"ROBUST",system);}
});
