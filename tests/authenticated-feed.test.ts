import test from "node:test";
import assert from "node:assert/strict";
import {AuthenticatedMarketFeedIntake,type AuthenticatedMarketMessage,type FeedProviderRegistration} from "../src/market/authenticated-feed.ts";
const now=1_800_000_000_000;
const registration:FeedProviderRegistration={providerId:"feed-a",independenceGroup:"vendor-a",authMode:"SIGNED_MESSAGE",enabled:true,allowedSymbols:["EURUSD"],maxMessagesPerMinute:10,maxReceiveLatencyMs:500,requireSequence:true};
const message=(overrides:Partial<AuthenticatedMarketMessage>={}):AuthenticatedMarketMessage=>({providerId:"feed-a",symbol:"EURUSD",bid:1.0999,ask:1.1001,eventAt:now-100,sequence:1,authenticationProof:"valid",...overrides});
const policy={quotePolicy:{maxAgeMs:5000,maxFutureSkewMs:500,maxCrossSourceSkewMs:1500,maxDeviationBps:8,minimumIndependentGroups:2},maxReceiveLatencyMs:1000,maxMessagesPerMinute:10,maxConsecutiveAuthFailures:2};
const resetAuthorizer={verify:async (x:{providerId:string;operatorId:string;approvalReference:string;proof:string;issuedAt:number})=>x.operatorId==="operator-1"&&x.proof==="signed-reset"};
const clock={now:()=>now};
const make=(verify:(proof:string)=>boolean=proof=>proof==="valid",withReset=false)=>new AuthenticatedMarketFeedIntake({verify:async x=>verify(x.proof)},policy,[registration],withReset?resetAuthorizer:undefined,clock);
test("accepts authenticated messages and stamps receipt time from the trusted server clock",async()=>{const r=await make().ingest(message());assert.equal(r.status,"ACCEPTED");if(r.status==="ACCEPTED"){assert.equal(r.quote.providerGroup,"vendor-a");assert.equal(r.quote.receivedAt,now);assert.equal(r.receiveLatencyMs,100);}});
test("rejects unregistered providers and unauthorised symbols",async()=>{assert.equal((await make().ingest(message({providerId:"unknown"}))).status,"BLOCKED");assert.equal((await make().ingest(message({symbol:"BTCUSD"}))).status,"BLOCKED");});
test("bad authentication is blocked and repeated failures halt provider",async()=>{const f=make();assert.equal((await f.ingest(message({authenticationProof:"bad"}))).status,"BLOCKED");const second=await f.ingest(message({sequence:2,authenticationProof:"bad"}));assert.equal(second.status,"BLOCKED");if(second.status==="BLOCKED")assert.equal(second.providerHalted,true);assert.equal((await f.ingest(message({sequence:3}))).status,"BLOCKED");});
test("rejects stale, delayed and future receiver timestamps",async()=>{const f=make();assert.equal((await f.ingest(message({eventAt:now-5000}))).status,"BLOCKED");assert.equal((await f.ingest(message({sequence:1,eventAt:now+4900}))).status,"BLOCKED");});
test("rejects duplicate, replayed and missing sequence and sequence gaps",async()=>{const f=make();assert.equal((await f.ingest(message())).status,"ACCEPTED");assert.equal((await f.ingest(message())).status,"BLOCKED");assert.equal((await f.ingest(message({sequence:3}))).status,"BLOCKED");});
test("rejects crossed prices and does not advance accepted sequence",async()=>{const f=make();assert.equal((await f.ingest(message({ask:1.0}))).status,"QUARANTINED");assert.equal((await f.ingest(message())).status,"ACCEPTED");});
test("provider reset fails closed without independently verified operator approval",async()=>{
 const f=make();await f.ingest(message({authenticationProof:"bad"}));await f.ingest(message({sequence:2,authenticationProof:"bad"}));
 await assert.rejects(()=>f.resetProviderAfterOperatorReview({providerId:"feed-a",operatorId:"operator-1",approvalReference:"ticket-1",proof:"signed-reset",issuedAt:now}),/not configured/);
 assert.equal(f.inspectProvider("feed-a").halted,true);
});
test("provider reset requires valid operator proof and a recent approval",async()=>{
 const f=make(proof=>proof==="valid",true);await f.ingest(message({authenticationProof:"bad"}));await f.ingest(message({sequence:2,authenticationProof:"bad"}));
 await assert.rejects(()=>f.resetProviderAfterOperatorReview({providerId:"feed-a",operatorId:"operator-1",approvalReference:"ticket-1",proof:"wrong",issuedAt:now}),/verification failed/);
 assert.equal(f.inspectProvider("feed-a").halted,true);
 await f.resetProviderAfterOperatorReview({providerId:"feed-a",operatorId:"operator-1",approvalReference:"ticket-1",proof:"signed-reset",issuedAt:now});
 assert.equal(f.inspectProvider("feed-a").halted,false);
});
test("operator recovery preserves accepted sequence watermarks against replay",async()=>{
 let allow=true;
 const f=new AuthenticatedMarketFeedIntake({verify:async()=>allow},{...policy,maxConsecutiveAuthFailures:1},[registration],resetAuthorizer,clock);
 assert.equal((await f.ingest(message({sequence:1}))).status,"ACCEPTED");
 allow=false;
 assert.equal((await f.ingest(message({sequence:2}))).status,"BLOCKED");
 allow=true;
 await f.resetProviderAfterOperatorReview({providerId:"feed-a",operatorId:"operator-1",approvalReference:"ticket-replay",proof:"signed-reset",issuedAt:now});
 assert.equal((await f.ingest(message({sequence:1}))).status,"BLOCKED");
 assert.equal((await f.ingest(message({sequence:2}))).status,"ACCEPTED");
});
test("truthy non-boolean feed authentication cannot accept a quote",async()=>{
 const f=new AuthenticatedMarketFeedIntake({verify:async()=> "yes" as unknown as boolean},policy,[registration],undefined,clock);
 assert.equal((await f.ingest(message())).status,"BLOCKED");
});
test("invalid or duplicate provider registrations are rejected",()=>{assert.throws(()=>new AuthenticatedMarketFeedIntake({verify:async()=>true},{quotePolicy:{maxAgeMs:1,maxFutureSkewMs:0,maxCrossSourceSkewMs:0,maxDeviationBps:1,minimumIndependentGroups:2},maxReceiveLatencyMs:1,maxMessagesPerMinute:1,maxConsecutiveAuthFailures:1},[registration,registration]),/duplicate/);});

test("trusted server clock rollback blocks intake instead of resetting rate-limit state",async()=>{
 let serverNow=now;
 const rollbackClock={now:()=>serverNow};
 const f=new AuthenticatedMarketFeedIntake({verify:async()=>true},policy,[registration],undefined,rollbackClock);
 assert.equal((await f.ingest(message())).status,"ACCEPTED");
 serverNow=now-1;
 const result=await f.ingest(message({sequence:2}));
 assert.equal(result.status,"BLOCKED");
 if(result.status==="BLOCKED")assert.match(result.reason,/clock moved backwards/);
});
