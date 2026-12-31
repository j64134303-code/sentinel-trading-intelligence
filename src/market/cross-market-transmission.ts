import type { AssetClass } from "./instruments.ts";
export interface CrossMarketFactorEvidence {
 factor:string; valueZScore:number; observedAt:number; availableAt:number;
 vintageId:string; sourceGroups:readonly string[];
}
export interface CrossMarketAssetEvidence {
 symbol:string; assetClass:AssetClass; horizonSeconds:number; observedReturnBps:number;
 observedAt:number; availableAt:number; regimeId:string;
 calibrationId:string; calibrationSamples:number; calibratedAt:number;
 factors:readonly {factor:string;betaBpsPerSigma:number;previousBetaBpsPerSigma:number}[];
}
export interface CrossMarketTransmissionEvidence {
 eventId:string; eventCategory:string; now:number; maxAgeMs:number;
 factors:readonly CrossMarketFactorEvidence[];
 markets:readonly CrossMarketAssetEvidence[];
}
export interface CrossMarketTransmissionPolicy {
 minimumIndependentGroups:number; minimumCalibrationSamples:number;
 maximumFactorAbsZScore:number; maximumAbsBeta:number; maximumBetaDriftPct:number;
 maximumMarkets:number; maximumFactors:number;
}
export interface CrossMarketExplanation {
 symbol:string; assetClass:AssetClass; horizonSeconds:number; observedReturnBps:number;
 estimatedFactorImpactBps:number; unexplainedResidualBps:number;
 directionalAgreement:boolean; regimeId:string;
 contributions:readonly {factor:string;shockZScore:number;betaBpsPerSigma:number;impactBps:number;sourceGroups:number}[];
 findings:readonly string[];
}
export interface CrossMarketTransmissionResult {
 status:"EXPLAINED_WITH_EVIDENCE"|"PARTIAL_EVIDENCE"|"CONFLICTING_EVIDENCE"|"REJECTED";
 eventId:string; eventCategory:string; explanations:readonly CrossMarketExplanation[];
 commonDrivers:readonly string[]; divergentMarkets:readonly string[];
 findings:readonly string[]; causalProof:false; nextMovePrediction:false; orderAuthorised:false;
}
const finite=(x:number)=>Number.isFinite(x);
const fail=(e:CrossMarketTransmissionEvidence|undefined,msg:string):CrossMarketTransmissionResult=>({status:"REJECTED",eventId:e?.eventId??"",eventCategory:e?.eventCategory??"",explanations:[],commonDrivers:[],divergentMarkets:[],findings:[msg],causalProof:false,nextMovePrediction:false,orderAuthorised:false});
/**
 * Builds point-in-time, cross-asset factor attribution. Conditional betas estimate
 * contributions; the residual and divergent responses remain visible.
 */
export function explainCrossMarketTransmission(e:CrossMarketTransmissionEvidence,p:CrossMarketTransmissionPolicy):CrossMarketTransmissionResult{
 if(!e||!p||typeof e.eventId!=="string"||!e.eventId.trim()||typeof e.eventCategory!=="string"||!e.eventCategory.trim()||
 !finite(e.now)||!finite(e.maxAgeMs)||e.maxAgeMs<=0||!Array.isArray(e.factors)||!Array.isArray(e.markets)||
 !Number.isInteger(p.minimumIndependentGroups)||p.minimumIndependentGroups<2||
 !Number.isInteger(p.minimumCalibrationSamples)||p.minimumCalibrationSamples<30||
 !finite(p.maximumFactorAbsZScore)||p.maximumFactorAbsZScore<=0||
 !finite(p.maximumAbsBeta)||p.maximumAbsBeta<=0||!finite(p.maximumBetaDriftPct)||p.maximumBetaDriftPct<=0||
 !Number.isInteger(p.maximumMarkets)||p.maximumMarkets<2||p.maximumMarkets>100||
 !Number.isInteger(p.maximumFactors)||p.maximumFactors<1||p.maximumFactors>100)return fail(e,"Evidence identity, bounds or policy are invalid");
 if(e.markets.length<2||e.markets.length>p.maximumMarkets||e.factors.length===0||e.factors.length>p.maximumFactors)return fail(e,"At least two markets and bounded factor evidence are required");
 const factors=new Map<string,CrossMarketFactorEvidence>();
 for(const f of e.factors){
  if(!f||typeof f.factor!=="string"||!f.factor.trim()||factors.has(f.factor)||!finite(f.valueZScore)||Math.abs(f.valueZScore)>p.maximumFactorAbsZScore||
   !finite(f.observedAt)||!finite(f.availableAt)||f.observedAt>f.availableAt||f.availableAt>e.now||e.now-f.observedAt>e.maxAgeMs||
   typeof f.vintageId!=="string"||!f.vintageId.trim()||!Array.isArray(f.sourceGroups)||f.sourceGroups.some((x:string)=>typeof x!=="string"||!x.trim())||
   new Set(f.sourceGroups).size!==f.sourceGroups.length||f.sourceGroups.length<p.minimumIndependentGroups)return fail(e,"Factor evidence is stale, duplicated, unavailable, extreme or lacks independent provenance");
  factors.set(f.factor,f);
 }
 const symbols=new Set<string>(),explanations:CrossMarketExplanation[]=[];
 for(const m of e.markets){
  if(!m||typeof m.symbol!=="string"||!m.symbol.trim()||symbols.has(m.symbol.toUpperCase())||!Number.isInteger(m.horizonSeconds)||m.horizonSeconds<=0||
   !finite(m.observedReturnBps)||!finite(m.observedAt)||!finite(m.availableAt)||m.observedAt>m.availableAt||m.availableAt>e.now||e.now-m.observedAt>e.maxAgeMs||
   typeof m.regimeId!=="string"||!m.regimeId.trim()||typeof m.calibrationId!=="string"||!m.calibrationId.trim()||
   !Number.isInteger(m.calibrationSamples)||m.calibrationSamples<p.minimumCalibrationSamples||!finite(m.calibratedAt)||m.calibratedAt>e.now||e.now-m.calibratedAt>e.maxAgeMs||
   !Array.isArray(m.factors)||m.factors.length===0)return fail(e,"Market observation or calibration is invalid, stale or duplicated");
  symbols.add(m.symbol.toUpperCase());const used=new Set<string>(),contributions:CrossMarketExplanation["contributions"][number][]=[];
  for(const x of m.factors){
   const f=factors.get(x.factor);
   if(!f||used.has(x.factor)||!finite(x.betaBpsPerSigma)||!finite(x.previousBetaBpsPerSigma)||Math.abs(x.betaBpsPerSigma)>p.maximumAbsBeta)return fail(e,"A market factor exposure is missing, duplicated or outside calibrated bounds");
   used.add(x.factor);const scale=Math.max(1,Math.abs(x.betaBpsPerSigma),Math.abs(x.previousBetaBpsPerSigma));
   const drift=Math.abs(x.betaBpsPerSigma-x.previousBetaBpsPerSigma)/scale*100;
   if(drift>p.maximumBetaDriftPct)return fail(e,"A factor sensitivity changed beyond the validated stability threshold");
   contributions.push({factor:x.factor,shockZScore:f.valueZScore,betaBpsPerSigma:x.betaBpsPerSigma,impactBps:f.valueZScore*x.betaBpsPerSigma,sourceGroups:f.sourceGroups.length});
  }
  if(used.size!==factors.size)return fail(e,"A market is missing one or more declared factor exposures");
  const estimate=contributions.reduce((s,x)=>s+x.impactBps,0),residual=m.observedReturnBps-estimate;
  const directionalAgreement=Math.abs(estimate)<1e-9?Math.abs(m.observedReturnBps)<1e-9:Math.sign(estimate)===Math.sign(m.observedReturnBps);
  const findings:string[]=[];
  if(!directionalAgreement)findings.push("Observed move opposes the calibrated factor explanation; an omitted driver or relationship change may dominate.");
  if(Math.abs(residual)>Math.max(5,Math.abs(m.observedReturnBps)*0.5))findings.push("A material part of the observed move remains unexplained by supplied factors.");
  explanations.push({symbol:m.symbol,assetClass:m.assetClass,horizonSeconds:m.horizonSeconds,observedReturnBps:m.observedReturnBps,estimatedFactorImpactBps:estimate,unexplainedResidualBps:residual,directionalAgreement,regimeId:m.regimeId,contributions,findings});
 }
 const counts=new Map<string,number>();for(const x of explanations)for(const c of x.contributions)counts.set(c.factor,(counts.get(c.factor)??0)+1);
 const commonDrivers=[...counts].filter(([,n])=>n===explanations.length).map(([f])=>f);
 const divergentMarkets=explanations.filter(x=>!x.directionalAgreement||Math.abs(x.unexplainedResidualBps)>Math.max(5,Math.abs(x.observedReturnBps)*0.5)).map(x=>x.symbol);
 const findings:string[]=["Factor contributions are conditional historical estimates, not causal attribution.","Each market is evaluated with its own instrument, horizon, regime and calibrated sensitivities.","Residuals and cross-market divergence are retained rather than forced into one narrative."];
 if(divergentMarkets.length)findings.push("Some markets diverged from the shared factor explanation: "+divergentMarkets.join(", "));
 const status=divergentMarkets.length?"CONFLICTING_EVIDENCE":explanations.every(x=>Math.abs(x.unexplainedResidualBps)<=Math.max(5,Math.abs(x.observedReturnBps)*0.5))?"EXPLAINED_WITH_EVIDENCE":"PARTIAL_EVIDENCE";
 return {status,eventId:e.eventId,eventCategory:e.eventCategory,explanations,commonDrivers,divergentMarkets,findings,causalProof:false,nextMovePrediction:false,orderAuthorised:false};
}
