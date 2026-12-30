export type EventCategory =
 | "CENTRAL_BANK" | "INFLATION" | "EMPLOYMENT" | "GDP" | "PMI"
 | "INVENTORY" | "SUPPLY_SHOCK" | "GEOPOLITICAL" | "AUCTION"
 | "EARNINGS" | "TOKEN_UNLOCK" | "NETWORK_EVENT" | "REGULATORY";
export type EventImportance = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type EventPhase = "PRE_EVENT" | "RELEASE_WINDOW" | "POST_EVENT" | "SETTLED";
export interface EventImpactTarget {
 assetClasses:readonly string[];
 symbols:readonly string[];
 currencies:readonly string[];
 sectors:readonly string[];
 regions:readonly string[];
}
export interface EventObservation {
 id:string;
 category:EventCategory;
 title:string;
 importance:EventImportance;
 scheduledAt:number;
 observedAt:number;
 availableAt:number;
 target:EventImpactTarget;
 consensus:number|null;
 actual:number|null;
 previous:number|null;
 revisedPrevious:number|null;
 historicalSurpriseStdDev:number|null;
 sourceGroups:readonly string[];
 vintageId:string;
}
export interface EventIntelligenceEvidence {
 symbol:string;
 assetClass:string;
 horizonSeconds:number;
 now:number;
 feedObservedAt:number;
 feedMaxAgeMs:number;
 events:readonly EventObservation[];
}
export interface EventIntelligencePolicy {
 maxFeedAgeMs:number;
 maxEvents:number;
 minIndependentSourceGroups:number;
 preEventMsByImportance:Readonly<Record<EventImportance,number>>;
 postEventMsByImportance:Readonly<Record<EventImportance,number>>;
 maxSurpriseAbsZScore:number;
 maxRevisionAbsZScore:number;
 horizonWindowMultiplier:Readonly<Record<"VERY_SHORT"|"INTRADAY"|"SWING"|"LONG",number>>;
}
export interface EventIntelligenceResult {
 status:"READY"|"CAUTION"|"WAIT"|"BLOCK";
 phase:EventPhase;
 relevantEvents:Array<{id:string;title:string;category:EventCategory;importance:EventImportance;phase:EventPhase;surpriseZScore:number|null;revisionZScore:number|null}>;
 findings:Array<{severity:"BLOCK"|"CAUTION"|"WAIT";code:string;message:string}>;
 surpriseIsTradeSignal:false;
 orderAuthorised:false;
}
const categories:readonly EventCategory[]=["CENTRAL_BANK","INFLATION","EMPLOYMENT","GDP","PMI","INVENTORY","SUPPLY_SHOCK","GEOPOLITICAL","AUCTION","EARNINGS","TOKEN_UNLOCK","NETWORK_EVENT","REGULATORY"];
const importances:readonly EventImportance[]=["LOW","MEDIUM","HIGH","CRITICAL"];
const finite=(v:number)=>Number.isFinite(v);
function blocked(message:string,code="EVENT_EVIDENCE_INVALID"):EventIntelligenceResult {
 return {status:"BLOCK",phase:"SETTLED",relevantEvents:[],findings:[{severity:"BLOCK",code,message}],surpriseIsTradeSignal:false,orderAuthorised:false};
}
function validPolicy(p:EventIntelligencePolicy):boolean {
 return Boolean(p&&finite(p.maxFeedAgeMs)&&p.maxFeedAgeMs>0&&Number.isInteger(p.maxEvents)&&p.maxEvents>0&&p.maxEvents<=1000&&Number.isInteger(p.minIndependentSourceGroups)&&p.minIndependentSourceGroups>=2&&finite(p.maxSurpriseAbsZScore)&&p.maxSurpriseAbsZScore>0&&finite(p.maxRevisionAbsZScore)&&p.maxRevisionAbsZScore>0&&p.preEventMsByImportance&&p.postEventMsByImportance&&p.horizonWindowMultiplier&&["VERY_SHORT","INTRADAY","SWING","LONG"].every((k:"VERY_SHORT"|"INTRADAY"|"SWING"|"LONG")=>finite(p.horizonWindowMultiplier[k])&&p.horizonWindowMultiplier[k]>=0)&&importances.every((k:EventImportance)=>finite(p.preEventMsByImportance[k])&&p.preEventMsByImportance[k]>=0&&finite(p.postEventMsByImportance[k])&&p.postEventMsByImportance[k]>=0));
}
function matches(e:EventObservation,symbol:string,assetClass:string):boolean {
 const t=e.target;
 return t.symbols.some(x=>typeof x==="string"&&x.toUpperCase()===symbol.toUpperCase())||t.assetClasses.some(x=>typeof x==="string"&&x===assetClass)||t.currencies.some(x=>typeof x==="string"&&symbol.toUpperCase().includes(x.toUpperCase()));
}
function zScore(value:number|null,reference:number|null,std:number|null):number|null {
 if(value===null||reference===null||std===null)return null;
 return (value-reference)/std;
}
/**
 * Point-in-time event intelligence. Actuals/revisions are usable only after their
 * availability timestamp; event surprises are risk context, never trade signals.
 */
export function assessEventIntelligence(e:EventIntelligenceEvidence,p:EventIntelligencePolicy):EventIntelligenceResult {
 if(!e||!validPolicy(p))return blocked("A valid event feed and bounded policy are required","INPUT_OR_POLICY_INVALID");
 if(typeof e.symbol!=="string"||!e.symbol.trim()||typeof e.assetClass!=="string"||!e.assetClass.trim()||!Number.isInteger(e.horizonSeconds)||e.horizonSeconds<=0||!finite(e.now)||!finite(e.feedObservedAt)||!finite(e.feedMaxAgeMs)||e.feedMaxAgeMs<=0||e.feedObservedAt>e.now||e.now-e.feedObservedAt>Math.min(e.feedMaxAgeMs,p.maxFeedAgeMs)||!Array.isArray(e.events)||e.events.length>p.maxEvents)return blocked("Event feed identity, freshness or size is invalid");
 const horizonBand=e.horizonSeconds<=600?"VERY_SHORT":e.horizonSeconds<=86_400?"INTRADAY":e.horizonSeconds<=30*86_400?"SWING":"LONG";
 const horizonMultiplier=p.horizonWindowMultiplier[horizonBand];
 const findings:EventIntelligenceResult["findings"]=[];
 const seen=new Set<string>();
 const relevant:EventIntelligenceResult["relevantEvents"]=[];
 for(const event of e.events as readonly EventObservation[]){
  if(!event||typeof event.id!=="string"||!event.id.trim()||seen.has(event.id)||typeof event.title!=="string"||!event.title.trim()||!categories.includes(event.category)||!importances.includes(event.importance)||!finite(event.scheduledAt)||!finite(event.observedAt)||!finite(event.availableAt)||event.observedAt>e.now||event.availableAt>e.now||typeof event.vintageId!=="string"||!event.vintageId.trim()||!Array.isArray(event.sourceGroups)||event.sourceGroups.some((x:unknown)=>typeof x!=="string"||!x.trim())||new Set(event.sourceGroups).size!==event.sourceGroups.length||!event.target||!Array.isArray(event.target.symbols)||!Array.isArray(event.target.assetClasses)||!Array.isArray(event.target.currencies)||!Array.isArray(event.target.sectors)||!Array.isArray(event.target.regions))return blocked("An event is duplicated, malformed, future-dated or lacks point-in-time provenance");
  seen.add(event.id);
  if(event.consensus!==null&&!finite(event.consensus)||event.actual!==null&&!finite(event.actual)||event.previous!==null&&!finite(event.previous)||event.revisedPrevious!==null&&!finite(event.revisedPrevious)||event.historicalSurpriseStdDev!==null&&(!finite(event.historicalSurpriseStdDev)||event.historicalSurpriseStdDev<=0))return blocked("Event values and historical surprise scale must be finite and valid");
  if(event.actual!==null&&(event.scheduledAt>e.now||event.availableAt<event.scheduledAt))return blocked("An event actual cannot be used before its scheduled release and availability timestamp");
  if(event.revisedPrevious!==null&&event.availableAt<event.scheduledAt)return blocked("A revision cannot become available before the event release");
  if(!matches(event,e.symbol,e.assetClass))continue;
  if(event.sourceGroups.length<p.minIndependentSourceGroups)return blocked("Relevant event lacks independently verified source groups","EVENT_SOURCE_INDEPENDENCE");
  const delta=event.scheduledAt-e.now;
  const pre=p.preEventMsByImportance[event.importance]*horizonMultiplier;
  const post=p.postEventMsByImportance[event.importance]*horizonMultiplier;
  let phase:EventPhase=delta>pre?"SETTLED":delta>0?"PRE_EVENT":e.now<=event.scheduledAt+post?"POST_EVENT":"SETTLED";
  if(event.actual!==null&&event.scheduledAt<=e.now&&e.now<=event.scheduledAt+post)phase="POST_EVENT";
  if(delta<=pre&&delta>0)phase="PRE_EVENT";
  if(delta<=0&&e.now<=event.scheduledAt+post)phase="POST_EVENT";
  const surprise=zScore(event.actual,event.consensus,event.historicalSurpriseStdDev);
  const revision=zScore(event.revisedPrevious,event.previous,event.historicalSurpriseStdDev);
  if(surprise!==null&&Math.abs(surprise)>p.maxSurpriseAbsZScore)return blocked("Event surprise exceeds the calibrated historical range; do not extrapolate","EVENT_SURPRISE_OUT_OF_RANGE");
  if(revision!==null&&Math.abs(revision)>p.maxRevisionAbsZScore)findings.push({severity:"CAUTION",code:"MATERIAL_PRIOR_REVISION",message:event.title+" contains a material revision; historical comparisons may change"});
  if(surprise!==null&&Math.abs(surprise)>0.5)findings.push({severity:"CAUTION",code:"EVENT_SURPRISE",message:event.title+" differs materially from consensus; verify the release and instrument repricing"});
  if(phase==="PRE_EVENT"||phase==="POST_EVENT")findings.push({severity:"WAIT",code:phase==="PRE_EVENT"?"PRE_EVENT_BLACKOUT":"POST_EVENT_STABILISATION",message:event.title+" is inside its configured "+(phase==="PRE_EVENT"?"pre-release blackout":"post-release stabilisation")+" window"});
  if(phase==="PRE_EVENT"||phase==="POST_EVENT")relevant.push({id:event.id,title:event.title,category:event.category,importance:event.importance,phase,surpriseZScore:surprise,revisionZScore:revision});
  else if(surprise!==null||revision!==null)relevant.push({id:event.id,title:event.title,category:event.category,importance:event.importance,phase,surpriseZScore:surprise,revisionZScore:revision});
 }
 const status=findings.some(x=>x.severity==="BLOCK")?"BLOCK":findings.some(x=>x.severity==="WAIT")?"WAIT":findings.some(x=>x.severity==="CAUTION")?"CAUTION":"READY";
 const phase:EventPhase=findings.some(x=>x.code==="PRE_EVENT_BLACKOUT")?"PRE_EVENT":findings.some(x=>x.code==="POST_EVENT_STABILISATION")?"POST_EVENT":"SETTLED";
 return {status,phase,relevantEvents:relevant,findings,surpriseIsTradeSignal:false,orderAuthorised:false};
}
