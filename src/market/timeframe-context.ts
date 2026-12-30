import type {AlignmentResult,SupportedTimeframe,TimeframeView} from "./multi-timeframe.ts";

export interface TimeframeContextPolicy {
 minimumHigherTimeframes:number;
 minimumDirectionalAgreement:number;
 allowCountertrend:boolean;
 maximumHigherTimeframeDisagreement:number;
}
export interface TimeframeContextAssessment {
 executionTimeframe:SupportedTimeframe;
 executionBias:"BULLISH"|"BEARISH"|"NEUTRAL";
 higherTimeframeBias:"BULLISH"|"BEARISH"|"NEUTRAL";
 lowerTimeframeBias:"BULLISH"|"BEARISH"|"NEUTRAL";
 context:"WITH_TREND"|"COUNTERTREND"|"CONFLICTED"|"NO_HIGHER_CONTEXT";
 confidence:number;
 higherTimeframes:SupportedTimeframe[];
 lowerTimeframes:SupportedTimeframe[];
 reasons:string[];
 readyForReview:boolean;
 orderAuthorised:false;
}
const rank:SupportedTimeframe[]=["M1","M2","M3","M4","M5","M10","M15","M30","H1","H2","H4","H8","D1","W1","MN1","Y1"];
function consensus(views:TimeframeView[]):{bias:"BULLISH"|"BEARISH"|"NEUTRAL";confidence:number}{
 const directional=views.filter(v=>v.bias!=="NEUTRAL");
 if(!directional.length)return {bias:"NEUTRAL",confidence:0};
 const bulls=directional.filter(v=>v.bias==="BULLISH").length,bears=directional.length-bulls;
 if(bulls===bears)return {bias:"NEUTRAL",confidence:0};
 return {bias:bulls>bears?"BULLISH":"BEARISH",confidence:Math.max(bulls,bears)/directional.length};
}
export function assessTimeframeContext(alignment:AlignmentResult,executionTimeframe:SupportedTimeframe,policy:TimeframeContextPolicy):TimeframeContextAssessment{
 const empty=(reason:string):TimeframeContextAssessment=>({executionTimeframe,executionBias:"NEUTRAL",higherTimeframeBias:"NEUTRAL",lowerTimeframeBias:"NEUTRAL",context:"NO_HIGHER_CONTEXT",confidence:0,higherTimeframes:[],lowerTimeframes:[],reasons:[reason],readyForReview:false,orderAuthorised:false});
 if(!rank.includes(executionTimeframe)||!alignment||!Array.isArray(alignment.views)||!Number.isInteger(policy?.minimumHigherTimeframes)||policy.minimumHigherTimeframes<1||!Number.isFinite(policy.minimumDirectionalAgreement)||policy.minimumDirectionalAgreement<=0||policy.minimumDirectionalAgreement>1||!Number.isFinite(policy.maximumHigherTimeframeDisagreement)||policy.maximumHigherTimeframeDisagreement<0||policy.maximumHigherTimeframeDisagreement>1||typeof policy.allowCountertrend!=="boolean")return empty("Invalid timeframe context input or policy");
 const execution=alignment.views.find(v=>v.timeframe===executionTimeframe);
 if(!execution)return empty("Execution timeframe is missing from validated multi-timeframe analysis");
 const higher=alignment.views.filter(v=>rank.indexOf(v.timeframe)>rank.indexOf(executionTimeframe));
 const lower=alignment.views.filter(v=>rank.indexOf(v.timeframe)<rank.indexOf(executionTimeframe));
 const high=consensus(higher),low=consensus(lower);
 const reasons:string[]=[];
 if(higher.length<policy.minimumHigherTimeframes||high.bias==="NEUTRAL")return {...empty("Insufficient directional higher-timeframe context"),executionBias:execution.bias,higherTimeframes:higher.map(v=>v.timeframe),lowerTimeframes:lower.map(v=>v.timeframe),lowerTimeframeBias:low.bias};
 const disagreement=higher.filter(v=>v.bias!=="NEUTRAL"&&v.bias!==high.bias).length/Math.max(1,higher.filter(v=>v.bias!=="NEUTRAL").length);
 const conflict=disagreement>policy.maximumHigherTimeframeDisagreement;
 const counter=execution.bias!=="NEUTRAL"&&execution.bias!==high.bias;
 const context=conflict?"CONFLICTED":counter?"COUNTERTREND":"WITH_TREND";
 if(conflict)reasons.push("Higher timeframes materially disagree; do not force a directional narrative");
 if(counter)reasons.push("Execution timeframe is counter to higher-timeframe consensus");
 if(!counter&&!conflict)reasons.push("Execution direction is not opposed to the higher-timeframe consensus");
 if(low.bias!=="NEUTRAL"&&low.bias!==high.bias)reasons.push("Lower-timeframe flow disagrees with higher-timeframe context; monitor entry timing");
 const ready=!conflict&&high.confidence>=policy.minimumDirectionalAgreement&&(!counter||policy.allowCountertrend);
 if(!ready)reasons.push("Context does not meet the configured review threshold");
 return {executionTimeframe,executionBias:execution.bias,higherTimeframeBias:high.bias,lowerTimeframeBias:low.bias,context,confidence:high.confidence,higherTimeframes:higher.map(v=>v.timeframe),lowerTimeframes:lower.map(v=>v.timeframe),reasons,readyForReview:ready,orderAuthorised:false};
}
