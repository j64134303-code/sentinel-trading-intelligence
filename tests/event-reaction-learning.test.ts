import test from "node:test";
import assert from "node:assert/strict";
import {assessEventReaction,type EventReactionEvidence,type EventReactionPolicy,type EventReactionSample} from "../src/market/event-reaction-learning.ts";
const now=1_800_000_000_000;
const policy:EventReactionPolicy={maxAgeMs:365*86_400_000,maxSamples:200,minimumTrainingSamples:10,minimumValidationSamples:8,validationFraction:0.25,minimumDirectionalAccuracy:0.6,maximumOosMaeToBaselineRatio:0.9,maximumAbsoluteSurpriseZScore:4,minimumIndependentSourceGroups:2};
function makeSamples(n=40,noise=0):EventReactionSample[]{
 return Array.from({length:n},(_,i)=>{const z=(i%9-4)/2;const ret=8*z+noise*Math.sin(i*3.1);const releaseAt=now-(n-i)*3_600_000;return {eventId:"event-"+i,category:"INFLATION",importance:"HIGH",symbol:"EURUSD",assetClass:"FOREX",horizonSeconds:300,reactionWindowSeconds:900,releaseAt,availableAt:releaseAt+900_000,windowEndAt:releaseAt+900_000,surpriseZScore:z,forwardReturnBps:ret,roundTripCostBps:0.5,sourceGroups:["vendor-a","vendor-b"],vintageId:"v-"+i};});
}
const evidence=(samples=makeSamples()):EventReactionEvidence=>({symbol:"EURUSD",assetClass:"FOREX",category:"INFLATION",horizonSeconds:300,reactionWindowSeconds:900,modelVersion:"reaction-v1",now,observedAt:now-1000,maxAgeMs:365*86_400_000,samples});
test("learns an exact instrument and horizon reaction and validates only on later samples",()=>{
 const r=assessEventReaction(evidence(),policy);
 assert.equal(r.status,"VALIDATED");assert.equal(r.sampleCounts.training,30);assert.equal(r.sampleCounts.outOfSample,10);
 assert.ok((r.fittedModel?.slopeBpsPerSurpriseSigma??0)>0);assert.ok((r.outOfSample?.directionalAccuracyPct??0)>=60);
 assert.equal(r.learnedReactionIsTradeSignal,false);assert.equal(r.orderAuthorised,false);
});
test("insufficient history is inconclusive, not a fabricated model",()=>{
 const r=assessEventReaction(evidence(makeSamples(12)),policy);assert.equal(r.status,"INCONCLUSIVE");assert.equal(r.fittedModel,null);
});
test("weak or reversed out-of-sample response is rejected",()=>{
 const s=makeSamples();for(let i=30;i<s.length;i++)s[i]={...s[i],forwardReturnBps:-8*s[i].surpriseZScore};
 assert.equal(assessEventReaction(evidence(s),policy).status,"REJECTED");
});
test("stale evidence, wrong identity, duplicate event and overlapping windows are rejected",()=>{
 assert.equal(assessEventReaction({...evidence(),observedAt:now-400*86_400_000},policy).status,"REJECTED");
 const s=makeSamples();s[0]={...s[0],symbol:"GBPUSD"};assert.equal(assessEventReaction(evidence(s),policy).status,"REJECTED");
 const d=makeSamples();d[1]={...d[1],eventId:d[0].eventId};assert.equal(assessEventReaction(evidence(d),policy).status,"REJECTED");
 const o=makeSamples();o[1]={...o[1],releaseAt:o[0].releaseAt+100,availableAt:o[0].releaseAt+100,windowEndAt:o[0].releaseAt+900_000+100};assert.equal(assessEventReaction(evidence(o),policy).status,"REJECTED");
});
test("future outcomes and unavailable vintages cannot leak into historical evaluation",()=>{
 const s=makeSamples();s[39]={...s[39],windowEndAt:now+1,availableAt:now+1};
 assert.equal(assessEventReaction(evidence(s),policy).status,"REJECTED");
});
test("asset class, event category and both time horizons must match exactly",()=>{
 const s=makeSamples();s[5]={...s[5],reactionWindowSeconds:600,windowEndAt:s[5].releaseAt+600_000};
 assert.equal(assessEventReaction(evidence(s),policy).status,"REJECTED");
});
test("costs reduce reported net reaction and model never authorises a trade",()=>{
 const s=makeSamples();for(let i=30;i<s.length;i++)s[i]={...s[i],roundTripCostBps:5};
 const r=assessEventReaction(evidence(s),policy);assert.ok((r.outOfSample?.meanNetReactionBps??0)<(r.outOfSample?.meanAbsoluteErrorBps??Infinity));
 assert.equal(r.orderAuthorised,false);
});

import {assessEventReactionProtectedOpportunity} from "../src/market/guarded-opportunity.ts";
test("event reaction validation can only preserve or withhold an existing review",()=>{
 const reaction=assessEventReaction(evidence(),policy);
 const base={verdict:"ELIGIBLE_FOR_REVIEW" as const,reasons:[],holdingPeriodSeconds:300,orderSubmitted:false as const};
 const ok=assessEventReactionProtectedOpportunity(base,"EURUSD","FOREX","INFLATION",900,"reaction-v1",reaction);
 assert.equal(ok.verdict,"ELIGIBLE_FOR_REVIEW");
 const mismatch=assessEventReactionProtectedOpportunity(base,"GBPUSD","FOREX","INFLATION",900,"reaction-v1",reaction);
 assert.equal(mismatch.verdict,"BLOCK");
 const unvalidated=assessEventReaction(evidence(makeSamples(12)),policy);
 assert.equal(assessEventReactionProtectedOpportunity(base,"EURUSD","FOREX","INFLATION",900,"reaction-v1",unvalidated).verdict,"WAIT");
 assert.equal(ok.orderSubmitted,false);
});
