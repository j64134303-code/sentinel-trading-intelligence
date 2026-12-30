export const TRADING_SYSTEMS = [
 "FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX",
 "PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"
] as const;
export type TradingSystem = typeof TRADING_SYSTEMS[number];

export interface UniversalEventSample {
 eventId:string; clusterId:string; system:TradingSystem; symbol:string; assetClass:string;
 category:string; horizonSeconds:number; reactionWindowSeconds:number; regimeId:string;
 releaseAt:number; availableAt:number; windowEndAt:number; surpriseZScore:number;
 forwardReturnBps:number; roundTripCostBps:number; matchedNonEventReturnBps:number;
 sourceGroups:readonly string[]; vintageId:string;
}
export interface UniversalEventEvidence {
 system:TradingSystem; symbol:string; assetClass:string; category:string;
 horizonSeconds:number; reactionWindowSeconds:number; modelVersion:string;
 now:number; observedAt:number; samples:readonly UniversalEventSample[];
}
export interface UniversalEventPolicy {
 maxAgeMs:number; maxSamples:number; minimumTrainingSamples:number;
 minimumValidationSamples:number; minimumWalkForwardFolds:number;
 trainingWindowSamples:number; validationWindowSamples:number;
 minimumDirectionalAccuracy:number; maximumMaeToZeroBaseline:number;
 maximumMaeToMatchedControl:number; maximumClusterShare:number;
 minimumRegimes:number; minimumRegimeDirectionalAccuracy:number;
 maximumAbsoluteSurpriseZScore:number; minimumIndependentSourceGroups:number;
 maximumHypotheses:number;
}
export interface UniversalEventResult {
 status:"VALIDATED"|"INCONCLUSIVE"|"REJECTED";
 identity:{system:TradingSystem;symbol:string;assetClass:string;category:string;horizonSeconds:number;reactionWindowSeconds:number;modelVersion:string};
 sampleCounts:{total:number;training:number;validated:number;folds:number;regimes:number;clusters:number};
 walkForward:{folds:number;directionalAccuracyPct:number;meanAbsoluteErrorBps:number;zeroBaselineMaeBps:number;matchedControlMaeBps:number;maeToZeroBaselineRatio:number;maeToMatchedControlRatio:number;meanNetReactionBps:number;stableRegimes:number;regimeResults:{regimeId:string;samples:number;directionalAccuracyPct:number;meanNetReactionBps:number}[];adjustedConfidenceLevelPct:number}|null;
 findings:string[];limitations:string[];learnedReactionIsTradeSignal:false;orderAuthorised:false;
}
const finite=(n:number)=>Number.isFinite(n);
const median=(a:number[])=>{const s=[...a].sort((x,y)=>x-y),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;};
function fit(rows:readonly UniversalEventSample[]):{a:number;b:number}|null{
 const n=rows.length,mx=rows.reduce((v,x)=>v+x.surpriseZScore,0)/n,my=rows.reduce((v,x)=>v+x.forwardReturnBps,0)/n;
 let xx=0,xy=0;for(const x of rows){xx+=(x.surpriseZScore-mx)**2;xy+=(x.surpriseZScore-mx)*(x.forwardReturnBps-my);}
 if(!finite(xx)||xx<=1e-12)return null;const b=xy/xx,a=my-b*mx;return finite(a)&&finite(b)?{a,b}:null;
}
const limitations=[
 "Validation is conditional on the supplied point-in-time samples and does not establish causality or future profitability.",
 "Walk-forward folds are chronological but do not remove all event confounding, publication bias, survivorship or data-provider errors.",
 "Matched non-event controls require genuinely comparable dates, regimes, liquidity, volatility and session conditions; this engine cannot prove matching quality.",
 "Regime labels and event clusters require independently governed definitions; changing them after seeing results invalidates the test.",
 "Multiple-testing adjustment is a conservative Bonferroni confidence-level adjustment, not a complete cure for research selection bias.",
 "Costs must include instrument- and venue-specific spread, slippage, fees, funding, borrow, latency, payout and settlement effects.",
 "The result never creates a directional instruction, strategy approval or authority to submit an order."
];
export function assessUniversalEventResearch(e:UniversalEventEvidence,p:UniversalEventPolicy):UniversalEventResult{
 const id={system:e?.system,symbol:e?.symbol??"",assetClass:e?.assetClass??"",category:e?.category??"",horizonSeconds:e?.horizonSeconds??0,reactionWindowSeconds:e?.reactionWindowSeconds??0,modelVersion:e?.modelVersion??""};
 const rows=Array.isArray(e?.samples)?[...e.samples]:[];
 const counts={total:rows.length,training:0,validated:0,folds:0,regimes:0,clusters:0};
 const reject=(reason:string):UniversalEventResult=>({status:"REJECTED",identity:id,sampleCounts:counts,walkForward:null,findings:[reason],limitations,learnedReactionIsTradeSignal:false,orderAuthorised:false});
 if(!e||!p||!TRADING_SYSTEMS.includes(e.system)||!id.symbol.trim()||!id.assetClass.trim()||!id.category.trim()||!id.modelVersion.trim()||!Number.isInteger(id.horizonSeconds)||id.horizonSeconds<=0||!Number.isInteger(id.reactionWindowSeconds)||id.reactionWindowSeconds<=0||!finite(e.now)||!finite(e.observedAt)||e.observedAt>e.now||e.now-e.observedAt>p.maxAgeMs||!finite(p.maxAgeMs)||p.maxAgeMs<=0||!Number.isInteger(p.maxSamples)||p.maxSamples<30||rows.length>p.maxSamples||!Number.isInteger(p.minimumTrainingSamples)||p.minimumTrainingSamples<10||!Number.isInteger(p.minimumValidationSamples)||p.minimumValidationSamples<5||!Number.isInteger(p.minimumWalkForwardFolds)||p.minimumWalkForwardFolds<2||!Number.isInteger(p.trainingWindowSamples)||p.trainingWindowSamples<p.minimumTrainingSamples||!Number.isInteger(p.validationWindowSamples)||p.validationWindowSamples<p.minimumValidationSamples||!finite(p.minimumDirectionalAccuracy)||p.minimumDirectionalAccuracy<0.5||p.minimumDirectionalAccuracy>1||!finite(p.maximumMaeToZeroBaseline)||p.maximumMaeToZeroBaseline<=0||p.maximumMaeToZeroBaseline>1||!finite(p.maximumMaeToMatchedControl)||p.maximumMaeToMatchedControl<=0||p.maximumMaeToMatchedControl>1||!finite(p.maximumClusterShare)||p.maximumClusterShare<=0||p.maximumClusterShare>1||!Number.isInteger(p.minimumRegimes)||p.minimumRegimes<1||!finite(p.minimumRegimeDirectionalAccuracy)||p.minimumRegimeDirectionalAccuracy<0.5||p.minimumRegimeDirectionalAccuracy>1||!finite(p.maximumAbsoluteSurpriseZScore)||p.maximumAbsoluteSurpriseZScore<=0||!Number.isInteger(p.minimumIndependentSourceGroups)||p.minimumIndependentSourceGroups<2||!Number.isInteger(p.maximumHypotheses)||p.maximumHypotheses<1)return reject("Evidence identity, freshness or universal validation policy is invalid");
 const sorted=rows.sort((a,b)=>a.releaseAt-b.releaseAt),ids=new Set<string>(),clusterCounts=new Map<string,number>();let priorEnd=-Infinity;
 for(const s of sorted){
  if(!s||!s.eventId?.trim()||ids.has(s.eventId)||!s.clusterId?.trim()||s.system!==e.system||s.symbol?.toUpperCase()!==id.symbol.toUpperCase()||s.assetClass!==id.assetClass||s.category!==id.category||s.horizonSeconds!==id.horizonSeconds||s.reactionWindowSeconds!==id.reactionWindowSeconds||!s.regimeId?.trim()||!finite(s.releaseAt)||!finite(s.availableAt)||!finite(s.windowEndAt)||s.availableAt<s.windowEndAt||s.windowEndAt-s.releaseAt!==id.reactionWindowSeconds*1000||s.windowEndAt>e.now||s.availableAt>e.now||s.releaseAt<=priorEnd||!finite(s.surpriseZScore)||Math.abs(s.surpriseZScore)>p.maximumAbsoluteSurpriseZScore||!finite(s.forwardReturnBps)||!finite(s.roundTripCostBps)||s.roundTripCostBps<0||!finite(s.matchedNonEventReturnBps)||!Array.isArray(s.sourceGroups)||s.sourceGroups.length<p.minimumIndependentSourceGroups||s.sourceGroups.some((x:unknown)=>typeof x!=="string"||!x.trim())||new Set(s.sourceGroups).size!==s.sourceGroups.length||!s.vintageId?.trim())return reject("Samples contain mixed systems/identity, invalid chronology, lookahead, overlapping windows, missing matched controls or weak provenance");
  ids.add(s.eventId);priorEnd=s.windowEndAt;clusterCounts.set(s.clusterId,(clusterCounts.get(s.clusterId)??0)+1);
 }
 const regimes=[...new Set(sorted.map(x=>x.regimeId))],clusters=[...clusterCounts.values()],largestCluster=clusters.length?Math.max(...clusters):0;
 counts.regimes=regimes.length;counts.clusters=clusters.length;
 if(sorted.length<p.minimumTrainingSamples+p.minimumValidationSamples||regimes.length<p.minimumRegimes)return {status:"INCONCLUSIVE",identity:id,sampleCounts:counts,walkForward:null,findings:["Insufficient history or regime coverage for repeated walk-forward validation"],limitations,learnedReactionIsTradeSignal:false,orderAuthorised:false};
 if(largestCluster/sorted.length>p.maximumClusterShare)return reject("A single event cluster dominates the sample; independent event evidence is insufficient");
 const folds:{pred:number;actual:number;zero:number;control:number;net:number;regime:string}[]=[];
 let trainingEnd=p.trainingWindowSamples;
 while(trainingEnd+p.validationWindowSamples<=sorted.length&&folds.length<p.minimumWalkForwardFolds+100){
  const model=fit(sorted.slice(Math.max(0,trainingEnd-p.trainingWindowSamples),trainingEnd));if(!model)return reject("A chronological training fold has no usable surprise variance");
  for(const s of sorted.slice(trainingEnd,trainingEnd+p.validationWindowSamples)){
   folds.push({pred:model.a+model.b*s.surpriseZScore,actual:s.forwardReturnBps,zero:0,control:s.matchedNonEventReturnBps,net:s.forwardReturnBps-s.roundTripCostBps,regime:s.regimeId});
  }
  trainingEnd+=p.validationWindowSamples;
 }
 const foldCount=Math.floor(folds.length/p.validationWindowSamples);counts.folds=foldCount;counts.training=p.trainingWindowSamples;counts.validated=folds.length;
 if(foldCount<p.minimumWalkForwardFolds)return {status:"INCONCLUSIVE",identity:id,sampleCounts:counts,walkForward:null,findings:["Not enough non-overlapping forward folds to meet the configured minimum"],limitations,learnedReactionIsTradeSignal:false,orderAuthorised:false};
 const mae=folds.reduce((a,x)=>a+Math.abs(x.actual-x.pred),0)/folds.length;
 const zero=folds.reduce((a,x)=>a+Math.abs(x.actual),0)/folds.length;
 const control=folds.reduce((a,x)=>a+Math.abs(x.actual-x.control),0)/folds.length;
 const wins=folds.filter(x=>x.pred!==0&&Math.sign(x.pred)===Math.sign(x.actual)).length;
 const accuracy=wins/folds.length,meanNet=folds.reduce((a,x)=>a+x.net,0)/folds.length;
 const regimeResults=regimes.map(regime=>{const a=folds.filter(x=>x.regime===regime);return {regimeId:regime,samples:a.length,directionalAccuracyPct:a.length?100*a.filter(x=>x.pred!==0&&Math.sign(x.pred)===Math.sign(x.actual)).length/a.length:0,meanNetReactionBps:a.length?a.reduce((v,x)=>v+x.net,0)/a.length:0};});
 const stable=regimeResults.filter(x=>x.samples>=p.minimumValidationSamples&&x.directionalAccuracyPct/100>=p.minimumRegimeDirectionalAccuracy).length;
 const ratioZero=zero>0?mae/zero:mae===0?0:Infinity,ratioControl=control>0?mae/control:mae===0?0:Infinity;
 const adjustedConfidence=100*(1-0.05/p.maximumHypotheses);
 const findings:string[]=[];
 if(foldCount<p.minimumWalkForwardFolds)findings.push("Insufficient walk-forward folds");
 if(ratioZero>p.maximumMaeToZeroBaseline)findings.push("Walk-forward model fails to beat the zero-reaction baseline");
 if(ratioControl>p.maximumMaeToMatchedControl)findings.push("Walk-forward model fails to beat the matched non-event control baseline");
 if(accuracy<p.minimumDirectionalAccuracy)findings.push("Aggregate forward directional accuracy is below policy");
 if(stable<Math.min(p.minimumRegimes,regimeResults.length))findings.push("Reaction performance is not stable across the required regimes");
 const status=findings.length?"REJECTED":"VALIDATED";
 return {status,identity:id,sampleCounts:counts,walkForward:{folds:foldCount,directionalAccuracyPct:accuracy*100,meanAbsoluteErrorBps:mae,zeroBaselineMaeBps:zero,matchedControlMaeBps:control,maeToZeroBaselineRatio:ratioZero,maeToMatchedControlRatio:ratioControl,meanNetReactionBps:meanNet,stableRegimes:stable,regimeResults,adjustedConfidenceLevelPct:adjustedConfidence},findings,limitations,learnedReactionIsTradeSignal:false,orderAuthorised:false};
}
