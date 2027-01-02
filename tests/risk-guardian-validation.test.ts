import test from "node:test";
import assert from "node:assert/strict";
import { riskGuardian } from "../src/risk/risk-guardian.ts";
import { DEFAULT_LIMITS } from "../src/contracts/trading.ts";

const account = {equity:10000,freeMargin:8000,dailyDrawdownPct:0,aggregateOpenRiskPct:0,openPositions:0,proposedRiskPct:0.25};
const snapshot = {symbol:"EUR_USD",observedAt:1_800_000_000_000,candles:[],sources:[],spreadBps:2,eventRisk:0.1};

test("risk guardian fails closed on NaN or negative configured limits",()=>{
 assert.ok(riskGuardian(account,snapshot,{...DEFAULT_LIMITS,maxRiskPerTradePct:Number.NaN}).includes("Risk limits are malformed or outside safe bounds"));
 assert.ok(riskGuardian(account,snapshot,{...DEFAULT_LIMITS,maxDailyDrawdownPct:-1}).includes("Risk limits are malformed or outside safe bounds"));
});
test("risk guardian rejects invalid account and market input ranges",()=>{
 assert.ok(riskGuardian({...account,openPositions:-1},snapshot).includes("Risk inputs are outside valid bounds"));
 assert.ok(riskGuardian(account,{...snapshot,eventRisk:1.1}).includes("Risk inputs are outside valid bounds"));
 assert.ok(riskGuardian(account,{...snapshot,spreadBps:-0.1}).includes("Risk inputs are outside valid bounds"));
});
test("valid baseline inputs are evaluated against the configured risk limits",()=>{
 assert.deepEqual(riskGuardian(account,snapshot),[]);
});
