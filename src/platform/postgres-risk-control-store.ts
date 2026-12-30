import {createHash} from "node:crypto";
import type {TradingSystem} from "../risk/system-risk.ts";
import {emptyRiskControlState,reduceRiskControl,type RiskControlEvent,type RiskControlState,type RiskControlStore} from "./risk-control-state.ts";

export interface SqlQueryResult<Row extends Record<string,unknown>=Record<string,unknown>> {rows:Row[];rowCount:number}
export interface RiskControlSqlTransaction {
 query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,params?:readonly unknown[]):Promise<SqlQueryResult<Row>>;
}
export interface RiskControlSqlDatabase {
 /** The callback must run in one real database transaction; rollback on any thrown error. */
 transaction<T>(work:(tx:RiskControlSqlTransaction)=>Promise<T>):Promise<T>;
}
type StateRow={version:number|string;global_halt:boolean;paused_systems:unknown;quarantined_strategies:unknown;updated_at:number|string};
type AuditRow={sequence:number|string;event_json:unknown;previous_hash:string;event_hash:string};

/** PostgreSQL transactional adapter. Supply a trusted driver with SERIALIZABLE/row-lock semantics. */
export class PostgresRiskControlStore implements RiskControlStore {
 private readonly db:RiskControlSqlDatabase;
 constructor(db:RiskControlSqlDatabase){this.db=db;}
 async load():Promise<RiskControlState>{
  return this.db.transaction(async tx=>{
   const result=await tx.query<StateRow>("SELECT version, global_halt, paused_systems, quarantined_strategies, updated_at FROM sentinel_risk_control_state WHERE singleton_id = 1");
   if(result.rows.length!==1)throw new Error("Risk-control state row missing or duplicated; fail closed");
   const state=decodeState(result.rows[0]);
   const auditCount=await verifyAuditChain(tx);
   if(auditCount!==state.version)throw new Error("Risk-control state/audit version mismatch; fail closed");
   return state;
  });
 }
 async appendIfVersion(expectedVersion:number,event:RiskControlEvent):Promise<{ok:boolean;state:RiskControlState}>{
  if(!Number.isSafeInteger(expectedVersion)||expectedVersion<0)throw new Error("Invalid expected risk-control version");
  return this.db.transaction(async tx=>{
   const locked=await tx.query<StateRow>("SELECT version, global_halt, paused_systems, quarantined_strategies, updated_at FROM sentinel_risk_control_state WHERE singleton_id = 1 FOR UPDATE");
   if(locked.rows.length!==1)throw new Error("Risk-control state row missing or duplicated; fail closed");
   const current=decodeState(locked.rows[0]);
   const auditCount=await verifyAuditChain(tx);
   if(auditCount!==current.version)throw new Error("Risk-control state/audit version mismatch; fail closed");
   if(current.version!==expectedVersion)return {ok:false,state:current};
   const next=reduceRiskControl(current,event);
   const last=await tx.query<{event_hash:string}>("SELECT event_hash FROM sentinel_risk_control_events ORDER BY sequence DESC LIMIT 1");
   const previousHash=last.rows[0]?.event_hash??"0".repeat(64);
   const eventJson=canonicalJson(event);
   const eventHash=createHash("sha256").update(previousHash+"\n"+eventJson).digest("hex");
   await tx.query("INSERT INTO sentinel_risk_control_events (state_version,event_json,previous_hash,event_hash,occurred_at,actor) VALUES ($1,$2::jsonb,$3,$4,$5,$6)",[next.version,eventJson,previousHash,eventHash,event.at,event.actor]);
   const updated=await tx.query("UPDATE sentinel_risk_control_state SET version=$1,global_halt=$2,paused_systems=$3::jsonb,quarantined_strategies=$4::jsonb,updated_at=$5 WHERE singleton_id=1 AND version=$6",[next.version,next.globalHalt,JSON.stringify(next.pausedSystems),JSON.stringify(next.quarantinedStrategies),next.updatedAt,current.version]);
   if(updated.rowCount!==1)throw new Error("Risk-control compare-and-swap failed inside locked transaction");
   return {ok:true,state:next};
  });
 }
}
function decodeState(row:StateRow):RiskControlState{
 const version=Number(row.version),updatedAt=Number(row.updated_at);
 const paused=decodeJsonArray(row.paused_systems),quarantined=decodeJsonArray(row.quarantined_strategies);
 const allowed:TradingSystem[]=["FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX","PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"];
 if(!Number.isSafeInteger(version)||version<0||!Number.isFinite(updatedAt)||typeof row.global_halt!=="boolean"||paused.some(x=>typeof x!=="string"||!allowed.includes(x as TradingSystem))||quarantined.some(x=>typeof x!=="string"||!x.trim())||new Set(paused).size!==paused.length||new Set(quarantined).size!==quarantined.length)throw new Error("Persisted risk-control state is corrupt; fail closed");
 return {version,globalHalt:row.global_halt,pausedSystems:paused as TradingSystem[],quarantinedStrategies:quarantined as string[],updatedAt};
}
function decodeJsonArray(value:unknown):unknown[]{const parsed=typeof value==="string"?JSON.parse(value):value;if(!Array.isArray(parsed))throw new Error("Persisted risk-control array is corrupt; fail closed");return parsed;}
function canonicalJson(value:unknown):string{
 if(value===null||typeof value!=="object")return JSON.stringify(value);
 if(Array.isArray(value))return "["+value.map(canonicalJson).join(",")+"]";
 const object=value as Record<string,unknown>;
 return "{"+Object.keys(object).sort().map(k=>JSON.stringify(k)+":"+canonicalJson(object[k])).join(",")+"}";
}
async function verifyAuditChain(tx:RiskControlSqlTransaction):Promise<number>{
 const result=await tx.query<AuditRow>("SELECT sequence,state_version,event_json,previous_hash,event_hash FROM sentinel_risk_control_events ORDER BY sequence ASC");
 let previous="0".repeat(64),expectedVersion=1;
 for(const row of result.rows){
  const sequence=Number(row.sequence),event=typeof row.event_json==="string"?JSON.parse(row.event_json):row.event_json;
  if(sequence!==expectedVersion||row.previous_hash!==previous)throw new Error("Risk-control audit chain sequence/link broken; fail closed");
  const hash=createHash("sha256").update(previous+"\n"+canonicalJson(event)).digest("hex");
  if(hash!==row.event_hash)throw new Error("Risk-control audit hash mismatch; fail closed");
  previous=hash;expectedVersion++;
 }
 return expectedVersion-1;
}
