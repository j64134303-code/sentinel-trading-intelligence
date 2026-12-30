import {assessMarketOpportunity,type MarketOpportunityEvidence,type MarketTimingPolicy} from "./opportunity-window.ts";
import {assessTradeHorizon,type TradeHorizonEvidence,type TradeHorizonPolicy} from "./trade-horizon.ts";

export interface HorizonGuardedOpportunityInput {
 market:MarketOpportunityEvidence;
 marketPolicy:MarketTimingPolicy;
 horizon:TradeHorizonEvidence;
 horizonPolicy:TradeHorizonPolicy;
}
export interface HorizonGuardedOpportunityResult {
 verdict:"ELIGIBLE_FOR_REVIEW"|"WAIT"|"BLOCK";
 marketVerdict:"ELIGIBLE_FOR_REVIEW"|"WAIT"|"BLOCK";
 horizonVerdict:"ELIGIBLE_FOR_REVIEW"|"WAIT"|"BLOCK";
 reasons:string[];
 netEdgeBps:number|null;
 edgeToCostRatio:number|null;
 holdingPeriodSeconds:number;
 orderSubmitted:false;
}
export function assessMarketOpportunityForHorizon(input:HorizonGuardedOpportunityInput):HorizonGuardedOpportunityResult {
 const {market,horizon}=input;
 const identityMismatch=market.system!==horizon.system||market.symbol.trim().toUpperCase()!==horizon.symbol.trim().toUpperCase()||market.now!==horizon.now;
 if(identityMismatch) return {verdict:"BLOCK",marketVerdict:"BLOCK",horizonVerdict:"BLOCK",reasons:["Market and horizon evidence must identify the same system, symbol and assessment timestamp"],netEdgeBps:null,edgeToCostRatio:null,holdingPeriodSeconds:horizon.holdingPeriodSeconds,orderSubmitted:false};
 const h=assessTradeHorizon(horizon,input.horizonPolicy);
 const m=assessMarketOpportunity(market,input.marketPolicy);
 const verdict=h.verdict==="BLOCK"||m.verdict==="BLOCK"?"BLOCK":h.verdict==="WAIT"||m.verdict==="WAIT"?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {verdict,marketVerdict:m.verdict,horizonVerdict:h.verdict,reasons:[...new Set([...m.reasons,...h.reasons])],netEdgeBps:m.netEdgeBps,edgeToCostRatio:m.edgeToCostRatio,holdingPeriodSeconds:h.holdingPeriodSeconds,orderSubmitted:false};
}
