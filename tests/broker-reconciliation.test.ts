import test from "node:test";
import assert from "node:assert/strict";
import {reconcileBrokerSnapshot,type BrokerAccountSnapshot,type ExpectedBrokerState} from "../src/execution/broker-reconciliation.ts";
const expected:ExpectedBrokerState={brokerId:"demo-broker",accountId:"acct-1",asOf:1000,maxAgeMs:5000,lastSequence:4,knownSnapshotIds:["snap-4"],currency:"KES",cashMinor:100000,equityMinor:120000,marginUsedMinor:20000,positions:[{instrument:"EURUSD",quantity:2,side:"LONG",averagePrice:1.08,currency:"USD"}],orders:[{clientOrderId:"c-1",brokerOrderId:"b-1",instrument:"EURUSD",status:"OPEN",requestedQuantity:2,filledQuantity:0}],unknownOrderExposureMinor:0};
const snapshot:BrokerAccountSnapshot={brokerId:"demo-broker",accountId:"acct-1",snapshotId:"snap-5",sequence:5,observedAt:1100,receivedAt:1200,currency:"KES",cashMinor:100000,equityMinor:120000,marginUsedMinor:20000,positions:[...expected.positions],orders:[...expected.orders],authenticated:true,provenanceId:"signed-demo-snapshot"};
test("exact authenticated snapshot reconciles without authorising exposure",()=>{const r=reconcileBrokerSnapshot(expected,snapshot,1300);assert.equal(r.status,"RECONCILED");assert.equal(r.permitsNewExposure,false);assert.deepEqual(r.reasons,[]);});
test("unauthenticated or wrong-account snapshot halts",()=>{const r=reconcileBrokerSnapshot(expected,{...snapshot,authenticated:false,accountId:"other"},1300);assert.equal(r.status,"HALT");assert.ok(r.reasons.some(x=>x.includes("authenticated")));assert.ok(r.reasons.some(x=>x.includes("identity")));});
test("stale, replayed and out-of-order snapshots halt",()=>{assert.equal(reconcileBrokerSnapshot(expected,{...snapshot,receivedAt:1},1300).status,"HALT");assert.equal(reconcileBrokerSnapshot(expected,{...snapshot,sequence:4},1300).status,"HALT");assert.equal(reconcileBrokerSnapshot(expected,{...snapshot,snapshotId:"snap-4"},1300).status,"HALT");});
test("cash, equity and margin discrepancies halt",()=>{const r=reconcileBrokerSnapshot(expected,{...snapshot,cashMinor:99999},1300);assert.equal(r.status,"HALT");assert.ok(r.reasons.some(x=>x.includes("Cash, equity or margin")));});
test("unexplained external positions and orders halt",()=>{const r=reconcileBrokerSnapshot(expected,{...snapshot,positions:[...snapshot.positions,{instrument:"BTCUSD",quantity:1,side:"LONG",averagePrice:90000,currency:"USD"}],orders:[...snapshot.orders,{clientOrderId:"external",brokerOrderId:"b-2",instrument:"BTCUSD",status:"OPEN",requestedQuantity:1,filledQuantity:0}]},1300);assert.equal(r.status,"HALT");assert.deepEqual(r.brokerOnlyPositions,["BTCUSD"]);assert.deepEqual(r.brokerOnlyOrders,["external"]);});
test("missing expected position or order halts",()=>{const r=reconcileBrokerSnapshot(expected,{...snapshot,positions:[],orders:[]},1300);assert.equal(r.status,"HALT");assert.deepEqual(r.internalOnlyPositions,["EURUSD"]);assert.deepEqual(r.internalOnlyOrders,["c-1"]);});
test("partial fill mismatch halts rather than assuming order is unchanged",()=>{const r=reconcileBrokerSnapshot(expected,{...snapshot,orders:[{...snapshot.orders[0]!,status:"PARTIALLY_FILLED",filledQuantity:1}]},1300);assert.equal(r.status,"HALT");});
test("unknown order exposure remains a hard blocker",()=>{const r=reconcileBrokerSnapshot({...expected,unknownOrderExposureMinor:5000},snapshot,1300);assert.equal(r.status,"HALT");assert.ok(r.reasons.some(x=>x.includes("Unknown order outcome")));});
test("duplicate or malformed records halt",()=>{const duplicate={...snapshot,positions:[...snapshot.positions,...snapshot.positions]};assert.equal(reconcileBrokerSnapshot(expected,duplicate,1300).status,"HALT");assert.equal(reconcileBrokerSnapshot(expected,{...snapshot,equityMinor:Number.NaN},1300).status,"HALT");});
test("invalid snapshot input fails closed",()=>{assert.equal(reconcileBrokerSnapshot(expected,null as never,1300).status,"HALT");});

test("specialist positions must reconcile on instrument, venue and full contract evidence",()=>{
 const p={kind:"FOREX",instrument:"EURUSD",quantity:2,quoteCurrency:"USD",averagePrice:1.08,venue:"FX-VENUE",observedAt:1050,contract:{unitsPerLot:100000,baseCurrency:"EUR"}};
 const e={...expected,specialistPositions:[p]};
 const s={...snapshot,specialistPositions:[p]};
 assert.equal(reconcileBrokerSnapshot(e,s,1300).status,"RECONCILED");
 assert.equal(reconcileBrokerSnapshot({...e,specialistPositions:[{...p,sourceEventId:"internal-event"}]},s,1300).status,"RECONCILED");
 assert.equal(reconcileBrokerSnapshot(e,{...s,specialistPositions:[{...p,quantity:3}]},1300).status,"HALT");
 assert.equal(reconcileBrokerSnapshot(e,{...s,specialistPositions:[]},1300).status,"HALT");
});
