import test from "node:test";
import assert from "node:assert/strict";
import {PostgresPaperAccountStore} from "../src/execution/postgres-paper-account-store.ts";
import {verifyPaperAccountHistory,type PaperAccountHistoryEvent} from "../src/execution/paper-account-recovery.ts";
import type {PaperExecutionResult} from "../src/execution/paper-execution.ts";
import type {PaperJournalSqlDatabase,PaperJournalSqlTransaction,PaperJournalSqlResult} from "../src/execution/postgres-paper-journal.ts";
import type {PaperAccountState} from "../src/execution/paper-account-ledger.ts";
import {simulatePaperIOC,type PaperIOCOrder,type PaperBookSnapshot} from "../src/execution/paper-execution.ts";
class FakeDb implements PaperJournalSqlDatabase {
 row:PaperAccountState|null=null;events:unknown[]=[];failNextAccountUpdate=false;private tail:Promise<void>=Promise.resolve();
 async transaction<T>(work:(tx:PaperJournalSqlTransaction)=>Promise<T>):Promise<T>{
  let release!:()=>void;const prior=this.tail;this.tail=new Promise<void>(resolve=>{release=resolve;});await prior;
  const before=this.row,events=[...this.events];
  const tx:PaperJournalSqlTransaction={query:async <Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,params:readonly unknown[]=[]):Promise<PaperJournalSqlResult<Row>>=>{
   if(sql.includes("INSERT INTO sentinel_private.paper_accounts")){
    if(this.row)return {rows:[],rowCount:0};
    this.row=JSON.parse(String(params[1])) as PaperAccountState;
    return {rows:[{account_id:String(params[0])} as unknown as Row],rowCount:1};
   }
   if(sql.includes("SELECT account_id,account_sequence,account_state")){
    if(!this.row||this.row.accountId!==params[0])return {rows:[],rowCount:0};
    return {rows:[{account_id:this.row.accountId,account_sequence:this.row.sequence,account_state:this.row} as unknown as Row],rowCount:1};
   }
   if(sql.includes("INSERT INTO sentinel_private.paper_account_events")){
    this.events.push(params);return {rows:[],rowCount:1};
   }
   if(sql.startsWith("UPDATE sentinel_private.paper_accounts")){
    if(!this.row||this.row.accountId!==params[0])return {rows:[],rowCount:0};
    if(params.length>2&&this.failNextAccountUpdate){this.failNextAccountUpdate=false;throw new Error("simulated database crash before commit");}
    if(params.length===2){this.row=JSON.parse(String(params[1])) as PaperAccountState;return {rows:[],rowCount:1};}
    if(this.row.sequence!==Number(params[3]))return {rows:[],rowCount:0};
    this.row=JSON.parse(String(params[2])) as PaperAccountState;return {rows:[],rowCount:1};
   }
   throw new Error("Unexpected SQL in fake DB: "+sql);
  }};
  try{return await work(tx);}catch(error){this.row=before;this.events=events;throw error;}finally{release();}
 }
}
const order:PaperIOCOrder={orderId:"db-order-1",strategyId:"fx-v1",symbol:"EURUSD",side:"BUY",quantity:1,limitPrice:1.2,submittedAt:9600,arrivalAt:9700};
const book:PaperBookSnapshot={snapshotId:"db-book",providerId:"feed-a",providerGroup:"g-a",symbol:"EURUSD",eventAt:9000,receivedAt:9500,sequence:1,authenticationProof:"signed",bids:[{price:1.19,quantity:10}],asks:[{price:1.2,quantity:10}]};
const result=simulatePaperIOC(order,book,{maxBookAgeMs:2000,maxFutureSkewMs:100,maximumLevels:3,adverseSlippageBps:0,commissionBps:1},10000);
const instrument={symbol:"EURUSD",baseCurrency:"EUR",quoteCurrency:"USD",unitsPerOrderUnit:1000,initialMarginRate:0.1};
const policy={currencyMinorUnits:{USD:2}};
test("Postgres store creates once and never resets an existing paper balance",async()=>{
 const db=new FakeDb(),store=new PostgresPaperAccountStore(db);
 const state=await store.create("db-account","USD",[{currency:"USD",amountMinor:100000}]);
 assert.equal(state.accountId,"db-account");
 await assert.rejects(()=>store.create("db-account","USD",[{currency:"USD",amountMinor:999999}]));
 assert.equal((await store.get("db-account")).cash[0].amountMinor,100000);
});
test("Postgres store commits account event and state in one transaction",async()=>{
 const db=new FakeDb(),store=new PostgresPaperAccountStore(db);
 await store.create("db-account","USD",[{currency:"USD",amountMinor:100000}]);
 const d=await store.apply("db-account",order,result,instrument,policy,10000);
 assert.equal(d.accepted,true);assert.equal(db.events.length,1);
 const persisted=await store.get("db-account");
 assert.equal(persisted.sequence,1);assert.equal(persisted.positions[0].signedUnits,1000);
});
test("Postgres store exact replay does not append a second account event",async()=>{
 const db=new FakeDb(),store=new PostgresPaperAccountStore(db);
 await store.create("db-account","USD",[{currency:"USD",amountMinor:100000}]);
 await store.apply("db-account",order,result,instrument,policy,10000);
 const replay=await store.apply("db-account",order,result,instrument,policy,10000);
 assert.equal(replay.duplicate,true);assert.equal(db.events.length,1);assert.equal((await store.get("db-account")).sequence,1);
});
test("Postgres store refuses unknown accounts and conflicting replays",async()=>{
 const db=new FakeDb(),store=new PostgresPaperAccountStore(db);
 await assert.rejects(()=>store.get("missing"));
 await store.create("db-account","USD",[{currency:"USD",amountMinor:100000}]);
 await store.apply("db-account",order,result,instrument,policy,10000);
 const changed={...result,commission:result.commission+1};
 const d=await store.apply("db-account",order,changed,instrument,policy,10000);
 assert.equal(d.accepted,false);assert.equal(d.state.halted,true);assert.equal((await store.get("db-account")).halted,true);
});

function canonical(value:unknown):string {
 if(value===undefined)return "null";
 if(value===null||typeof value!=="object")return JSON.stringify(value);
 if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
 const o=value as Record<string,unknown>;
 return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+canonical(o[k])).join(",")+"}";
}
test("account recovery verifies complete ordered immutable history",async()=>{
 const db=new FakeDb(),store=new PostgresPaperAccountStore(db);
 const opening=await store.create("db-account","USD",[{currency:"USD",amountMinor:100000}]);
 await store.apply("db-account",order,result,instrument,policy,10000);
 const p=db.events[0] as readonly unknown[];
 const event:PaperAccountHistoryEvent={
  account_id:String(p[0]),account_sequence:Number(p[1]),order_id:String(p[2]),result_fingerprint:String(p[3]),state_fingerprint:String(p[4]),
  order_payload:JSON.parse(String(p[5])) as PaperIOCOrder,execution_result:JSON.parse(String(p[6])) as PaperExecutionResult,
  instrument_payload:JSON.parse(String(p[7])) as typeof instrument,state_after:JSON.parse(String(p[8])) as PaperAccountState
 };
 const current=await store.get("db-account");
 const valid=verifyPaperAccountHistory(opening,current,[event]);
 assert.equal(valid.valid,true);assert.equal(valid.verifiedEvents,1);
 const missing=verifyPaperAccountHistory(opening,current,[]);
 assert.equal(missing.valid,false);
 const tampered=verifyPaperAccountHistory(opening,current,[{...event,result_fingerprint:"0".repeat(64)}]);
 assert.equal(tampered.valid,false);
 const alteredState=verifyPaperAccountHistory(opening,current,[{...event,state_after:{...event.state_after,sequence:7}}]);
 assert.equal(alteredState.valid,false);
 const reordered=verifyPaperAccountHistory(opening,current,[{...event,account_sequence:2}]);
 assert.equal(reordered.valid,false);
 const alteredIndex=verifyPaperAccountHistory(opening,{...current,appliedOrders:{...current.appliedOrders,[order.orderId]:"forged"}},[event]);
 assert.equal(alteredIndex.valid,false);
});


test("Postgres account transaction rolls back event and state after a simulated crash",async()=>{
 const db=new FakeDb(),store=new PostgresPaperAccountStore(db);
 await store.create("db-account","USD",[{currency:"USD",amountMinor:100000}]);
 db.failNextAccountUpdate=true;
 await assert.rejects(()=>store.apply("db-account",order,result,instrument,policy,10000),/simulated database crash/);
 assert.equal(db.events.length,0);assert.equal((await store.get("db-account")).sequence,0);
 const retry=await store.apply("db-account",order,result,instrument,policy,10000);
 assert.equal(retry.accepted,true);assert.equal(db.events.length,1);assert.equal((await store.get("db-account")).sequence,1);
});

test("concurrent paper executions serialize and receive distinct account sequences",async()=>{
 const db=new FakeDb(),store=new PostgresPaperAccountStore(db);
 await store.create("db-account","USD",[{currency:"USD",amountMinor:100000}]);
 const secondOrder={...order,orderId:"db-order-2"};
 const secondResult=simulatePaperIOC(secondOrder,book,{maxBookAgeMs:2000,maxFutureSkewMs:100,maximumLevels:3,adverseSlippageBps:0,commissionBps:1},10000);
 const [a,b]=await Promise.all([
  store.apply("db-account",order,result,instrument,policy,10000),
  store.apply("db-account",secondOrder,secondResult,instrument,policy,10000)
 ]);
 assert.equal(a.accepted,true);assert.equal(b.accepted,true);
 const sequences=db.events.map(e=>Number((e as readonly unknown[])[1])).sort((x,y)=>x-y);
 assert.deepEqual(sequences,[1,2]);assert.equal((await store.get("db-account")).sequence,2);
});
