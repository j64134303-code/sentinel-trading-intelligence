import type { SystemRiskAssessment } from "../risk/system-risk.ts";
import { recordRiskControl, type RiskControlStore } from "./risk-control-state.ts";

/** Persist a system-risk disposition. A CLEAR result never auto-resumes a paused system. */
export async function enforceSystemRiskAssessment(
 store:RiskControlStore,
 assessment:SystemRiskAssessment,
 now:number,
 actor="sentinel-risk-engine"
):Promise<void>{
 if(!assessment||!Number.isFinite(now)||typeof actor!=="string"||!actor.trim())throw new Error("Invalid risk assessment enforcement request");
 if(assessment.status==="HALT_ACCOUNT"){
  await recordRiskControl(store,{type:"GLOBAL_HALT",reason:assessment.reasons.join("; ")||"System risk assessment requires account halt",at:now,actor});
 }else if(assessment.status==="PAUSE_SYSTEM"){
  await recordRiskControl(store,{type:"PAUSE_SYSTEM",system:assessment.system,reason:assessment.reasons.join("; ")||"System-specific risk limit breached",at:now,actor});
 }
}
