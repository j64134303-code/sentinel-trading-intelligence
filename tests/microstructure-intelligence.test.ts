import test from "node:test";
import assert from "node:assert/strict";
import {assessMicrostructure,type MicrostructureSnapshot,type MicrostructurePolicy} from "../src/market/microstructure-intelligence.ts";
const now=1_800_000_000_000;
const policy:MicrostructurePolicy={maxAgeMs:2000,maxReceiveLagMs:500,maxSpreadBps:20,minimumDepthUsd:10000,maxDepthParticipationPct:10,maxCrossVenueDivergenceBps:15,maxCancelToAddRatio:3,levelsToMeasure:5,minimumTradesForFlow:3};
const base:MicrostructureSnapshot={venue:"XNAS",symbol:"ABC",model:"CENTRAL_LIMIT_ORDER_BOOK",observedAt:now-100,receivedAt:now-50,now,bid:99.9,ask:100.1,bids:[{price:99.9,size:100},{price:99.8,size:80}],asks:[{price:100.1,size:90},{price:100.2,size:70}],sequenceStart:11,sequenceEnd:12,previousSequenceEnd:10,trades:[{id:"t1",price:100,size:5,aggressor:"BUY",at:now-50},{id:"t2",price:100,size:3,aggressor:"SELL",at:now-40},{id:"t3",price:100,size:2,aggressor:"BUY",at:now-30}],referenceMid:100,referenceObservedAt:now-100,referenceSourceGroup:"independent-reference",venueSourceGroup:"exchange-venue",intendedOrderNotionalUsd:1000,quoteCurrencyToUsdRate:1};
test("valid CLOB snapshot produces spread, depth, imbalance, microprice and trade flow",()=>{const r=assessMicrostructure(base,policy);assert.equal(r.status,"READY");assert.equal(r.centralizedBookAvailable,true);assert.ok((r.spreadBps??0)>0);assert.ok((r.topDepthUsd??0)>10000);assert.ok(r.depthImbalance!==null);assert.ok(r.microprice!==null);assert.ok(r.tradeFlowImbalance!==null);assert.equal(r.orderAuthorised,false);});
test("stale snapshots, receive latency, crossed quotes and sequence gaps fail closed",()=>{
 assert.equal(assessMicrostructure({...base,observedAt:now-5000},policy).status,"BLOCK");
 assert.equal(assessMicrostructure({...base,receivedAt:now-1000},policy).status,"BLOCK");
 assert.equal(assessMicrostructure({...base,bid:100.2},policy).status,"BLOCK");
 assert.equal(assessMicrostructure({...base,sequenceStart:14,sequenceEnd:15},policy).findings[0].code,"SEQUENCE_GAP");
 assert.equal(assessMicrostructure({...base,intendedOrderNotionalUsd:100000},policy).findings[0].code,"DEPTH_PARTICIPATION");
});
test("unsorted, crossed, insufficient and quote-mismatched books fail closed",()=>{
 assert.equal(assessMicrostructure({...base,bids:[...base.bids!].reverse()},policy).status,"BLOCK");
 assert.equal(assessMicrostructure({...base,asks:[{price:99.8,size:90}]},policy).status,"BLOCK");
 assert.equal(assessMicrostructure({...base,bids:[{price:99.9,size:1}],asks:[{price:100.1,size:1}]},policy).status,"BLOCK");
 assert.equal(assessMicrostructure({...base,bid:99.8},policy).status,"BLOCK");
});
test("OTC Forex quote streams never invent central order-book depth",()=>{
 const r=assessMicrostructure({...base,model:"OTC_QUOTE_STREAM",bids:undefined,asks:undefined,sequenceStart:undefined,sequenceEnd:undefined,previousSequenceEnd:undefined,trades:undefined},policy);
 assert.equal(r.status,"CAUTION");assert.equal(r.centralizedBookAvailable,false);assert.equal(r.topDepthUsd,null);assert.equal(r.findings[0].code,"OTC_NO_GLOBAL_BOOK");
});
test("dealer quotes and auction feeds retain their market-model caveats",()=>{
 const dealer=assessMicrostructure({...base,model:"DEALER_MARKET",bids:undefined,asks:undefined,sequenceStart:undefined,sequenceEnd:undefined,previousSequenceEnd:undefined,trades:undefined},policy);
 assert.equal(dealer.status,"CAUTION");assert.equal(dealer.centralizedBookAvailable,false);
});
test("duplicate trades, malformed events and divergent reference prices are rejected",()=>{
 assert.equal(assessMicrostructure({...base,trades:[base.trades![0],base.trades![0]]},policy).status,"BLOCK");
 assert.equal(assessMicrostructure({...base,referenceMid:101},policy).status,"BLOCK");\n assert.equal(assessMicrostructure({...base,referenceSourceGroup:"exchange-venue"},policy).findings[0].code,"REFERENCE_INVALID");
 assert.equal(assessMicrostructure({...base,events:[{id:"a",action:"ADD",at:now-50},{id:"b",action:"CANCEL",at:now-40},{id:"c",action:"CANCEL",at:now-30},{id:"d",action:"CANCEL",at:now-20},{id:"e",action:"CANCEL",at:now-10}]},policy).findings.some(x=>x.code==="CANCEL_HEAVY_FLOW"),true);
});
test("missing sequence continuity and invalid policy cannot be accepted",()=>{
 assert.equal(assessMicrostructure({...base,sequenceStart:undefined,sequenceEnd:undefined,previousSequenceEnd:undefined},policy).findings[0].code,"SEQUENCE_MISSING");
 assert.equal(assessMicrostructure(base,{...policy,maxAgeMs:0}).status,"BLOCK");
});
