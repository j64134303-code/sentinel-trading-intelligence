import test from "node:test";
import assert from "node:assert/strict";
import { runWalkForwardValidation, evaluateParameterSensitivity } from "../src/backtesting/validation.ts";
import type { Candle } from "../src/contracts/trading.ts";

const bars: Candle[] = Array.from({length:30}, (_, i) => {
  const close = 100 + i;
  return {time:i+1,open:close-.2,high:close+.5,low:close-.5,close};
});
const config = {initialCapital:1000,quantity:1,commissionBpsPerSide:0,slippageBpsPerSide:0};
const strategy = (visible: readonly Candle[]) => visible.length % 4 === 0
  ? {side:"LONG" as const,stopPrice:visible[visible.length-1].close-10,targetPrice:visible[visible.length-1].close+2}
  : null;

test("walk-forward validation creates sequential held-out test folds", () => {
  const result = runWalkForwardValidation(bars,(training, fold) => {
    assert.equal(training.length, 10 + (fold - 1) * 5);
    return strategy;
  },config,{
    trainingBars:10,testBars:5,stepBars:5,minimumTradesPerFold:0,minimumFolds:3,
    minimumProfitableFoldPct:0,maximumMedianDrawdownPct:100
  });
  assert.equal(result.folds.length,4);
  assert.equal(result.folds[0].testStart,10);
  assert.equal(result.folds[1].testStart,15);
  assert.equal(result.folds[0].testEnd,14);
});

test("walk-forward refuses to label insufficient evidence as a pass", () => {
  const result = runWalkForwardValidation(bars,() => () => null,config,{
    trainingBars:20,testBars:5,stepBars:5,minimumTradesPerFold:1,minimumFolds:3,
    minimumProfitableFoldPct:50,maximumMedianDrawdownPct:20
  });
  assert.equal(result.status,"INCONCLUSIVE");
  assert.ok(result.reasons.some(reason => reason.includes("Insufficient walk-forward folds")));
  assert.ok(result.reasons.some(reason => reason.includes("too few trades")));
});

test("walk-forward can fail a strategy that misses predeclared thresholds", () => {
  const result = runWalkForwardValidation(bars,() => visible => ({
    side:"SHORT",stopPrice:visible[visible.length-1].close+1,targetPrice:visible[visible.length-1].close-100
  }),config,{
    trainingBars:5,testBars:5,stepBars:5,minimumTradesPerFold:0,minimumFolds:2,
    minimumProfitableFoldPct:100,maximumMedianDrawdownPct:0
  });
  assert.equal(result.status,"FAIL");
});

test("parameter sensitivity evaluates all supplied neighbouring cases", () => {
  const results = evaluateParameterSensitivity(
    bars,[{id:"narrow",parameters:1},{id:"wide",parameters:2}],
    factor => visible => visible.length % (factor === 1 ? 4 : 5) === 0
      ? {side:"LONG",stopPrice:visible[visible.length-1].close-10,targetPrice:visible[visible.length-1].close+2}
      : null,
    config
  );
  assert.deepEqual(results.map(item => item.id),["narrow","wide"]);
});

test("parameter sensitivity rejects duplicate case identifiers", () => {
  assert.throws(() => evaluateParameterSensitivity(
    bars,[{id:"same",parameters:1},{id:"same",parameters:2}],() => () => null,config
  ));
});

test("rejects overlapping held-out folds",()=>{
  assert.throws(()=>runWalkForwardValidation(bars,()=>strategy,config,{
    trainingBars:10,testBars:8,stepBars:4,minimumTradesPerFold:0,minimumFolds:2,
    minimumProfitableFoldPct:0,maximumMedianDrawdownPct:100
  }),/stepBars must be at least testBars/);
});


test("walk-forward strategy receives full warm-up history but can trade only in the held-out window", () => {
  const result = runWalkForwardValidation(bars, training => {
    const warmupLength = training.length;
    return visible => visible.length === warmupLength
      ? {side:"LONG",stopPrice:visible[visible.length-1]!.close-2,targetPrice:visible[visible.length-1]!.close+100}
      : null;
  },config,{
    trainingBars:10,testBars:5,stepBars:5,minimumTradesPerFold:1,minimumFolds:3,
    minimumProfitableFoldPct:0,maximumMedianDrawdownPct:100
  });
  assert.equal(result.status,"PASS");
  assert.equal(result.folds.length,4);
  for (const fold of result.folds) {
    assert.equal(fold.result.tradeCount,1);
    assert.equal(fold.result.trades[0]!.entryTime,bars[fold.testStart]!.time);
  }
});
