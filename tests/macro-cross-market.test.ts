import test from "node:test";
import assert from "node:assert/strict";
import {assessMacroCrossMarket,type MacroCrossMarketEvidence,type MacroCrossMarketPolicy} from "../src/market/macro-cross-market.ts";
const now=1_800_000_000_000;
const policy:MacroCrossMarketPolicy={maxAgeMs:60_000,maxFactorAbsZScore:5,maxFactorChangeZScore:3,minIndependentSourceGroups:2,minCalibrationSamples:100,maxCalibrationAgeMs:90*86_400_000,maxBetaDriftPct:35,maxFactors:16,maxScenarios:10,maxScenarioAbsZScore:6,minimumConfidence:0.25};
const evidence:MacroCrossMarketEvidence={
 symbol:"XAUUSD",assetClass:"PRECIOUS_METAL",horizonSeconds:86_400,now,observedAt:now-1000,maxAgeMs:60_000,modelVersion:"macro-v1",currentRegimeId:"RISK_OFF",
 requiredFactors:["REAL_YIELDS","US_DOLLAR"],
 observations:[
  {factor:"REAL_YIELDS",vintageId:"rates-2026-12-30-a",zScore:-1.2,previousZScore:-1,observedAt:now-1000,sourceGroups:["rates-a","rates-b"]},
  {factor:"US_DOLLAR",vintageId:"fx-2026-12-30-a",zScore:-0.5,previousZScore:-0.4,observedAt:now-1000,sourceGroups:["fx-a","fx-b"]}
 ],
 exposures:[
  {factor:"REAL_YIELDS",symbol:"XAUUSD",assetClass:"PRECIOUS_METAL",horizonSeconds:86_400,modelVersion:"macro-v1",calibrationGroupId:"xauusd-d1-joint-v1",betaBpsPerSigma:18,previousBetaBpsPerSigma:17,calibrationSamples:500,calibratedAt:now-1000,validatedThrough:now-1000,regimeId:"RISK_OFF"},
  {factor:"US_DOLLAR",symbol:"XAUUSD",assetClass:"PRECIOUS_METAL",horizonSeconds:86_400,modelVersion:"macro-v1",calibrationGroupId:"xauusd-d1-joint-v1",betaBpsPerSigma:-12,previousBetaBpsPerSigma:-11,calibrationSamples:500,calibratedAt:now-1000,validatedThrough:now-1000,regimeId:"RISK_OFF"}
 ],
 scenarios:[{id:"rates-and-dollar-shock",factorShocks:{REAL_YIELDS:2,US_DOLLAR:1}}]
};
test("macro engine combines validated cross-market factor exposures and scenarios",()=>{
 const r=assessMacroCrossMarket(evidence,policy);
 assert.equal(r.status,"READY");assert.equal(r.directionalBias,"NEGATIVE");assert.equal(r.factorContributions.length,2);assert.equal(r.scenarios.length,1);assert.equal(r.worstScenarioReturnBps,24);assert.equal(r.orderAuthorised,false);
});
test("missing, stale and weakly sourced macro evidence fails closed",()=>{
 assert.equal(assessMacroCrossMarket({...evidence,observedAt:now-100_000},policy).status,"BLOCK");
 assert.equal(assessMacroCrossMarket({...evidence,observations:[{...evidence.observations[0],sourceGroups:["same","same"]},evidence.observations[1]]},policy).status,"BLOCK");
 assert.equal(assessMacroCrossMarket({...evidence,requiredFactors:["REAL_YIELDS","GLOBAL_GROWTH"]},policy).findings[0].code,"REQUIRED_FACTOR_MISSING");
});
test("under-sampled, stale and unstable factor sensitivities are not trusted",()=>{
 assert.equal(assessMacroCrossMarket({...evidence,exposures:[{...evidence.exposures[0],calibrationSamples:20},evidence.exposures[1]]},policy).status,"BLOCK");
 const shifted=assessMacroCrossMarket({...evidence,exposures:[{...evidence.exposures[0],betaBpsPerSigma:40,regimeId:"OLD_REGIME"},evidence.exposures[1]]},policy);
 assert.equal(shifted.status,"CAUTION");assert.equal(shifted.regimeInstability,true);
});
test("extreme out-of-model shocks block, while rapid but plausible repricing is flagged for review",()=>{
 assert.equal(assessMacroCrossMarket({...evidence,observations:[{...evidence.observations[0],zScore:8},evidence.observations[1]]},policy).status,"BLOCK");
 const fast=assessMacroCrossMarket({...evidence,observations:[{...evidence.observations[0],zScore:2.5},evidence.observations[1]]},policy);assert.equal(fast.status,"CAUTION");assert.equal(fast.findings[0].code,"MACRO_SHOCK_DISLOCATION");
 assert.equal(assessMacroCrossMarket({...evidence,scenarios:[{id:"bad",factorShocks:{REAL_YIELDS:99}}]},policy).status,"BLOCK");
});
test("conflicting factor contributions reduce confidence rather than invent certainty",()=>{
 const r=assessMacroCrossMarket({...evidence,exposures:[{...evidence.exposures[0],betaBpsPerSigma:18},{...evidence.exposures[1],betaBpsPerSigma:-43.2,previousBetaBpsPerSigma:-43.2}]},policy);
 assert.ok(r.confidence<1);assert.equal(r.orderAuthorised,false);
});
test("invalid policy, duplicate factors and mismatched calibration chronology fail closed",()=>{
 assert.equal(assessMacroCrossMarket(evidence,{...policy,minCalibrationSamples:1}).status,"BLOCK");
 assert.equal(assessMacroCrossMarket({...evidence,requiredFactors:["REAL_YIELDS","REAL_YIELDS"]},policy).status,"BLOCK");
 assert.equal(assessMacroCrossMarket({...evidence,exposures:[{...evidence.exposures[0],validatedThrough:now+1},evidence.exposures[1]]},policy).status,"BLOCK");
});

import {assessMacroGuardedOpportunity} from "../src/market/guarded-opportunity.ts";
test("macro gate blocks mismatched identity and withholds caution from final review",()=>{
 const base={verdict:"ELIGIBLE_FOR_REVIEW" as const,reasons:[],holdingPeriodSeconds:evidence.horizonSeconds,orderSubmitted:false as const};
 const good=assessMacroGuardedOpportunity(base,evidence.symbol,evidence.assetClass,evidence,policy);
 assert.equal(good.verdict,"ELIGIBLE_FOR_REVIEW");
 const mismatch=assessMacroGuardedOpportunity(base,"OTHER",evidence.assetClass,evidence,policy);
 assert.equal(mismatch.verdict,"BLOCK");
 const unstable={...evidence,exposures:[{...evidence.exposures[0],regimeId:"OLD" },evidence.exposures[1]]};
 assert.equal(assessMacroGuardedOpportunity(base,evidence.symbol,evidence.assetClass,unstable,policy).verdict,"WAIT");
});

test("factor betas cannot be borrowed across symbols, asset classes, horizons or model vintages",()=>{
 assert.equal(assessMacroCrossMarket({...evidence,exposures:[{...evidence.exposures[0],symbol:"EURUSD"},evidence.exposures[1]]},policy).status,"BLOCK");
 assert.equal(assessMacroCrossMarket({...evidence,exposures:[{...evidence.exposures[0],horizonSeconds:60},evidence.exposures[1]]},policy).status,"BLOCK");
 assert.equal(assessMacroCrossMarket({...evidence,exposures:[{...evidence.exposures[0],calibrationGroupId:"different"},evidence.exposures[1]]},policy).findings[0].code,"CALIBRATION_GROUP_MISMATCH");
 assert.equal(assessMacroCrossMarket({...evidence,observations:[{...evidence.observations[0],vintageId:""},evidence.observations[1]]},policy).status,"BLOCK");
});
