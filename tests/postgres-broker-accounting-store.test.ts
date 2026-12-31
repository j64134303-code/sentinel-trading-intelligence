import test from "node:test";
import assert from "node:assert/strict";
import {PostgresBrokerAccountingStore,type BrokerAccountingSqlDatabase,type BrokerAccountingSqlTransaction,type BrokerAccountingSqlResult} from "../src/execution/postgres-broker-accounting-store.ts";
import type {AccountingState} from "../src/execution/broker-accounting.ts";
import type {BrokerEvent} from "../src/execution/broker-event-stream.ts";

class FakeDatabase implements BrokerAccountingSqlDatabase {
  cursor={last_sequence:0,last_occurred_at:0,last_received_at:0};
  state:unknown=null;
  events=new Map<string,{payload_fingerprint:string;sequence:number}>();
  failProjectionUpdate=false;
  async transaction<T>(work:(tx:BrokerAccountingSqlTransaction)=>Promise<T>):Promise<T>{
    const cursor={...this.cursor},state=this.state,events=new Map(this.events);
    const tx:BrokerAccountingSqlTransaction={query:async <Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,params:readonly unknown[]=[]):Promise<BrokerAccountingSqlResult<Row>>=>{
      let rows:Record<string,unknown>[]=[];let rowCount=0;
      if(sql.startsWith("SELECT last_sequence,last_occurred_at,last_received_at")){
        rows=[{...this.cursor}];
      }else if(sql.startsWith("SELECT state_json")){
        rows=this.state===null?[]:[{state_json:this.state}];
      }else if(sql.startsWith("INSERT INTO sentinel_broker_accounting_state")){
        this.state=JSON.parse(String(params[2]));rowCount=1;
      }else if(sql.startsWith("SELECT payload_fingerprint")){
        const found=this.events.get(String(params[2]));rows=found?[{payload_fingerprint:found.payload_fingerprint}]:[];
      }else if(sql.startsWith("INSERT INTO sentinel_broker_events")){
        this.events.set(String(params[2]),{sequence:Number(params[3]),payload_fingerprint:String(params[9])});rowCount=1;
      }else if(sql.startsWith("UPDATE sentinel_broker_event_cursors")){
        if(this.cursor.last_sequence===Number(params[5])){this.cursor={last_sequence:Number(params[2]),last_occurred_at:Number(params[3]),last_received_at:Number(params[4])};rowCount=1;}
      }else if(sql.startsWith("UPDATE sentinel_broker_accounting_state")){
        if(!this.failProjectionUpdate){const stateParam=params.length===3?params[2]:params[3];this.state=JSON.parse(String(stateParam));rowCount=1;}
      }else throw new Error("Unexpected SQL in fake: "+sql);
      return {rows:rows as Row[],rowCount};
    }};
    try{return await work(tx);}catch(error){this.cursor=cursor;this.state=state;this.events=events;throw error;}
  }
}
const initial:AccountingState={
 brokerId:"broker",accountId:"account",lastSequence:0,
 orders:{"client-1":{clientOrderId:"client-1",brokerOrderId:"broker-1",instrument:"EURUSD",side:"BUY",requestedQuantity:2,filledQuantity:0,status:"ACKNOWLEDGED",currency:"USD"}},
 fills:[],positions:[],cash:[],fees:[],realisedPnl:[],appliedEventIds:{},halted:false,haltReasons:[]
};
function makeEvent(overrides:Partial<BrokerEvent>={}):BrokerEvent{
 return {brokerId:"broker",accountId:"account",eventId:"evt-1",sequence:1,type:"PARTIAL_FILL",occurredAt:100,receivedAt:101,clientOrderId:"client-1",brokerOrderId:"broker-1",instrument:"EURUSD",quantity:1,price:1.1,currency:"USD",authenticationVerified:true,provenanceId:"trusted-adapter",...overrides};
}
test("raw event, cursor and accounting projection commit atomically",async()=>{
 const db=new FakeDatabase();const store=new PostgresBrokerAccountingStore(db);
 const result=await store.apply(makeEvent(),initial,110,1000);
 assert.equal(result.accepted,true);assert.equal(db.cursor.last_sequence,1);
 assert.equal(db.events.size,1);
 assert.equal((db.state as AccountingState).fills.length,1);
 assert.equal((db.state as AccountingState).positions[0]?.quantity,1);
});
test("exact event replay is idempotent and does not write a second fill",async()=>{
 const db=new FakeDatabase();const store=new PostgresBrokerAccountingStore(db);
 await store.apply(makeEvent(),initial,110,1000);
 const replay=await store.apply(makeEvent(),initial,111,1000);
 assert.equal(replay.accepted,true);assert.equal(replay.duplicate,true);
 assert.equal(db.events.size,1);assert.equal((db.state as AccountingState).fills.length,1);
});
test("sequence gaps persist a halt without advancing cursor",async()=>{
 const db=new FakeDatabase();const store=new PostgresBrokerAccountingStore(db);
 const result=await store.apply(makeEvent({sequence:2}),initial,110,1000);
 assert.equal(result.accepted,false);assert.equal(result.state.halted,true);
 assert.equal(db.cursor.last_sequence,0);assert.equal(db.events.size,0);
});
test("projection write failure rolls back raw event and cursor together",async()=>{
 const db=new FakeDatabase();db.failProjectionUpdate=true;
 const store=new PostgresBrokerAccountingStore(db);
 await assert.rejects(()=>store.apply(makeEvent(),initial,110,1000),/projection update failed/);
 assert.equal(db.cursor.last_sequence,0);assert.equal(db.events.size,0);assert.equal(db.state,null);
});
test("missing projection after cursor advancement fails closed",async()=>{
 const db=new FakeDatabase();db.cursor.last_sequence=4;
 const store=new PostgresBrokerAccountingStore(db);
 await assert.rejects(()=>store.apply(makeEvent({sequence:5}),{...initial,lastSequence:0},110,1000),/state is missing/);
 assert.equal(db.events.size,0);
});

test("specialist position evidence commits to durable account state atomically",async()=>{
 const db=new FakeDatabase();const store=new PostgresBrokerAccountingStore(db);
 const specialistPosition={kind:"FOREX" as const,instrument:"EURUSD",quantity:2,unitsPerLot:100000,baseCurrency:"EUR",quoteCurrency:"USD",averagePrice:1.08,venue:"FX-VENUE",observedAt:100};
 const r=await store.apply(makeEvent({type:"SPECIALIST_POSITION_RECONCILED",specialistPosition,clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined,currency:undefined}),initial,110,1000);
 assert.equal(r.accepted,true);
 assert.equal((db.state as AccountingState).specialistPositions?.[0]?.instrument,"EURUSD");
 assert.equal(db.events.size,1);
 assert.equal(db.cursor.last_sequence,1);
});
