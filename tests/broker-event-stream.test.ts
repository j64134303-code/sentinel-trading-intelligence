import test from "node:test";
import assert from "node:assert/strict";
import {acceptBrokerEvent,type BrokerEvent,type BrokerEventStreamState} from "../src/execution/broker-event-stream.ts";
const state:BrokerEventStreamState={brokerId:"b",accountId:"a",lastSequence:10,lastOccurredAt:100,lastReceivedAt:110,processed:{}};
const event:BrokerEvent={brokerId:"b",accountId:"a",eventId:"e-11",sequence:11,type:"PARTIAL_FILL",occurredAt:120,receivedAt:125,clientOrderId:"c1",brokerOrderId:"o1",instrument:"EURUSD",quantity:0.5,price:1.09,currency:"USD",authenticationVerified:true,provenanceId:"verified"};
test("accepts next authenticated partial-fill event",()=>{const r=acceptBrokerEvent(state,event,130,1000);assert.equal(r.accepted,true);assert.equal(r.halt,false);assert.equal(r.nextState.lastSequence,11);});
test("identical event replay is idempotent",()=>{const first=acceptBrokerEvent(state,event,130,1000);const replay=acceptBrokerEvent(first.nextState,event,130,1000);assert.equal(replay.accepted,true);assert.equal(replay.duplicate,true);assert.equal(replay.nextState.lastSequence,11);});
test("same event ID with changed content halts",()=>{const first=acceptBrokerEvent(state,event,130,1000);const replay=acceptBrokerEvent(first.nextState,{...event,quantity:0.7},130,1000);assert.equal(replay.halt,true);assert.ok(replay.reasons.some(x=>x.includes("conflicting content")));});
test("sequence gap and replay halt",()=>{assert.equal(acceptBrokerEvent(state,{...event,sequence:12},130,1000).halt,true);assert.equal(acceptBrokerEvent(state,{...event,sequence:9},130,1000).halt,true);});
test("wrong account and unauthenticated event halt",()=>{assert.equal(acceptBrokerEvent(state,{...event,accountId:"other"},130,1000).halt,true);assert.equal(acceptBrokerEvent(state,{...event,authenticationVerified:false},130,1000).halt,true);});
test("stale and future events halt",()=>{assert.equal(acceptBrokerEvent(state,{...event,receivedAt:1},130,1000).halt,true);assert.equal(acceptBrokerEvent(state,{...event,receivedAt:140},130,1000).halt,true);});
test("malformed fills and fees halt",()=>{assert.equal(acceptBrokerEvent(state,{...event,quantity:0},130,1000).halt,true);assert.equal(acceptBrokerEvent(state,{...event,type:"FEE_CHARGED",feeMinor:-1},130,1000).halt,true);});
test("cancel and reject events require broker and client order identity",()=>{assert.equal(acceptBrokerEvent(state,{...event,type:"CANCELLED",brokerOrderId:""},130,1000).halt,true);assert.equal(acceptBrokerEvent(state,{...event,type:"REJECTED",clientOrderId:""},130,1000).halt,true);});
test("cash and position adjustments require auditable references",()=>{assert.equal(acceptBrokerEvent(state,{...event,type:"CASH_ADJUSTED",feeMinor:200,adjustmentReference:""},130,1000).halt,true);assert.equal(acceptBrokerEvent(state,{...event,type:"POSITION_ADJUSTED",quantity:0,adjustmentReference:"adj-1"},130,1000).halt,true);});
test("backwards event chronology halts",()=>{assert.equal(acceptBrokerEvent(state,{...event,occurredAt:99},130,1000).halt,true);});

test("specialist position events require complete product-specific contract evidence",()=>{
 const position={kind:"FOREX" as const,instrument:"EURUSD",quantity:1,unitsPerLot:100000,baseCurrency:"EUR",quoteCurrency:"USD",averagePrice:1.08,venue:"FX-VENUE",observedAt:120};
 assert.equal(acceptBrokerEvent(state,{...event,type:"SPECIALIST_POSITION_RECONCILED",specialistPosition:position},130,1000).accepted,true);
 assert.equal(acceptBrokerEvent(state,{...event,type:"SPECIALIST_POSITION_RECONCILED",specialistPosition:{...position,unitsPerLot:0}},130,1000).halt,true);
 const future={kind:"FUTURE" as const,instrument:"ES",quantity:1,contractMultiplier:50,quoteCurrency:"USD",averagePrice:5000,venue:"CME",observedAt:120,expiryAt:110};
 assert.equal(acceptBrokerEvent(state,{...event,type:"SPECIALIST_POSITION_RECONCILED",specialistPosition:future},130,1000).halt,true);
});

test("untrusted runtime payloads cannot bypass specialist product enums",()=>{
 const option={kind:"OPTION" as const,instrument:"AAPL-C",quantity:1,contractMultiplier:100,quoteCurrency:"USD",averagePrice:5,venue:"OPRA",observedAt:120,right:"CALL" as const,exercise:"EUROPEAN" as const,settlement:"CASH" as const,strike:100,expiryAt:1000};
 assert.equal(acceptBrokerEvent(state,{...event,type:"SPECIALIST_POSITION_RECONCILED",specialistPosition:{...option,exercise:"INVALID" as never}},130,1000).halt,true);
 assert.equal(acceptBrokerEvent(state,{...event,type:"SPECIALIST_SETTLEMENT",settlementKind:"UNSUPPORTED" as never,cashFlows:[{currency:"USD",amountMinor:100}]},130,1000).halt,true);
});
