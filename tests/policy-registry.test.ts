import test from "node:test";
import assert from "node:assert/strict";
import {resolveApprovedRiskPolicy,validateSystemRiskPolicy,type ApprovedRiskPolicyRecord} from "../src/risk/policy-registry.ts";
const policy={maxSingleExposurePct:1,maxDailyLossPct:2,maxDrawdownPct:8,maxConsecutiveLosses:4,maxLeverage:5,maxSpreadPct:0.2,maxSlippagePct:0.1,minLiquidityScore:60,maxEventRiskScore:50,maxFundingRatePct:0.2,minLiquidationBufferPct:30,minPayoutRatio:0.8,minExpirySeconds:60,maxStakePct:0.5,maxCorrelationExposurePct:20};
const rec=(system:"FOREX"|"CRYPTO"="FOREX",version="1"):ApprovedRiskPolicyRecord=>({system,version,policy:{...policy},effectiveAt:100,expiresAt:1000,approvedBy:"risk-committee",approvalId:"approval-001"});
test("policy registry resolves exactly one approved active system-specific immutable policy",()=>{const r=resolveApprovedRiskPolicy([rec()], "FOREX",500);assert.equal(r.status,"RESOLVED");if(r.status==="RESOLVED"){assert.equal(r.record.version,"1");assert.equal(Object.isFrozen(r.policy),true);}});
test("policy registry never borrows Forex policy for another system",()=>{assert.equal(resolveApprovedRiskPolicy([rec()],"CRYPTO",500).status,"UNAVAILABLE");});
test("missing, expired and ambiguous policies fail closed",()=>{assert.equal(resolveApprovedRiskPolicy([],"FOREX",500).status,"UNAVAILABLE");assert.equal(resolveApprovedRiskPolicy([rec("FOREX","1")],"FOREX",1000).status,"UNAVAILABLE");assert.equal(resolveApprovedRiskPolicy([rec("FOREX","1"),rec("FOREX","2")],"FOREX",500).status,"AMBIGUOUS");});
test("invalid policy fields and approval metadata are rejected",()=>{assert.ok(validateSystemRiskPolicy({...policy,maxLeverage:0}).length>0);assert.equal(resolveApprovedRiskPolicy([{...rec(),approvalId:""}],"FOREX",500).status,"INVALID");});
