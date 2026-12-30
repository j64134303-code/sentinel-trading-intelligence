import type { Candle, MarketRegime } from "../contracts/trading.ts";
import { atr, ema } from "./indicators.ts";

export function assessRegime(candles: Candle[]): MarketRegime {
  if (candles.length < 31) return "UNKNOWN";
  const closes = candles.map(c => c.close);
  const fast = ema(closes, 10);
  const slow = ema(closes, 30);
  const volatility = atr(candles, 14);
  const last = closes.at(-1)!;
  if (fast === null || slow === null || volatility === null || last <= 0) return "UNKNOWN";
  const separation = Math.abs(fast - slow) / last;
  const volatilityRatio = volatility / last;
  if (volatilityRatio > 0.025) return "VOLATILE";
  if (separation < 0.0005) return "RANGING";
  if (separation > 0.001 && volatilityRatio < 0.015) return "TRENDING";
  return "TRANSITIONAL";
}