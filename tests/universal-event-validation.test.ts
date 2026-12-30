import test from "node:test";
import assert from "node:assert/strict";
import {assessUniversalEventResearch,TRADING_SYSTEMS,type TradingSystem,type UniversalEventEvidence,type UniversalEventPolicy,type UniversalEventSample} from "../src/market/universal-event-validation.ts";
const now=1_900_000_000_000;
const policy:UniversalEventPolicy={maxAgeMs:400*86_400_000,maxSamples:500,minimumTrainingSamples:20,minimumValidationSamples:10,minimumWalkForwardFolds:3,trainingWindowSamples:30,validationWindowSamples:10,minimumDirectionalAccuracy:0.65,maximumMaeToZeroBaseline:0.9,maximumMaeToMatchedControl:0.9,maximumClusterShare:0.25,minimumRegimes:3,minimumRegimeDirectionalAccuracy:0.6,maximumAbsoluteSurpriseZScore:4,minimumIndependentSourceGroups:2,maximumHypotheses:10};
function samples(system:TradingSystem,n=120):UniversalEventSample[]{
 return Array.from({length:n},(_,i)=>{const z=(i%9-4)/2,regime=["TREND","RANGE","HIGH_VOL"][i%3],ret=7*z;const releaseAt=now-(n-i)*3_600_000;return {eventId:system+"-"+i,clusterId:"cluster-"+i,system,symbol:"TEST",assetClass:"GENERIC",category:"MACRO",horizonSeconds:300,reactionWindowSeconds:600,regimeId:regime,releaseAt,availableAt:releaseAt+600_000,windowEndAt:releaseAt+600_000,surpriseZScore:z,forwardReturnBps:ret,roundTripCostBps:0.2,matchedNonEventReturnBps:0,sourceGroups:["source-a","source-b"],vintageId:"v-"+i};});
}
function evidence(system:TradingSystem,s=samples(system)):UniversalEventEvidence{return {system,symbol:"TEST",assetClass:"GENERIC",category:"MACRO",horizonSeconds:300,reactionWindowSeconds:600,modelVersion:"v1",now,observedAt:now-1000,samples:s};}
test("walk-forward validation works independently across every supported trading system",()=>{
 for(const system of TRADING_SYSTEMS){const r=assessUniversalEventResearch(evidence(system),policy);assert.equal(r.status,"VALIDATED",system);assert.ok((r.walkForward?.folds??0)>=3);assert.equal(r.orderAuthorised,false);assert.equal(r.learnedReactionIsTradeSignal,false);}
});
test("system, symbol, category and horizon identities cannot be mixed",()=>{
 const s=samples("FOREX");s[0]={...s[0],system:"CRYPTO"};assert.equal(assessUniversalEventResearch(evidence("FOREX",s),policy).status,"REJECTED");
 const e=evidence("FOREX");assert.equal(assessUniversalEventResearch({...e,symbol:"OTHER"},policy).status,"REJECTED");
});
test("lookahead, overlapping windows and missing matched controls are rejected",()=>{
 const a=samples("FOREX");a[4]={...a[4],availableAt:now+1,windowEndAt:now+1};assert.equal(assessUniversalEventResearch(evidence("FOREX",a),policy).status,"REJECTED");
 const b=samples("FOREX");b[1]={...b[1],releaseAt:b[0].releaseAt+1,windowEndAt:b[0].windowEndAt+1,availableAt:b[0].windowEndAt+1};assert.equal(assessUniversalEventResearch(evidence("FOREX",b),policy).status,"REJECTED");
 const c=samples("FOREX");c[2]={...c[2],matchedNonEventReturnBps:Number.NaN};assert.equal(assessUniversalEventResearch(evidence("FOREX",c),policy).status,"REJECTED");
});
test("matched non-event comparison can reject an apparently predictive event model",()=>{
 const s=samples("FOREX").map(x=>({...x,matchedNonEventReturnBps:x.forwardReturnBps}));
 const r=assessUniversalEventResearch(evidence("FOREX",s),policy);assert.equal(r.status,"REJECTED");assert.ok(r.findings.some(x=>x.includes("matched non-event")));
});
test("cluster dominance and weak regime coverage do not pass",()=>{
 const s=samples("FOREX").map(x=>({...x,clusterId:"one-cluster"}));assert.equal(assessUniversalEventResearch(evidence("FOREX",s),policy).status,"REJECTED");
 const r=assessUniversalEventResearch(evidence("FOREX",samples("FOREX",35)),policy);assert.equal(r.status,"INCONCLUSIVE");
});
test("weak forward performance and invalid policy are rejected",()=>{
 const s=samples("FOREX");for(let i=30;i<s.length;i++)s[i]={...s[i],forwardReturnBps:-7*s[i].surpriseZScore};
 assert.equal(assessUniversalEventResearch(evidence("FOREX",s),policy).status,"REJECTED");
 assert.equal(assessUniversalEventResearch(evidence("FOREX"),{...policy,minimumWalkForwardFolds:0}).status,"REJECTED");
});
