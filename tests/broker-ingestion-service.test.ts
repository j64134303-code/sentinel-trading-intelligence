import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {ingestAuthenticatedBrokerWebhook,type BrokerAccountingWriter} from "../src/execution/broker-ingestion-service.ts";
import type {AccountingState} from "../src/execution/broker-accounting.ts";
import type {BrokerEvent} from "../src/execution/broker-event-stream.ts";
const secret="test-only-secret-with-at-least-32-bytes";
const credential={brokerId:"broker",accountId:"acct",credentialId:"credential",enabled:true,keys:[{keyId:"k1",secret}],maxClockSkewMs:30000};
const state:AccountingState={brokerId:"broker",accountId:"acct",lastSequence:0,orders:{},fills:[],positions:[],cash:[],fees:[],realisedPnl:[],appliedEventIds:{},halted:false,haltReasons:[]};
const body={brokerId:"broker",accountId:"acct",eventId:"e1",sequence:1,type:"CASH_ADJUSTED",occurredAt:1700000000000,adjustmentReference:"ref",feeMinor:100,currency:"KES"};
function request(){const raw=JSON.stringify(body),timestamp="1700000000000";return {raw,headers:{keyId:"k1",timestamp,signature:"sha256="+createHmac("sha256",secret).update(timestamp+"."+raw).digest("hex")}};}
test("verified webhook is passed to the durable writer with trusted receipt metadata",async()=>{
 const x=request();let seen:BrokerEvent|undefined;
 const writer:BrokerAccountingWriter={apply:async(event)=>{seen=event;return {accepted:true,duplicate:false,state,reasons:[]};}};
 const r=await ingestAuthenticatedBrokerWebhook(x.raw,x.headers,credential,writer,state,1700000000000,30000);
 assert.equal(r.status,"ACCEPTED");assert.equal(seen?.authenticationVerified,true);assert.equal(seen?.receivedAt,1700000000000);
});
test("bad signature never reaches the durable writer",async()=>{
 const x=request();let called=false;
 const writer:BrokerAccountingWriter={apply:async()=>{called=true;return {accepted:true,duplicate:false,state,reasons:[]};}};
 const r=await ingestAuthenticatedBrokerWebhook(x.raw,{...x.headers,signature:"sha256="+"0".repeat(64)},credential,writer,state,1700000000000,30000);
 assert.equal(r.status,"REJECTED");assert.equal(called,false);
});
test("database failure is not misreported as committed accounting",async()=>{
 const x=request();const writer:BrokerAccountingWriter={apply:async()=>{throw new Error("db down");}};
 const r=await ingestAuthenticatedBrokerWebhook(x.raw,x.headers,credential,writer,state,1700000000000,30000);
 assert.deepEqual(r,{status:"PERSISTENCE_UNAVAILABLE",reason:"DATABASE_TRANSACTION_FAILED"});
});
