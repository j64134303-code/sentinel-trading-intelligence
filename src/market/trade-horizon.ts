import type {TradingSystem} from "../risk/system-risk.ts";
export type ShortHorizonLabel="ONE_MINUTE"|"FOUR_MINUTES"|"FIVE_MINUTES"|"TEN_MINUTES"|"INTRADAY"|"HOURLY"|"DAILY"|"WEEKLY"|"MONTHLY"|"YEARLY";
export interface TradeHorizonEvidence {
 system:TradingSystem;symbol:string;analysisTimeframe:string;holdingPeriodSeconds:number;
 observedAt:number;now:number;feedLatencyMs:number;executionLatencyMs:number;
 expectedMoveBps:number;roundTripCostBps:number;estimatedSlippageBps:number;
 independentSources:number;marketOpen:boolean;venueSupportsDuration:boolean;
 binaryExpirySeconds?:number;strategyValidatedForHorizon:boolean;
}
export interface TradeHorizonPolicy {
 maxSignalAgeMs:number;maxFeedLatencyMs:number;maxExecutionLatencyMs:number;
 maxRoundTripCostToMoveRatio:number;minimumNetEdgeBps:number;
 minimumIndependentSources:number;minimumBars:number;
}
export interface TradeHorizonAssessment {
 label:ShortHorizonLabel;system:TradingSystem;analysisTimeframe:string;
 holdingPeriodSeconds:number;requiredMinimumBars:number;
 verdict:"ELIGIBLE_FOR_REVIEW"|"WAIT"|"BLOCK";
 reasons:string[];orderSubmitted:false;
}
const systems:TradingSystem[]=["FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX","PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"];
const label=(seconds:number):ShortHorizonLabel=>seconds===60?"ONE_MINUTE":seconds===240?"FOUR_MINUTES":seconds===300?"FIVE_MINUTES":seconds===600?"TEN_MINUTES":seconds<3600?"INTRADAY":seconds<86_400?"HOURLY":seconds<604_800?"DAILY":seconds<2_678_400?"WEEKLY":seconds<31_536_000?"MONTHLY":"YEARLY";
export function assessTradeHorizon(e:TradeHorizonEvidence,p:TradeHorizonPolicy):TradeHorizonAssessment{
 const reasons:string[]=[];
 const out=(verdict:TradeHorizonAssessment["verdict"]):TradeHorizonAssessment=>({
  label:label(e?.holdingPeriodSeconds??0),system:e?.system??"FOREX",analysisTimeframe:e?.analysisTimeframe??"",
  holdingPeriodSeconds:e?.holdingPeriodSeconds??0,requiredMinimumBars:p?.minimumBars??0,
  verdict,reasons:[...new Set(reasons)],orderSubmitted:false
 });
 if(!e||!p||!systems.includes(e.system)||!e.symbol?.trim()||!e.analysisTimeframe?.trim()){
  reasons.push("Trading system, symbol or analysis timeframe is missing");return out("BLOCK");
 }
 const n=[e.holdingPeriodSeconds,e.observedAt,e.now,e.feedLatencyMs,e.executionLatencyMs,e.expectedMoveBps,e.roundTripCostBps,e.estimatedSlippageBps,e.independentSources,p.maxSignalAgeMs,p.maxFeedLatencyMs,p.maxExecutionLatencyMs,p.maxRoundTripCostToMoveRatio,p.minimumNetEdgeBps,p.minimumIndependentSources,p.minimumBars];
 if(!n.every(Number.isFinite)||!Number.isInteger(e.holdingPeriodSeconds)||e.holdingPeriodSeconds<60||e.holdingPeriodSeconds>315_360_000||e.observedAt<=0||e.observedAt>e.now||e.feedLatencyMs<0||e.executionLatencyMs<0||e.expectedMoveBps<0||e.roundTripCostBps<0||e.estimatedSlippageBps<0||e.independentSources<0||p.maxSignalAgeMs<=0||p.maxFeedLatencyMs<=0||p.maxExecutionLatencyMs<=0||p.maxRoundTripCostToMoveRatio<=0||p.minimumNetEdgeBps<0||!Number.isInteger(p.minimumIndependentSources)||p.minimumIndependentSources<1||!Number.isInteger(p.minimumBars)||p.minimumBars<30||typeof e.marketOpen!=="boolean"||typeof e.venueSupportsDuration!=="boolean"||typeof e.strategyValidatedForHorizon!=="boolean"){
  reasons.push("Trade horizon evidence or policy is malformed");return out("BLOCK");
 }
 const short=e.holdingPeriodSeconds<=600;
 const age=e.now-e.observedAt;
 if(age>p.maxSignalAgeMs)reasons.push("Signal is stale for the requested holding period");
 if(e.feedLatencyMs>p.maxFeedLatencyMs)reasons.push("Market feed latency exceeds the horizon policy");
 if(e.executionLatencyMs>p.maxExecutionLatencyMs)reasons.push("Execution latency exceeds the horizon policy");
 if(e.independentSources<p.minimumIndependentSources)reasons.push("Insufficient independent sources for this holding period");
 if(!e.marketOpen)reasons.push("Relevant market or venue is closed");
 if(!e.venueSupportsDuration)reasons.push("Venue does not support the requested product/holding duration");
 if(!e.strategyValidatedForHorizon)reasons.push("Strategy has not been validated on this exact holding horizon");
 if(e.expectedMoveBps<=0||e.expectedMoveBps-e.roundTripCostBps-e.estimatedSlippageBps<p.minimumNetEdgeBps)reasons.push("Expected move does not exceed full estimated costs by the required net edge");
 const costRatio=(e.roundTripCostBps+e.estimatedSlippageBps)/Math.max(e.expectedMoveBps,1e-12);
 if(costRatio>p.maxRoundTripCostToMoveRatio)reasons.push("Spread, fees and slippage consume too much of the expected move");
 if(e.system==="BINARY_OPTIONS"){
  if(!Number.isFinite(e.binaryExpirySeconds)||e.binaryExpirySeconds!==e.holdingPeriodSeconds)reasons.push("Binary contract expiry must exactly match the requested holding horizon");
 }
 if(short&&e.analysisTimeframe!=="1m"&&e.analysisTimeframe!=="1min")reasons.push("A one-to-ten-minute holding horizon requires a one-minute execution-analysis series; higher timeframes alone are insufficient");
 if(short&&e.feedLatencyMs>Math.min(p.maxFeedLatencyMs,1000))reasons.push("Short-horizon trading requires feed latency at or below one second");
 if(short&&e.executionLatencyMs>Math.min(p.maxExecutionLatencyMs,2000))reasons.push("Short-horizon trading requires execution latency at or below two seconds");
 if(short&&p.minimumBars<100)reasons.push("Short-horizon validation policy must require at least 100 one-minute observations");
 return out(reasons.length?"WAIT":"ELIGIBLE_FOR_REVIEW");
}
