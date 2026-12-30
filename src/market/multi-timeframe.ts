import type { Candle, MarketRegime } from "../contracts/trading.ts";
import { assessRegime } from "./regime.ts";
import { assessStructure } from "./structure.ts";
import { ema } from "./indicators.ts";

export interface TimeframeInput { timeframe: "M1" | "M5" | "M15" | "M30" | "H1" | "H4" | "D1" | "W1"; candles: Candle[] }
export interface TimeframeView { timeframe: TimeframeInput["timeframe"]; regime: MarketRegime; bias: "BULLISH" | "BEARISH" | "NEUTRAL"; structure: ReturnType<typeof assessStructure>; }
export interface AlignmentResult { views: TimeframeView[]; alignment: "BULLISH" | "BEARISH" | "MIXED" | "INSUFFICIENT"; score: number; reasons: string[] }

const rank = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1"];
export function assessMultiTimeframe(inputs: TimeframeInput[]): AlignmentResult {
  const unique = new Set(inputs.map(x => x.timeframe));
  if (unique.size !== inputs.length) return { views: [], alignment: "INSUFFICIENT", score: 0, reasons: ["Duplicate timeframe inputs"] };
  const ordered = [...inputs].sort((a, b) => rank.indexOf(a.timeframe) - rank.indexOf(b.timeframe));
  const views: TimeframeView[] = ordered.map(({ timeframe, candles }) => {
    const closes = candles.map(c => c.close);
    const fast = ema(closes, 10), slow = ema(closes, 30);
    const regime = assessRegime(candles);
    const bias: TimeframeView["bias"] = fast === null || slow === null || regime === "UNKNOWN" || regime === "VOLATILE"
      ? "NEUTRAL" : fast > slow ? "BULLISH" : fast < slow ? "BEARISH" : "NEUTRAL";
    return { timeframe, regime, bias, structure: assessStructure(candles) };
  });
  const directional = views.filter(v => v.bias !== "NEUTRAL");
  if (directional.length < 2) return { views, alignment: "INSUFFICIENT", score: 0, reasons: ["Fewer than two timeframes have a usable directional bias"] };
  const bulls = directional.filter(v => v.bias === "BULLISH").length;
  const bears = directional.length - bulls;
  const alignment: AlignmentResult["alignment"] = bulls === bears ? "MIXED" : bulls > bears ? "BULLISH" : "BEARISH";
  const score = Math.max(bulls, bears) / directional.length;
  return { views, alignment, score, reasons: alignment === "MIXED" ? ["Timeframes disagree"] : [`${Math.max(bulls, bears)} of ${directional.length} directional timeframes agree`] };
}