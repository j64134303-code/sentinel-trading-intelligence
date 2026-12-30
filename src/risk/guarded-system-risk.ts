import {assessSystemRisk,type SystemRiskAssessment,type SystemRiskEvidence,type SystemRiskPolicy,type TradingSystem} from "./system-risk.ts";
import {resolveApprovedRiskPolicy,type ApprovedRiskPolicyRecord} from "./policy-registry.ts";
export interface GovernedSystemRiskAssessment extends SystemRiskAssessment {
 policyVersion:string|null;
 policyApprovalId:string|null;
}
export function assessWithApprovedSystemPolicy(
 system:TradingSystem,evidence:SystemRiskEvidence,records:readonly ApprovedRiskPolicyRecord[],now:number
):GovernedSystemRiskAssessment{
 const resolved=resolveApprovedRiskPolicy(records,system,now);
 if(resolved.status!=="RESOLVED"){
  return {system,status:"HALT_ACCOUNT",reasons:["Approved system risk policy could not be resolved",...resolved.reasons],requiredEvidence:["one valid, approved, currently effective policy for "+system],permittedToPrepare:false,permittedToExecute:false,policyVersion:null,policyApprovalId:null};
 }
 const assessment=assessSystemRisk(system,evidence,resolved.policy as SystemRiskPolicy);
 return {...assessment,policyVersion:resolved.record.version,policyApprovalId:resolved.record.approvalId};
}
