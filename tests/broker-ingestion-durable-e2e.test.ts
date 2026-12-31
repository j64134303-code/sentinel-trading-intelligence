import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {ingestAuthenticatedBrokerWebhook} from "../src/execution/broker-ingestion-service.ts";
import {PostgresBrokerAccountingStore,type BrokerAccountingSqlDatabase,type BrokerAccountingSqlTransaction,type BrokerAccountingSqlResult} from "../src/execution/postgres-broker-accounting-store.ts";
import type {AccountingState} from "../src/execution/broker-accounting.ts";
class Db implements BrokerAccountingSqlDatabase {
 cursor={last_sequence:0,last_occurred_at:0,last_received_at:0};
 state:unknown=null;
 events=new Map<string,{payload_fingerprint:string}>();
 async transaction<T>(work:(tx:BrokerAccountingSqlTransaction)=>Promise<T>):Promise<T>{
  const cursor={...this.cursor},state=this.state,events=new Map(this.events);
  const tx:BrokerAccountingSqlTransaction={query:async <Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,params:readonly unknown[]=[]):Promise<BrokerAccountingSqlResult<Row>>=>{
   let rows:Record<string,unknown>[]=[];let rowCount=0;
   if(sql.startsWith("SELECT last_sequence"))rows=[{...this.cursor}];
   else if(sql.startsWith("SELECT state_json"))rows=this.state===null?[]:[{state_json:this.state}];
   else if(sql.startsWith("INSERT INTO sentinel_broker_accounting_state")){this.state=JSON.parse(String(params[2]));rowCount=1;}
   else if(sql.startsWith("SELECT payload_fingerprint")){const x=this.events.get(String(params[2]));rows=x?[{payload_fingerprint:x.payload_fingerprint}]:[];}
   else if(sql.startsWith("INSERT INTO sentinel_broker_events")){this.events.set(String(params[2]),{payload_fingerprint:String(params[9])});rowCount=1;}
   else if(sql.startsWith("UPDATE sentinel_broker_event_cursors")){if(this.cursor.last_sequence===Number(params[5])){this.cursor={last_sequence:Number(params[2]),last_occurred_at:Number(params[3]),last_received_at:Number(params[4])};rowCount=1;}}
   else if(sql.startsWith("UPDATE sentinel_broker_accounting_state")){const v=params.length===3?params[2]:params[3];this.state=JSON.parse(String(v));rowCount=1;}
   else throw new Error("Unexpected SQL "+sql);
   return {rows:rows as Row[],rowCount};
  }};
  try{return await work(tx);}catch(e){this.cursor=cursor;this.state=state;this.events=events;throw e;}
 }
}
const now=1700000000000,secret="test-only-secret-with-at-least-32-bytes";
const credential={brokerId:"broker",accountId:"acct",credentialId:"cred",enabled:true,keys:[{keyId:"k1",secret}],maxClockSkewMs:30000};
const initial:AccountingState={brokerId:"broker",accountId:"acct",lastSequence:0,orders:{},fills:[],positions:[],cash:[],fees:[],realisedPnl:[],appliedEventIds:{},halted:false,haltReasons:[]};
const body={brokerId:"broker",accountId:"acct",eventId:"cash-1",sequence:1,type:"CASH_ADJUSTED",occurredAt:now,adjustmentReference:"verified-adjustment-1",feeMinor:1250,currency:"KES"};
function signedRequest(){const raw=JSON.stringify(body),timestamp=String(now);return {raw,headers:{keyId:"k1",timestamp,signature:"sha256="+createHmac("sha256",secret).update(timestamp+"."+raw).digest("hex")}};}
test("signed webhook updates the durable account projection once and exact replay is harmless",async()=>{
 const db=new Db(),store=new PostgresBrokerAccountingStore(db),req=signedRequest();
 const first=await ingestAuthenticatedBrokerWebhook(req.raw,req.headers,credential,store,initial,now,30000);
 assert.equal(first.status,"ACCEPTED");
 assert.equal(db.cursor.last_sequence,1);
 assert.equal((db.state as AccountingState).cash.find(x=>x.currency==="KES")?.amountMinor,1250);
 assert.equal(db.events.size,1);
 const replay=await ingestAuthenticatedBrokerWebhook(req.raw,req.headers,credential,store,initial,now,30000);
 assert.equal(replay.status,"DUPLICATE");
 assert.equal(db.cursor.last_sequence,1);
 assert.equal((db.state as AccountingState).cash.find(x=>x.currency==="KES")?.amountMinor,1250);
 assert.equal(db.events.size,1);
});
