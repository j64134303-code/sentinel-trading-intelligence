import { TradingSystem, type SystemRiskAssessment } from "../risk/system-risk.ts";
import { recordRiskControl, type RiskControlStore } from "./risk-control-state.ts";

const systems:readonly TradingSystem[]=["FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX","PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"];

/**
 * Persist a specialist disposition into the shared account-wide control state.
 * Malformed or internally contradictory assessments fail closed. CLEAR never resumes.
 */
export async function enforceSystemRiskAssessment(
 store:RiskControlStore,
 assessment:SystemRiskAssessment,
 now:number,
 actor="sentinel-risk-engine"
):Promise<void>{
 if(!store||!assessment||!Number.isFinite(now)||typeof actor!=="string"||!actor.trim())throw new Error("Invalid risk assessment enforcement request");
 const identityValid=systems.includes(assessment.system);
 const statusValid=assessment.status==="CLEAR"||assessment.status==="PAUSE_SYSTEM"||assessment.status==="HALT_ACCOUNT";
 const evidenceListsValid=Array.isArray(assessment.reasons)&&assessment.reasons.every(x=>typeof x==="string")&&Array.isArray(assessment.requiredEvidence)&&assessment.requiredEvidence.every(x=>typeof x==="string");
 if(!identityValid||!statusValid||!evidenceListsValid||assessment.permittedToPrepare!==false||assessment.permittedToExecute!==false){
  await recordRiskControl(store,{type:"GLOBAL_HALT",reason:"Malformed or contradictory specialist risk assessment; global fail-closed response",at:now,actor});
  return;
 }
 if(assessment.status==="HALT_ACCOUNT"){
  await recordRiskControl(store,{type:"GLOBAL_HALT",reason:assessment.reasons.join("; ")||"System risk assessment requires account halt",at:now,actor});
 }else if(assessment.status==="PAUSE_SYSTEM"||assessment.requiredEvidence.length>0||assessment.reasons.length>0){
  await recordRiskControl(store,{type:"PAUSE_SYSTEM",system:assessment.system,reason:assessment.reasons.join("; ")||assessment.requiredEvidence.join("; ")||"System-specific risk evidence is incomplete",at:now,actor});
 }
}
