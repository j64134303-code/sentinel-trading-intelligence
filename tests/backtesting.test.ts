import test from "node:test";
import assert from "node:assert/strict";
import { runChronologicalBacktest } from "../src/backtesting/chronological-engine.ts";
import type { Candle } from "../src/contracts/trading.ts";

const bars: Candle[] = [
  {time:1,open:10,high:10.2,low:9.8,close:10},
  {time:2,open:10,high:10.3,low:9.9,close:10.1},
  {time:3,open:10.1,high:10.4,low:10,close:10.2},
  {time:4,open:10.2,high:10.5,low:10.1,close:10.3},
  {time:5,open:10.3,high:11.2,low:10.2,close:11}
];
const config = {initialCapital:1000,quantity:10,commissionBpsPerSide:0,slippageBpsPerSide:0};

test("strategy only sees candles available at signal time and enters next bar", () => {
  let observedSignalTime = 0;
  const result = runChronologicalBacktest(bars, visible => {
    if (visible.length === 3) {
      observedSignalTime = visible[visible.length - 1].time;
      return {side:"LONG",stopPrice:9,targetPrice:11};
    }
    return null;
  }, config);
  assert.equal(observedSignalTime, 3);
  assert.equal(result.tradeCount, 1);
  assert.equal(result.trades[0].signalTime, 3);
  assert.equal(result.trades[0].entryTime, 4);
  assert.equal(result.trades[0].exitReason, "TARGET");
  assert.equal(result.trades[0].exitPrice, 11);
  assert.equal(result.netPnl, 8);
});

test("when stop and target both touch in one candle, stop is assumed first", () => {
  const ambiguous = [...bars.slice(0,4), {time:5,open:10.2,high:11.2,low:8.8,close:10}];
  const result = runChronologicalBacktest(ambiguous, visible =>
    visible.length === 3 ? {side:"LONG",stopPrice:9,targetPrice:11} : null, config);
  assert.equal(result.trades[0].exitReason, "STOP");
  assert.equal(result.trades[0].exitPrice, 9);
});

test("invalid historical data and invalid costs are rejected", () => {
  assert.throws(() => runChronologicalBacktest([bars[0],bars[0],bars[2]], () => null, config));
  assert.throws(() => runChronologicalBacktest(bars, () => null, {...config, slippageBpsPerSide:-1}));
});

test("no-trade result is valid and does not invent performance", () => {
  const result = runChronologicalBacktest(bars, () => null, config);
  assert.equal(result.tradeCount, 0);
  assert.equal(result.netPnl, 0);
  assert.equal(result.profitFactor, 0);
});

test("round-trip costs charge commission and slippage once per side", () => {
  const result = runChronologicalBacktest(bars, visible =>
    visible.length === 3 ? {side:"LONG",stopPrice:9,targetPrice:11} : null,
    {...config,commissionBpsPerSide:1,slippageBpsPerSide:1}
  );
  assert.equal(Number(result.trades[0].costs.toFixed(4)), 0.0424);
});

test("entry candle is immediately checked for stop and target with stop-first ambiguity", () => {
  const entryAmbiguous = [...bars.slice(0,3), {time:4,open:10.2,high:11.2,low:8.8,close:10.4}, bars[4]];
  const result = runChronologicalBacktest(entryAmbiguous, visible =>
    visible.length === 3 ? {side:"LONG",stopPrice:9,targetPrice:11} : null, config);
  assert.equal(result.tradeCount, 1);
  assert.equal(result.trades[0].entryTime, 4);
  assert.equal(result.trades[0].exitTime, 4);
  assert.equal(result.trades[0].exitReason, "STOP");
  assert.equal(result.trades[0].exitPrice, 9);
});

test("a carried position exits at the opening price when the market gaps through its target", () => {
  const gapBars = [...bars.slice(0,4), {time:5,open:11.2,high:11.4,low:11.1,close:11.3}];
  const result = runChronologicalBacktest(gapBars, visible =>
    visible.length === 3 ? {side:"LONG",stopPrice:9,targetPrice:11} : null, config);
  assert.equal(result.trades[0].exitReason, "TARGET");
  assert.equal(result.trades[0].exitPrice, 11.2);
});


test("maximum drawdown includes adverse floating losses before a profitable close", () => {
  const floatingBars: Candle[] = [
    ...bars.slice(0,3),
    {time:4,open:10.2,high:10.4,low:10.1,close:10.3},
    {time:5,open:10.3,high:10.5,low:9.2,close:10.3},
    {time:6,open:10.3,high:10.8,low:10.2,close:10.7}
  ];
  const result = runChronologicalBacktest(floatingBars, visible =>
    visible.length === 3 ? {side:"LONG",stopPrice:9,targetPrice:11} : null, config);
  assert.equal(result.tradeCount, 1);
  assert.equal(result.trades[0].exitReason, "END_OF_DATA");
  assert.ok(result.trades[0].netPnl > 0);
  assert.ok(result.maxDrawdownPct >= 0.9);
});
