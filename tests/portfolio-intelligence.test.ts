import test from "node:test";
import assert from "node:assert/strict";
import { assessPortfolioIntelligence, type PortfolioIntelligenceInput, type PortfolioLeg } from "../src/portfolio/intelligence.ts";

const policy = {
  maxTotalStopRiskPct: 2,
  maxGrossNotionalToEquity: 3,
  maxSingleSymbolNotionalPct: 100,
  maxAssetClassNotionalPct: 200,
  maxSectorNotionalPct: 200,
  maxVenueNotionalPct: 200,
  maxCurrencyNetExposurePct: 200,
  maxCurrencyGrossExposurePct: 250,
  maxFactorNetExposurePct: 200,
  maxFactorGrossExposurePct: 300,
  maxCorrelatedPairRiskPct: 1,
  correlationThreshold: 0.7,
  maxStressLossPct: 2,
  maxLiquidityDaysToExit: 3,
  maxCorrelationAgeMs: 86_400_000,
  maxPortfolioDrawdownPct: 15,
  maxPositions: 50,
  maxCorrelationRecords: 1_225,
  minCorrelationSamples: 100,
  requireCompleteCorrelationMatrix: true
};
const positions: PortfolioLeg[] = [
  {positionId:"p1",symbol:"EURUSD",assetClass:"FOREX",side:"LONG",state:"OPEN",notionalAccount:10_000,riskAmountAccount:40,currencyExposureAccount:{EUR:10_000,USD:-10_000},factorExposureAccount:{USD_RATE_BETA:5_000,EQUITY_BETA:2_000},sector:"FX",venue:"broker-a",liquidityDaysToExit:.1,stressLossesAccount:{RATE_SHOCK:80,GAP:50}},
  {positionId:"p2",symbol:"GBPUSD",assetClass:"FOREX",side:"LONG",state:"OPEN",notionalAccount:8_000,riskAmountAccount:35,currencyExposureAccount:{GBP:8_000,USD:-8_000},factorExposureAccount:{USD_RATE_BETA:5_000,EQUITY_BETA:3_000},sector:"FX",venue:"broker-a",liquidityDaysToExit:.2,stressLossesAccount:{RATE_SHOCK:70,GAP:60}}
];
const base: PortfolioIntelligenceInput = {
  equityAccount:10_000,portfolioDrawdownPct:2,asOf:1_800_000_000_000,positions,
  correlations:[{symbolA:"EURUSD",symbolB:"GBPUSD",correlation:.4,observedAt:1_800_000_000_000,sampleCount:500}],
  policy
};

test("aggregates cross-position, asset-class, currency, venue and stress exposures",()=>{
 const r=assessPortfolioIntelligence(base);
 assert.equal(r.status,"CLEAR");
 assert.equal(r.metrics.totalStopRiskPct,.75);
 assert.equal(r.metrics.grossNotionalPct,180);
 assert.equal(r.metrics.currencyNetExposurePct.USD,-180);
 assert.equal(r.metrics.currencyGrossExposurePct.USD,180);
 assert.equal(r.metrics.factorGrossExposurePct.USD_RATE_BETA,100);
 assert.equal(r.metrics.stressLossPct.RATE_SHOCK,1.5);
 assert.equal(r.isTradeInstruction,false);
});

test("blocks excessive aggregate stop risk and gross notional",()=>{
 const r=assessPortfolioIntelligence({...base,positions:positions.map(p=>({...p,riskAmountAccount:150,notionalAccount:20_000}))});
 assert.equal(r.status,"BLOCK");
 assert.ok(r.reasons.some(x=>x.includes("stop-risk")));
 assert.ok(r.reasons.some(x=>x.includes("Gross portfolio")));
});

test("blocks highly correlated combined risk even when total risk is below cap",()=>{
 const r=assessPortfolioIntelligence({...base,correlations:[{...base.correlations[0],correlation:.9}],positions:positions.map(p=>({...p,riskAmountAccount:60}))});
 assert.ok(r.reasons.some(x=>x.includes("Correlated risk")));
});

test("missing correlation evidence fails closed when complete matrix is required",()=>{
 const r=assessPortfolioIntelligence({...base,correlations:[]});
 assert.equal(r.status,"BLOCK");
 assert.ok(r.reasons.some(x=>x.includes("missing")));
});

test("stale, future-dated, under-sampled and duplicate correlation evidence is rejected",()=>{
 for(const change of [
  {observedAt:base.asOf-90_000_000},
  {observedAt:base.asOf+1},
  {sampleCount:10},
  {duplicate:true}
 ]){
  const correlations=change.duplicate?[...base.correlations,...base.correlations]:[{...base.correlations[0],...change}];
  assert.equal(assessPortfolioIntelligence({...base,correlations}).status,"BLOCK");
 }
});

test("rejects duplicate IDs, malformed exposure and negative stress loss",()=>{
 assert.equal(assessPortfolioIntelligence({...base,positions:[positions[0],{...positions[1],positionId:"p1"}]}).status,"BLOCK");
 assert.equal(assessPortfolioIntelligence({...base,positions:[{...positions[0],currencyExposureAccount:{USDX:1}}]}).status,"BLOCK");
 assert.equal(assessPortfolioIntelligence({...base,positions:[{...positions[0],factorExposureAccount:{}}]}).status,"BLOCK");
 assert.equal(assessPortfolioIntelligence({...base,positions:[{...positions[0],stressLossesAccount:{CRASH:-1}}]}).status,"BLOCK");
 assert.equal(assessPortfolioIntelligence({...base,positions:[positions[0],{...positions[1],stressLossesAccount:{RATE_SHOCK:70}}]}).status,"BLOCK");
 assert.equal(assessPortfolioIntelligence({...base,positions:[{...positions[0],riskAmountAccount:0}]}).status,"BLOCK");
 assert.equal(assessPortfolioIntelligence({...base,positions:[{...positions[0],assetClass:"UNKNOWN" as never}]}).status,"BLOCK");
});

test("blocks sector, venue, currency and stress concentration",()=>{
 const r=assessPortfolioIntelligence({...base,policy:{...policy,maxSectorNotionalPct:50,maxVenueNotionalPct:50,maxCurrencyNetExposurePct:50,maxStressLossPct:.5}});
 assert.ok(r.reasons.some(x=>x.includes("Sector concentration")));
 assert.ok(r.reasons.some(x=>x.includes("Venue concentration")));
 assert.ok(r.reasons.some(x=>x.includes("Currency net-factor")));
 assert.ok(r.reasons.some(x=>x.includes("Stress scenario")));
});

test("blocks illiquid positions and invalid risk policy",()=>{
 const illiquid=assessPortfolioIntelligence({...base,positions:positions.map(p=>({...p,liquidityDaysToExit:9}))});
 assert.ok(illiquid.reasons.some(x=>x.includes("liquidity")));
 const invalid=assessPortfolioIntelligence({...base,policy:{...policy,maxGrossNotionalToEquity:0}});
 assert.equal(invalid.status,"BLOCK");
});

test("drawdown, gross currency exposure and excessive input counts block",()=>{
 const drawdown=assessPortfolioIntelligence({...base,portfolioDrawdownPct:15});
 assert.ok(drawdown.reasons.some(x=>x.includes("drawdown")));
 const gross=assessPortfolioIntelligence({...base,policy:{...policy,maxCurrencyGrossExposurePct:100,maxFactorGrossExposurePct:50}});
 assert.ok(gross.reasons.some(x=>x.includes("Currency gross-factor")));
 assert.ok(gross.reasons.some(x=>x.includes("Macro-factor gross")));
 const tooMany=assessPortfolioIntelligence({...base,positions:Array.from({length:51},(_,i)=>({...positions[0],positionId:"id-"+i,symbol:"S"+i}))});
 assert.equal(tooMany.status,"BLOCK");
});

test("empty portfolio is clear only with valid account and policy",()=>{
 const r=assessPortfolioIntelligence({...base,positions:[],correlations:[]});
 assert.equal(r.status,"CLEAR");
 assert.equal(r.metrics.grossNotionalPct,0);
});

test("pending and unreconciled orders remain fully counted in portfolio risk",()=>{
 const pending={...positions[0],positionId:"pending-1",symbol:"USDJPY",state:"PENDING" as const,riskAmountAccount:80,notionalAccount:5_000};
 const unknown={...positions[1],positionId:"unknown-1",symbol:"AUDUSD",state:"UNKNOWN" as const,riskAmountAccount:90,notionalAccount:4_000};
 const correlations=[
  base.correlations[0],
  {...base.correlations[0],symbolB:"USDJPY",correlation:.1},
  {...base.correlations[0],symbolA:"EURUSD",symbolB:"AUDUSD",correlation:.2},
  {...base.correlations[0],symbolA:"GBPUSD",symbolB:"USDJPY",correlation:.1},
  {...base.correlations[0],symbolA:"GBPUSD",symbolB:"AUDUSD",correlation:.1},
  {...base.correlations[0],symbolA:"USDJPY",symbolB:"AUDUSD",correlation:.1}
 ];
 const result=assessPortfolioIntelligence({...base,positions:[...positions,pending,unknown],correlations});
 assert.equal(result.status,"BLOCK");
 assert.ok(result.metrics.totalStopRiskPct > 2);
 assert.ok(result.reasons.some(x=>x.includes("stop-risk")));
});
