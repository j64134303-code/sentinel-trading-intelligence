import test from "node:test";
import assert from "node:assert/strict";
import { AuthenticatedMarketFeedIntake, type FeedProviderRegistration } from "../src/market/authenticated-feed.ts";
import { SentinelPaperTradingService, type PaperJournal, type PaperTradingPolicy } from "../src/execution/paper-trading-service.ts";
import type { AuthenticatedMarketMessage, FeedAuthenticator } from "../src/market/authenticated-feed.ts";
import type { PaperBookSnapshot, PaperIOCOrder } from "../src/execution/paper-execution.ts";

const now=10_000;
const registrations:FeedProviderRegistration[]=[
 {providerId:"feed-a",independenceGroup:"vendor-a",authMode:"SIGNED_MESSAGE",enabled:true,allowedSymbols:["EURUSD"],maxMessagesPerMinute:20,maxReceiveLatencyMs:1000,requireSequence:true},
 {providerId:"feed-b",independenceGroup:"vendor-b",authMode:"SIGNED_MESSAGE",enabled:true,allowedSymbols:["EURUSD"],maxMessagesPerMinute:20,maxReceiveLatencyMs:1000,requireSequence:true}
];
const messages=():AuthenticatedMarketMessage[]=>[
 {providerId:"feed-a",symbol:"EURUSD",bid:99.9,ask:100.1,eventAt:9000,receivedAt:9500,sequence:7,authenticationProof:"signed"},
 {providerId:"feed-b",symbol:"EURUSD",bid:99.9,ask:100.1,eventAt:9000,receivedAt:9500,sequence:7,authenticationProof:"signed"}
];
const order:PaperIOCOrder={orderId:"paper-order-1",strategyId:"strategy-1",symbol:"EURUSD",side:"BUY",quantity:3,limitPrice:101,submittedAt:9600,arrivalAt:9700};
const book=(overrides:Partial<PaperBookSnapshot>={}):PaperBookSnapshot=>({
 snapshotId:"depth-1",providerId:"feed-a",providerGroup:"vendor-a",symbol:"EURUSD",eventAt:9000,receivedAt:9500,sequence:7,authenticationProof:"signed",
 bids:[{price:99.9,quantity:10}],asks:[{price:100.1,quantity:5}],...overrides
});
const policy:PaperTradingPolicy={quotePolicy:{maxAgeMs:5000,maxFutureSkewMs:500,maxCrossSourceSkewMs:1500,maxDeviationBps:8,minimumIndependentGroups:2},
 executionPolicy:{maxBookAgeMs:2000,maxFutureSkewMs:100,maximumLevels:5,adverseSlippageBps:2,commissionBps:1},maxBookQuoteDeviationBps:1};
const auth:FeedAuthenticator={verify:async x=>x.proof==="signed"};
function setup(journal:PaperJournal={record:async()=> "RECORDED"}) {
 const authenticator:FeedAuthenticator={verify:async x=>x.proof==="signed"};
 const intake=new AuthenticatedMarketFeedIntake(authenticator,{quotePolicy:policy.quotePolicy,maxClockSkewMs:500,maxReceiveLatencyMs:1000,maxMessagesPerMinute:20,maxConsecutiveAuthFailures:3},registrations);
 return new SentinelPaperTradingService(intake,authenticator,journal,policy);
}

test("authenticates independent quotes and signed depth before paper execution",async()=>{
 const result=await setup().evaluate(order,messages(),book(),now);
 assert.equal(result.status,"EXECUTED");
 assert.equal(result.journal,"RECORDED");
 if(result.execution){assert.equal(result.execution.filledQuantity,3);assert.equal(result.execution.canSubmitLiveOrder,false);}
});
test("rejects unsigned depth and never journals a trade",async()=>{
 let writes=0;const service=setup({record:async()=>{writes++;return "RECORDED";}});
 const result=await service.evaluate(order,messages(),book({authenticationProof:"forged"}),now);
 assert.equal(result.status,"REJECTED");assert.equal(result.journal,"NOT_WRITTEN");assert.equal(writes,0);
});
test("rejects depth from provider outside authenticated independent quote set",async()=>{
 const result=await setup().evaluate(order,messages(),book({providerId:"feed-c",providerGroup:"vendor-c"}),now);
 assert.equal(result.status,"REJECTED");
});
test("rejects depth book that does not reconcile with authenticated quote",async()=>{
 const result=await setup().evaluate(order,messages(),book({asks:[{price:100.5,quantity:5}]}),now);
 assert.equal(result.status,"REJECTED");
});
test("rejects independent quotes that disagree beyond policy",async()=>{
 const q=messages();q[1]={...q[1],bid:101,ask:101.2};
 const result=await setup().evaluate(order,q,book(),now);
 assert.equal(result.status,"REJECTED");
});
test("rejects depth snapshot received after order submission",async()=>{
 const result=await setup().evaluate(order,messages(),book({receivedAt:9650}),now);
 assert.equal(result.status,"REJECTED");
});
test("journal failure never reports a durable paper execution",async()=>{
 const service=setup({record:async()=>{throw new Error("db unavailable");}});
 const result=await service.evaluate(order,messages(),book(),now);
 assert.equal(result.status,"REJECTED");assert.equal(result.journal,"NOT_WRITTEN");
});
test("duplicate order identity is reported by journal contract",async()=>{
 const service=setup({record:async()=> "DUPLICATE"});
 const result=await service.evaluate(order,messages(),book(),now);
 assert.equal(result.status,"DUPLICATE");assert.equal(result.journal,"DUPLICATE");
});
