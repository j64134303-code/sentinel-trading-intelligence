import test from "node:test";
import assert from "node:assert/strict";
import { decideWithPortfolio } from "../src/decision/guarded-decision.ts";
import { DEFAULT_LIMITS, type DecisionInput } from "../src/contracts/trading.ts";
import type { PortfolioIntelligenceInput } from "../src/portfolio/intelligence.ts";

const now = 1_800_000_000_000;
const candles = Array.from({length:40},(_,i)=>{
 const close=100+i*.1;
 return {time:now-39_000+i*1_000,open:close-.02,high:close+.1,low:close-.1,close,volume:100};
});
const decision: DecisionInput = {
 now, limits:DEFAULT_LIMITS, assetClass:"FOREX", marketDriverHorizon:"INTRADAY",
 snapshot:{symbol:"EURUSD",observedAt:now,candles,sources:[
  {id:"feed-a",independenceGroup:"vendor-a",bid:103.89,ask:103.91,observedAt:now},
  {id:"feed-b",independenceGroup:"vendor-b",bid:103.89,ask:103.91,observedAt:now}
 ],spreadBps:1,eventRisk:.1},
 account:{equity:10_000,freeMargin:8_000,dailyDrawdownPct:.2,aggregateOpenRiskPct:0,openPositions:0,proposedRiskPct:.25}
};
const portfolio: PortfolioIntelligenceInput = {
 equityAccount:10_000,portfolioDrawdownPct:1,asOf:now,positions:[],correlations:[],
 policy:{
  maxTotalStopRiskPct:2,maxGrossNotionalToEquity:3,maxSingleSymbolNotionalPct:100,
  maxAssetClassNotionalPct:200,maxSectorNotionalPct:150,maxVenueNotionalPct:200,
  maxCurrencyNetExposurePct:100,maxCurrencyGrossExposurePct:250,maxFactorNetExposurePct:200,maxFactorGrossExposurePct:300,maxCorrelatedPairRiskPct:1,
  correlationThreshold:.7,maxStressLossPct:2,maxLiquidityDaysToExit:3,
  maxCorrelationAgeMs:86_400_000,maxPortfolioDrawdownPct:15,maxPositions:50,
  maxCorrelationRecords:1_225,minCorrelationSamples:100,requireCompleteCorrelationMatrix:true
 }
};

test("guarded decision proceeds only after a clear portfolio assessment",()=>{
 const result=decideWithPortfolio(decision,portfolio);
 assert.equal(result.verdict,"BLOCK");
 assert.equal(result.orderSubmitted,false);
 assert.ok(result.reasons.some(x=>x.includes("Market-driver evidence and its validation policy are mandatory in the core decision engine")));
});

test("central portfolio drawdown veto blocks a strategy signal",()=>{
 const result=decideWithPortfolio(decision,{...portfolio,portfolioDrawdownPct:15});
 assert.equal(result.verdict,"BLOCK");
 assert.equal(result.orderSubmitted,false);
 assert.ok(result.reasons.some(x=>x.includes("drawdown")));
});

test("stale portfolio valuation timestamp cannot authorise a decision",()=>{
 const result=decideWithPortfolio(decision,{...portfolio,asOf:now-1});
 assert.equal(result.verdict,"BLOCK");
 assert.ok(result.reasons.some(x=>x.includes("timestamps do not match")));
});
