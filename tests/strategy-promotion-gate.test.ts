import test from "node:test";
import assert from "node:assert/strict";
import { assessStrategyPromotion, type StrategyPromotionEvidence, type PromotionGatePolicy } from "../src/strategy/promotion-gate.ts";

const policy: PromotionGatePolicy = {
  minimumFolds: 4, minimumTrades: 100, minimumProfitableFoldPct: 60,
  maximumMedianDrawdownPct: 10, minimumRegimes: 2,
  maximumSourceConcentrationPct: 70, minimumCostStressMultiplier: 1.5
};
function evidence(overrides: Partial<StrategyPromotionEvidence> = {}): StrategyPromotionEvidence {
  return {
    strategyId:"forex-eurusd-m5", strategyVersion:"v3", market:"FOREX", timeframe:"M5",
    holdout:{
      datasetId:"holdout-2026-q4",datasetFingerprint:"sha256:holdout-data",
      sourceGroups:[{id:"venue-a",observationCount:400},{id:"venue-b",observationCount:350},{id:"venue-c",observationCount:250}],
      trainingDataEndAt:100,holdoutStartAt:101,holdoutEndAt:200,evaluatedAt:201,
      isChronological:true,isIndependent:true
    },
    walkForward:{
      status:"PASS",folds:Array.from({length:4},(_,i)=>({
        index:i+1,trainStart:0,trainEnd:99+i*10,testStart:100+i*10,testEnd:109+i*10,
        result:{initialCapital:1000,finalCapital:1010,netPnl:10,returnPct:1,maxDrawdownPct:3,tradeCount:30,winRatePct:55,profitFactor:1.2,trades:[],warnings:[]},
        sufficientTrades:true
      })),
      profitableFoldPct:75,medianDrawdownPct:4,totalTrades:120,reasons:[]
    },
    regimes:[
      {regimeId:"TRENDING",sampleCount:80,minimumSamples:50,netExpectancyPerTrade:0.12,maxDrawdownPct:5,status:"PASS"},
      {regimeId:"RANGING",sampleCount:70,minimumSamples:50,netExpectancyPerTrade:0.04,maxDrawdownPct:6,status:"PASS"}
    ],
    costStress:{
      baselineNetReturnPct:8,stressedNetReturnPct:2,stressMultiplier:1.5,
      includesCommission:true,includesSpread:true,includesSlippage:true,includesFundingAndBorrow:true
    },
    ...overrides
  };
}
test("eligible only for monitored demo after independent walk-forward, regime and cost gates",()=>{
  const result=assessStrategyPromotion(evidence(),policy);
  assert.equal(result.status,"ELIGIBLE_FOR_DEMO");
  assert.equal(result.isTradeInstruction,false);
  assert.equal(result.totalRegimeSamples,150);
  assert.equal(result.sourceConcentrationPct,40);
});
test("blocks a holdout that overlaps training or is not independent",()=>{
  const e=evidence({holdout:{...evidence().holdout,trainingDataEndAt:150,isIndependent:false}});
  const result=assessStrategyPromotion(e,policy);
  assert.notEqual(result.status,"ELIGIBLE_FOR_DEMO");
  assert.ok(result.reasons.some(x=>x.includes("chronology or independence")));
});
test("one failed regime blocks promotion even when aggregate walk-forward passes",()=>{
  const e=evidence({regimes:[...evidence().regimes,{regimeId:"HIGH_VOLATILITY",sampleCount:60,minimumSamples:50,netExpectancyPerTrade:-0.2,maxDrawdownPct:9,status:"FAIL"}]});
  const result=assessStrategyPromotion(e,policy);
  assert.equal(result.status,"BLOCKED");
  assert.ok(result.reasons.some(x=>x.includes("HIGH_VOLATILITY")));
});
test("incomplete cost stress and concentrated sources block promotion",()=>{
  const e=evidence({
    holdout:{...evidence().holdout,sourceGroups:[{id:"one",observationCount:900},{id:"two",observationCount:100}]},
    costStress:{...evidence().costStress,includesFundingAndBorrow:false}
  });
  const result=assessStrategyPromotion(e,policy);
  assert.equal(result.status,"BLOCKED");
  assert.ok(result.reasons.some(x=>x.includes("source concentration")));
  assert.ok(result.reasons.some(x=>x.includes("Cost stress")));
});
test("insufficient folds or regime samples remain inconclusive",()=>{
  const e=evidence({
    walkForward:{...evidence().walkForward,status:"INCONCLUSIVE",folds:[],totalTrades:0},
    regimes:[{regimeId:"TRENDING",sampleCount:4,minimumSamples:50,netExpectancyPerTrade:0.2,maxDrawdownPct:2,status:"INCONCLUSIVE"}]
  });
  const result=assessStrategyPromotion(e,policy);
  assert.equal(result.status,"INCONCLUSIVE");
});
test("rejects invalid promotion thresholds",()=>{
  assert.throws(()=>assessStrategyPromotion(evidence(),{...policy,minimumFolds:1}),/policy is invalid/);
});

test("rejects a forged report containing overlapping or non-expanding folds",()=>{
  const base=evidence();
  const folds=[...base.walkForward.folds];
  folds[1]={...folds[1],testStart:folds[0].testEnd,trainEnd:folds[0].trainEnd-1};
  const result=assessStrategyPromotion({...base,walkForward:{...base.walkForward,folds}},policy);
  assert.equal(result.status,"BLOCKED");
  assert.ok(result.reasons.some(x=>x.includes("overlapping")));
});
