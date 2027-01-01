import test from "node:test";
import assert from "node:assert/strict";
import {assessMarketOpportunityForHorizon} from "../src/market/guarded-opportunity.ts";
import type {MarketOpportunityEvidence,MarketTimingPolicy} from "../src/market/opportunity-window.ts";
import type {TradeHorizonEvidence,TradeHorizonPolicy} from "../src/market/trade-horizon.ts";
const now=1_800_000_000_000;
const marketPolicy:MarketTimingPolicy={maxAgeMs:30000,minIndependentSources:2,maxSourceDivergenceBps:5,maxSpreadBps:8,minNetEdgeBps:3,minEdgeToCostRatio:2,minLiquidityScore:60,maxEventRiskScore:60,minModelAgreement:0.7,minOutOfSampleTrades:100,minOutOfSampleExpectancyR:0,maxVolatilityPercentile:90,minRewardRisk:2,maxCryptoFundingCostBps:2,minCryptoLiquidationBufferPct:25,minBinaryPayoutRatio:0.75,minBinaryExpirySeconds:60,minBettingOdds:1.2,maxBettingOdds:10};
const horizonPolicy:TradeHorizonPolicy={maxSignalAgeMs:3000,maxFeedLatencyMs:1000,maxExecutionLatencyMs:2000,maxRoundTripCostToMoveRatio:0.25,minimumNetEdgeBps:0.5,minimumIndependentSources:2,minimumBars:100};
const market:MarketOpportunityEvidence={system:"FOREX",symbol:"EURUSD",observedAt:now,now,regime:"TRENDING",regimeSupported:true,sessionOpen:true,independentSources:3,sourceDivergenceBps:1,spreadBps:1,expectedMoveBps:30,roundTripCostBps:4,slippageEstimateBps:2,liquidityScore:90,eventRiskScore:10,volatilityPercentile:50,strategyId:"fx-fast",strategyStage:"APPROVED",outOfSampleExpectancyR:0.2,outOfSampleTrades:250,recentLiveOrDemoExpectancyR:0.1,modelAgreement:0.85,stopDistanceBps:10,targetDistanceBps:25};
const horizon=(seconds:number):TradeHorizonEvidence=>({system:"FOREX",symbol:"EURUSD",analysisTimeframe:"1m",holdingPeriodSeconds:seconds,observedAt:now,now,feedLatencyMs:250,executionLatencyMs:500,expectedMoveBps:12,roundTripCostBps:1.5,estimatedSlippageBps:0.5,independentSources:3,marketOpen:true,venueSupportsDuration:true,strategyValidatedForHorizon:true});
test("combined market gate checks both the general opportunity and exact 1/4/5/10 minute horizon",()=>{for(const seconds of [60,240,300,600]){const r=assessMarketOpportunityForHorizon({market,marketPolicy,horizon:horizon(seconds),horizonPolicy});assert.equal(r.verdict,"ELIGIBLE_FOR_REVIEW");assert.equal(r.holdingPeriodSeconds,seconds);assert.equal(r.orderSubmitted,false);}});
test("combined gate vetoes horizon-specific stale feeds, cost failures and unvalidated strategies",()=>{assert.equal(assessMarketOpportunityForHorizon({market,marketPolicy,horizon:{...horizon(60),feedLatencyMs:1500},horizonPolicy}).verdict,"WAIT");assert.equal(assessMarketOpportunityForHorizon({market,marketPolicy,horizon:{...horizon(60),strategyValidatedForHorizon:false},horizonPolicy}).verdict,"WAIT");assert.equal(assessMarketOpportunityForHorizon({market,marketPolicy,horizon:{...horizon(60),expectedMoveBps:2},horizonPolicy}).verdict,"WAIT");});
test("combined gate blocks mixed-symbol or mixed-time evidence",()=>{assert.equal(assessMarketOpportunityForHorizon({market,marketPolicy,horizon:{...horizon(60),symbol:"GBPUSD"},horizonPolicy}).verdict,"BLOCK");assert.equal(assessMarketOpportunityForHorizon({market,marketPolicy,horizon:{...horizon(60),now:now+1},horizonPolicy}).verdict,"BLOCK");});
test("binary expiry mismatch remains a hard horizon veto",()=>{assert.equal(assessMarketOpportunityForHorizon({market:{...market,system:"BINARY_OPTIONS",binary:{payoutRatio:0.8,expirySeconds:60,settlementSourceVerified:true}},marketPolicy,horizon:{...horizon(60),system:"BINARY_OPTIONS",binaryExpirySeconds:300},horizonPolicy}).verdict,"WAIT");});

import {assessContextualMarketOpportunity} from "../src/market/guarded-opportunity.ts";
import type {AlignmentResult,TimeframeView} from "../src/market/multi-timeframe.ts";
const v=(timeframe:any,bias:any)=>({timeframe,bias,regime:"TRENDING",structure:{}} as TimeframeView);
const contextPolicy={minimumHigherTimeframes:2,minimumDirectionalAgreement:0.7,allowCountertrend:false,maximumHigherTimeframeDisagreement:0.25};
test("contextual opportunity gate requires higher timeframe agreement before review",()=>{
 const alignment={views:[v("M1","BULLISH"),v("H1","BULLISH"),v("H4","BULLISH"),v("D1","BULLISH")],alignment:"BULLISH",score:1,reasons:[]} as AlignmentResult;
 const r=assessContextualMarketOpportunity({market,marketPolicy,horizon:horizon(60),horizonPolicy},alignment,"M1",contextPolicy);
 assert.equal(r.verdict,"ELIGIBLE_FOR_REVIEW");assert.equal(r.contextReady,true);assert.equal(r.orderSubmitted,false);
});
test("contextual opportunity gate waits on countertrend and conflicted higher timeframe context",()=>{
 const counter={views:[v("M1","BEARISH"),v("H1","BULLISH"),v("H4","BULLISH"),v("D1","BULLISH")],alignment:"MIXED",score:0.75,reasons:[]} as AlignmentResult;
 const conflict={views:[v("M1","BULLISH"),v("H1","BULLISH"),v("H4","BEARISH"),v("D1","BULLISH")],alignment:"MIXED",score:0.66,reasons:[]} as AlignmentResult;
 assert.equal(assessContextualMarketOpportunity({market,marketPolicy,horizon:horizon(60),horizonPolicy},counter,"M1",contextPolicy).verdict,"WAIT");
 assert.equal(assessContextualMarketOpportunity({market,marketPolicy,horizon:horizon(60),horizonPolicy},conflict,"M1",{...contextPolicy,maximumHigherTimeframeDisagreement:0}).verdict,"WAIT");
});

import {assessSpecialistContextualOpportunity} from "../src/market/guarded-opportunity.ts";
import type {EvidenceEnvelope,SpecialistMarketEvidence,SpecialistEvidencePolicy} from "../src/market/specialist-evidence.ts";
const specialistEnvelope:EvidenceEnvelope={symbol:"EURUSD",observedAt:now-1000,now,maxAgeMs:10_000,sourceGroups:["bank-feed","independent-reference"]};
const specialistPolicy:SpecialistEvidencePolicy={minimumSourceGroups:2,maxAgeMs:5000,maxEventRiskScore:40,maxConcentrationPct:60,maxVolatilityDislocationPct:30,minimumLiquidityScore:50};
const fxEvidence:SpecialistMarketEvidence={assetClass:"FOREX",baseCurrency:"EUR",quoteCurrency:"USD",centralBankRateDifferentialPct:1,rolloverCostKnown:true,sessionLiquidityScore:90,currencyExposureKnown:true};
test("full guarded pipeline requires valid asset-specific evidence as well as timeframe and horizon gates",()=>{
 const alignment={views:[v("M1","BULLISH"),v("H1","BULLISH"),v("H4","BULLISH"),v("D1","BULLISH")],alignment:"BULLISH",score:1,reasons:[]} as AlignmentResult;
 const result=assessSpecialistContextualOpportunity({market,marketPolicy,horizon:horizon(60),horizonPolicy},alignment,"M1",contextPolicy,specialistEnvelope,fxEvidence,specialistPolicy);
 assert.equal(result.verdict,"ELIGIBLE_FOR_REVIEW");assert.equal(result.specialistReady,true);assert.equal(result.orderSubmitted,false);
 const unsafe=assessSpecialistContextualOpportunity({market,marketPolicy,horizon:horizon(60),horizonPolicy},alignment,"M1",contextPolicy,specialistEnvelope,{...fxEvidence,rolloverCostKnown:false},specialistPolicy);
 assert.equal(unsafe.verdict,"WAIT");assert.equal(unsafe.specialistReady,false);
});
test("specialist evidence from another asset class cannot be reused for a market",()=>{
 const alignment={views:[v("M1","BULLISH"),v("H1","BULLISH"),v("H4","BULLISH"),v("D1","BULLISH")],alignment:"BULLISH",score:1,reasons:[]} as AlignmentResult;
 const result=assessSpecialistContextualOpportunity({market,marketPolicy,horizon:horizon(60),horizonPolicy},alignment,"M1",contextPolicy,specialistEnvelope,{assetClass:"PRECIOUS_METAL",realYieldChangeBps:-2,usdStrengthScore:40,centralBankDemandKnown:true,spotFuturesBasisBps:2,sessionLiquidityScore:85},specialistPolicy);
 assert.equal(result.verdict,"BLOCK");assert.equal(result.specialistReady,false);
});

import {assessMicrostructureProtectedOpportunity} from "../src/market/guarded-opportunity.ts";
import type {MicrostructureSnapshot,MicrostructurePolicy} from "../src/market/microstructure-intelligence.ts";
const microPolicy:MicrostructurePolicy={maxAgeMs:2000,maxReceiveLagMs:500,maxSpreadBps:20,minimumDepthUsd:10000,maxDepthParticipationPct:10,maxCrossVenueDivergenceBps:15,maxCancelToAddRatio:3,levelsToMeasure:5,minimumTradesForFlow:3};
const fxQuote:MicrostructureSnapshot={venue:"FX-BROKER",symbol:"EURUSD",model:"OTC_QUOTE_STREAM",observedAt:now-100,receivedAt:now-50,now,bid:1.1,ask:1.1001};
test("full guarded pipeline includes venue-aware microstructure and keeps OTC Forex book claims honest",()=>{
 const alignment={views:[v("M1","BULLISH"),v("H1","BULLISH"),v("H4","BULLISH"),v("D1","BULLISH")],alignment:"BULLISH",score:1,reasons:[]} as AlignmentResult;
 const args=[{market,marketPolicy,horizon:horizon(60),horizonPolicy},alignment,"M1" as const,contextPolicy,specialistEnvelope,fxEvidence,specialistPolicy,fxQuote,microPolicy] as const;
 const result=assessMicrostructureProtectedOpportunity(...args);
 assert.equal(result.verdict,"ELIGIBLE_FOR_REVIEW");assert.equal(result.microstructure.centralizedBookAvailable,false);assert.equal(result.microstructure.status,"CAUTION");assert.equal(result.orderSubmitted,false);
 const stale=assessMicrostructureProtectedOpportunity({market,marketPolicy,horizon:horizon(60),horizonPolicy},alignment,"M1",contextPolicy,specialistEnvelope,fxEvidence,specialistPolicy,{...fxQuote,observedAt:now-5000},microPolicy);
 assert.equal(stale.verdict,"BLOCK");
});


import {assessDriverProtectedOpportunity} from "../src/market/guarded-opportunity.ts";
import {getMarketDriverRequirements,type DriverIntelligenceInput,type DriverIntelligencePolicy} from "../src/market/market-driver-intelligence.ts";
const driverPolicy:DriverIntelligencePolicy={minimumIndependentGroups:2,minimumCalibrationSamples:100,maxCalibrationAgeMs:90*86_400_000,maxAbsShockZScore:5,maxAbsExposureBpsPerSigma:500,maxObservations:100};
const completeDriverEvidence:DriverIntelligenceInput={
 symbol:"EURUSD",assetClass:"FOREX",horizon:"SECONDS_TO_MINUTES",regimeId:"FX-R1",now,maxAgeMs:60_000,
 observations:getMarketDriverRequirements("FOREX").filter(x=>x.horizons.includes("SECONDS_TO_MINUTES")).map((x,i)=>({
  driver:x.driver,valueZScore:0,previousZScore:0,observedAt:now-1000,availableAt:now-900,
  vintageId:"fx-driver-v1-"+i,sourceGroups:["official-source","independent-market-source"],
  regimeId:"FX-R1",exposureBpsPerSigma:0,calibrationSamples:500,calibratedAt:now-100_000,
  validatedThrough:now-1000,calibrationId:"eurusd-intraday-fx-r1"
 }))
};
test("market-driver attribution is enforced before an opportunity can reach review",()=>{
 const base={verdict:"ELIGIBLE_FOR_REVIEW" as const,reasons:[],holdingPeriodSeconds:600,orderSubmitted:false as const};
 const ready=assessDriverProtectedOpportunity(base,"EURUSD","FOREX",now,completeDriverEvidence,driverPolicy);
 assert.equal(ready.verdict,"ELIGIBLE_FOR_REVIEW");
 assert.equal(ready.marketDrivers.status,"READY");
 assert.equal(ready.marketDrivers.isTradeSignal,false);
 assert.equal(ready.marketDrivers.orderAuthorised,false);
 assert.equal(ready.orderSubmitted,false);
 const incomplete=assessDriverProtectedOpportunity(base,"EURUSD","FOREX",now,{...completeDriverEvidence,observations:[]},driverPolicy);
 assert.equal(incomplete.verdict,"BLOCK");
});
test("market-driver evidence cannot cross symbols, asset classes, holding bands or timestamps",()=>{
 const base={verdict:"ELIGIBLE_FOR_REVIEW" as const,reasons:[],holdingPeriodSeconds:600,orderSubmitted:false as const};
 assert.equal(assessDriverProtectedOpportunity(base,"GBPUSD","FOREX",now,completeDriverEvidence,driverPolicy).verdict,"BLOCK");
 assert.equal(assessDriverProtectedOpportunity(base,"EURUSD","CRYPTO",now,completeDriverEvidence,driverPolicy).verdict,"BLOCK");
 assert.equal(assessDriverProtectedOpportunity(base,"EURUSD","FOREX",now+1,completeDriverEvidence,driverPolicy).verdict,"BLOCK");
 assert.equal(assessDriverProtectedOpportunity({...base,holdingPeriodSeconds:86_401},"EURUSD","FOREX",now,completeDriverEvidence,driverPolicy).verdict,"BLOCK");
});
