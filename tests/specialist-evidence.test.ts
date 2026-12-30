import test from "node:test";
import assert from "node:assert/strict";
import {assessSpecialistMarketEvidence,type SpecialistMarketEvidence} from "../src/market/specialist-evidence.ts";
const now=1_800_000_000_000;
const envelope={symbol:"TEST",observedAt:now-1000,now,maxAgeMs:10_000,sourceGroups:["exchange-feed","independent-reference"],eventRiskScore:10,volatilityDislocationPct:5};
const policy={minimumSourceGroups:2,maxAgeMs:5000,maxEventRiskScore:40,maxConcentrationPct:60,maxVolatilityDislocationPct:30,minimumLiquidityScore:50};
const cases:SpecialistMarketEvidence[]=[
 {assetClass:"FOREX",baseCurrency:"EUR",quoteCurrency:"USD",centralBankRateDifferentialPct:1.5,rolloverCostKnown:true,sessionLiquidityScore:90,currencyExposureKnown:true},
 {assetClass:"CRYPTO",venueHealthy:true,withdrawalsHealthy:true,spotPerpBasisPct:0.2,fundingRatePct:0.01,orderBookDepthUsd:1000000,onChainActivityScore:80,tokenUnlockRiskScore:10,contractAndNetworkVerified:true,custodyConcentrationPct:30},
 {assetClass:"PRECIOUS_METAL",realYieldChangeBps:-2,usdStrengthScore:40,centralBankDemandKnown:true,spotFuturesBasisBps:2,sessionLiquidityScore:85},
 {assetClass:"ENERGY",inventorySurprisePct:-1,productionDisruptionScore:10,weatherSupplyRiskScore:20,curveFrontBackSpread:0.5,deliveryTermsVerified:true,expiryAndNoticeDatesKnown:true},
 {assetClass:"AGRICULTURE",cropConditionScore:70,weatherAnomalyScore:20,inventoryToUsePct:25,seasonalityYears:10,tradePolicyRiskScore:10,deliveryTermsVerified:true},
 {assetClass:"INDIVIDUAL_STOCK",revenueGrowthPct:8,freeCashFlow:100000,debtToEquity:0.5,earningsAt:now+10*86_400_000,filingsCurrent:true,corporateActionsCurrent:true,sectorRelativeStrengthPct:3,shortBorrowAvailable:true},
 {assetClass:"ETF",navPremiumDiscountPct:0.1,trackingDifferencePct:0.2,fundFlowPct:1,underlyingLiquidityScore:90,holdingsCurrent:true,creationRedemptionHealthy:true},
 {assetClass:"INDEX",advanceDeclineRatio:1.2,constituentBreadthPct:65,topConstituentConcentrationPct:30,cashFuturesBasisBps:2,auctionOrHaltRiskScore:10},
 {assetClass:"BOND",yieldPct:4,durationYears:5,convexity:30,creditSpreadBps:100,issuerCreditScore:80,curveSlopeBps:50,settlementVerified:true},
 {assetClass:"FUTURE",basisBps:5,openInterest:10000,rollDays:20,deliveryEligible:true,variationMarginStressPct:10,curveShape:"CONTANGO"},
 {assetClass:"OPTION",impliedVolatilityPct:25,realisedVolatilityPct:20,ivPercentile:60,putCallSkew:2,delta:0.5,gamma:0.1,vega:0.2,theta:-0.05,daysToExpiry:30,exerciseStyle:"EUROPEAN",assignmentRiskKnown:true}
];
test("all eleven asset-class specialist evidence engines accept complete valid evidence",()=>{
 for(const evidence of cases){const result=assessSpecialistMarketEvidence(envelope,evidence,policy);assert.equal(result.readyForAnalysis,true,evidence.assetClass+":"+JSON.stringify(result.findings));assert.equal(result.orderAuthorised,false);}
});
test("stale data, duplicate providers and excessive event risk fail closed",()=>{
 assert.equal(assessSpecialistMarketEvidence({...envelope,observedAt:now-20_000},cases[0],policy).readyForAnalysis,false);
 assert.equal(assessSpecialistMarketEvidence({...envelope,sourceGroups:["same","same"]},cases[0],policy).readyForAnalysis,false);
 assert.equal(assessSpecialistMarketEvidence({...envelope,eventRiskScore:90},cases[0],policy).readyForAnalysis,false);
});
function byClass<K extends SpecialistMarketEvidence["assetClass"]>(assetClass:K):Extract<SpecialistMarketEvidence,{assetClass:K}>{return cases.find((x)=>x.assetClass===assetClass) as Extract<SpecialistMarketEvidence,{assetClass:K}>;}
test("specialist engines reject missing contract, custody and corporate-action safeguards",()=>{
 assert.equal(assessSpecialistMarketEvidence(envelope,{...byClass("CRYPTO"),withdrawalsHealthy:false},policy).readyForAnalysis,false);
 assert.equal(assessSpecialistMarketEvidence(envelope,{...byClass("ENERGY"),deliveryTermsVerified:false},policy).readyForAnalysis,false);
 assert.equal(assessSpecialistMarketEvidence(envelope,{...byClass("INDIVIDUAL_STOCK"),corporateActionsCurrent:false},policy).readyForAnalysis,false);
 assert.equal(assessSpecialistMarketEvidence(envelope,{...byClass("OPTION"),assignmentRiskKnown:false},policy).readyForAnalysis,false);
});
test("agricultural seasonality requires multi-year evidence and bonds require settlement evidence",()=>{
 assert.equal(assessSpecialistMarketEvidence(envelope,{...byClass("AGRICULTURE"),seasonalityYears:2},policy).readyForAnalysis,false);
 assert.equal(assessSpecialistMarketEvidence(envelope,{...byClass("BOND"),settlementVerified:false},policy).readyForAnalysis,false);
});
