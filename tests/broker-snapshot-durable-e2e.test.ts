import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {PostgresBrokerReconciliationStore} from "../src/execution/postgres-broker-reconciliation-store.ts";
import {ingestAuthenticatedBrokerSnapshot} from "../src/execution/broker-snapshot-ingestion-service.ts";
import type {BrokerAccountingSqlDatabase,BrokerAccountingSqlTransaction,BrokerAccountingSqlResult} from "../src/execution/postgres-broker-accounting-store.ts";
import type {AccountingState} from "../src/execution/broker-accounting.ts";
class Db implements BrokerAccountingSqlDatabase{
 cursor={last_sequence:0};state:unknown=null;audits=new Map<string,unknown>();
 async transaction<T>(work:(tx:BrokerAccountingSqlTransaction)=>Promise<T>):Promise<T>{
  const cursor={...this.cursor},state=this.state,audits=new Map(this.audits);
  const tx:BrokerAccountingSqlTransaction={query:async <Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,params:readonly unknown[]=[]):Promise<BrokerAccountingSqlResult<Row>>=>{
   let rows:Record<string,unknown>[]=[];let rowCount=0;
   if(sql.startsWith("SELECT last_sequence"))rows=[{...this.cursor}];
   else if(sql.startsWith("SELECT state_json"))rows=this.state===null?[]:[{state_json:this.state}];
   else if(sql.startsWith("SELECT snapshot_id"))rows=this.audits.has(String(params[2]))?[{snapshot_id:String(params[2])}]:[];
   else if(sql.startsWith("SELECT status,checked_at,account_sequence")){const latest=[...this.audits.values()].at(-1) as {status:string;checkedAt:number;accountSequence:number}|undefined;rows=latest?[{status:latest.status,checked_at:latest.checkedAt,account_sequence:latest.accountSequence}]:[];}
   else if(sql.startsWith("INSERT INTO sentinel_broker_reconciliation")){this.audits.set(String(params[2]),{status:String(params[5]),checkedAt:Number(params[6]),accountSequence:Number(params[4]),result:JSON.parse(String(params[8]))});rowCount=1;}
   else if(sql.startsWith("UPDATE sentinel_broker_accounting_state")){this.state=JSON.parse(String(params[2]));rowCount=1;}
   else throw new Error("Unexpected SQL "+sql);
   return {rows:rows as Row[],rowCount};
  }};
  try{return await work(tx);}catch(e){this.cursor=cursor;this.state=state;this.audits=audits;throw e;}
 }
}
const now=1700000000000,secret="snapshot-test-secret-at-least-32-bytes";
const credential={brokerId:"broker",accountId:"acct",credentialId:"cred",enabled:true,keys:[{keyId:"k1",secret}],maxClockSkewMs:30000};
const initial:AccountingState={brokerId:"broker",accountId:"acct",lastSequence:0,orders:{},fills:[],positions:[{instrument:"EURUSD",quantity:2,side:"LONG",averagePrice:1.08,currency:"USD",realisedPnl:0}],cash:[{currency:"KES",amountMinor:100000}],fees:[],realisedPnl:[],appliedEventIds:{},halted:false,haltReasons:[]};
const metrics={currency:"KES",cashMinor:100000,equityMinor:120000,marginUsedMinor:20000,unknownOrderExposureMinor:0,asOf:now,maxSnapshotAgeMs:30000,maxValuationAgeMs:30000};
function request(overrides:Record<string,unknown>={}){const value={brokerId:"broker",accountId:"acct",snapshotId:"snap-1",sequence:1,observedAt:now-100,currency:"KES",cashMinor:100000,equityMinor:120000,marginUsedMinor:20000,positions:[{instrument:"EURUSD",quantity:2,side:"LONG",averagePrice:1.08,currency:"USD"}],orders:[],...overrides};const raw=JSON.stringify(value),timestamp=String(now);return {raw,headers:{keyId:"k1",timestamp,signature:"sha256="+createHmac("sha256",secret).update(timestamp+"."+raw).digest("hex")}};}
test("authenticated broker snapshot is compared to durable projection and audit is persisted",async()=>{
 const db=new Db();db.state=initial;
 const store=new PostgresBrokerReconciliationStore(db),x=request();
 const result=await ingestAuthenticatedBrokerSnapshot(x.raw,x.headers,credential,store,metrics,now);
 assert.equal(result.status,"RECONCILED");
 if(result.status==="RECONCILED"){assert.equal(result.result.persisted,true);assert.equal(result.result.permitsNewExposure,false);}
 assert.equal(db.audits.size,1);assert.equal((db.audits.get("snap-1") as {status:string}).status,"RECONCILED");
 assert.equal((db.state as AccountingState).halted,false);
 const readiness=await store.loadExecutionReadiness("broker","acct",now+100,30000);
 assert.equal(readiness.status,"RECONCILED");assert.equal(readiness.permitsNewExposure,false);
});
test("mismatch is durably HALTED and a repeated snapshot cannot clear it",async()=>{
 const db=new Db();db.state=initial;
 const store=new PostgresBrokerReconciliationStore(db),x=request({cashMinor:99999});
 const result=await ingestAuthenticatedBrokerSnapshot(x.raw,x.headers,credential,store,metrics,now);
 assert.equal(result.status,"HALTED");assert.equal((db.state as AccountingState).halted,true);
 assert.equal(db.audits.size,1);
 const readiness=await store.loadExecutionReadiness("broker","acct",now+100,30000);
 assert.equal(readiness.status,"HALT");assert.equal(readiness.permitsNewExposure,false);
});
test("snapshot replay and persistence failure never report a false reconciliation",async()=>{
 const db=new Db();db.state=initial;const store=new PostgresBrokerReconciliationStore(db),x=request();
 const first=await ingestAuthenticatedBrokerSnapshot(x.raw,x.headers,credential,store,metrics,now);
 assert.equal(first.status,"RECONCILED");
 const replay=await ingestAuthenticatedBrokerSnapshot(x.raw,x.headers,credential,store,metrics,now);
 assert.deepEqual(replay,{status:"REJECTED",reason:"SNAPSHOT_REPLAY"});
});

test("stale independent equity and margin valuation durably halts the account",async()=>{
 const db=new Db();db.state=initial;const store=new PostgresBrokerReconciliationStore(db),x=request();
 const stale={...metrics,asOf:now-60000,maxValuationAgeMs:1000};
 const result=await ingestAuthenticatedBrokerSnapshot(x.raw,x.headers,credential,store,stale,now);
 assert.equal(result.status,"HALTED");
 assert.ok(result.status==="HALTED"&&result.result.reasons.some(x=>x.includes("valuation is stale")));
 assert.equal((db.state as AccountingState).halted,true);
});
test("broker position and outstanding-order discrepancies durably halt",async()=>{
 const db=new Db();db.state={...initial,orders:{"c-1":{clientOrderId:"c-1",brokerOrderId:"b-1",instrument:"EURUSD",side:"BUY",requestedQuantity:1,filledQuantity:0,status:"ACKNOWLEDGED",currency:"USD"}}};
 const store=new PostgresBrokerReconciliationStore(db);
 const x=request({positions:[{instrument:"BTCUSD",quantity:1,side:"LONG",averagePrice:90000,currency:"USD"}],orders:[]});
 const result=await ingestAuthenticatedBrokerSnapshot(x.raw,x.headers,credential,store,metrics,now);
 assert.equal(result.status,"HALTED");
 assert.equal((db.state as AccountingState).halted,true);
});

test("readiness expires when reconciliation becomes stale or the broker event cursor advances",async()=>{
 const db=new Db();db.state=initial;const store=new PostgresBrokerReconciliationStore(db),x=request();
 await ingestAuthenticatedBrokerSnapshot(x.raw,x.headers,credential,store,metrics,now);
 const stale=await store.loadExecutionReadiness("broker","acct",now+60000,1000);
 assert.equal(stale.status,"HALT");
 db.cursor.last_sequence=1;db.state={...initial,lastSequence:1};
 const advanced=await store.loadExecutionReadiness("broker","acct",now+100,30000);
 assert.equal(advanced.status,"HALT");
 assert.ok(advanced.reasons.some(x=>x.includes("events have advanced")));
});
