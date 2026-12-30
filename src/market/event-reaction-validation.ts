export interface EventReactionFoldSample {
 eventId:string; clusterId:string; regimeId:string; releaseAt:number; surpriseZScore:number;
 forwardReturnBps:number; roundTripCostBps:number; matchedControlReturnBps:number; matchedControlCostBps:number;
}
export interface EventReactionWalkForwardEvidence {
 symbol:string; assetClass:string; category:string; horizonSeconds:number; reactionWindowSeconds:number;
 modelVersion:string; now:number; observedAt:number; samples:readonly EventReactionFoldSample[];
}
export interface EventReactionWalkForwardPolicy {
 minimumTrainingSamples:number; minimumValidationSamples:number; validationWindowSamples:number;
 maximumFolds:number; minimumFolds:number; minimumRegimeSamples:number;
 minimumRegimeDirectionalAccuracy:number; minimumMeanIncrementalNetBps:number;
 maximumClusterShare:number; familywiseAlpha:number; numberOfHypotheses:number;
 maximumAbsoluteSurpriseZScore:number;
}
export interface EventReactionWalkForwardResult {
 status:"ROBUST"|"INCONCLUSIVE"|"REJECTED";
 identity:{symbol:string;assetClass:string;category:string;horizonSeconds:number;reactionWindowSeconds:number;modelVersion:string};
 folds:{count:number;passed:number;failed:number};
 regimes:{id:string;samples:number;directionalAccuracyPct:number;meanIncrementalNetBps:number}[];
 clusters:{count:number;largestShare:number};
 matchedControl:{eventNetMeanBps:number;controlNetMeanBps:number;incrementalNetMeanBps:number};
 multipleTesting:{rawAlpha:number;bonferroniAlpha:number;hypotheses:number;clusterPositiveCount:number;clusterCount:number;oneSidedSignTestPValue:number;bonferroniAdjustedPValue:number;passed:boolean};
 findings:string[];
 learnedReactionIsTradeSignal:false;
 orderAuthorised:false;
}
const finite=(x:number)=>Number.isFinite(x);
const mean=(xs:number[])=>xs.reduce((a,b)=>a+b,0)/xs.length;
function signTestTail(positive:number,total:number):number{
 if(total<=0)return 1;
 let logChoose=0;for(let j=1;j<=Math.min(positive,total-positive);j++)logChoose+=Math.log(total-j+1)-Math.log(j);
 let logProbability=logChoose-total*Math.log(2),peak=logProbability,sum=1;
 for(let k=positive;k<total;k++){
  logProbability+=Math.log(total-k)-Math.log(k+1);
  if(logProbability>peak){sum=sum*Math.exp(peak-logProbability)+1;peak=logProbability;}
  else sum+=Math.exp(logProbability-peak);
 }
 return Math.min(1,Math.exp(peak)*sum);
}
function fit(xs:readonly EventReactionFoldSample[]):{a:number;b:number}|null{
 const mx=mean(xs.map(x=>x.surpriseZScore)),my=mean(xs.map(x=>x.forwardReturnBps));
 let xx=0,xy=0;for(const x of xs){xx+=(x.surpriseZScore-mx)**2;xy+=(x.surpriseZScore-mx)*(x.forwardReturnBps-my);}
 if(!finite(xx)||xx<=1e-12)return null;const b=xy/xx,a=my-b*mx;return finite(a)&&finite(b)?{a,b}:null;
}
/**
 * Expanding-window rolling-origin evaluation. A simultaneous release cluster is
 * assigned wholly to one side of a fold; it can never leak from training to test.
 * Every result is scoped to one exact market identity and horizon.
 */
export function assessEventReactionWalkForward(e:EventReactionWalkForwardEvidence,p:EventReactionWalkForwardPolicy):EventReactionWalkForwardResult{
 const identity={symbol:e?.symbol??"",assetClass:e?.assetClass??"",category:e?.category??"",horizonSeconds:e?.horizonSeconds??0,reactionWindowSeconds:e?.reactionWindowSeconds??0,modelVersion:e?.modelVersion??""};
 const findings:string[]=[];
 const result=(status:EventReactionWalkForwardResult["status"],folds:EventReactionWalkForwardResult["folds"],regimes:EventReactionWalkForwardResult["regimes"],clusters:EventReactionWalkForwardResult["clusters"],matchedControl:EventReactionWalkForwardResult["matchedControl"],multipleTesting:EventReactionWalkForwardResult["multipleTesting"]):EventReactionWalkForwardResult=>({status,identity,folds,regimes,clusters,matchedControl,multipleTesting,findings,learnedReactionIsTradeSignal:false,orderAuthorised:false});
 const zeroFolds={count:0,passed:0,failed:0},zeroClusters={count:0,largestShare:0},zeroControl={eventNetMeanBps:0,controlNetMeanBps:0,incrementalNetMeanBps:0};
 if(!e||!p||!identity.symbol.trim()||!identity.assetClass.trim()||!identity.category.trim()||!identity.modelVersion.trim()||!Number.isInteger(e.horizonSeconds)||e.horizonSeconds<=0||!Number.isInteger(e.reactionWindowSeconds)||e.reactionWindowSeconds<=0||!finite(e.now)||!finite(e.observedAt)||e.observedAt>e.now||e.now-e.observedAt>365*86_400_000||!Array.isArray(e.samples)||e.samples.length>100_000||
 !Number.isInteger(p.minimumTrainingSamples)||p.minimumTrainingSamples<10||!Number.isInteger(p.minimumValidationSamples)||p.minimumValidationSamples<5||!Number.isInteger(p.validationWindowSamples)||p.validationWindowSamples<p.minimumValidationSamples||!Number.isInteger(p.maximumFolds)||p.maximumFolds<2||p.maximumFolds>20||!Number.isInteger(p.minimumFolds)||p.minimumFolds<2||p.minimumFolds>p.maximumFolds||!Number.isInteger(p.minimumRegimeSamples)||p.minimumRegimeSamples<5||!finite(p.minimumRegimeDirectionalAccuracy)||p.minimumRegimeDirectionalAccuracy<0.5||p.minimumRegimeDirectionalAccuracy>1||!finite(p.minimumMeanIncrementalNetBps)||!finite(p.maximumClusterShare)||p.maximumClusterShare<=0||p.maximumClusterShare>1||!finite(p.familywiseAlpha)||p.familywiseAlpha<=0||p.familywiseAlpha>=0.5||!Number.isInteger(p.numberOfHypotheses)||p.numberOfHypotheses<1||!finite(p.maximumAbsoluteSurpriseZScore)||p.maximumAbsoluteSurpriseZScore<=0){
 findings.push("Evidence identity, freshness, bounds or policy is invalid");return result("REJECTED",zeroFolds,[],zeroClusters,zeroControl,{rawAlpha:0,bonferroniAlpha:0,hypotheses:0,clusterPositiveCount:0,clusterCount:0,oneSidedSignTestPValue:1,bonferroniAdjustedPValue:1,passed:false});
 }
 const xs=[...e.samples].sort((a,b)=>a.releaseAt-b.releaseAt),ids=new Set<string>(),clusterCounts=new Map<string,number>(),closedClusters=new Set<string>();let previousEnd=-Infinity,previousCluster="";
 for(const x of xs){
  if(!x||typeof x.eventId!=="string"||!x.eventId.trim()||ids.has(x.eventId)||typeof x.clusterId!=="string"||!x.clusterId.trim()||typeof x.regimeId!=="string"||!x.regimeId.trim()||!finite(x.releaseAt)||(x.releaseAt<=previousEnd&&x.clusterId!==previousCluster)||closedClusters.has(x.clusterId)&&x.clusterId!==previousCluster||!finite(x.surpriseZScore)||Math.abs(x.surpriseZScore)>p.maximumAbsoluteSurpriseZScore||!finite(x.forwardReturnBps)||!finite(x.roundTripCostBps)||x.roundTripCostBps<0||!finite(x.matchedControlReturnBps)||!finite(x.matchedControlCostBps)||x.matchedControlCostBps<0){
   findings.push("Samples contain duplicate IDs, overlapping windows, malformed values or missing cluster/regime/control matches");return result("REJECTED",zeroFolds,[],zeroClusters,zeroControl,{rawAlpha:p.familywiseAlpha,bonferroniAlpha:p.familywiseAlpha/p.numberOfHypotheses,hypotheses:p.numberOfHypotheses,clusterPositiveCount:0,clusterCount:0,oneSidedSignTestPValue:1,bonferroniAdjustedPValue:1,passed:false});
  }
  if(previousCluster&&x.clusterId!==previousCluster)closedClusters.add(previousCluster);ids.add(x.eventId);clusterCounts.set(x.clusterId,(clusterCounts.get(x.clusterId)??0)+1);previousEnd=Math.max(previousEnd,x.releaseAt+identity.reactionWindowSeconds*1000);previousCluster=x.clusterId;
 }
 if(xs.some(x=>x.releaseAt+identity.reactionWindowSeconds*1000>e.now)||xs.length===0){findings.push("A reaction window is incomplete or unavailable at assessment time");return result("REJECTED",zeroFolds,[],zeroClusters,zeroControl,{rawAlpha:p.familywiseAlpha,bonferroniAlpha:p.familywiseAlpha/p.numberOfHypotheses,hypotheses:p.numberOfHypotheses,clusterPositiveCount:0,clusterCount:0,oneSidedSignTestPValue:1,bonferroniAdjustedPValue:1,passed:false});}
 const largest=Math.max(...clusterCounts.values()),clusterShare=largest/xs.length,clusterInfo={count:clusterCounts.size,largestShare:clusterShare};
 if(clusterShare>p.maximumClusterShare){findings.push("One simultaneous-event cluster dominates the sample; independent evidence is insufficient");return result("INCONCLUSIVE",zeroFolds,[],clusterInfo,zeroControl,{rawAlpha:p.familywiseAlpha,bonferroniAlpha:p.familywiseAlpha/p.numberOfHypotheses,hypotheses:p.numberOfHypotheses,clusterPositiveCount:0,clusterCount:0,oneSidedSignTestPValue:1,bonferroniAdjustedPValue:1,passed:false});}
 const folds:{count:number;passed:number;failed:number}={count:0,passed:0,failed:0};
 const foldPredictions=new Map<string,number>();
 let start=p.minimumTrainingSamples;
 while(start+p.validationWindowSamples<=xs.length&&folds.count<p.maximumFolds){
  let boundary=start;const firstCluster=xs[boundary].clusterId;
  while(boundary>0&&xs[boundary-1].clusterId===firstCluster)boundary--;
  if(boundary<p.minimumTrainingSamples){start+=p.validationWindowSamples;continue;}
  const train=xs.slice(0,boundary),test=xs.slice(boundary,Math.min(xs.length,boundary+p.validationWindowSamples));
  if(test.length<p.minimumValidationSamples){break;}
  const testClusters=new Set(test.map(x=>x.clusterId));
  if(train.some(x=>testClusters.has(x.clusterId))){start+=p.validationWindowSamples;continue;}
  const model=fit(train);if(!model){findings.push("A rolling training window has no usable surprise variance");folds.failed++;folds.count++;start+=p.validationWindowSamples;continue;}
  const directional=test.filter(x=>{const prediction=model.a+model.b*x.surpriseZScore;foldPredictions.set(x.eventId,prediction);return prediction!==0&&Math.sign(prediction)===Math.sign(x.forwardReturnBps);}).length/test.length;
  const incremental=mean(test.map(x=>(x.forwardReturnBps-x.roundTripCostBps)-(x.matchedControlReturnBps-x.matchedControlCostBps)));
  const pass=directional>=p.minimumRegimeDirectionalAccuracy&&incremental>=p.minimumMeanIncrementalNetBps;
  folds.count++;if(pass)folds.passed++;else{folds.failed++;findings.push("A later rolling fold failed direction or matched-control net-effect thresholds");}
  start+=p.validationWindowSamples;
 }
 if(folds.count<p.minimumFolds){findings.push("Insufficient non-overlapping rolling-origin folds");return result("INCONCLUSIVE",folds,[],clusterInfo,zeroControl,{rawAlpha:p.familywiseAlpha,bonferroniAlpha:p.familywiseAlpha/p.numberOfHypotheses,hypotheses:p.numberOfHypotheses,clusterPositiveCount:0,clusterCount:0,oneSidedSignTestPValue:1,bonferroniAdjustedPValue:1,passed:false});}
 const regimeMap=new Map<string,EventReactionFoldSample[]>();for(const x of xs){if(!foldPredictions.has(x.eventId))continue;const a=regimeMap.get(x.regimeId)??[];a.push(x);regimeMap.set(x.regimeId,a);}
 const regimes:EventReactionWalkForwardResult["regimes"]=[];
 for(const [id,group] of regimeMap){
  const directional=group.filter(x=>{const prediction=foldPredictions.get(x.eventId)??0;return prediction!==0&&Math.sign(prediction)===Math.sign(x.forwardReturnBps);}).length/group.length;
  const incremental=mean(group.map(x=>(x.forwardReturnBps-x.roundTripCostBps)-(x.matchedControlReturnBps-x.matchedControlCostBps)));
  regimes.push({id,samples:group.length,directionalAccuracyPct:directional*100,meanIncrementalNetBps:incremental});
  if(group.length<p.minimumRegimeSamples){findings.push("Regime "+id+" has too few observations for a stability conclusion");}
  else if(directional<p.minimumRegimeDirectionalAccuracy||incremental<p.minimumMeanIncrementalNetBps)findings.push("Regime "+id+" fails direction or matched-control net-effect stability");
 }
 const eventNet=mean(xs.map(x=>x.forwardReturnBps-x.roundTripCostBps)),controlNet=mean(xs.map(x=>x.matchedControlReturnBps-x.matchedControlCostBps)),incremental=eventNet-controlNet;
 const matched={eventNetMeanBps:eventNet,controlNetMeanBps:controlNet,incrementalNetMeanBps:incremental};
 const clusterEffects=[...clusterCounts.keys()].map(id=>{const group=xs.filter(x=>x.clusterId===id);return mean(group.map(x=>(x.forwardReturnBps-x.roundTripCostBps)-(x.matchedControlReturnBps-x.matchedControlCostBps)));});
 const clusterPositiveCount=clusterEffects.filter(x=>x>0).length,clusterCount=clusterEffects.length,signP=signTestTail(clusterPositiveCount,clusterCount),adjustedP=Math.min(1,signP*p.numberOfHypotheses),bonferroniAlpha=p.familywiseAlpha/p.numberOfHypotheses;
 const multiple={rawAlpha:p.familywiseAlpha,bonferroniAlpha,hypotheses:p.numberOfHypotheses,clusterPositiveCount,clusterCount,oneSidedSignTestPValue:signP,bonferroniAdjustedPValue:adjustedP,passed:adjustedP<=p.familywiseAlpha};
 if(folds.passed<folds.count)findings.push("Not every rolling-origin fold passed");
 if(!multiple.passed)findings.push("Cluster-level matched-control sign test does not pass Bonferroni family-wise correction");
 if(incremental<p.minimumMeanIncrementalNetBps)findings.push("Overall event effect does not beat the matched non-event control after costs");
 if(findings.length)return result("REJECTED",folds,regimes,clusterInfo,matched,multiple);
 return result("ROBUST",folds,regimes,clusterInfo,matched,multiple);
}
