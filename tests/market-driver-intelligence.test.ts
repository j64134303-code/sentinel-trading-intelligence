import test from "node:test";
import assert from "node:assert/strict";
import {getMarketDriverRequirements,getAllMarketDrivers,assessMarketDriverIntelligence,type DriverIntelligenceInput,type DriverIntelligencePolicy} from "../src/market/market-driver-intelligence.ts";
const now=1_800_000_000_000;
const policy:DriverIntelligencePolicy={minimumIndependentGroups:2,minimumCalibrationSamples:100,maxCalibrationAgeMs:90*86_400_000,maxAbsShockZScore:5,maxAbsExposureBpsPerSigma:500,maxObservations:100};
const base:DriverIntelligenceInput={symbol:"EURUSD",assetClass:"FOREX",horizon:"INTRADAY",regimeId:"FX-R1",now,maxAgeMs:60_000,observations:[
 {driver:"MONETARY_POLICY",valueZScore:1.2,previousZScore:1,observedAt:now-1000,availableAt:now-900,vintageId:"rates-v1",sourceGroups:["official-a","market-b"],regimeId:"FX-R1",exposureBpsPerSigma:20,calibrationSamples:500,calibratedAt:now-100_000,validatedThrough:now-1000,calibrationId:"eurusd-d1-fx-r1"},
 {driver:"CURRENCY_STRENGTH",valueZScore:-0.4,previousZScore:-0.2,observedAt:now-1000,availableAt:now-900,vintageId:"usd-v1",sourceGroups:["fx-a","fx-b"],regimeId:"FX-R1",exposureBpsPerSigma:-15,calibrationSamples:500,calibratedAt:now-100_000,validatedThrough:now-1000,calibrationId:"eurusd-d1-fx-r1"}
]};
test("market driver registry is broad and asset-class specific",()=>{
 assert.ok(getAllMarketDrivers().length>=35);
 for(const a of ["FOREX","CRYPTO","PRECIOUS_METAL","ENERGY","AGRICULTURE","INDIVIDUAL_STOCK","ETF","INDEX","BOND","FUTURE","OPTION"] as const)assert.ok(getMarketDriverRequirements(a).length>=5);
 assert.ok(getMarketDriverRequirements("AGRICULTURE").some(x=>x.driver==="WEATHER"));
 assert.ok(getMarketDriverRequirements("OPTION").some(x=>x.driver==="VOLATILITY_SURFACE"));
 assert.ok(getMarketDriverRequirements("CRYPTO").some(x=>x.driver==="ON_CHAIN_FLOWS"));
});
test("conditional factor contributions are calculated only with fresh calibrated independent evidence",()=>{
 const r=assessMarketDriverIntelligence(base,policy);
 assert.equal(r.status,"CAUTION");assert.equal(r.contributions.length,2);assert.equal(r.netEstimatedImpactBps,30);assert.equal(r.isCausalProof,false);assert.equal(r.orderAuthorised,false);
});
test("missing required drivers lower readiness rather than being silently assumed neutral",()=>{
 const r=assessMarketDriverIntelligence({...base,observations:[base.observations[0]]},policy);
 assert.equal(r.status,"CAUTION");assert.ok(r.findings.some(x=>x.code==="DRIVER_COVERAGE_INCOMPLETE"));
});
test("stale, future, duplicated, uncalibrated or cross-regime observations fail closed",()=>{
 assert.equal(assessMarketDriverIntelligence({...base,observations:[{...base.observations[0],observedAt:now-100_000},base.observations[1]]},policy).status,"BLOCK");
 assert.equal(assessMarketDriverIntelligence({...base,observations:[{...base.observations[0],regimeId:"OLD"},base.observations[1]]},policy).status,"BLOCK");
 assert.equal(assessMarketDriverIntelligence({...base,observations:[{...base.observations[0],sourceGroups:["same","same"]},base.observations[1]]},policy).status,"BLOCK");
 assert.equal(assessMarketDriverIntelligence({...base,observations:[{...base.observations[0],calibrationSamples:10},base.observations[1]]},policy).status,"BLOCK");
});
test("extreme shocks and oversized exposure are not extrapolated",()=>{
 assert.equal(assessMarketDriverIntelligence({...base,observations:[{...base.observations[0],valueZScore:9},base.observations[1]]},policy).status,"BLOCK");
 assert.equal(assessMarketDriverIntelligence(base,{...policy,maxAbsExposureBpsPerSigma:10}).status,"BLOCK");
});
test("opposing drivers are explicitly marked as disagreement and never become a trade instruction",()=>{
 const r=assessMarketDriverIntelligence({...base,observations:[base.observations[0],{...base.observations[1],valueZScore:-0.75,exposureBpsPerSigma:40}]},policy);
 assert.equal(r.status,"CAUTION");assert.ok((r.disagreementRatio??0)>0.5);assert.equal(r.isTradeSignal,false);
});
test("short-horizon model cannot borrow factors calibrated for a different regime",()=>{
 assert.equal(assessMarketDriverIntelligence({...base,horizon:"SECONDS_TO_MINUTES"},policy).status,"BLOCK");
});
