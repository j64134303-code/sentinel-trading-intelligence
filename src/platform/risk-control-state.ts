import type { TradingSystem } from "../risk/system-risk.ts";
export interface RiskControlState {
 version:number;
 globalHalt:boolean;
 pausedSystems:TradingSystem[];
 quarantinedStrategies:string[];
 updatedAt:number;
}
export type RiskControlEvent =
 | {type:"GLOBAL_HALT";reason:string;at:number;actor:string}
 | {type:"PAUSE_SYSTEM";system:TradingSystem;reason:string;at:number;actor:string}
 | {type:"QUARANTINE_STRATEGY";strategyId:string;reason:string;at:number;actor:string}
 | {type:"RESUME_SYSTEM";system:TradingSystem;at:number;actor:string;approvalId:string}
 | {type:"CLEAR_GLOBAL_HALT";at:number;actor:string;approvalId:string};
export interface RiskControlStore {
 /** Must atomically compare expectedVersion, append event and update state across all workers. */
 appendIfVersion(expectedVersion:number,event:RiskControlEvent):Promise<{ok:boolean;state:RiskControlState}>;
 load():Promise<RiskControlState>;
}
export function emptyRiskControlState():RiskControlState{return {version:0,globalHalt:false,pausedSystems:[],quarantinedStrategies:[],updatedAt:0};}
export function reduceRiskControl(state:RiskControlState,event:RiskControlEvent):RiskControlState{
 const next={...state,pausedSystems:[...state.pausedSystems],quarantinedStrategies:[...state.quarantinedStrategies],version:state.version+1,updatedAt:event.at};
 const eventReason=(event as {reason?:unknown}).reason;
 if(typeof event.actor!=="string"||!event.actor.trim()||(eventReason!==undefined&&(typeof eventReason!=="string"||!eventReason.trim()))||!Number.isFinite(event.at)||event.at<state.updatedAt)throw new Error("Invalid risk-control event");
 switch(event.type){
  case "GLOBAL_HALT":next.globalHalt=true;break;
  case "PAUSE_SYSTEM":if(!next.pausedSystems.includes(event.system))next.pausedSystems.push(event.system);break;
  case "QUARANTINE_STRATEGY":if(!event.strategyId.trim())throw new Error("Strategy ID required");if(!next.quarantinedStrategies.includes(event.strategyId))next.quarantinedStrategies.push(event.strategyId);break;
  case "RESUME_SYSTEM":if(!event.approvalId.trim())throw new Error("Independent approval required to resume a system");next.pausedSystems=next.pausedSystems.filter(x=>x!==event.system);break;
  case "CLEAR_GLOBAL_HALT":if(!event.approvalId.trim())throw new Error("Independent approval required to clear global halt");next.globalHalt=false;break;
 }
 return next;
}
export async function recordRiskControl(store:RiskControlStore,event:RiskControlEvent,maxConflicts=3):Promise<RiskControlState>{
 if(!Number.isInteger(maxConflicts)||maxConflicts<1)throw new Error("Invalid conflict retry policy");
 for(let attempt=0;attempt<maxConflicts;attempt++){
  const current=await store.load();
  const next=reduceRiskControl(current,event);
  const result=await store.appendIfVersion(current.version,event);
  if(result.ok){if(result.state.version!==next.version)throw new Error("Risk-control store returned an inconsistent version");return result.state;}
 }
 throw new Error("Risk-control state changed concurrently; fail closed and retry through operator workflow");
}
export function mayOpenNewExposure(state:RiskControlState,system:TradingSystem,strategyId:string):boolean{
 return Boolean(state)&&state.globalHalt===false&&!state.pausedSystems.includes(system)&&!state.quarantinedStrategies.includes(strategyId);
}
/** Test-only reference adapter. Production must replace this with durable transactional storage. */
export class InMemoryRiskControlStore implements RiskControlStore{
 private state=emptyRiskControlState();
 async load(){return {...this.state,pausedSystems:[...this.state.pausedSystems],quarantinedStrategies:[...this.state.quarantinedStrategies]};}
 async appendIfVersion(expectedVersion:number,event:RiskControlEvent){
  if(this.state.version!==expectedVersion)return {ok:false,state:await this.load()};
  this.state=reduceRiskControl(this.state,event);
  return {ok:true,state:await this.load()};
 }
}
