import type {AccountingState} from "./broker-accounting.ts";
import type {BrokerAccountingSqlDatabase, BrokerAccountingSqlTransaction} from "./postgres-broker-accounting-store.ts";
type Cursor={last_sequence:number|string;last_occurred_at:number|string;last_received_at:number|string};
type State={state_json:unknown};
/**
 * One-time safe bootstrap. It never resets an existing cursor or projection.
 * Run after migrations 002 and 003 and before accepting broker webhooks.
 */
export async function provisionBrokerAccountingAccount(db:BrokerAccountingSqlDatabase,initial:AccountingState):Promise<{status:"CREATED"|"ALREADY_PROVISIONED";brokerId:string;accountId:string}>{
 if(!db||!initial||!initial.brokerId?.trim()||!initial.accountId?.trim()||initial.lastSequence!==0||initial.halted||
    !initial.orders||!Array.isArray(initial.fills)||!Array.isArray(initial.positions)||!Array.isArray(initial.cash)||
    !Array.isArray(initial.fees)||!Array.isArray(initial.realisedPnl)||!initial.appliedEventIds||!Array.isArray(initial.haltReasons))
  throw new Error("Initial broker accounting state must be a valid, unhalted, zero-sequence account");
 return db.transaction(async(tx:BrokerAccountingSqlTransaction)=>{
  await tx.query("INSERT INTO sentinel_broker_event_cursors (broker_id,account_id,last_sequence,last_occurred_at,last_received_at) VALUES ($1,$2,0,0,0) ON CONFLICT (broker_id,account_id) DO NOTHING",[initial.brokerId,initial.accountId]);
  const cursor=await tx.query<Cursor>("SELECT last_sequence,last_occurred_at,last_received_at FROM sentinel_broker_event_cursors WHERE broker_id=$1 AND account_id=$2 FOR UPDATE",[initial.brokerId,initial.accountId]);
  if(cursor.rows.length!==1||Number(cursor.rows[0].last_sequence)!==0||Number(cursor.rows[0].last_occurred_at)!==0||Number(cursor.rows[0].last_received_at)!==0)
   throw new Error("Existing broker cursor is not pristine; refuse to reset or reconstruct account");
  const existing=await tx.query<State>("SELECT state_json FROM sentinel_broker_accounting_state WHERE broker_id=$1 AND account_id=$2 FOR UPDATE",[initial.brokerId,initial.accountId]);
  if(existing.rows.length>1)throw new Error("Duplicate broker accounting projections detected");
  if(existing.rows.length===1){
   const raw=typeof existing.rows[0].state_json==="string"?JSON.parse(existing.rows[0].state_json):existing.rows[0].state_json;
   const s=raw as AccountingState;
   if(!s||s.brokerId!==initial.brokerId||s.accountId!==initial.accountId||s.lastSequence!==0||s.halted!==false)
    throw new Error("Existing broker projection is inconsistent; halt and reconcile manually");
   return {status:"ALREADY_PROVISIONED",brokerId:initial.brokerId,accountId:initial.accountId};
  }
  await tx.query("INSERT INTO sentinel_broker_accounting_state (broker_id,account_id,last_sequence,state_json,updated_at) VALUES ($1,$2,0,$3::jsonb,now())",[initial.brokerId,initial.accountId,JSON.stringify(initial)]);
  return {status:"CREATED",brokerId:initial.brokerId,accountId:initial.accountId};
 });
}
