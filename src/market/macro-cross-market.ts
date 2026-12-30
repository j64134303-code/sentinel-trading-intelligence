export type MacroFactor =
 | "POLICY_RATE_EXPECTATIONS" | "REAL_YIELDS" | "INFLATION_EXPECTATIONS"
 | "US_DOLLAR" | "GLOBAL_GROWTH" | "CREDIT_SPREADS" | "ENERGY_SUPPLY"
 | "COMMODITY_SUPPLY" | "GLOBAL_LIQUIDITY" | "RISK_APPETITE"
 | "VOLATILITY" | "FISCAL_STRESS" | "CENTRAL_BANK_LIQUIDITY"
 | "CHINA_GROWTH" | "EMPLOYMENT" | "GEOPOLITICAL_RISK";

export interface MacroFactorObservation {
 factor:MacroFactor;
 zScore:number;
 previousZScore:number;
 observedAt:number;
 vintageId:string;
 sourceGroups:readonly string[];
}
export interface MacroFactorExposure {
 factor:MacroFactor;
 symbol:string;
 assetClass:string;
 horizonSeconds:number;
 modelVersion:string;
 calibrationGroupId:string;
 /** Expected instrument return in basis points per one standard-deviation factor move. */
 betaBpsPerSigma:number;
 /** Previous independently validated beta, used only to flag relationship instability. */
 previousBetaBpsPerSigma:number;
 calibrationSamples:number;
 calibratedAt:number;
 validatedThrough:number;
 regimeId:string;
}
export interface MacroStressScenario {
 id:string;
 factorShocks:Partial<Record<MacroFactor,number>>;
}
export interface MacroCrossMarketEvidence {
 symbol:string;
 assetClass:string;
 horizonSeconds:number;
 now:number;
 observedAt:number;
 maxAgeMs:number;
 modelVersion:string;
 currentRegimeId:string;
 exposures:readonly MacroFactorExposure[];
 observations:readonly MacroFactorObservation[];
 requiredFactors:readonly MacroFactor[];
 scenarios?:readonly MacroStressScenario[];
}
export interface MacroCrossMarketPolicy {
 maxAgeMs:number;
 maxFactorAbsZScore:number;
 maxFactorChangeZScore:number;
 minIndependentSourceGroups:number;
 minCalibrationSamples:number;
 maxCalibrationAgeMs:number;
 maxBetaDriftPct:number;
 maxFactors:number;
 maxScenarios:number;
 maxScenarioAbsZScore:number;
 minimumConfidence:number;
}
export interface MacroFactorContribution {
 factor:MacroFactor;
 shockZScore:number;
 betaBpsPerSigma:number;
 contributionBps:number;
 sourceGroups:number;
}
export interface MacroScenarioResult { id:string; estimatedReturnBps:number }
export interface MacroCrossMarketAssessment {
 status:"READY"|"CAUTION"|"WAIT"|"BLOCK";
 symbol:string|null;
 assetClass:string|null;
 horizonSeconds:number|null;
 estimatedMacroReturnBps:number|null;
 directionalBias:"POSITIVE"|"NEGATIVE"|"MIXED"|"NEUTRAL"|"UNAVAILABLE";
 confidence:number;
 regimeInstability:boolean;
 factorContributions:MacroFactorContribution[];
 scenarios:MacroScenarioResult[];
 worstScenarioReturnBps:number|null;
 findings:Array<{severity:"BLOCK"|"CAUTION";code:string;message:string}>;
 readyForOpportunityReview:boolean;
 orderAuthorised:false;
}
const knownFactors:readonly MacroFactor[]=["POLICY_RATE_EXPECTATIONS","REAL_YIELDS","INFLATION_EXPECTATIONS","US_DOLLAR","GLOBAL_GROWTH","CREDIT_SPREADS","ENERGY_SUPPLY","COMMODITY_SUPPLY","GLOBAL_LIQUIDITY","RISK_APPETITE","VOLATILITY","FISCAL_STRESS","CENTRAL_BANK_LIQUIDITY","CHINA_GROWTH","EMPLOYMENT","GEOPOLITICAL_RISK"];
const finite=(x:number)=>Number.isFinite(x);
const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,x));
function blocked(e:MacroCrossMarketEvidence|undefined,findings:MacroCrossMarketAssessment["findings"]):MacroCrossMarketAssessment{
 return {status:"BLOCK",symbol:e?.symbol??null,assetClass:e?.assetClass??null,horizonSeconds:e?.horizonSeconds??null,estimatedMacroReturnBps:null,directionalBias:"UNAVAILABLE",confidence:0,regimeInstability:false,factorContributions:[],scenarios:[],worstScenarioReturnBps:null,findings,readyForOpportunityReview:false,orderAuthorised:false};
}
function validPolicy(p:MacroCrossMarketPolicy):boolean{
 return Boolean(p&&finite(p.maxAgeMs)&&p.maxAgeMs>0&&finite(p.maxFactorAbsZScore)&&p.maxFactorAbsZScore>0&&finite(p.maxFactorChangeZScore)&&p.maxFactorChangeZScore>0&&Number.isInteger(p.minIndependentSourceGroups)&&p.minIndependentSourceGroups>=2&&Number.isInteger(p.minCalibrationSamples)&&p.minCalibrationSamples>=20&&finite(p.maxCalibrationAgeMs)&&p.maxCalibrationAgeMs>0&&finite(p.maxBetaDriftPct)&&p.maxBetaDriftPct>0&&Number.isInteger(p.maxFactors)&&p.maxFactors>0&&p.maxFactors<=knownFactors.length&&Number.isInteger(p.maxScenarios)&&p.maxScenarios>=0&&finite(p.maxScenarioAbsZScore)&&p.maxScenarioAbsZScore>0&&finite(p.minimumConfidence)&&p.minimumConfidence>=0&&p.minimumConfidence<=1);
}
export function assessMacroCrossMarket(e:MacroCrossMarketEvidence,p:MacroCrossMarketPolicy):MacroCrossMarketAssessment{
 if(!e||!validPolicy(p))return blocked(e,[{severity:"BLOCK",code:"INPUT_OR_POLICY_INVALID",message:"Macro evidence and a valid policy are required"}]);
 if(typeof e.symbol!=="string"||!e.symbol.trim()||typeof e.assetClass!=="string"||!e.assetClass.trim()||!Number.isInteger(e.horizonSeconds)||e.horizonSeconds<=0||!Number.isFinite(e.now)||!Number.isFinite(e.observedAt)||e.observedAt>e.now||e.now-e.observedAt>Math.min(e.maxAgeMs,p.maxAgeMs)||!Number.isFinite(e.maxAgeMs)||e.maxAgeMs<=0||typeof e.modelVersion!=="string"||!e.modelVersion.trim()||typeof e.currentRegimeId!=="string"||!e.currentRegimeId.trim())return blocked(e,[{severity:"BLOCK",code:"EVIDENCE_IDENTITY_OR_FRESHNESS",message:"Macro evidence identity, horizon, model version or freshness is invalid"}]);
 if(!Array.isArray(e.exposures)||!Array.isArray(e.observations)||!Array.isArray(e.requiredFactors)||e.exposures.length>p.maxFactors||e.observations.length>p.maxFactors||e.requiredFactors.length===0||e.requiredFactors.length>p.maxFactors)return blocked(e,[{severity:"BLOCK",code:"EVIDENCE_SIZE_INVALID",message:"Macro factor evidence is missing or exceeds bounded limits"}]);
 const findings:MacroCrossMarketAssessment["findings"]=[];
 const observationMap=new Map<MacroFactor,MacroFactorObservation>();
 for(const o of e.observations){
  if(!o||!knownFactors.includes(o.factor)||observationMap.has(o.factor)||!finite(o.zScore)||!finite(o.previousZScore)||Math.abs(o.zScore)>p.maxFactorAbsZScore||!finite(o.observedAt)||typeof o.vintageId!=="string"||!o.vintageId.trim()||o.observedAt>e.now||e.now-o.observedAt>Math.min(e.maxAgeMs,p.maxAgeMs)||!Array.isArray(o.sourceGroups)||o.sourceGroups.some((x:unknown)=>typeof x!=="string"||!x.trim())||new Set(o.sourceGroups).size!==o.sourceGroups.length)return blocked(e,[{severity:"BLOCK",code:"FACTOR_OBSERVATION_INVALID",message:"A factor observation is duplicated, stale, extreme, malformed or has invalid source provenance"}]);
  if(new Set(o.sourceGroups).size<p.minIndependentSourceGroups)return blocked(e,[{severity:"BLOCK",code:"FACTOR_SOURCE_INDEPENDENCE",message:`Insufficient independent source groups for ${o.factor}`}]);
  if(Math.abs(o.zScore-o.previousZScore)>p.maxFactorChangeZScore)findings.push({severity:"CAUTION",code:"MACRO_SHOCK_DISLOCATION",message:`The ${o.factor} shock changed unusually quickly; verify the release, market repricing and execution conditions`});
  observationMap.set(o.factor,o);
 }
 const required=new Set<MacroFactor>();
 for(const factor of e.requiredFactors){if(!knownFactors.includes(factor)||required.has(factor))return blocked(e,[{severity:"BLOCK",code:"REQUIRED_FACTOR_INVALID",message:"Required macro factors contain an unsupported or duplicate factor"}]);required.add(factor);}
 for(const factor of required)if(!observationMap.has(factor))return blocked(e,[{severity:"BLOCK",code:"REQUIRED_FACTOR_MISSING",message:`Required macro factor ${factor} is missing`}]);
 const exposureMap=new Map<MacroFactor,MacroFactorExposure>();
 let regimeInstability=false;
 let calibrationGroupId:string|null=null;
 for(const x of e.exposures){
  if(!x||!knownFactors.includes(x.factor)||exposureMap.has(x.factor)||typeof x.symbol!=="string"||x.symbol.trim().toUpperCase()!==e.symbol.trim().toUpperCase()||x.assetClass!==e.assetClass||x.horizonSeconds!==e.horizonSeconds||x.modelVersion!==e.modelVersion||typeof x.calibrationGroupId!=="string"||!x.calibrationGroupId.trim()||!finite(x.betaBpsPerSigma)||!finite(x.previousBetaBpsPerSigma)||!Number.isInteger(x.calibrationSamples)||x.calibrationSamples<p.minCalibrationSamples||!finite(x.calibratedAt)||x.calibratedAt>e.now||e.now-x.calibratedAt>p.maxCalibrationAgeMs||!finite(x.validatedThrough)||x.validatedThrough>e.now||x.validatedThrough<x.calibratedAt||typeof x.regimeId!=="string"||!x.regimeId.trim())return blocked(e,[{severity:"BLOCK",code:"EXPOSURE_CALIBRATION_INVALID",message:"Factor exposure is stale, under-sampled, malformed or unvalidated"}]);
  if(calibrationGroupId===null)calibrationGroupId=x.calibrationGroupId;else if(calibrationGroupId!==x.calibrationGroupId)return blocked(e,[{severity:"BLOCK",code:"CALIBRATION_GROUP_MISMATCH",message:"Factor betas must come from the same jointly calibrated factor model"}]);
  const scale=Math.max(Math.abs(x.betaBpsPerSigma),Math.abs(x.previousBetaBpsPerSigma),1);
  if(Math.abs(x.betaBpsPerSigma-x.previousBetaBpsPerSigma)/scale*100>p.maxBetaDriftPct||x.regimeId!==e.currentRegimeId)regimeInstability=true;
  exposureMap.set(x.factor,x);
 }
 const contributions:MacroFactorContribution[]=[];
 for(const [factor,x] of exposureMap){
  const o=observationMap.get(factor);
  if(!o)continue;
  contributions.push({factor,shockZScore:o.zScore,betaBpsPerSigma:x.betaBpsPerSigma,contributionBps:o.zScore*x.betaBpsPerSigma,sourceGroups:o.sourceGroups.length});
 }
 for(const factor of required)if(!exposureMap.has(factor))return blocked(e,[{severity:"BLOCK",code:"REQUIRED_EXPOSURE_MISSING",message:`No validated instrument exposure for required factor ${factor}`}]);
 const total=contributions.reduce((sum,x)=>sum+x.contributionBps,0);
 if(!finite(total))return blocked(e,[{severity:"BLOCK",code:"MACRO_AGGREGATION_OVERFLOW",message:"Macro contribution aggregation is not finite"}]);
 if(regimeInstability)findings.push({severity:"CAUTION",code:"RELATIONSHIP_OR_REGIME_SHIFT",message:"Factor sensitivity or market regime has shifted; historical cross-market relationships may no longer hold"});
 const scenarios:MacroScenarioResult[]=[];
 if(e.scenarios!==undefined){
  if(!Array.isArray(e.scenarios)||e.scenarios.length>p.maxScenarios)return blocked(e,[{severity:"BLOCK",code:"SCENARIO_SET_INVALID",message:"Macro stress scenario set is malformed or oversized"}]);
  const ids=new Set<string>();
  for(const s of e.scenarios){
   if(!s||typeof s.id!=="string"||!s.id.trim()||ids.has(s.id)||!s.factorShocks||typeof s.factorShocks!=="object")return blocked(e,[{severity:"BLOCK",code:"SCENARIO_INVALID",message:"Macro scenario identity or shocks are invalid"}]);
   ids.add(s.id);let result=0;const keys=Object.keys(s.factorShocks) as MacroFactor[];
   if(keys.length===0||keys.some(k=>!knownFactors.includes(k)))return blocked(e,[{severity:"BLOCK",code:"SCENARIO_FACTOR_INVALID",message:"Scenario contains no valid factors or unsupported factor names"}]);
   for(const factor of keys){const shock=s.factorShocks[factor];const exposure=exposureMap.get(factor);if(!finite(shock!)||Math.abs(shock!)>p.maxScenarioAbsZScore||!exposure)return blocked(e,[{severity:"BLOCK",code:"SCENARIO_EVIDENCE_MISSING",message:`Scenario factor ${factor} is invalid or lacks a validated exposure`}]);result+=shock!*exposure.betaBpsPerSigma;}
   if(!finite(result))return blocked(e,[{severity:"BLOCK",code:"SCENARIO_OVERFLOW",message:"Scenario result is not finite"}]);
   scenarios.push({id:s.id,estimatedReturnBps:result});
  }
 }
 const gross=contributions.reduce((sum,x)=>sum+Math.abs(x.contributionBps),0);
 const netConfidence=gross===0?0:clamp(Math.abs(total)/gross,0,1);
 const coverage=required.size===0?0:required.size/Math.max(required.size,exposureMap.size);
 const confidence=clamp(netConfidence*coverage*(regimeInstability?0.5:1),0,1);
 if(confidence<p.minimumConfidence)findings.push({severity:"CAUTION",code:"MACRO_SIGNAL_CONFLICT",message:"Macro factors offset one another or evidence coverage is weak; directional confidence is low"});
 if(contributions.length===0)findings.push({severity:"CAUTION",code:"NO_MACRO_EXPOSURE",message:"No calibrated macro factor contribution is available"});
 const directionalBias:MacroCrossMarketAssessment["directionalBias"]=total>0?"POSITIVE":total<0?"NEGATIVE":"NEUTRAL";
 const status=findings.length?"CAUTION":"READY";
 const worstScenarioReturnBps=scenarios.length?Math.min(...scenarios.map(x=>x.estimatedReturnBps)):null;
 return {status,symbol:e.symbol,assetClass:e.assetClass,horizonSeconds:e.horizonSeconds,estimatedMacroReturnBps:total,directionalBias,confidence,regimeInstability,factorContributions:contributions,scenarios,worstScenarioReturnBps,findings,readyForOpportunityReview:!findings.some(x=>x.severity==="BLOCK"),orderAuthorised:false};
}
