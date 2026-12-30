import type {AssetClass} from "./instruments.ts";

export type EvidenceSeverity="INFO"|"CAUTION"|"BLOCK";
export interface EvidenceFinding {code:string;severity:EvidenceSeverity;message:string}
export interface EvidenceEnvelope {symbol:string;observedAt:number;now:number;maxAgeMs:number;sourceGroups:string[];eventRiskScore?:number;volatilityDislocationPct?:number}
export type SpecialistMarketEvidence =
 | {assetClass:"FOREX";baseCurrency:string;quoteCurrency:string;centralBankRateDifferentialPct:number;nextRelevantEventAt?:number;rolloverCostKnown:boolean;sessionLiquidityScore:number;currencyExposureKnown:boolean}
 | {assetClass:"CRYPTO";venueHealthy:boolean;withdrawalsHealthy:boolean;spotPerpBasisPct:number;fundingRatePct:number;orderBookDepthUsd:number;onChainActivityScore:number;tokenUnlockRiskScore:number;contractAndNetworkVerified:boolean;custodyConcentrationPct:number}
 | {assetClass:"PRECIOUS_METAL";realYieldChangeBps:number;usdStrengthScore:number;centralBankDemandKnown:boolean;spotFuturesBasisBps:number;sessionLiquidityScore:number}
 | {assetClass:"ENERGY";inventorySurprisePct:number;productionDisruptionScore:number;weatherSupplyRiskScore:number;curveFrontBackSpread:number;deliveryTermsVerified:boolean;expiryAndNoticeDatesKnown:boolean}
 | {assetClass:"AGRICULTURE";cropConditionScore:number;weatherAnomalyScore:number;inventoryToUsePct:number;seasonalityYears:number;tradePolicyRiskScore:number;deliveryTermsVerified:boolean}
 | {assetClass:"INDIVIDUAL_STOCK";revenueGrowthPct:number;freeCashFlow:number;debtToEquity:number;earningsAt:number;filingsCurrent:boolean;corporateActionsCurrent:boolean;sectorRelativeStrengthPct:number;shortBorrowAvailable:boolean}
 | {assetClass:"ETF";navPremiumDiscountPct:number;trackingDifferencePct:number;fundFlowPct:number;underlyingLiquidityScore:number;holdingsCurrent:boolean;creationRedemptionHealthy:boolean}
 | {assetClass:"INDEX";advanceDeclineRatio:number;constituentBreadthPct:number;topConstituentConcentrationPct:number;cashFuturesBasisBps:number;auctionOrHaltRiskScore:number}
 | {assetClass:"BOND";yieldPct:number;durationYears:number;convexity:number;creditSpreadBps:number;issuerCreditScore:number;curveSlopeBps:number;settlementVerified:boolean}
 | {assetClass:"FUTURE";basisBps:number;openInterest:number;rollDays:number;firstNoticeDate?:number;deliveryEligible:boolean;variationMarginStressPct:number;curveShape:"CONTANGO"|"BACKWARDATION"|"FLAT"}
 | {assetClass:"OPTION";impliedVolatilityPct:number;realisedVolatilityPct:number;ivPercentile:number;putCallSkew:number;delta:number;gamma:number;vega:number;theta:number;daysToExpiry:number;exerciseStyle:"AMERICAN"|"EUROPEAN";assignmentRiskKnown:boolean};

export interface SpecialistEvidencePolicy {minimumSourceGroups:number;maxAgeMs:number;maxEventRiskScore:number;maxConcentrationPct:number;maxVolatilityDislocationPct:number;minimumLiquidityScore:number}
export interface SpecialistEvidenceAssessment {assetClass:AssetClass;symbol:string;readyForAnalysis:boolean;findings:EvidenceFinding[];sourceGroups:number;observedAt:number;orderAuthorised:false}

const score=(x:number)=>Number.isFinite(x)&&x>=0&&x<=100;
const finite=(...xs:number[])=>xs.every(Number.isFinite);
export function assessSpecialistMarketEvidence(envelope:EvidenceEnvelope,e:SpecialistMarketEvidence,p:SpecialistEvidencePolicy):SpecialistEvidenceAssessment{
 const findings:EvidenceFinding[]=[];
 const add=(code:string,severity:EvidenceSeverity,message:string)=>findings.push({code,severity,message});
 const block=(code:string,message:string)=>add(code,"BLOCK",message);
 const caution=(code:string,message:string)=>add(code,"CAUTION",message);
 const base=envelope&&typeof envelope.symbol==="string"&&envelope.symbol.trim()&&finite(envelope.observedAt,envelope.now,envelope.maxAgeMs)&&envelope.maxAgeMs>0&&envelope.observedAt<=envelope.now&&envelope.now-envelope.observedAt<=envelope.maxAgeMs;
 if(!base)block("INVALID_OR_STALE_ENVELOPE","Evidence identity, timestamp or freshness is invalid");
 if(envelope&&p&&Number.isFinite(envelope.now-envelope.observedAt)&&envelope.now-envelope.observedAt>p.maxAgeMs)block("POLICY_FRESHNESS_EXCEEDED","Evidence exceeds the specialist policy freshness limit");
 if(envelope?.eventRiskScore!==undefined&&(!Number.isFinite(envelope.eventRiskScore)||envelope.eventRiskScore<0||envelope.eventRiskScore>100||envelope.eventRiskScore>(p?.maxEventRiskScore??0)))block("EVENT_RISK_EXCEEDED","Market event risk exceeds policy or is invalid");
 if(envelope?.volatilityDislocationPct!==undefined&&(!Number.isFinite(envelope.volatilityDislocationPct)||envelope.volatilityDislocationPct<0||envelope.volatilityDislocationPct>(p?.maxVolatilityDislocationPct??0)))caution("VOLATILITY_DISLOCATION","Volatility is unusually dislocated from its reference regime");
 const groups=Array.isArray(envelope?.sourceGroups)?envelope.sourceGroups.filter(x=>typeof x==="string"&&x.trim()):[];
 if(new Set(groups).size!==groups.length)block("DUPLICATE_SOURCE_GROUP","Duplicate source groups cannot count as independent confirmation");
 if(!p||!finite(p.minimumSourceGroups,p.maxAgeMs,p.maxEventRiskScore,p.maxConcentrationPct,p.maxVolatilityDislocationPct,p.minimumLiquidityScore)||p.minimumSourceGroups<1||p.maxAgeMs<=0||p.maxEventRiskScore<0||p.maxEventRiskScore>100||p.maxConcentrationPct<0||p.maxConcentrationPct>100||p.maxVolatilityDislocationPct<0||p.minimumLiquidityScore<0||p.minimumLiquidityScore>100)block("INVALID_POLICY","Specialist evidence policy is invalid");
 if(groups.length<(p?.minimumSourceGroups??1))block("INSUFFICIENT_INDEPENDENT_GROUPS","Independent evidence groups are insufficient");
 if(!e||!envelope)block("INVALID_SPECIALIST_EVIDENCE","Specialist evidence is missing");
 if(e&&envelope){
  const n=(...xs:number[])=>{if(!finite(...xs))block("NON_FINITE_DOMAIN_EVIDENCE","One or more specialist market measurements are not finite");};
  switch(e.assetClass){
   case "FOREX":
    n(e.centralBankRateDifferentialPct,e.sessionLiquidityScore);if(!/^[A-Z]{3}$/.test(e.baseCurrency)||!/^[A-Z]{3}$/.test(e.quoteCurrency)||e.baseCurrency===e.quoteCurrency)block("INVALID_CURRENCY_PAIR","Forex base and quote currencies are invalid");
    if(!e.rolloverCostKnown||!e.currencyExposureKnown)block("MISSING_FX_COST_OR_EXPOSURE","Rollover cost and currency exposure must be known");
    if(!score(e.sessionLiquidityScore)||(e.sessionLiquidityScore<(p?.minimumLiquidityScore??0)))caution("FX_LIQUIDITY_BELOW_POLICY","Forex session liquidity is below policy");
    if(!score(e.sessionLiquidityScore))block("INVALID_SESSION_LIQUIDITY","Forex session liquidity score is invalid");
    if(e.nextRelevantEventAt!==undefined&&(!Number.isFinite(e.nextRelevantEventAt)||e.nextRelevantEventAt<0))block("INVALID_EVENT_TIME","Forex event timestamp is invalid");
    break;
   case "CRYPTO":
    n(e.spotPerpBasisPct,e.fundingRatePct,e.orderBookDepthUsd,e.onChainActivityScore,e.tokenUnlockRiskScore,e.custodyConcentrationPct);
    if(!e.venueHealthy||!e.withdrawalsHealthy||!e.contractAndNetworkVerified)block("CRYPTO_VENUE_OR_PROTOCOL_RISK","Venue, withdrawals or token/network verification failed");
    if(e.orderBookDepthUsd<=0||!score(e.onChainActivityScore)||!score(e.tokenUnlockRiskScore)||!score(e.custodyConcentrationPct))block("INVALID_CRYPTO_MICROSTRUCTURE","Crypto depth, network or concentration evidence is invalid");
    if(e.custodyConcentrationPct>(p?.maxConcentrationPct??0))caution("CRYPTO_CUSTODY_CONCENTRATION","Custody or venue concentration exceeds policy");
    break;
   case "PRECIOUS_METAL":
    n(e.realYieldChangeBps,e.usdStrengthScore,e.spotFuturesBasisBps,e.sessionLiquidityScore);
    if(!e.centralBankDemandKnown||!score(e.sessionLiquidityScore))block("METAL_MACRO_OR_LIQUIDITY_MISSING","Central-bank demand or session liquidity evidence is missing");
    if(e.sessionLiquidityScore<(p?.minimumLiquidityScore??0))caution("METAL_LIQUIDITY_BELOW_POLICY","Metal session liquidity is below policy");
    break;
   case "ENERGY":
    n(e.inventorySurprisePct,e.productionDisruptionScore,e.weatherSupplyRiskScore,e.curveFrontBackSpread);
    if(!e.deliveryTermsVerified||!e.expiryAndNoticeDatesKnown)block("ENERGY_CONTRACT_UNVERIFIED","Energy delivery or expiry/notice dates are unverified");
    if(!score(e.productionDisruptionScore)||!score(e.weatherSupplyRiskScore))block("INVALID_ENERGY_SHOCK_SCORE","Energy supply shock scores must be between 0 and 100");
    break;
   case "AGRICULTURE":
    n(e.cropConditionScore,e.weatherAnomalyScore,e.inventoryToUsePct,e.seasonalityYears,e.tradePolicyRiskScore);
    if(!e.deliveryTermsVerified||!score(e.cropConditionScore)||!score(e.weatherAnomalyScore)||!score(e.tradePolicyRiskScore)||e.seasonalityYears<5)block("AGRI_EVIDENCE_INSUFFICIENT","Agricultural evidence or multi-year seasonal history is insufficient");
    break;
   case "INDIVIDUAL_STOCK":
    n(e.revenueGrowthPct,e.freeCashFlow,e.debtToEquity,e.earningsAt,e.sectorRelativeStrengthPct);
    if(!e.filingsCurrent||!e.corporateActionsCurrent)block("EQUITY_FILINGS_OR_ACTIONS_STALE","Current filings and corporate actions are required");
    if(e.debtToEquity<0)block("INVALID_BALANCE_SHEET","Debt-to-equity cannot be negative");
    if(!e.shortBorrowAvailable)caution("SHORT_BORROW_UNAVAILABLE","Short exposure must not be proposed without verified borrow");
    if(e.earningsAt>envelope.now&&e.earningsAt-envelope.now<86_400_000)caution("EARNINGS_NEAR","Earnings event is within 24 hours");
    break;
   case "ETF":
    n(e.navPremiumDiscountPct,e.trackingDifferencePct,e.fundFlowPct,e.underlyingLiquidityScore);
    if(!e.holdingsCurrent||!e.creationRedemptionHealthy)block("ETF_BASKET_OR_CREATION_RISK","ETF holdings or creation/redemption mechanism is unverified");
    if(!score(e.underlyingLiquidityScore))block("ETF_UNDERLYING_LIQUIDITY_INVALID","ETF underlying liquidity score is invalid");
    break;
   case "INDEX":
    n(e.advanceDeclineRatio,e.constituentBreadthPct,e.topConstituentConcentrationPct,e.cashFuturesBasisBps,e.auctionOrHaltRiskScore);
    if(!score(e.constituentBreadthPct)||!score(e.topConstituentConcentrationPct)||!score(e.auctionOrHaltRiskScore))block("INDEX_BREADTH_OR_CONCENTRATION_INVALID","Index breadth, concentration or halt-risk score is invalid");
    if(e.topConstituentConcentrationPct>(p?.maxConcentrationPct??0))caution("INDEX_CONCENTRATION_HIGH","Index is dominated by a small number of constituents");
    break;
   case "BOND":
    n(e.yieldPct,e.durationYears,e.convexity,e.creditSpreadBps,e.issuerCreditScore,e.curveSlopeBps);
    if(e.durationYears<=0||e.creditSpreadBps<0||!score(e.issuerCreditScore)||!e.settlementVerified)block("BOND_CREDIT_OR_SETTLEMENT_UNSAFE","Bond duration, credit or settlement evidence is invalid");
    break;
   case "FUTURE":
    n(e.basisBps,e.openInterest,e.rollDays,e.variationMarginStressPct);
    if(e.openInterest<=0||e.rollDays<0||!e.deliveryEligible)block("FUTURE_ROLL_OR_DELIVERY_RISK","Futures open interest, roll or delivery eligibility is unsafe");
    if(e.firstNoticeDate!==undefined&&(!Number.isFinite(e.firstNoticeDate)||e.firstNoticeDate<=envelope.now))block("FIRST_NOTICE_DATE_INVALID","First notice date is invalid or has passed");
    break;
   case "OPTION":
    n(e.impliedVolatilityPct,e.realisedVolatilityPct,e.ivPercentile,e.putCallSkew,e.delta,e.gamma,e.vega,e.theta,e.daysToExpiry);
    if(e.impliedVolatilityPct<0||e.realisedVolatilityPct<0||!score(e.ivPercentile)||Math.abs(e.delta)>1||e.gamma<0||e.vega<0||e.daysToExpiry<0)block("OPTION_GREEKS_OR_VOLATILITY_INVALID","Option volatility, Greeks or expiry evidence is invalid");
    if(!e.assignmentRiskKnown)block("OPTION_ASSIGNMENT_UNKNOWN","Exercise and assignment risk must be known");
    if(e.daysToExpiry<=1)caution("OPTION_EXPIRY_NEAR","Option is at or near expiry; pin and gamma risk need explicit controls");
    break;
  }
 }
 return {assetClass:e?.assetClass??"FOREX",symbol:envelope?.symbol??"",readyForAnalysis:!findings.some(x=>x.severity==="BLOCK"),findings,sourceGroups:groups.length,observedAt:envelope?.observedAt??0,orderAuthorised:false};
}
