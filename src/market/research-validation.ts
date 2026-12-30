export const VALIDATION_SYSTEMS = [
 "FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX",
 "PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"
] as const;
export type ValidationSystem = typeof VALIDATION_SYSTEMS[number];
export interface ValidationObservation {
 id:string; timestamp:number; regime:string; actualNetBps:number; predictedNetBps:number;
 eventClusterId?:string; matchedControlId?:string; kind:"EVENT"|"NON_EVENT";
}
export interface WalkForwardFold {
 id:string; trainEndAt:number; validationStartAt:number; validationEndAt:number;
 observations:readonly ValidationObservation[];
}
export interface ResearchValidationEvidence {
 system:ValidationSystem; symbol:string; horizonSeconds:number; modelVersion:string;
 now:number; observedAt:number; folds:readonly WalkForwardFold[];
}
export interface ResearchValidationPolicy {
 maxAgeMs:number; minimumFolds:number; minimumObservationsPerFold:number;
 minimumRegimeObservations:number; minimumRegimePositiveMeanBps:number;
 minimumFoldPositiveFraction:number; maximumMaeToZeroBaseline:number;
 minimumMatchedPairs:number; minimumEventLiftBps:number;
 familywiseAlpha:number; maximumCandidatesInFamily:number;
}
export interface CandidateSignificance {candidateId:string;pValue:number}
export interface ResearchValidationResult {
 status:"VALIDATED"|"INCONCLUSIVE"|"REJECTED";
 system:ValidationSystem; identity:{symbol:string;horizonSeconds:number;modelVersion:string};
 foldCount:number; observationCount:number; foldMetrics:{foldId:string;count:number;directionalAccuracyPct:number;maeBps:number;zeroBaselineMaeBps:number;meanNetBps:number}[];
 regimeMetrics:{regime:string;count:number;meanNetBps:number;positive:boolean}[];
 matchedEventControl:{pairs:number;meanEventNetBps:number;meanControlNetBps:number;liftBps:number}|null;
 multipleTesting:{candidateCount:number;adjustedPValue:number|null;familywiseAlpha:number;passed:boolean|null};
 findings:string[]; limitations:string[]; orderAuthorised:false;
}
const finite=(n:number)=>Number.isFinite(n);
const mean=(xs:number[])=>xs.reduce((a,b)=>a+b,0)/xs.length;
const knownSystem=(x:unknown):x is ValidationSystem=>typeof x==="string"&&(VALIDATION_SYSTEMS as readonly string[]).includes(x);
function empty(e:ResearchValidationEvidence|undefined,status:ResearchValidationResult["status"],reason:string):ResearchValidationResult{
 return {status,system:knownSystem(e?.system)?e.system:"FOREX",identity:{symbol:e?.symbol??"",horizonSeconds:e?.horizonSeconds??0,modelVersion:e?.modelVersion??""},foldCount:0,observationCount:0,foldMetrics:[],regimeMetrics:[],matchedEventControl:null,multipleTesting:{candidateCount:0,adjustedPValue:null,familywiseAlpha:0,passed:null},findings:[reason],limitations:["No result from this research gate authorises orders."],orderAuthorised:false};
}
/** Repeated expanding-window walk-forward evaluation. Every validation block is later than its training cutoff. */
export function assessResearchValidation(e:ResearchValidationEvidence,p:ResearchValidationPolicy,family:readonly CandidateSignificance[]=[]):ResearchValidationResult{
 if(!e||!p||!knownSystem(e.system)||typeof e.symbol!=="string"||!e.symbol.trim()||typeof e.modelVersion!=="string"||!e.modelVersion.trim()||!Number.isInteger(e.horizonSeconds)||e.horizonSeconds<=0||!finite(e.now)||!finite(e.observedAt)||!finite(p.maxAgeMs)||p.maxAgeMs<=0||e.observedAt>e.now||e.now-e.observedAt>p.maxAgeMs||!Array.isArray(e.folds)||!Number.isInteger(p.minimumFolds)||p.minimumFolds<3||!Number.isInteger(p.minimumObservationsPerFold)||p.minimumObservationsPerFold<5||!Number.isInteger(p.minimumRegimeObservations)||p.minimumRegimeObservations<5||!finite(p.minimumRegimePositiveMeanBps)||!finite(p.minimumFoldPositiveFraction)||p.minimumFoldPositiveFraction<0||p.minimumFoldPositiveFraction>1||!finite(p.maximumMaeToZeroBaseline)||p.maximumMaeToZeroBaseline<=0||p.maximumMaeToZeroBaseline>1||!Number.isInteger(p.minimumMatchedPairs)||p.minimumMatchedPairs<1||!finite(p.minimumEventLiftBps)||!finite(p.familywiseAlpha)||p.familywiseAlpha<=0||p.familywiseAlpha>=1||!Number.isInteger(p.maximumCandidatesInFamily)||p.maximumCandidatesInFamily<1||!Array.isArray(family)||family.length>p.maximumCandidatesInFamily)
  return empty(e,"REJECTED","Invalid identity, stale evidence, unsupported system or malformed validation policy");
 const folds=[...e.folds].sort((a,b)=>a.validationStartAt-b.validationStartAt);
 const foldIds=new Set<string>(),obsIds=new Set<string>(),regimes=new Map<string,number[]>(),metrics:ResearchValidationResult["foldMetrics"]=[];
 let priorValidationEnd=-Infinity,total=0;
 for(const f of folds){
  if(!f||typeof f.id!=="string"||!f.id.trim()||foldIds.has(f.id)||!finite(f.trainEndAt)||!finite(f.validationStartAt)||!finite(f.validationEndAt)||f.trainEndAt>=f.validationStartAt||f.validationStartAt>=f.validationEndAt||f.validationStartAt<priorValidationEnd||!Array.isArray(f.observations))return empty(e,"REJECTED","Walk-forward folds overlap, are unordered, or have invalid chronology");
  foldIds.add(f.id);priorValidationEnd=f.validationEndAt;
  if(f.observations.length<p.minimumObservationsPerFold)return empty(e,"INCONCLUSIVE","At least one chronological validation fold has insufficient observations");
  let abs=0,base=0,wins=0,net=0;
  for(const o of f.observations){
   if(!o||typeof o.id!=="string"||!o.id.trim()||obsIds.has(o.id)||!finite(o.timestamp)||o.timestamp<f.validationStartAt||o.timestamp>f.validationEndAt||o.timestamp<=f.trainEndAt||typeof o.regime!=="string"||!o.regime.trim()||!finite(o.actualNetBps)||!finite(o.predictedNetBps)||!["EVENT","NON_EVENT"].includes(o.kind)||(o.kind==="EVENT"&&(!o.eventClusterId||!o.eventClusterId.trim()))||(o.kind==="NON_EVENT"&&(!o.matchedControlId||!o.matchedControlId.trim())))return empty(e,"REJECTED","Observation identity, point-in-time chronology, event-cluster or numeric evidence is invalid");
   obsIds.add(o.id);total++;abs+=Math.abs(o.actualNetBps-o.predictedNetBps);base+=Math.abs(o.actualNetBps);net+=o.actualNetBps;
   if(o.predictedNetBps!==0&&Math.sign(o.predictedNetBps)===Math.sign(o.actualNetBps))wins++;
   regimes.set(o.regime,[...(regimes.get(o.regime)??[]),o.actualNetBps]);
  }
  const n=f.observations.length,mae=abs/n,baseline=base/n;
  metrics.push({foldId:f.id,count:n,directionalAccuracyPct:wins/n*100,maeBps:mae,zeroBaselineMaeBps:baseline,meanNetBps:net/n});
 }
 if(folds.length<p.minimumFolds)return empty(e,"INCONCLUSIVE","Repeated walk-forward evidence requires more chronological folds");
 const regimeMetrics=[...regimes.entries()].map(([regime,x])=>({regime,count:x.length,meanNetBps:mean(x),positive:mean(x)>0}));
 const stableRegimes=regimeMetrics.filter(x=>x.count>=p.minimumRegimeObservations);
 const foldPositive=metrics.filter(x=>x.meanNetBps>0).length/metrics.length;
 const maeRatio=metrics.reduce((s,x)=>s+x.maeBps,0)/Math.max(1,metrics.reduce((s,x)=>s+x.zeroBaselineMaeBps,0));
 const pairs=new Map<string,{event:number[];control:number[]}>();
 for(const f of folds)for(const o of f.observations){const id=o.kind==="EVENT"?o.eventClusterId!:o.matchedControlId!;const v=pairs.get(id)??{event:[],control:[]};(o.kind==="EVENT"?v.event:v.control).push(o.actualNetBps);pairs.set(id,v);}
 const complete=[...pairs.values()].filter(x=>x.event.length===1&&x.control.length===1);
 const matched=complete.length?{pairs:complete.length,meanEventNetBps:mean(complete.map(x=>x.event[0])),meanControlNetBps:mean(complete.map(x=>x.control[0])),liftBps:mean(complete.map(x=>x.event[0]-x.control[0]))}:null;
 const sorted=[...family].sort((a,b)=>a.pValue-b.pValue);
 if(sorted.some(x=>!x||typeof x.candidateId!=="string"||!x.candidateId.trim()||!finite(x.pValue)||x.pValue<0||x.pValue>1)||new Set(sorted.map(x=>x.candidateId)).size!==sorted.length)return empty(e,"REJECTED","Multiple-testing family contains invalid or duplicate candidate evidence");
 const own=sorted.find(x=>x.candidateId===e.modelVersion);
 let adjusted:number|null=null,passed:boolean|null=null;
 if(own){const rank=sorted.indexOf(own);adjusted=Math.min(1,own.pValue*(sorted.length-rank));passed=sorted.slice(0,rank+1).every((x,i)=>x.pValue<=p.familywiseAlpha/(sorted.length-i));}
 const findings:string[]=[];
 if(metrics.some(x=>x.meanNetBps<=0)||foldPositive<p.minimumFoldPositiveFraction)findings.push("Net performance is not positive and sufficiently consistent across walk-forward folds");
 if(stableRegimes.length===0||stableRegimes.some(x=>!x.positive||x.meanNetBps<p.minimumRegimePositiveMeanBps))findings.push("One or more sufficiently sampled market regimes fail the stability threshold");
 if(maeRatio>p.maximumMaeToZeroBaseline)findings.push("Walk-forward prediction error does not beat the zero-prediction baseline sufficiently");
 if(!matched||matched.pairs<p.minimumMatchedPairs)findings.push("Matched event/non-event controls are insufficient");
 else if(matched.liftBps<p.minimumEventLiftBps)findings.push("Event observations do not outperform matched non-event controls by the required net amount");
 if(!own)findings.push("Candidate is absent from the declared multiple-testing family; significance is inconclusive");
 else if(!passed)findings.push("Candidate does not pass Holm family-wise multiple-testing correction");
 const inconclusive=folds.length<p.minimumFolds||stableRegimes.length===0||!matched||matched.pairs<p.minimumMatchedPairs||!own;
 return {status:inconclusive?"INCONCLUSIVE":findings.length?"REJECTED":"VALIDATED",system:e.system,identity:{symbol:e.symbol,horizonSeconds:e.horizonSeconds,modelVersion:e.modelVersion},foldCount:folds.length,observationCount:total,foldMetrics:metrics,regimeMetrics,matchedEventControl:matched,multipleTesting:{candidateCount:sorted.length,adjustedPValue:adjusted,familywiseAlpha:p.familywiseAlpha,passed},findings,limitations:["This evaluator validates supplied evidence; it does not generate market data, train a strategy, or prove causality.","Regime labels, matched controls, event clusters and p-values require point-in-time provenance and pre-registered definitions.","Holm correction controls family-wise error for the declared family only; omitted experiments still create researcher degrees of freedom.","Overlapping event clusters must be grouped upstream; a single cluster contributes at most one matched event and one matched control here.","Passing this research gate is not evidence of future profit and never authorises live trading."],orderAuthorised:false};
}
