import type { AssetClass } from "./instruments.ts";

export type ReconstructionPhase = "PRE_EVENT" | "RELEASE" | "POST_EVENT";
export interface ReconstructionObservation {
  id: string; symbol: string; assetClass: AssetClass; phase: ReconstructionPhase;
  observedAt: number; availableAt: number; bid: number; ask: number;
  sourceGroups: readonly string[]; vintageId: string;
}
export interface HistoricalEventReplay {
  eventId: string; category: string; importance: "LOW"|"MEDIUM"|"HIGH"|"CRITICAL";
  symbol: string; assetClass: AssetClass; releaseAt: number; eventAvailableAt: number;
  asOf: number; observations: readonly ReconstructionObservation[];
}
export interface HistoricalEventReplayPolicy {
  maximumAgeMs: number; maximumObservations: number; minimumObservationsPerPhase: number;
  minimumIndependentSourceGroups: number; maximumSpreadBps: number;
}
export interface PhaseSummary {
  phase: ReconstructionPhase; observations: number; medianMid: number;
  medianSpreadBps: number; firstObservedAt: number; lastObservedAt: number;
}
export interface HistoricalEventReplayResult {
  status: "RECONSTRUCTED"|"INCONCLUSIVE"|"REJECTED";
  identity: {eventId:string;category:string;symbol:string;assetClass:AssetClass;releaseAt:number;asOf:number};
  phases: PhaseSummary[];
  priceChangeBps: {preToRelease:number|null;preToPost:number|null;releaseToPost:number|null};
  spreadChangeBps: {releaseVsPre:number|null;postVsPre:number|null};
  findings: string[];
  limitations: string[];
  isCausalProof: false; isTradeSignal: false; orderAuthorised: false;
}
const finite=(x:number)=>Number.isFinite(x);
const median=(values:number[])=>{const a=[...values].sort((x,y)=>x-y);const m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2;};
const empty=(e:HistoricalEventReplay, status:HistoricalEventReplayResult["status"], finding:string):HistoricalEventReplayResult=>({
 status,identity:{eventId:e?.eventId??"",category:e?.category??"",symbol:e?.symbol??"",assetClass:e?.assetClass??"FOREX",releaseAt:e?.releaseAt??0,asOf:e?.asOf??0},
 phases:[],priceChangeBps:{preToRelease:null,preToPost:null,releaseToPost:null},
 spreadChangeBps:{releaseVsPre:null,postVsPre:null},findings:[finding],
 limitations:["A replay describes observed price and spread changes; it cannot establish that the event caused them."],
 isCausalProof:false,isTradeSignal:false,orderAuthorised:false
});
/** Reconstructs what was observable before, during and after one historical event. */
export function reconstructHistoricalEvent(e:HistoricalEventReplay,p:HistoricalEventReplayPolicy):HistoricalEventReplayResult {
 if(!e||!p||typeof e.eventId!=="string"||!e.eventId.trim()||typeof e.category!=="string"||!e.category.trim()||
  typeof e.symbol!=="string"||!e.symbol.trim()||!finite(e.releaseAt)||!finite(e.eventAvailableAt)||!finite(e.asOf)||
  e.eventAvailableAt<e.releaseAt||e.eventAvailableAt>e.asOf||e.releaseAt>e.asOf||
  !Number.isInteger(p.maximumObservations)||p.maximumObservations<3||p.maximumObservations>100_000||
  !Number.isInteger(p.minimumObservationsPerPhase)||p.minimumObservationsPerPhase<1||
  !Number.isInteger(p.minimumIndependentSourceGroups)||p.minimumIndependentSourceGroups<2||
  !finite(p.maximumAgeMs)||p.maximumAgeMs<=0||!finite(p.maximumSpreadBps)||p.maximumSpreadBps<=0||
  !Array.isArray(e.observations)||e.observations.length>p.maximumObservations)
  return empty(e,"REJECTED","Event identity, point-in-time availability, policy or observation bounds are invalid");
 const ids=new Set<string>(),groups=new Set<string>(),byPhase:Record<ReconstructionPhase,ReconstructionObservation[]>={PRE_EVENT:[],RELEASE:[],POST_EVENT:[]};
 for(const x of e.observations){
  if(!x||typeof x.id!=="string"||!x.id.trim()||ids.has(x.id)||x.symbol?.toUpperCase()!==e.symbol.toUpperCase()||
   x.assetClass!==e.assetClass||!["PRE_EVENT","RELEASE","POST_EVENT"].includes(x.phase)||
   !finite(x.observedAt)||!finite(x.availableAt)||x.observedAt>x.availableAt||x.availableAt>e.asOf||
   x.observedAt>e.asOf||e.asOf-x.observedAt>p.maximumAgeMs||!finite(x.bid)||!finite(x.ask)||x.bid<=0||x.ask<x.bid||
   !Array.isArray(x.sourceGroups)||x.sourceGroups.some((g:string)=>typeof g!=="string"||!g.trim())||
   new Set(x.sourceGroups).size!==x.sourceGroups.length||x.sourceGroups.length<p.minimumIndependentSourceGroups||
   typeof x.vintageId!=="string"||!x.vintageId.trim())
   return empty(e,"REJECTED","An observation is duplicated, stale, future/unavailable, mismatched, malformed or weakly sourced");
  if(x.phase==="PRE_EVENT"&&x.observedAt>=e.releaseAt||x.phase==="RELEASE"&&x.observedAt<e.releaseAt||x.phase==="POST_EVENT"&&x.observedAt<e.releaseAt)
   return empty(e,"REJECTED","Observation phase contradicts its timestamp relative to the event");
  const spread=(x.ask-x.bid)/((x.ask+x.bid)/2)*10_000;
  if(spread>p.maximumSpreadBps)return empty(e,"REJECTED","Spread exceeds the configured integrity ceiling");
  ids.add(x.id);x.sourceGroups.forEach((g:string)=>groups.add(g));byPhase[x.phase as ReconstructionPhase].push(x);
 }
 const phases:PhaseSummary[]=[];
 for(const phase of ["PRE_EVENT","RELEASE","POST_EVENT"] as const){
  const xs=byPhase[phase].sort((a,b)=>a.observedAt-b.observedAt);
  if(xs.length<p.minimumObservationsPerPhase)return empty(e,"INCONCLUSIVE","Insufficient observations in "+phase+"; no missing phase is assumed neutral");
  const mids=xs.map(x=>(x.bid+x.ask)/2),spreads=xs.map(x=>(x.ask-x.bid)/((x.ask+x.bid)/2)*10_000);
  phases.push({phase,observations:xs.length,medianMid:median(mids),medianSpreadBps:median(spreads),firstObservedAt:xs[0].observedAt,lastObservedAt:xs[xs.length-1].observedAt});
 }
 const pre=phases[0],release=phases[1],post=phases[2],move=(a:number,b:number)=>(b/a-1)*10_000;
 return {status:"RECONSTRUCTED",identity:{eventId:e.eventId,category:e.category,symbol:e.symbol,assetClass:e.assetClass,releaseAt:e.releaseAt,asOf:e.asOf},
  phases,priceChangeBps:{preToRelease:move(pre.medianMid,release.medianMid),preToPost:move(pre.medianMid,post.medianMid),releaseToPost:move(release.medianMid,post.medianMid)},
  spreadChangeBps:{releaseVsPre:release.medianSpreadBps-pre.medianSpreadBps,postVsPre:post.medianSpreadBps-pre.medianSpreadBps},
  findings:["All reported changes use median observed mid-prices and spreads within each phase.","Independent source-group count across the replay: "+groups.size+"."],
  limitations:["Phase windows are supplied by the caller; they must be defined before inspecting outcomes.","Concurrent releases, positioning, liquidity, market regime and unrelated news can confound attribution.","This is descriptive event reconstruction, not a causal model, forecast, strategy approval or trade signal."],
  isCausalProof:false,isTradeSignal:false,orderAuthorised:false};
}
