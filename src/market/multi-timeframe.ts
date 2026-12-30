import type { Candle, MarketRegime } from "../contracts/trading.ts";
import { validateCandles } from "./data-quality.ts";
import { assessRegime } from "./regime.ts";
import { assessStructure } from "./structure.ts";
import { ema } from "./indicators.ts";

export type SupportedTimeframe = "M1" | "M2" | "M3" | "M4" | "M5" | "M10" | "M15" | "M30" | "H1" | "H2" | "H4" | "H8" | "D1" | "W1" | "MN1" | "Y1";
export interface TimeframeInput { timeframe: SupportedTimeframe; candles: Candle[] }
export interface MultiTimeframeOptions { now?: number; maxLatestBarAgeMs?: number; minimumBars?: number }
export interface TimeframeView { timeframe: TimeframeInput["timeframe"]; regime: MarketRegime; bias: "BULLISH" | "BEARISH" | "NEUTRAL"; structure: ReturnType<typeof assessStructure>; }
export interface AlignmentResult { views: TimeframeView[]; alignment: "BULLISH" | "BEARISH" | "MIXED" | "INSUFFICIENT"; score: number; reasons: string[] }

const rank: SupportedTimeframe[] = ["M1","M2","M3","M4","M5","M10","M15","M30","H1","H2","H4","H8","D1","W1","MN1","Y1"];
// MN1 and Y1 use calendar-aligned candles; these durations are conservative freshness defaults only.
const durations: Record<SupportedTimeframe, number> = { M1:60_000,M2:120_000,M3:180_000,M4:240_000,M5:300_000,M10:600_000,M15:900_000,M30:1_800_000,H1:3_600_000,H2:7_200_000,H4:14_400_000,H8:28_800_000,D1:86_400_000,W1:604_800_000,MN1:2_678_400_000,Y1:31_536_000_000 };

export function assessMultiTimeframe(inputs: TimeframeInput[], options: MultiTimeframeOptions = {}): AlignmentResult {
  const unique = new Set(inputs.map(x => x.timeframe));
  if (unique.size !== inputs.length) return { views: [], alignment: "INSUFFICIENT", score: 0, reasons: ["Duplicate timeframe inputs"] };
  const minimumBars = options.minimumBars ?? 30;
  if (!Number.isInteger(minimumBars) || minimumBars < 30) return { views: [], alignment: "INSUFFICIENT", score: 0, reasons: ["Minimum history must be at least 30 bars"] };
  const ordered = [...inputs].sort((a, b) => rank.indexOf(a.timeframe) - rank.indexOf(b.timeframe));
  const errors: string[] = [];
  for (const item of ordered) {
    if (item.candles.length < minimumBars) errors.push(`${item.timeframe}: insufficient history`);
    errors.push(...validateCandles(item.candles).map(error => `${item.timeframe}: ${error}`));
    if (options.now !== undefined) {
      const latestTime = item.candles.at(-1)?.time;
      const maxAge = options.maxLatestBarAgeMs ?? durations[item.timeframe] * 2;
      if (!Number.isFinite(options.now) || !Number.isFinite(maxAge) || maxAge <= 0 || latestTime === undefined ||
          latestTime > options.now || options.now - latestTime > maxAge) errors.push(`${item.timeframe}: latest bar is stale or timestamp-invalid`);
    }
  }
  if (errors.length) return { views: [], alignment: "INSUFFICIENT", score: 0, reasons: [...new Set(errors)] };
  const views: TimeframeView[] = ordered.map(({ timeframe, candles }) => {
    const closes = candles.map(c => c.close);
    const fast = ema(closes, 10), slow = ema(closes, 30);
    const regime = assessRegime(candles);
    const structure = assessStructure(candles);
    let bias: TimeframeView["bias"] = fast === null || slow === null || regime === "UNKNOWN" || regime === "VOLATILE"
      ? "NEUTRAL" : fast > slow ? "BULLISH" : fast < slow ? "BEARISH" : "NEUTRAL";
    if ((bias === "BULLISH" && structure.trend === "BEARISH") ||
        (bias === "BEARISH" && structure.trend === "BULLISH")) bias = "NEUTRAL";
    return { timeframe, regime, bias, structure };
  });
  const directional = views.filter(v => v.bias !== "NEUTRAL");
  if (directional.length < 2) return { views, alignment: "INSUFFICIENT", score: 0, reasons: ["Fewer than two timeframes have a usable, non-conflicting directional bias"] };
  const bulls = directional.filter(v => v.bias === "BULLISH").length;
  const bears = directional.length - bulls;
  const alignment: AlignmentResult["alignment"] = bulls === bears ? "MIXED" : bulls > bears ? "BULLISH" : "BEARISH";
  const score = Math.max(bulls, bears) / directional.length;
  const reasons = alignment === "MIXED" ? ["Timeframes disagree"] : [`${Math.max(bulls, bears)} of ${directional.length} non-conflicting directional timeframes agree`];
  if (views.some(v => v.structure.bullishLiquiditySweep || v.structure.bearishLiquiditySweep)) reasons.push("One or more timeframes show a possible liquidity sweep; confirmation is still required");
  return { views, alignment, score, reasons };
}
