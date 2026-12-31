import {createHash} from "node:crypto";
import {acceptBrokerEvent,type BrokerEvent} from "./broker-event-stream.ts";
import {applyAcceptedBrokerEvent,type AccountingState,type AccountingDecision} from "./broker-accounting.ts";

export interface BrokerAccountingSqlResult<Row extends Record<string,unknown>=Record<string,unknown>> {rows:Row[];rowCount:number}
export interface BrokerAccountingSqlTransaction {
  query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,params?:readonly unknown[]):Promise<BrokerAccountingSqlResult<Row>>;
}
export interface BrokerAccountingSqlDatabase {
  transaction<T>(work:(tx:BrokerAccountingSqlTransaction)=>Promise<T>):Promise<T>;
}
type CursorRow={last_sequence:number|string;last_occurred_at:number|string;last_received_at:number|string};
type EventRow={payload_fingerprint:string};
type StateRow={state_json:unknown};
function canonical(value:unknown):string {
  if(value===undefined)return "null";
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
  const o=value as Record<string,unknown>;
  return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+canonical(o[k])).join(",")+"}";
}
function fingerprint(event:BrokerEvent):string {
  return createHash("sha256").update(canonical(event)).digest("hex");
}
function decodeState(value:unknown):AccountingState {
  const parsed=typeof value==="string"?JSON.parse(value):value;
  if(!parsed||typeof parsed!=="object")throw new Error("Persisted broker accounting state is corrupt; halt account");
  const s=parsed as AccountingState;
  if(typeof s.brokerId!=="string"||typeof s.accountId!=="string"||!Number.isSafeInteger(s.lastSequence)||
     !s.orders||!Array.isArray(s.fills)||!Array.isArray(s.positions)||!Array.isArray(s.cash)||
     !Array.isArray(s.fees)||!Array.isArray(s.realisedPnl)||(s.specialistSettlements!==undefined&&!Array.isArray(s.specialistSettlements))||(s.marginRequirements!==undefined&&!Array.isArray(s.marginRequirements))||(s.specialistPositions!==undefined&&!Array.isArray(s.specialistPositions))||!s.appliedEventIds||typeof s.halted!=="boolean"||
     !Array.isArray(s.haltReasons))throw new Error("Persisted broker accounting state is malformed; halt account");
  return s;
}
/**
 * Atomic PostgreSQL boundary for raw broker events, stream cursor and accounting
 * projection. The supplied driver must provide a real transaction with rollback.
 */
export class PostgresBrokerAccountingStore {
  private readonly db:BrokerAccountingSqlDatabase;
  constructor(db:BrokerAccountingSqlDatabase){this.db=db;}
  async apply(event:BrokerEvent,initialState:AccountingState,now:number,maxEventAgeMs:number):Promise<AccountingDecision>{
    return this.db.transaction(async tx=>{
      const cursorResult=await tx.query<CursorRow>(
        "SELECT last_sequence,last_occurred_at,last_received_at FROM sentinel_broker_event_cursors WHERE broker_id=$1 AND account_id=$2 FOR UPDATE",
        [event.brokerId,event.accountId]);
      if(cursorResult.rows.length!==1)throw new Error("Broker event cursor missing or duplicated; halt account");
      const cursor=cursorResult.rows[0];
      const lastSequence=Number(cursor.last_sequence),lastOccurredAt=Number(cursor.last_occurred_at),lastReceivedAt=Number(cursor.last_received_at);
      if(!Number.isSafeInteger(lastSequence)||lastSequence<0||!Number.isFinite(lastOccurredAt)||!Number.isFinite(lastReceivedAt))
        throw new Error("Broker event cursor is corrupt; halt account");
      const stateResult=await tx.query<StateRow>(
        "SELECT state_json FROM sentinel_broker_accounting_state WHERE broker_id=$1 AND account_id=$2 FOR UPDATE",
        [event.brokerId,event.accountId]);
      let state:AccountingState;
      if(stateResult.rows.length===0){
        if(lastSequence!==0||initialState.brokerId!==event.brokerId||initialState.accountId!==event.accountId||initialState.lastSequence!==0)
          throw new Error("Accounting state is missing after broker events already exist; halt account");
        state=initialState;
        await tx.query("INSERT INTO sentinel_broker_accounting_state (broker_id,account_id,last_sequence,state_json,updated_at) VALUES ($1,$2,0,$3::jsonb,now())",
          [event.brokerId,event.accountId,JSON.stringify(state)]);
      } else if(stateResult.rows.length===1) state=decodeState(stateResult.rows[0].state_json);
      else throw new Error("Broker accounting state duplicated; halt account");
      if(state.brokerId!==event.brokerId||state.accountId!==event.accountId||state.lastSequence!==lastSequence)
        throw new Error("Broker stream cursor and accounting projection disagree; halt account");
      const hash=fingerprint(event);
      const existing=await tx.query<EventRow>(
        "SELECT payload_fingerprint FROM sentinel_broker_events WHERE broker_id=$1 AND account_id=$2 AND event_id=$3",
        [event.brokerId,event.accountId,event.eventId]);
      if(existing.rows.length>0){
        if(existing.rows.length===1&&existing.rows[0].payload_fingerprint===hash&&event.sequence<=lastSequence)
          return {accepted:true,duplicate:true,state,reasons:[]};
        const halted={...state,halted:true,haltReasons:[...new Set([...state.haltReasons,"Conflicting broker event replay detected"])]};
        await tx.query("UPDATE sentinel_broker_accounting_state SET state_json=$3::jsonb,updated_at=now() WHERE broker_id=$1 AND account_id=$2",
          [event.brokerId,event.accountId,JSON.stringify(halted)]);
        return {accepted:false,duplicate:false,state:halted,reasons:["Conflicting broker event replay detected"]};
      }
      const stream=acceptBrokerEvent({
        brokerId:event.brokerId,accountId:event.accountId,lastSequence,lastOccurredAt,lastReceivedAt,processed:{}
      },event,now,maxEventAgeMs);
      if(!stream.accepted){
        const halted={...state,halted:true,haltReasons:[...new Set([...state.haltReasons,...stream.reasons])]};
        await tx.query("UPDATE sentinel_broker_accounting_state SET state_json=$3::jsonb,updated_at=now() WHERE broker_id=$1 AND account_id=$2",
          [event.brokerId,event.accountId,JSON.stringify(halted)]);
        return {accepted:false,duplicate:false,state:halted,reasons:stream.reasons};
      }
      const decision=applyAcceptedBrokerEvent(state,event);
      if(!decision.accepted){
        await tx.query("UPDATE sentinel_broker_accounting_state SET state_json=$3::jsonb,updated_at=now() WHERE broker_id=$1 AND account_id=$2",
          [event.brokerId,event.accountId,JSON.stringify(decision.state)]);
        return decision;
      }
      await tx.query(
        "INSERT INTO sentinel_broker_events (broker_id,account_id,event_id,sequence,event_type,occurred_at,received_at,provenance_id,payload,payload_fingerprint) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)",
        [event.brokerId,event.accountId,event.eventId,event.sequence,event.type,event.occurredAt,event.receivedAt,event.provenanceId,JSON.stringify(event),hash]);
      const cursorUpdate=await tx.query(
        "UPDATE sentinel_broker_event_cursors SET last_sequence=$3,last_occurred_at=$4,last_received_at=$5,updated_at=now() WHERE broker_id=$1 AND account_id=$2 AND last_sequence=$6",
        [event.brokerId,event.accountId,event.sequence,event.occurredAt,event.receivedAt,lastSequence]);
      if(cursorUpdate.rowCount!==1)throw new Error("Broker event cursor compare-and-swap failed; transaction must roll back");
      const updated=await tx.query(
        "UPDATE sentinel_broker_accounting_state SET last_sequence=$3,state_json=$4::jsonb,updated_at=now() WHERE broker_id=$1 AND account_id=$2",
        [event.brokerId,event.accountId,decision.state.lastSequence,JSON.stringify(decision.state)]);
      if(updated.rowCount!==1)throw new Error("Broker accounting projection update failed; transaction must roll back");
      return decision;
    });
  }
}
