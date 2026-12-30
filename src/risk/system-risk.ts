export type TradingSystem =
 | "FOREX" | "BINARY_OPTIONS" | "SPORTS_BETTING" | "CRYPTO" | "SHARES_STOCKS"
 | "ETF" | "INDEX" | "PRECIOUS_METALS" | "ENERGY" | "AGRICULTURE"
 | "BONDS" | "FUTURES" | "OPTIONS";

export interface SystemRiskPolicy {
 maxSingleExposurePct:number;
 maxDailyLossPct:number;
 maxDrawdownPct:number;
 maxConsecutiveLosses:number;
 maxLeverage:number;
 maxSpreadPct:number;
 maxSlippagePct:number;
 minLiquidityScore:number;
 maxEventRiskScore:number;
 maxFundingRatePct:number;
 minLiquidationBufferPct:number;
 minPayoutRatio:number;
 minExpirySeconds:number;
 maxStakePct:number;
 maxCorrelationExposurePct:number;
}
export interface SystemRiskEvidence {
 observedAt:number;
 now:number;
 /** Canonical instrument symbol; BTC-specific evidence is mandatory for Bitcoin instruments. */
 assetSymbol?:string;
 exposurePct:number;
 dailyLossPct:number;
 drawdownPct:number;
 consecutiveLosses:number;
 leverage:number;
 spreadPct:number;
 slippagePct:number;
 liquidityScore:number;
 eventRiskScore:number;
 /** System-specific checks must be supplied by the matching adapter. */
 forex?:{sessionOpen:boolean; macroBlackout:boolean; weekendGapRisk:boolean; rolloverCostKnown:boolean; marginLevelPct:number};
 binary?:{providerAuthorised:boolean; jurisdictionPermitted:boolean; payoutRatio:number; expirySeconds:number; maxLossKnown:boolean; priceFeedIndependent:boolean};
 betting?:{operatorAuthorised:boolean; jurisdictionPermitted:boolean; eventVerified:boolean; oddsVerified:boolean; marketSuspended:boolean; stakePct:number; eventIntegrityScore:number};
 crypto?:{venueHealthy:boolean; withdrawalsHealthy:boolean; fundingRatePct:number; liquidationBufferPct:number; custodyRiskScore:number; contractRiskVerified:boolean};
 bitcoin?:{issuanceAndHalvingDataCurrent:boolean; networkHealthScore:number; hashrateTrendHealthy:boolean; minerFlowRiskScore:number; spotPerpBasisPct:number; exchangeConcentrationPct:number};
 stocks?:{venueOpen:boolean; tradingHalted:boolean; corporateActionsCurrent:boolean; earningsBlackout:boolean; borrowVerified:boolean};
 etf?:{venueOpen:boolean;tradingHalted:boolean;navPremiumDiscountPct:number;trackingDifferencePct:number;holdingsCurrent:boolean;creationRedemptionHealthy:boolean;underlyingLiquidityScore:number};
 index?:{venueOpen:boolean;volatilityHalted:boolean;advanceDeclineRatio:number;constituentBreadthPct:number;topConstituentConcentrationPct:number;cashFuturesBasisPct:number};
 metals?:{sessionOpen:boolean;realYieldDataCurrent:boolean;centralBankDemandKnown:boolean;spotFuturesBasisPct:number;contractVerified:boolean;deliveryKnown:boolean};
 derivatives?:{contractVerified:boolean; expiryKnown:boolean; settlementKnown:boolean; marginStressPct:number};
 futures?:{contractVerified:boolean;expiryKnown:boolean;firstNoticeDateKnown:boolean;settlementKnown:boolean;deliveryEligible:boolean;openInterest:number;rollDays:number;variationMarginStressPct:number};
 options?:{contractVerified:boolean;expiryKnown:boolean;settlementKnown:boolean;exerciseStyleKnown:boolean;assignmentRiskKnown:boolean;impliedVolatilityPct:number;liquidityScore:number;maxLossKnown:boolean;marginStressPct:number};
 bonds?:{issuerCreditVerified:boolean; durationStressPct:number; settlementKnown:boolean};
 commodity?:{inventoryCurrent:boolean; deliveryKnown:boolean; expiryKnown:boolean; weatherOrSupplyShock:boolean; weatherDataCurrent?:boolean; cropReportCurrent?:boolean; seasonalityYears?:number; productionDisruptionScore?:number};
}
export interface SystemRiskAssessment {
 system:TradingSystem;
 status:"CLEAR"|"PAUSE_SYSTEM"|"HALT_ACCOUNT";
 reasons:string[];
 requiredEvidence:string[];
 permittedToPrepare:false;
 permittedToExecute:false;
}
const systems:TradingSystem[]=["FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX","PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"];
const finite=(v:number)=>Number.isFinite(v);
const checks:Record<TradingSystem,(e:SystemRiskEvidence,p:SystemRiskPolicy,r:string[])=>void>={
 FOREX:(e,p,r)=>{const x=e.forex;if(!x){r.push("Forex session, macro, rollover and margin evidence missing");return;}if(!x.sessionOpen)r.push("Forex session is closed");if(x.macroBlackout)r.push("Forex high-impact macro blackout");if(x.weekendGapRisk)r.push("Forex weekend gap risk");if(!x.rolloverCostKnown)r.push("Forex rollover/swap cost unknown");if(!finite(x.marginLevelPct)||x.marginLevelPct<=0)r.push("Forex margin level invalid");},
 BINARY_OPTIONS:(e,p,r)=>{const x=e.binary;if(!x){r.push("Binary option payout, expiry and provider evidence missing");return;}if(!x.providerAuthorised||!x.jurisdictionPermitted)r.push("Binary options provider or jurisdiction not verified");if(!x.maxLossKnown)r.push("Binary option maximum loss unknown");if(!x.priceFeedIndependent)r.push("Binary option price feed independence unverified");if(!finite(x.payoutRatio)||x.payoutRatio<p.minPayoutRatio)r.push("Binary option payout ratio below configured minimum");if(!finite(x.expirySeconds)||x.expirySeconds<p.minExpirySeconds)r.push("Binary option expiry outside configured minimum");},
 SPORTS_BETTING:(e,p,r)=>{const x=e.betting;if(!x){r.push("Betting operator, event and odds evidence missing");return;}if(!x.operatorAuthorised||!x.jurisdictionPermitted)r.push("Betting operator or jurisdiction not verified");if(!x.eventVerified||!x.oddsVerified)r.push("Betting event or odds not independently verified");if(x.marketSuspended)r.push("Betting market is suspended");if(!finite(x.eventIntegrityScore)||x.eventIntegrityScore< p.minLiquidityScore)r.push("Betting event integrity below policy");if(!finite(x.stakePct)||x.stakePct>p.maxStakePct)r.push("Betting stake exceeds configured cap");},
 CRYPTO:(e,p,r)=>{const x=e.crypto;if(!x){r.push("Crypto venue, custody, funding and liquidation evidence missing");return;}if(!x.venueHealthy||!x.withdrawalsHealthy)r.push("Crypto venue or withdrawal health is degraded");if(!x.contractRiskVerified)r.push("Crypto token/contract risk is unverified");if(!finite(x.fundingRatePct)||Math.abs(x.fundingRatePct)>p.maxFundingRatePct)r.push("Crypto funding rate exceeds policy");if(!finite(x.liquidationBufferPct)||x.liquidationBufferPct<p.minLiquidationBufferPct)r.push("Crypto liquidation buffer is too small");if(!finite(x.custodyRiskScore)||x.custodyRiskScore>p.maxEventRiskScore)r.push("Crypto custody/counterparty risk exceeds policy");if((e.assetSymbol??"").toUpperCase().startsWith("BTC")){const b=e.bitcoin;if(!b){r.push("Bitcoin issuance, network, miner-flow, basis and exchange-concentration evidence missing");return;}if(!b.issuanceAndHalvingDataCurrent||!b.hashrateTrendHealthy)r.push("Bitcoin issuance/halving or network hash-rate evidence is stale or degraded");if(!finite(b.networkHealthScore)||b.networkHealthScore<p.minLiquidityScore)r.push("Bitcoin network health below policy");if(!finite(b.minerFlowRiskScore)||b.minerFlowRiskScore>p.maxEventRiskScore)r.push("Bitcoin miner-flow risk exceeds policy");if(!finite(b.spotPerpBasisPct)||Math.abs(b.spotPerpBasisPct)>p.maxFundingRatePct)r.push("Bitcoin spot/perpetual basis exceeds policy");if(!finite(b.exchangeConcentrationPct)||b.exchangeConcentrationPct>p.maxCorrelationExposurePct)r.push("Bitcoin exchange concentration exceeds policy");}},
 SHARES_STOCKS:(e,p,r)=>{const x=e.stocks;if(!x){r.push("Stock venue, halt, corporate-action and earnings evidence missing");return;}if(!x.venueOpen||x.tradingHalted)r.push("Stock venue closed or security halted");if(!x.corporateActionsCurrent)r.push("Stock corporate-action data stale");if(x.earningsBlackout)r.push("Stock earnings blackout active");if(!x.borrowVerified)r.push("Stock borrow/short availability unverified");},
 ETF:(e,p,r)=>{const x=e.etf;if(!x){r.push("ETF venue, NAV, holdings, liquidity and creation/redemption evidence missing");return;}if(!x.venueOpen||x.tradingHalted)r.push("ETF venue closed or trading halted");if(!x.holdingsCurrent||!x.creationRedemptionHealthy)r.push("ETF holdings or creation/redemption mechanism is not current/healthy");if(!finite(x.navPremiumDiscountPct)||Math.abs(x.navPremiumDiscountPct)>p.maxSpreadPct*10)r.push("ETF NAV premium/discount exceeds policy");if(!finite(x.trackingDifferencePct)||Math.abs(x.trackingDifferencePct)>p.maxSlippagePct*10)r.push("ETF tracking difference exceeds policy");if(!finite(x.underlyingLiquidityScore)||x.underlyingLiquidityScore<p.minLiquidityScore)r.push("ETF underlying liquidity below policy");},
 INDEX:(e,p,r)=>{const x=e.index;if(!x){r.push("Index venue, volatility halt, breadth and concentration evidence missing");return;}if(!x.venueOpen||x.volatilityHalted)r.push("Index venue closed or volatility halted");if(!finite(x.advanceDeclineRatio)||x.advanceDeclineRatio<0||!finite(x.constituentBreadthPct)||x.constituentBreadthPct<0||x.constituentBreadthPct>100)r.push("Index breadth evidence invalid");if(!finite(x.topConstituentConcentrationPct)||x.topConstituentConcentrationPct<0||x.topConstituentConcentrationPct>p.maxCorrelationExposurePct)r.push("Index constituent concentration exceeds policy");if(!finite(x.cashFuturesBasisPct)||Math.abs(x.cashFuturesBasisPct)>p.maxSpreadPct*10)r.push("Index cash/futures basis exceeds policy");},
 PRECIOUS_METALS:(e,p,r)=>{const x=e.metals;if(!x){r.push("Metal session, real-yield, central-bank, basis and contract evidence missing");return;}if(!x.sessionOpen||!x.realYieldDataCurrent||!x.centralBankDemandKnown)r.push("Metal session or macro demand evidence is unavailable");if(!x.contractVerified||!x.deliveryKnown)r.push("Metal contract or delivery terms unverified");if(!finite(x.spotFuturesBasisPct)||Math.abs(x.spotFuturesBasisPct)>p.maxSpreadPct*10)r.push("Metal spot/futures basis exceeds policy");},
 ENERGY:(e,p,r)=>{const x=e.commodity;if(!x){r.push("Energy inventory, supply, delivery and expiry evidence missing");return;}if(!x.inventoryCurrent||x.weatherDataCurrent===false)r.push("Energy inventory or weather evidence stale");if(!x.expiryKnown||!x.deliveryKnown)r.push("Energy expiry/delivery restriction unresolved");if(x.weatherOrSupplyShock)r.push("Energy supply/weather shock flag active");if(x.productionDisruptionScore!==undefined&&(!finite(x.productionDisruptionScore)||x.productionDisruptionScore>p.maxEventRiskScore))r.push("Energy production disruption exceeds policy");},
 AGRICULTURE:(e,p,r)=>{const x=e.commodity;if(!x){r.push("Agriculture crop, weather, inventory and delivery evidence missing");return;}if(!x.inventoryCurrent||x.cropReportCurrent===false||x.weatherDataCurrent===false)r.push("Crop, weather or inventory report stale");if(!x.expiryKnown||!x.deliveryKnown)r.push("Agriculture expiry/delivery terms unknown");if(x.weatherOrSupplyShock)r.push("Agriculture weather/supply shock flag active");if(x.seasonalityYears!==undefined&&(!finite(x.seasonalityYears)||x.seasonalityYears<5))r.push("Agriculture seasonal history is insufficient");},
 BONDS:(e,p,r)=>{const x=e.bonds;if(!x){r.push("Bond issuer, duration and settlement evidence missing");return;}if(!x.issuerCreditVerified||!x.settlementKnown)r.push("Bond credit or settlement evidence unverified");if(!finite(x.durationStressPct)||x.durationStressPct>p.maxEventRiskScore)r.push("Bond duration stress exceeds policy");},
 FUTURES:(e,p,r)=>{const x=e.futures;if(!x){r.push("Futures contract, first notice, delivery, open interest and margin evidence missing");return;}if(!x.contractVerified||!x.expiryKnown||!x.firstNoticeDateKnown||!x.settlementKnown||!x.deliveryEligible)r.push("Futures contract/expiry/notice/settlement/delivery unverified");if(!finite(x.openInterest)||x.openInterest<=0||!finite(x.rollDays)||x.rollDays<0)r.push("Futures open interest or roll schedule invalid");if(!finite(x.variationMarginStressPct)||x.variationMarginStressPct>p.maxEventRiskScore)r.push("Futures variation-margin stress exceeds policy");},
 OPTIONS:(e,p,r)=>{const x=e.options;if(!x){r.push("Options contract, exercise, assignment, volatility, liquidity and max-loss evidence missing");return;}if(!x.contractVerified||!x.expiryKnown||!x.settlementKnown||!x.exerciseStyleKnown||!x.assignmentRiskKnown||!x.maxLossKnown)r.push("Options contract/expiry/settlement/exercise/assignment/maximum loss unverified");if(!finite(x.impliedVolatilityPct)||x.impliedVolatilityPct<0||!finite(x.liquidityScore)||x.liquidityScore<p.minLiquidityScore)r.push("Options implied volatility or liquidity evidence invalid");if(!finite(x.marginStressPct)||x.marginStressPct>p.maxEventRiskScore)r.push("Options margin stress exceeds policy");}
};
export function assessSystemRisk(system:TradingSystem,e:SystemRiskEvidence,p:SystemRiskPolicy):SystemRiskAssessment{
 const reasons:string[]=[];const requiredEvidence:string[]=[];
 const out=(status:SystemRiskAssessment["status"]):SystemRiskAssessment=>({system,status,reasons:[...new Set(reasons)],requiredEvidence,permittedToPrepare:false,permittedToExecute:false});
 if(!systems.includes(system)||!e||!p){reasons.push("System risk input or policy missing");return out("HALT_ACCOUNT");}
 const nums=[e.observedAt,e.now,e.exposurePct,e.dailyLossPct,e.drawdownPct,e.consecutiveLosses,e.leverage,e.spreadPct,e.slippagePct,e.liquidityScore,e.eventRiskScore,p.maxSingleExposurePct,p.maxDailyLossPct,p.maxDrawdownPct,p.maxConsecutiveLosses,p.maxLeverage,p.maxSpreadPct,p.maxSlippagePct,p.minLiquidityScore,p.maxEventRiskScore,p.maxFundingRatePct,p.minLiquidationBufferPct,p.minPayoutRatio,p.minExpirySeconds,p.maxStakePct,p.maxCorrelationExposurePct];
 if(!nums.every(finite)||e.observedAt>e.now||e.now-e.observedAt>30_000||e.exposurePct<0||e.dailyLossPct<0||e.drawdownPct<0||e.consecutiveLosses<0||!Number.isInteger(e.consecutiveLosses)||e.leverage<0||e.spreadPct<0||e.slippagePct<0||e.liquidityScore<0||e.liquidityScore>100||e.eventRiskScore<0||e.eventRiskScore>100||Object.values(p).some(v=>!finite(v)||v<0)||p.maxDrawdownPct<=0||p.maxDrawdownPct>100||p.maxConsecutiveLosses<1||p.maxLeverage<=0||p.minLiquidityScore>100||p.maxEventRiskScore>100||p.minPayoutRatio>1){
  reasons.push("System evidence or protected risk policy invalid, stale or out of range");return out("HALT_ACCOUNT");
 }
 if(e.drawdownPct>=p.maxDrawdownPct||e.dailyLossPct>=p.maxDailyLossPct){reasons.push("Account loss/drawdown hard limit reached");return out("HALT_ACCOUNT");}
 if(e.exposurePct>p.maxSingleExposurePct)reasons.push("System exposure exceeds its cap");
 if(e.consecutiveLosses>=p.maxConsecutiveLosses)reasons.push("System consecutive-loss threshold reached");
 if(e.leverage>p.maxLeverage)reasons.push("System leverage exceeds its ceiling");
 if(e.spreadPct>p.maxSpreadPct)reasons.push("Spread exceeds system policy");
 if(e.slippagePct>p.maxSlippagePct)reasons.push("Slippage exceeds system policy");
 if(e.liquidityScore<p.minLiquidityScore)reasons.push("Liquidity score below system minimum");
 if(e.eventRiskScore>p.maxEventRiskScore)reasons.push("Event risk exceeds system policy");
 const evidenceKey:Partial<Record<TradingSystem,string>>={FOREX:"forex",BINARY_OPTIONS:"binary",SPORTS_BETTING:"betting",CRYPTO:"crypto",SHARES_STOCKS:"stocks",ETF:"etf",INDEX:"index",PRECIOUS_METALS:"metals",ENERGY:"commodity",AGRICULTURE:"commodity",BONDS:"bonds",FUTURES:"futures",OPTIONS:"options"};
 const key=evidenceKey[system];
 if(key && (e as unknown as Record<string,unknown>)[key]===undefined) requiredEvidence.push(key+" specialist evidence object");
 if(system==="CRYPTO" && (e.assetSymbol??"").toUpperCase().startsWith("BTC") && e.bitcoin===undefined) requiredEvidence.push("bitcoin-specific issuance/network/miner-flow/basis/concentration evidence");
 checks[system](e,p,reasons);
 return out(reasons.length?"PAUSE_SYSTEM":"CLEAR");
}
