import type { Candle } from "../contracts/trading.ts";

export function ema(values: number[], period: number): number | null {
  if (!Number.isInteger(period) || period < 1 || values.length < period || values.some(v => !Number.isFinite(v))) return null;
  const multiplier = 2 / (period + 1);
  let result = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (const value of values.slice(period)) result = (value - result) * multiplier + result;
  return result;
}

export function atr(candles: Candle[], period: number): number | null {
  if (!Number.isInteger(period) || period < 1 || candles.length < period + 1) return null;
  const ranges = candles.slice(1).map((c, i) => Math.max(
    c.high - c.low,
    Math.abs(c.high - candles[i].close),
    Math.abs(c.low - candles[i].close)
  ));
  const selected = ranges.slice(-period);
  return selected.every(Number.isFinite) ? selected.reduce((a, b) => a + b, 0) / period : null;
}

export function rsi(closes: number[], period = 14): number | null {
  if (!Number.isInteger(period) || period < 1 || closes.length < period + 1 || closes.some(v => !Number.isFinite(v))) return null;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }
  const averageGain = gains / period;
  const averageLoss = losses / period;
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}