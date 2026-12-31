import test from "node:test";
import assert from "node:assert/strict";
import {provisionBrokerAccountingAccount} from "../src/execution/provision-broker-account.ts";
import type {BrokerAccountingSqlDatabase,BrokerAccountingSqlTransaction,BrokerAccountingSqlResult} from "../src/execution/postgres-broker-accounting-store.ts";
import type {AccountingState} from "../src/execution/broker-accounting.ts";
class ProvisionDb implements BrokerAccountingSqlDatabase{
 cursor:Record<string,unknown>|null=null;state:unknown=null;
 async transaction<T>(work:(tx:BrokerAccountingSqlTransaction)=>Promise<T>):Promise<T>{
  const oldCursor=this.cursor&&{...this.cursor},oldState=this.state;
  const tx:BrokerAccountingSqlTransaction={query:async<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,params:readonly unknown[]=[]):Promise<BrokerAccountingSqlResult<Row>>=>{
   let rows:Record<string,unknown>[]=[];let rowCount=0;
   if(sql.startsWith("INSERT INTO sentinel_broker_event_cursors")){if(!this.cursor)this.cursor={last_sequence:0,last_occurred_at:0,last_received_at:0};rowCount=1;}
   else if(sql.startsWith("SELECT last_sequence")){rows=this.cursor?[{...this.cursor}]:[];}
   else if(sql.startsWith("SELECT state_json")){rows=this.state===null?[]:[{state_json:this.state}];}
   else if(sql.startsWith("INSERT INTO sentinel_broker_accounting_state")){this.state=JSON.parse(String(params[2]));rowCount=1;}
   else throw new Error("Unexpected SQL "+sql);
   return {rows:rows as Row[],rowCount};
  }};
  try{return await work(tx);}catch(e){this.cursor=oldCursor;this.state=oldState;throw e;}
 }
}
const initial:AccountingState={brokerId:"broker",accountId:"acct",lastSequence:0,orders:{},fills:[],positions:[],cash:[],fees:[],realisedPnl:[],appliedEventIds:{},halted:false,haltReasons:[]};
test("provisions cursor and zero-sequence projection together",async()=>{
 const db=new ProvisionDb();const r=await provisionBrokerAccountingAccount(db,initial);
 assert.equal(r.status,"CREATED");assert.equal(db.cursor?.last_sequence,0);assert.equal((db.state as AccountingState).accountId,"acct");
});
test("repeat provisioning is safe and does not reset existing projection",async()=>{
 const db=new ProvisionDb();await provisionBrokerAccountingAccount(db,initial);
 const r=await provisionBrokerAccountingAccount(db,initial);
 assert.equal(r.status,"ALREADY_PROVISIONED");assert.equal((db.state as AccountingState).accountId,"acct");
});
test("refuses to reset a cursor that has already advanced",async()=>{
 const db=new ProvisionDb();db.cursor={last_sequence:5,last_occurred_at:10,last_received_at:11};
 await assert.rejects(()=>provisionBrokerAccountingAccount(db,initial),/not pristine/);
 assert.equal(db.cursor.last_sequence,5);
});
test("refuses halted or non-zero initial state",async()=>{
 const db=new ProvisionDb();
 await assert.rejects(()=>provisionBrokerAccountingAccount(db,{...initial,halted:true}),/valid, unhalted/);
 await assert.rejects(()=>provisionBrokerAccountingAccount(db,{...initial,lastSequence:1}),/valid, unhalted/);
});
