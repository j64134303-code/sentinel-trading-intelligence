export interface EventReactionSample {
 eventId:string;
 category:string;
 importance:string;
 symbol:string;
 assetClass:string;
 horizonSeconds:number;
 reactionWindowSeconds:number;
 releaseAt:number;
 availableAt:number;
 windowEndAt:number;
 surpriseZScore:number;
 forwardReturnBps:number;
 roundTripCostBps:number;
 sourceGroups:readonly string[];
 vintageId:string;
}
export interface EventReactionEvidence {
 symbol:string;
 assetClass:string;
 category:string;
 horizonSeconds:number;
 reactionWindowSeconds:number;
 modelVersion:string;
 now:number;
 observedAt:number;
 maxAgeMs:number;
 samples:readonly EventReactionSample[];
}
export interface EventReactionPolicy {
 maxAgeMs:number;
 maxSamples:number;
 minimumTrainingSamples:number;
 minimumValidationSamples:number;
 validationFraction:number;
 minimumDirectionalAccuracy:number;
 maximumOosMaeToBaselineRatio:number;
 maximumAbsoluteSurpriseZScore:number;
 minimumIndependentSourceGroups:number;
}
export interface EventReactionResult {
 status:"VALIDATED"|"INCONCLUSIVE"|"REJECTED";
 identity:{symbol:string;assetClass:string;category:string;horizonSeconds:number;reactionWindowSeconds:number;modelVersion:string};
 sampleCounts:{total:number;training:number;outOfSample:number};
 fittedModel:{interceptBps:number;slopeBpsPerSurpriseSigma:number}|null;
 outOfSample:{directionalAccuracyPct:number;directionalAccuracyWilson95Pct:{lower:number;upper:number};meanAbsoluteErrorBps:number;zeroBaselineMaeBps:number;maeToBaselineRatio:number;meanNetReactionBps:number;medianNetReactionBps:number}|null;
 findings:string[];
 limitations:string[];
 learnedReactionIsTradeSignal:false;
 orderAuthorised:false;
}
const finite=(n:number)=>Number.isFinite(n);
const median=(values:number[]):number=>{const a=[...values].sort((x,y)=>x-y);const m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2;};
function wilson(wins:number,n:number):{lower:number;upper:number}{
 const z=1.959963984540054,p=wins/n,d=1+z*z/n,center=(p+z*z/(2*n))/d,half=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;
 return {lower:Math.max(0,(center-half)*100),upper:Math.min(100,(center+half)*100)};
}
function reject(identity:EventReactionResult["identity"],counts:EventReactionResult["sampleCounts"],reason:string):EventReactionResult{
 return {status:"REJECTED",identity,sampleCounts:counts,fittedModel:null,outOfSample:null,findings:[reason],limitations:["A rejected assessment is not evidence that the event has no market impact."],learnedReactionIsTradeSignal:false,orderAuthorised:false};
}
function fit(samples:readonly EventReactionSample[]):{intercept:number;slope:number}|null{
 const n=samples.length,mx=samples.reduce((s,x)=>s+x.surpriseZScore,0)/n,my=samples.reduce((s,x)=>s+x.forwardReturnBps,0)/n;
 let xx=0,xy=0;
 for(const x of samples){xx+=(x.surpriseZScore-mx)**2;xy+=(x.surpriseZScore-mx)*(x.forwardReturnBps-my);}
 if(!finite(xx)||!finite(xy)||xx<=1e-12)return null;
 const slope=xy/xx,intercept=my-slope*mx;
 return finite(slope)&&finite(intercept)?{intercept,slope}:null;
}
/**
 * Learns a simple, auditable event-surprise response relationship for one exact
 * instrument/category/holding horizon. The latest chronological block is never
 * used to fit the model and is evaluated only out of sample.
 */
export function assessEventReaction(e:EventReactionEvidence,p:EventReactionPolicy):EventReactionResult{
 const identity={symbol:e?.symbol??"",assetClass:e?.assetClass??"",category:e?.category??"",horizonSeconds:e?.horizonSeconds??0,reactionWindowSeconds:e?.reactionWindowSeconds??0,modelVersion:e?.modelVersion??""};
 const emptyCounts={total:Array.isArray(e?.samples)?e.samples.length:0,training:0,outOfSample:0};
 if(!e||!p||typeof identity.symbol!=="string"||!identity.symbol.trim()||typeof identity.assetClass!=="string"||!identity.assetClass.trim()||typeof identity.category!=="string"||!identity.category.trim()||typeof identity.modelVersion!=="string"||!identity.modelVersion.trim()||!Number.isInteger(e.horizonSeconds)||e.horizonSeconds<=0||!Number.isInteger(e.reactionWindowSeconds)||e.reactionWindowSeconds<=0||!finite(e.now)||!finite(e.observedAt)||!finite(e.maxAgeMs)||e.maxAgeMs<=0||!finite(p.maxAgeMs)||p.maxAgeMs<=0||e.observedAt>e.now||e.now-e.observedAt>Math.min(e.maxAgeMs,p.maxAgeMs)||!Number.isInteger(p.maxSamples)||p.maxSamples<10||p.maxSamples>100_000||!Number.isInteger(p.minimumTrainingSamples)||p.minimumTrainingSamples<5||!Number.isInteger(p.minimumValidationSamples)||p.minimumValidationSamples<5||p.minimumTrainingSamples+p.minimumValidationSamples>p.maxSamples||!finite(p.validationFraction)||p.validationFraction<0.1||p.validationFraction>0.5||!finite(p.minimumDirectionalAccuracy)||p.minimumDirectionalAccuracy<0.5||p.minimumDirectionalAccuracy>1||!finite(p.maximumOosMaeToBaselineRatio)||p.maximumOosMaeToBaselineRatio<=0||p.maximumOosMaeToBaselineRatio>1||!finite(p.maximumAbsoluteSurpriseZScore)||p.maximumAbsoluteSurpriseZScore<=0||!Number.isInteger(p.minimumIndependentSourceGroups)||p.minimumIndependentSourceGroups<2||!Array.isArray(e.samples)||e.samples.length>p.maxSamples)return reject(identity,emptyCounts,"Evidence identity, freshness, sample bounds or policy is invalid");
 const samples=[...e.samples].sort((a,b)=>a.releaseAt-b.releaseAt);
 const ids=new Set<string>();let priorEnd=-Infinity;
 for(const s of samples){
  if(!s||typeof s.eventId!=="string"||!s.eventId.trim()||ids.has(s.eventId)||s.symbol?.toUpperCase()!==identity.symbol.toUpperCase()||s.assetClass!==identity.assetClass||s.category!==identity.category||s.horizonSeconds!==identity.horizonSeconds||s.reactionWindowSeconds!==identity.reactionWindowSeconds||typeof s.symbol!=="string"||!finite(s.releaseAt)||!finite(s.availableAt)||!finite(s.windowEndAt)||s.availableAt<s.windowEndAt||s.windowEndAt<s.releaseAt||s.windowEndAt-s.releaseAt!==identity.reactionWindowSeconds*1000||s.windowEndAt>e.now||s.availableAt>e.now||s.releaseAt<=priorEnd||!finite(s.surpriseZScore)||Math.abs(s.surpriseZScore)>p.maximumAbsoluteSurpriseZScore||!finite(s.forwardReturnBps)||!finite(s.roundTripCostBps)||s.roundTripCostBps<0||!Array.isArray(s.sourceGroups)||s.sourceGroups.some((x:unknown)=>typeof x!=="string"||!x.trim())||new Set(s.sourceGroups).size!==s.sourceGroups.length||s.sourceGroups.length<p.minimumIndependentSourceGroups||typeof s.vintageId!=="string"||!s.vintageId.trim())return reject(identity,emptyCounts,"Samples contain mismatched identity, invalid chronology, overlapping reaction windows, lookahead, malformed values or weak provenance");
  ids.add(s.eventId);priorEnd=s.windowEndAt;
 }
 const n=samples.length,validationCount=Math.max(p.minimumValidationSamples,Math.ceil(n*p.validationFraction)),trainingCount=n-validationCount,counts={total:n,training:trainingCount,outOfSample:validationCount};
 if(trainingCount<p.minimumTrainingSamples||validationCount<p.minimumValidationSamples)return {status:"INCONCLUSIVE",identity,sampleCounts:counts,fittedModel:null,outOfSample:null,findings:["Insufficient chronological training and untouched out-of-sample event samples"],limitations:["No reaction relationship is inferred from an undersized sample."],learnedReactionIsTradeSignal:false,orderAuthorised:false};
 const training=samples.slice(0,trainingCount),validation=samples.slice(trainingCount),model=fit(training);
 if(!model)return reject(identity,counts,"Training surprise values have no usable variance; a response slope cannot be estimated");
 let absoluteError=0,baselineError=0,wins=0,netTotal=0;const netValues:number[]=[];
 for(const s of validation){
  const prediction=model.intercept+model.slope*s.surpriseZScore;
  const actual=s.forwardReturnBps;
  absoluteError+=Math.abs(actual-prediction);baselineError+=Math.abs(actual);
  if(prediction!==0&&Math.sign(prediction)===Math.sign(actual))wins++;
  const net=actual-s.roundTripCostBps;netTotal+=net;netValues.push(net);
 }
 const mae=absoluteError/validationCount,baseline=baselineError/validationCount,ratio=baseline>0?mae/baseline:mae===0?0:Infinity,accuracy=wins/validationCount,interval=wilson(wins,validationCount),meanNet=netTotal/validationCount;
 const findings:string[]=[];
 if(ratio>p.maximumOosMaeToBaselineRatio)findings.push("Out-of-sample predictions do not improve sufficiently over the zero-reaction baseline");
 if(accuracy<p.minimumDirectionalAccuracy)findings.push("Out-of-sample directional agreement is below the configured threshold");
 const status=findings.length?"REJECTED":"VALIDATED";
 return {status,identity,sampleCounts:counts,fittedModel:{interceptBps:model.intercept,slopeBpsPerSurpriseSigma:model.slope},outOfSample:{directionalAccuracyPct:accuracy*100,directionalAccuracyWilson95Pct:interval,meanAbsoluteErrorBps:mae,zeroBaselineMaeBps:baseline,maeToBaselineRatio:ratio,meanNetReactionBps:meanNet,medianNetReactionBps:median(netValues)},findings,limitations:["A chronological holdout is not a substitute for repeated nested walk-forward validation across multiple regimes.","The linear surprise-response model is descriptive and may miss nonlinear, asymmetric, clustered or regime-dependent reactions.","Event samples may be confounded by simultaneous releases, policy communication, liquidity changes and unrelated news.","A statistically validated reaction relationship is not a profitable strategy, causal proof, probability of profit or trade instruction.","Costs must include realistic spread, slippage, commissions, funding, borrow and venue-specific execution effects."],learnedReactionIsTradeSignal:false,orderAuthorised:false};
}
