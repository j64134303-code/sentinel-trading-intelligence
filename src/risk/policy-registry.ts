import type {TradingSystem,SystemRiskPolicy} from "./system-risk.ts";
export interface ApprovedRiskPolicyRecord {
 system:TradingSystem;version:string;policy:SystemRiskPolicy;
 effectiveAt:number;expiresAt:number;approvedBy:string;approvalId:string;
}
export type PolicyResolution =
 | {status:"RESOLVED";record:Readonly<ApprovedRiskPolicyRecord>;policy:Readonly<SystemRiskPolicy>}
 | {status:"UNAVAILABLE"|"AMBIGUOUS"|"INVALID";reasons:string[]};
const systems:TradingSystem[]=["FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX","PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"];
export function validateSystemRiskPolicy(policy:SystemRiskPolicy):string[]{
 if(!policy||typeof policy!=="object")return ["Risk policy is missing"];
 const fields=Object.entries(policy);
 const reasons:string[]=[];
 const required=(Object.keys(policy) as Array<keyof SystemRiskPolicy>);
 const expected: Array<keyof SystemRiskPolicy>=["maxSingleExposurePct","maxDailyLossPct","maxDrawdownPct","maxConsecutiveLosses","maxLeverage","maxSpreadPct","maxSlippagePct","minLiquidityScore","maxEventRiskScore","maxFundingRatePct","minLiquidationBufferPct","minPayoutRatio","minExpirySeconds","maxStakePct","maxCorrelationExposurePct"];
 if(expected.some(k=>!required.includes(k))||fields.length!==expected.length)reasons.push("Risk policy fields are missing or unexpected");
 for(const [key,value] of fields){if(typeof value!=="number"||!Number.isFinite(value))reasons.push(key+" must be finite");}
 const p=policy as unknown as Record<string,number>;
 const ranges:Record<string,[number,number]>={maxSingleExposurePct:[0.0001,100],maxDailyLossPct:[0.0001,100],maxDrawdownPct:[0.0001,100],maxConsecutiveLosses:[1,100],maxLeverage:[1,1000],maxSpreadPct:[0,100],maxSlippagePct:[0,100],minLiquidityScore:[0,100],maxEventRiskScore:[0,100],maxFundingRatePct:[0,100],minLiquidationBufferPct:[0,1000],minPayoutRatio:[0,100],minExpirySeconds:[1,31536000],maxStakePct:[0.0001,100],maxCorrelationExposurePct:[0.0001,100]};
 for(const [key,[min,max]] of Object.entries(ranges)){const v=p[key];if(!Number.isFinite(v)||v<min||v>max)reasons.push(key+" is outside its permitted range");}
 if(Number.isFinite(p.maxConsecutiveLosses)&&!Number.isInteger(p.maxConsecutiveLosses))reasons.push("maxConsecutiveLosses must be an integer");
 return [...new Set(reasons)];
}
export function resolveApprovedRiskPolicy(records:readonly ApprovedRiskPolicyRecord[],system:TradingSystem,now:number):PolicyResolution{
 if(!systems.includes(system)||!Number.isFinite(now)||now<=0||!Array.isArray(records))return {status:"INVALID",reasons:["Invalid system, clock or policy registry input"]};
 const matching=records.filter(r=>r?.system===system);
 if(!matching.length)return {status:"UNAVAILABLE",reasons:["No approved risk policy exists for this trading system; fail closed"]};
 for(const r of matching){
  if(!r.version?.trim()||!r.approvedBy?.trim()||!r.approvalId?.trim()||!Number.isFinite(r.effectiveAt)||!Number.isFinite(r.expiresAt)||r.effectiveAt<=0||r.expiresAt<=r.effectiveAt){
   return {status:"INVALID",reasons:["Risk policy approval metadata or validity window is invalid"]};
  }
  const errors=validateSystemRiskPolicy(r.policy);
  if(errors.length)return {status:"INVALID",reasons:errors};
 }
 const active=matching.filter(r=>r.effectiveAt<=now&&now<r.expiresAt);
 if(!active.length)return {status:"UNAVAILABLE",reasons:["No risk policy is currently effective; fail closed"]};
 if(active.length!==1)return {status:"AMBIGUOUS",reasons:["Multiple active risk policies exist for this system; operator resolution required"]};
 const selected=active[0];
 const policy=Object.freeze({...selected.policy});
 const record=Object.freeze({...selected,policy});
 return {status:"RESOLVED",record,policy};
}
