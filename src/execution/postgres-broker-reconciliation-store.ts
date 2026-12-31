import type {AccountingState,AccountingOrder} from "./broker-accounting.ts";
import {reconcileBrokerSnapshot,type BrokerAccountSnapshot,type ExpectedBrokerState,type ReconciliationResult,type BrokerPosition,type BrokerOrder,type BrokerSpecialistPosition} from "./broker-reconciliation.ts";
import type {BrokerAccountingSqlDatabase,BrokerAccountingSqlTransaction} from "./postgres-broker-accounting-store.ts";
type Cursor={last_sequence:number|string};
type StateRow={state_json:unknown};
export interface BrokerReconciliationMetrics {
 currency:string;
 cashMinor:number;
 equityMinor:number;
 marginUsedMinor:number;
 unknownOrderExposureMinor:number;
 asOf:number;
 maxSnapshotAgeMs:number;
 maxValuationAgeMs:number;
}
export interface DurableReconciliationResult extends ReconciliationResult {persisted:true;}
export class BrokerSnapshotReplayError extends Error {constructor(){super("Broker snapshot replay detected; reconciliation result already recorded");this.name="BrokerSnapshotReplayError";}}
function decode(value:unknown):AccountingState{
 const x=typeof value==="string"?JSON.parse(value):value;
 if(!x||typeof x!=="object")throw new Error("Persisted accounting projection is corrupt");
 const s=x as AccountingState;
 if(typeof s.brokerId!=="string"||typeof s.accountId!=="string"||!Number.isSafeInteger(s.lastSequence)||
 !s.orders||!Array.isArray(s.fills)||!Array.isArray(s.positions)||!Array.isArray(s.cash)||!Array.isArray(s.fees)||
 !Array.isArray(s.realisedPnl)||!s.appliedEventIds||typeof s.halted!=="boolean"||!Array.isArray(s.haltReasons)||
 (s.specialistPositions!==undefined&&!Array.isArray(s.specialistPositions)))throw new Error("Persisted accounting projection is malformed");
 return s;
}
function expectedFromState(state:AccountingState,metrics:BrokerReconciliationMetrics,knownSnapshotIds:readonly string[]):ExpectedBrokerState{
 if(!/^[A-Z]{3}$/.test(metrics.currency)||![metrics.cashMinor,metrics.equityMinor,metrics.marginUsedMinor,metrics.unknownOrderExposureMinor].every(Number.isSafeInteger)||
 metrics.cashMinor<0||metrics.equityMinor<0||metrics.marginUsedMinor<0||metrics.unknownOrderExposureMinor<0||
 !Number.isSafeInteger(metrics.asOf)||!Number.isSafeInteger(metrics.maxSnapshotAgeMs)||metrics.maxSnapshotAgeMs<0||!Number.isSafeInteger(metrics.maxValuationAgeMs)||metrics.maxValuationAgeMs<0)throw new Error("Invalid independent account valuation or reconciliation metrics");
 const positions:BrokerPosition[]=state.positions.map(p=>({instrument:p.instrument,quantity:p.quantity,side:p.side,averagePrice:p.averagePrice,currency:p.currency}));
 const status:Record<AccountingOrder["status"],BrokerOrder["status"]>={ACKNOWLEDGED:"OPEN",PARTIALLY_FILLED:"PARTIALLY_FILLED",FILLED:"FILLED",CANCELLED:"CANCELLED",REJECTED:"REJECTED"};
 const orders:BrokerOrder[]=Object.values(state.orders).map(o=>({clientOrderId:o.clientOrderId,brokerOrderId:o.brokerOrderId,instrument:o.instrument,status:status[o.status],requestedQuantity:o.requestedQuantity,filledQuantity:o.filledQuantity}));
 const specialistPositions:BrokerSpecialistPosition[]=(state.specialistPositions??[]).map(p=>({kind:p.kind,instrument:p.instrument,quantity:p.quantity,quoteCurrency:p.quoteCurrency,averagePrice:p.averagePrice,venue:p.venue,observedAt:p.observedAt,contract:p.contract,sourceEventId:p.sourceEventId}));
 return {brokerId:state.brokerId,accountId:state.accountId,asOf:metrics.asOf,maxAgeMs:metrics.maxSnapshotAgeMs,lastSequence:state.lastSequence,knownSnapshotIds,
  currency:metrics.currency,cashMinor:metrics.cashMinor,equityMinor:metrics.equityMinor,marginUsedMinor:metrics.marginUsedMinor,
  positions,orders,unknownOrderExposureMinor:metrics.unknownOrderExposureMinor,specialistPositions};
}
/** Locks the persisted account projection, reconciles it, records the immutable result and persists any halt atomically. */
export class PostgresBrokerReconciliationStore {
 private readonly db:BrokerAccountingSqlDatabase;
 constructor(db:BrokerAccountingSqlDatabase){this.db=db;}
 async loadExecutionReadiness(brokerId:string,accountId:string,now:number,maxReconciliationAgeMs:number):Promise<{status:"RECONCILED"|"HALT";permitsNewExposure:false;reasons:string[];checkedAt:number}>{
  if(!brokerId?.trim()||!accountId?.trim()||!Number.isSafeInteger(now)||!Number.isSafeInteger(maxReconciliationAgeMs)||maxReconciliationAgeMs<0)
   return {status:"HALT",permitsNewExposure:false,reasons:["Invalid reconciliation readiness request"],checkedAt:Number.isSafeInteger(now)?now:0};
  return this.db.transaction(async tx=>{
   const cursor=await tx.query<Cursor>("SELECT last_sequence FROM sentinel_broker_event_cursors WHERE broker_id=$1 AND account_id=$2 FOR UPDATE",[brokerId,accountId]);
   const stateRow=await tx.query<StateRow>("SELECT state_json FROM sentinel_broker_accounting_state WHERE broker_id=$1 AND account_id=$2 FOR UPDATE",[brokerId,accountId]);
   const latest=await tx.query<{status:string;checked_at:number|string;account_sequence:number|string}>("SELECT status,checked_at,account_sequence FROM sentinel_broker_reconciliation WHERE broker_id=$1 AND account_id=$2 ORDER BY checked_at DESC LIMIT 1",[brokerId,accountId]);
   const reasons:string[]=[];
   if(cursor.rows.length!==1||stateRow.rows.length!==1)reasons.push("Durable broker account state is missing or duplicated");
   let state:AccountingState|undefined;
   if(stateRow.rows.length===1){try{state=decode(stateRow.rows[0].state_json);}catch{reasons.push("Durable broker accounting projection is corrupt");}}
   if(state&&cursor.rows.length===1&&state.lastSequence!==Number(cursor.rows[0].last_sequence))reasons.push("Broker cursor and accounting projection disagree");
   if(state?.halted)reasons.push("Broker account is durably halted");
   if(latest.rows.length!==1)reasons.push("No durable broker reconciliation has been recorded");
   else{
    const checkedAt=Number(latest.rows[0].checked_at);
    if(latest.rows[0].status!=="RECONCILED")reasons.push("Latest broker reconciliation is not clear");
    if(!Number.isSafeInteger(checkedAt)||checkedAt>now||now-checkedAt>maxReconciliationAgeMs)reasons.push("Latest broker reconciliation is stale or future-dated");
    if(state&&Number(latest.rows[0].account_sequence)!==state.lastSequence)reasons.push("Broker events have advanced since the last reconciliation");
   }
   return {status:reasons.length?"HALT":"RECONCILED",permitsNewExposure:false,reasons:[...new Set(reasons)],checkedAt:now};
  });
 }
 async reconcile(snapshot:BrokerAccountSnapshot,metrics:BrokerReconciliationMetrics,now:number):Promise<DurableReconciliationResult>{
  return this.db.transaction(async(tx:BrokerAccountingSqlTransaction)=>{
   const cursor=await tx.query<Cursor>("SELECT last_sequence FROM sentinel_broker_event_cursors WHERE broker_id=$1 AND account_id=$2 FOR UPDATE",[snapshot.brokerId,snapshot.accountId]);
   if(cursor.rows.length!==1)throw new Error("Broker cursor missing or duplicated; reconciliation cannot proceed");
   const row=await tx.query<StateRow>("SELECT state_json FROM sentinel_broker_accounting_state WHERE broker_id=$1 AND account_id=$2 FOR UPDATE",[snapshot.brokerId,snapshot.accountId]);
   if(row.rows.length!==1)throw new Error("Durable broker accounting projection missing or duplicated");
   const state=decode(row.rows[0].state_json);
   if(state.brokerId!==snapshot.brokerId||state.accountId!==snapshot.accountId||state.lastSequence!==Number(cursor.rows[0].last_sequence))
    throw new Error("Broker cursor and durable accounting projection disagree");
   const existing=await tx.query<{snapshot_id:string}>("SELECT snapshot_id FROM sentinel_broker_reconciliation WHERE broker_id=$1 AND account_id=$2 AND snapshot_id=$3",[snapshot.brokerId,snapshot.accountId,snapshot.snapshotId]);
   if(existing.rows.length)throw new BrokerSnapshotReplayError();
   const expected=expectedFromState(state,metrics,[]);
   const baseResult=reconcileBrokerSnapshot(expected,snapshot,now);
   const valuationFresh=metrics.asOf<=now&&now-metrics.asOf<=metrics.maxValuationAgeMs;
   const result:ReconciliationResult=valuationFresh?baseResult:{...baseResult,status:"HALT",reasons:[...new Set([...baseResult.reasons,"Independent account valuation is stale or future-dated"])]};
   const detail={...result,permitsNewExposure:false};
   await tx.query("INSERT INTO sentinel_broker_reconciliation (broker_id,account_id,snapshot_id,snapshot_sequence,account_sequence,status,checked_at,provenance_id,result_json) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)",
    [snapshot.brokerId,snapshot.accountId,snapshot.snapshotId,snapshot.sequence,state.lastSequence,result.status,now,snapshot.provenanceId,JSON.stringify(detail)]);
   if(result.status==="HALT"){
    const halted={...state,halted:true,haltReasons:[...new Set([...state.haltReasons,...result.reasons])]};
    const updated=await tx.query("UPDATE sentinel_broker_accounting_state SET state_json=$3::jsonb,updated_at=now() WHERE broker_id=$1 AND account_id=$2 AND last_sequence=$4",
     [snapshot.brokerId,snapshot.accountId,JSON.stringify(halted),state.lastSequence]);
    if(updated.rowCount!==1)throw new Error("Could not persist reconciliation halt; transaction must roll back");
   }
   return {...result,persisted:true};
  });
 }
}
