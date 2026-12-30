import type { Candle } from "../contracts/trading.ts";

export interface SwingPoint { index: number; time: number; price: number; kind: "HIGH" | "LOW" }
export interface StructureAssessment {
  swings: SwingPoint[];
  trend: "BULLISH" | "BEARISH" | "RANGE" | "UNCONFIRMED";
  latestSwingHigh?: number;
  latestSwingLow?: number;
  equalHighLiquidity: number[];
  equalLowLiquidity: number[];
  bullishBreakOfStructure: boolean;
  bearishBreakOfStructure: boolean;
  bullishLiquiditySweep: boolean;
  bearishLiquiditySweep: boolean;
  sweptHighLevel?: number;
  sweptLowLevel?: number;
}

export function findSwings(candles: Candle[], left = 2, right = 2): SwingPoint[] {
  if (!Number.isInteger(left) || !Number.isInteger(right) || left < 1 || right < 1 || candles.length < left + right + 1) return [];
  const points: SwingPoint[] = [];
  for (let i = left; i < candles.length - right; i++) {
    const window = candles.slice(i - left, i + right + 1);
    const high = candles[i].high;
    const low = candles[i].low;
    if (window.every((c, j) => j === left || high > c.high)) points.push({ index: i, time: candles[i].time, price: high, kind: "HIGH" });
    if (window.every((c, j) => j === left || low < c.low)) points.push({ index: i, time: candles[i].time, price: low, kind: "LOW" });
  }
  return points.sort((a, b) => a.index - b.index);
}

export function assessStructure(candles: Candle[], toleranceBps = 8): StructureAssessment {
  const swings = findSwings(candles);
  const highs = swings.filter(s => s.kind === "HIGH");
  const lows = swings.filter(s => s.kind === "LOW");
  const h1 = highs.at(-1), h2 = highs.at(-2), l1 = lows.at(-1), l2 = lows.at(-2);
  const bullish = Boolean(h1 && h2 && l1 && l2 && h1.price > h2.price && l1.price > l2.price);
  const bearish = Boolean(h1 && h2 && l1 && l2 && h1.price < h2.price && l1.price < l2.price);
  const latest = candles.at(-1);
  const close = latest?.close ?? 0;
  const equal = (items: SwingPoint[]) => items.filter((p, i) => items.slice(0, i).some(old => old.price > 0 && Math.abs(p.price - old.price) / old.price * 10_000 <= toleranceBps)).map(p => p.price);
  const equalHighLiquidity = equal(highs);
  const equalLowLiquidity = equal(lows);
  const highPools = equalHighLiquidity.length ? equalHighLiquidity : highs.slice(-3).map(p => p.price);
  const lowPools = equalLowLiquidity.length ? equalLowLiquidity : lows.slice(-3).map(p => p.price);
  const priorHigh = highPools.length ? Math.max(...highPools) : undefined;
  const priorLow = lowPools.length ? Math.min(...lowPools) : undefined;
  const bullishLiquiditySweep = Boolean(latest && priorLow !== undefined && latest.low < priorLow && latest.close > priorLow);
  const bearishLiquiditySweep = Boolean(latest && priorHigh !== undefined && latest.high > priorHigh && latest.close < priorHigh);
  return {
    swings,
    trend: bullish ? "BULLISH" : bearish ? "BEARISH" : h1 && h2 && l1 && l2 ? "RANGE" : "UNCONFIRMED",
    latestSwingHigh: h1?.price,
    latestSwingLow: l1?.price,
    equalHighLiquidity,
    equalLowLiquidity,
    bullishBreakOfStructure: Boolean(h1 && close > h1.price),
    bearishBreakOfStructure: Boolean(l1 && close < l1.price),
    bullishLiquiditySweep,
    bearishLiquiditySweep,
    sweptHighLevel: bearishLiquiditySweep ? priorHigh : undefined,
    sweptLowLevel: bullishLiquiditySweep ? priorLow : undefined
  };
}
