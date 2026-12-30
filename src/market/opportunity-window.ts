import type { MarketRegime } from "../contracts/trading.ts";
import type { TradingSystem } from "../risk/system-risk.ts";

export type MarketTimingVerdict = "ELIGIBLE_FOR_REVIEW" | "WAIT" | "BLOCK";
export interface MarketOpportunityEvidence {
 system:TradingSystem; symbol:string; observedAt:number; now:number;
 regime:MarketRegime; regimeSupported:boolean; sessionOpen:boolean;
 independentSources:number; sourceDivergenceBps:number; spreadBps:number;
 expectedMoveBps:number; roundTripCostBps:number; slippageEstimateBps:number;
 liquidityScore:number; eventRiskScore:number; volatilityPercentile:number;
 strategyId:string; strategyStage:"RESEARCH"|"BACKTESTED"|"OUT_OF_SAMPLE"|"WALK_FORWARD"|"DEMO"|"APPROVED"|"SUSPENDED"|"RETIRED";
 outOfSampleExpectancyR:number; outOfSampleTrades:number; recentLiveOrDemoExpectancyR:number;
 modelAgreement:number; stopDistanceBps:number; targetDistanceBps:number;
 binary?:{payoutRatio:number;expirySeconds:number;settlementSourceVerified:boolean};
 betting?:{decimalOdds:number;eventVerified:boolean;marketOpen:boolean;operatorVerified:boolean};
 crypto?:{venueHealthy:boolean;fundingCostBps:number;liquidationBufferPct:number};
 stocks?:{venueOpen:boolean;earningsBlackout:boolean;corporateActionsCurrent:boolean};
 commodity?:{inventoryCurrent:boolean;deliveryTermsKnown:boolean;expiryKnown:boolean};
}
export interface MarketTimingPolicy {
 maxAgeMs:number; minIndependentSources:number; maxSourceDivergenceBps:number;
 maxSpreadBps:number; minNetEdgeBps:number; minEdgeToCostRatio:number;
 minLiquidityScore:number; maxEventRiskScore:number; minModelAgreement:number;
 minOutOfSampleTrades:number; minOutOfSampleExpectancyR:number;
 maxVolatilityPercentile:number; minRewardRisk:number;
 maxCryptoFundingCostBps:number; minCryptoLiquidationBufferPct:number;
 minBinaryPayoutRatio:number; minBinaryExpirySeconds:number;
 minBettingOdds:number; maxBettingOdds:number;
}
const knownSystems:TradingSystem[]=["FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX","PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"];
const finite=(n:number)=>Number.isFinite(n);
export function assessMarketOpportunity(e:MarketOpportunityEvidence,p:MarketTimingPolicy):{verdict:MarketTimingVerdict;reasons:string[];netEdgeBps:number|null;edgeToCostRatio:number|null;orderSubmitted:false}{
 const reasons:string[]=[];
 const done=(verdict:MarketTimingVerdict,netEdgeBps:number|null=null,edgeToCostRatio:number|null=null)=>({verdict,reasons:[...new Set(reasons)],netEdgeBps,edgeToCostRatio,orderSubmitted:false as const});
 if(!e||!p||!knownSystems.includes(e.system)||!e.symbol?.trim()||!e.strategyId?.trim()) {reasons.push("Market opportunity identity or policy missing");return done("BLOCK");}
 const numbers=[e.observedAt,e.now,e.independentSources,e.sourceDivergenceBps,e.spreadBps,e.expectedMoveBps,e.roundTripCostBps,e.slippageEstimateBps,e.liquidityScore,e.eventRiskScore,e.volatilityPercentile,e.outOfSampleExpectancyR,e.outOfSampleTrades,e.recentLiveOrDemoExpectancyR,e.modelAgreement,e.stopDistanceBps,e.targetDistanceBps,...Object.values(p)];
 if(!numbers.every(finite)||e.observedAt>e.now||e.now-e.observedAt>p.maxAgeMs||Object.values(p).some(v=>v<0)||p.maxAgeMs<=0||p.minIndependentSources<1||p.minEdgeToCostRatio<=0||p.minRewardRisk<=0||p.minModelAgreement>1||p.minLiquidityScore>100||p.maxEventRiskScore>100||p.maxVolatilityPercentile>100||e.liquidityScore<0||e.liquidityScore>100||e.eventRiskScore<0||e.eventRiskScore>100||e.volatilityPercentile<0||e.volatilityPercentile>100||e.modelAgreement<0||e.modelAgreement>1||e.independentSources<0||e.outOfSampleTrades<0||e.stopDistanceBps<=0||e.targetDistanceBps<0||e.spreadBps<0||e.roundTripCostBps<0||e.slippageEstimateBps<0){
  reasons.push("Market evidence or policy is malformed, stale or outside valid ranges");return done("BLOCK");
 }
 if(e.strategyStage!=="APPROVED"&&e.strategyStage!=="DEMO"){reasons.push("Strategy has not passed the required research and validation lifecycle");}
 if(e.strategyStage==="SUSPENDED"||e.strategyStage==="RETIRED")reasons.push("Strategy is suspended or retired");
 if(e.outOfSampleTrades<p.minOutOfSampleTrades||e.outOfSampleExpectancyR<=p.minOutOfSampleExpectancyR)reasons.push("Out-of-sample evidence is insufficient or has no positive policy-qualified expectancy");
 if(e.recentLiveOrDemoExpectancyR<0)reasons.push("Recent forward/demo expectancy is negative; strategy review required");
 if(!e.sessionOpen)reasons.push("Relevant market session is closed");
 if(!e.regimeSupported||e.regime==="UNKNOWN"||e.regime==="TRANSITIONAL")reasons.push("Current market regime is unsupported or uncertain for this strategy");
 if(e.independentSources<p.minIndependentSources)reasons.push("Insufficient independent price sources");
 if(e.sourceDivergenceBps>p.maxSourceDivergenceBps)reasons.push("Independent sources materially disagree");
 if(e.spreadBps>p.maxSpreadBps)reasons.push("Spread exceeds the system-specific trading window");
 if(e.liquidityScore<p.minLiquidityScore)reasons.push("Available liquidity is insufficient");
 if(e.eventRiskScore>p.maxEventRiskScore)reasons.push("Event risk is above the permitted window");
 if(e.volatilityPercentile>p.maxVolatilityPercentile)reasons.push("Volatility is outside the strategy's tested operating range");
 if(e.modelAgreement<p.minModelAgreement)reasons.push("Independent model/strategy evidence is not sufficiently aligned");
 const totalCost=e.roundTripCostBps+e.slippageEstimateBps;
 const netEdge=e.expectedMoveBps-totalCost;
 const ratio=totalCost>0?e.expectedMoveBps/totalCost:(e.expectedMoveBps>0?Infinity:0);
 if(e.expectedMoveBps<=0||netEdge<p.minNetEdgeBps||ratio<p.minEdgeToCostRatio)reasons.push("Expected move does not compensate for spread, fees, funding and slippage with required edge margin");
 if(e.targetDistanceBps/e.stopDistanceBps<p.minRewardRisk)reasons.push("Price structure does not offer the minimum tested reward-to-risk");
 if(e.system==="BINARY_OPTIONS"){
  const x=e.binary;if(!x)reasons.push("Binary payout, expiry and settlement evidence missing");
  else {if(!finite(x.payoutRatio)||x.payoutRatio<p.minBinaryPayoutRatio)reasons.push("Binary payout is insufficient for its loss probability");if(!finite(x.expirySeconds)||x.expirySeconds<p.minBinaryExpirySeconds)reasons.push("Binary expiry is below the validated minimum");if(!x.settlementSourceVerified)reasons.push("Binary settlement source is unverified");}
 }
 if(e.system==="SPORTS_BETTING"){
  const x=e.betting;if(!x)reasons.push("Betting odds, event and operator evidence missing");
  else {if(!x.eventVerified||!x.operatorVerified||!x.marketOpen)reasons.push("Betting event, operator or market status is not verified");if(!finite(x.decimalOdds)||x.decimalOdds<p.minBettingOdds||x.decimalOdds>p.maxBettingOdds)reasons.push("Betting odds are outside the validated range");}
 }
 if(e.system==="CRYPTO"){
  const x=e.crypto;if(!x)reasons.push("Crypto venue, funding and liquidation evidence missing");
  else {if(!x.venueHealthy)reasons.push("Crypto venue health is degraded");if(!finite(x.fundingCostBps)||x.fundingCostBps>p.maxCryptoFundingCostBps)reasons.push("Crypto funding cost exceeds the strategy edge");if(!finite(x.liquidationBufferPct)||x.liquidationBufferPct<p.minCryptoLiquidationBufferPct)reasons.push("Crypto liquidation buffer is inadequate");}
 }
 if(e.system==="SHARES_STOCKS"||e.system==="ETF"||e.system==="INDEX"){
  const x=e.stocks;if(!x)reasons.push("Equity/index session, earnings and corporate-action evidence missing");
  else {if(!x.venueOpen)reasons.push("Equity/index venue is closed");if(x.earningsBlackout)reasons.push("Earnings blackout is active");if(!x.corporateActionsCurrent)reasons.push("Corporate-action or constituent data is stale");}
 }
 if(["PRECIOUS_METALS","ENERGY","AGRICULTURE"].includes(e.system)){
  const x=e.commodity;if(!x)reasons.push("Commodity inventory, delivery and expiry evidence missing");
  else {if(!x.inventoryCurrent||!x.deliveryTermsKnown||!x.expiryKnown)reasons.push("Commodity inventory, delivery or expiry evidence is incomplete");}
 }
 return done(reasons.length?"WAIT":"ELIGIBLE_FOR_REVIEW",netEdge,ratio);
}
