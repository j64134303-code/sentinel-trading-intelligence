import { createHash } from "node:crypto";
import type { PaperExecutionResult, PaperIOCOrder } from "./paper-execution.ts";
import { applyPaperExecutionToAccount, createPaperAccountState, type PaperAccountDecision, type PaperAccountPolicy, type PaperAccountState, type PaperInstrumentSpec, type PaperCashBalance } from "./paper-account-ledger.ts";
import type { PaperJournalSqlDatabase, PaperJournalSqlTransaction } from "./postgres-paper-journal.ts";
import type { PaperAccountHistoryEvent } from "./paper-account-recovery.ts";
function canonical(value:unknown):string {
 if(value===undefined)return "null";
 if(value===null||typeof value!=="object")return JSON.stringify(value);
 if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
 const o=value as Record<string,unknown>;
 return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+canonical(o[k])).join(",")+"}";
}
function hash(value:unknown):string{return createHash("sha256").update(canonical(value)).digest("hex");}
type AccountRow={account_id:string;account_sequence:number|string;account_state:PaperAccountState};
export class PostgresPaperAccountStore {
 private readonly database:PaperJournalSqlDatabase;
 constructor(database:PaperJournalSqlDatabase){ this.database=database; }
 async create(accountId:string,currency:string,openingCash:readonly PaperCashBalance[]):Promise<PaperAccountState>{
  const state=createPaperAccountState(accountId,currency,openingCash);
  await this.database.transaction(async tx=>{
   const inserted=await tx.query<{account_id:string}>(`INSERT INTO sentinel_private.paper_accounts(account_id,account_sequence,account_state,halted)
    VALUES($1,0,$2::jsonb,FALSE) ON CONFLICT(account_id) DO NOTHING RETURNING account_id`,[accountId,JSON.stringify(state)]);
   if(inserted.rowCount!==1)throw new Error("Paper account already exists; refusing to reset its balance");
  });
  return state;
 }
 async get(accountId:string):Promise<PaperAccountState>{
  return this.database.transaction(async tx=>{
   const r=await tx.query<AccountRow>("SELECT account_id,account_sequence,account_state FROM sentinel_private.paper_accounts WHERE account_id=$1",[accountId]);
   if(r.rows.length!==1)throw new Error("Paper account not found");
   const state=r.rows[0].account_state;
   if(state.accountId!==accountId||state.sequence!==Number(r.rows[0].account_sequence))throw new Error("Paper account state/sequence mismatch; fail closed");
   return state;
  });
 }
 async history(accountId:string):Promise<PaperAccountHistoryEvent[]>{
  return this.database.transaction(async tx=>{
   const r=await tx.query<Record<string,unknown>>(
    "SELECT account_id,account_sequence,order_id,result_fingerprint,state_fingerprint,order_payload,execution_result,instrument_payload,state_after FROM sentinel_private.paper_account_events WHERE account_id=$1 ORDER BY account_sequence ASC",
    [accountId]
   );
   return r.rows.map(row=>({
    account_id:String(row.account_id),
    account_sequence:Number(row.account_sequence),
    order_id:String(row.order_id),
    result_fingerprint:String(row.result_fingerprint),
    state_fingerprint:String(row.state_fingerprint),
    order_payload:row.order_payload as PaperIOCOrder,
    execution_result:row.execution_result as PaperExecutionResult,
    instrument_payload:row.instrument_payload as PaperInstrumentSpec,
    state_after:row.state_after as PaperAccountState
   }));
  });
 }
 async apply(accountId:string,order:PaperIOCOrder,result:PaperExecutionResult,instrument:PaperInstrumentSpec,policy:PaperAccountPolicy,now:number):Promise<PaperAccountDecision>{
  return this.database.transaction(async(tx:PaperJournalSqlTransaction)=>{
   const r=await tx.query<AccountRow>("SELECT account_id,account_sequence,account_state FROM sentinel_private.paper_accounts WHERE account_id=$1 FOR UPDATE",[accountId]);
   if(r.rows.length!==1)throw new Error("Paper account not found");
   const state=r.rows[0].account_state;
   if(state.accountId!==accountId||state.sequence!==Number(r.rows[0].account_sequence))throw new Error("Paper account state/sequence mismatch; fail closed");
   const decision=applyPaperExecutionToAccount(state,order,result,instrument,policy,now);
   if(decision.duplicate)return decision;
   if(!decision.accepted){
    if(decision.state.halted){
     const halted=await tx.query("UPDATE sentinel_private.paper_accounts SET account_state=$2::jsonb,halted=TRUE,updated_at=now() WHERE account_id=$1",[accountId,JSON.stringify(decision.state)]);
     if(halted.rowCount!==1)throw new Error("Paper account halt state could not be persisted; transaction rolled back");
    }
    return decision;
   }
   const fingerprint=hash({order,result,instrument});
   const stateFingerprint=hash(decision.state);
   await tx.query(`INSERT INTO sentinel_private.paper_account_events(account_id,account_sequence,order_id,result_fingerprint,state_fingerprint,order_payload,execution_result,instrument_payload,state_after)
    VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb)`,[accountId,decision.state.sequence,order.orderId,fingerprint,stateFingerprint,JSON.stringify(order),JSON.stringify(result),JSON.stringify(instrument),JSON.stringify(decision.state)]);
   const updated=await tx.query("UPDATE sentinel_private.paper_accounts SET account_sequence=$2,account_state=$3::jsonb,halted=FALSE,updated_at=now() WHERE account_id=$1 AND account_sequence=$4",
    [accountId,decision.state.sequence,JSON.stringify(decision.state),state.sequence]);
   if(updated.rowCount!==1)throw new Error("Paper account compare-and-swap failed; transaction rolled back");
   return decision;
  });
 }
}
