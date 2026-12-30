import test from "node:test";
import assert from "node:assert/strict";
import {assessEventIntelligence,type EventIntelligenceEvidence,type EventIntelligencePolicy} from "../src/market/event-intelligence.ts";
const now=1_800_000_000_000;
const policy:EventIntelligencePolicy={maxFeedAgeMs:60_000,maxEvents:100,minIndependentSourceGroups:2,preEventMsByImportance:{LOW:0,MEDIUM:60_000,HIGH:300_000,CRITICAL:900_000},postEventMsByImportance:{LOW:0,MEDIUM:60_000,HIGH:300_000,CRITICAL:900_000},maxSurpriseAbsZScore:5,maxRevisionAbsZScore:3,horizonWindowMultiplier:{VERY_SHORT:1.5,INTRADAY:1,SWING:0.75,LONG:0.5}};
const event={id:"us-cpi-dec",category:"INFLATION" as const,title:"US CPI",importance:"HIGH" as const,scheduledAt:now+120_000,observedAt:now-1000,availableAt:now-1000,target:{symbols:["EURUSD","XAUUSD"],assetClasses:["FOREX","PRECIOUS_METAL"],currencies:["USD"],sectors:[],regions:["US"]},consensus:3,actual:null,previous:2.9,revisedPrevious:null,historicalSurpriseStdDev:0.2,sourceGroups:["calendar-a","calendar-b"],vintageId:"calendar-v1"};
const evidence:EventIntelligenceEvidence={symbol:"EURUSD",assetClass:"FOREX",horizonSeconds:60,now,feedObservedAt:now-1000,feedMaxAgeMs:60_000,events:[event]};
test("high-impact upcoming release enters pre-event blackout",()=>{const r=assessEventIntelligence(evidence,policy);assert.equal(r.status,"WAIT");assert.equal(r.phase,"PRE_EVENT");assert.equal(r.orderAuthorised,false)});
test("point-in-time surprise is measured against consensus and historical scale",()=>{const actual={...event,scheduledAt:now-60_000,availableAt:now-30_000,actual:4,consensus:3};const r=assessEventIntelligence({...evidence,events:[actual]},policy);assert.equal(r.status,"WAIT");assert.ok(r.findings.some(x=>x.code==="EVENT_SURPRISE"));assert.equal(r.relevantEvents[0].surpriseZScore,5);assert.equal(r.surpriseIsTradeSignal,false)});
test("actual released before scheduled time is rejected as lookahead",()=>{const r=assessEventIntelligence({...evidence,events:[{...event,actual:3}]},policy);assert.equal(r.status,"BLOCK")});
test("stale feed, duplicate IDs, missing independent sources and extreme surprises fail closed",()=>{
 assert.equal(assessEventIntelligence({...evidence,feedObservedAt:now-100_000},policy).status,"BLOCK");
 assert.equal(assessEventIntelligence({...evidence,events:[event,event]},policy).status,"BLOCK");
 assert.equal(assessEventIntelligence({...evidence,events:[{...event,sourceGroups:["one"]}]},policy).status,"BLOCK");
 assert.equal(assessEventIntelligence({...evidence,events:[{...event,scheduledAt:now-10_000,availableAt:now-500,actual:10}]},policy).status,"BLOCK");
});
test("post-release stabilisation and material revisions withhold review",()=>{
 const released={...event,scheduledAt:now-30_000,availableAt:now-20_000,actual:3.5,consensus:3,previous:2,revisedPrevious:1.5};
 const r=assessEventIntelligence({...evidence,events:[released]},policy);assert.equal(r.status,"WAIT");assert.equal(r.phase,"POST_EVENT");
});
test("unrelated events do not affect the instrument",()=>{
 const unrelated={...event,target:{symbols:["AAPL"],assetClasses:["INDIVIDUAL_STOCK"],currencies:[],sectors:[],regions:[]}};
 assert.equal(assessEventIntelligence({...evidence,events:[unrelated]},policy).status,"READY");
});
test("invalid policy and event chronology fail closed",()=>{
 assert.equal(assessEventIntelligence(evidence,{...policy,maxEvents:0}).status,"BLOCK");
 assert.equal(assessEventIntelligence({...evidence,events:[{...event,availableAt:now+1}]},policy).status,"BLOCK");
});

import {assessEventProtectedOpportunity} from "../src/market/guarded-opportunity.ts";
test("guarded opportunity cannot bypass event blackout or identity mismatch",()=>{
 const base={verdict:"ELIGIBLE_FOR_REVIEW" as const,reasons:[],holdingPeriodSeconds:evidence.horizonSeconds,orderSubmitted:false as const};
 const blocked=assessEventProtectedOpportunity(base,evidence.symbol,evidence.assetClass,evidence,policy);
 assert.equal(blocked.verdict,"WAIT");
 const mismatch=assessEventProtectedOpportunity(base,"AAPL","INDIVIDUAL_STOCK",evidence,policy);
 assert.equal(mismatch.verdict,"BLOCK");
 assert.equal(blocked.orderSubmitted,false);
});

test("event blackout windows adapt to the exact holding horizon",()=>{
 const short={...evidence,horizonSeconds:60,events:[{...event,scheduledAt:now+400_000}]};
 const long={...evidence,horizonSeconds:365*86_400,events:[{...event,scheduledAt:now+400_000}]};
 assert.equal(assessEventIntelligence(short,policy).status,"WAIT");
 assert.equal(assessEventIntelligence(long,policy).status,"READY");
});
