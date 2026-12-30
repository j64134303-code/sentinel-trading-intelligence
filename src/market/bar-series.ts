import type { Candle } from "../contracts/trading.ts";
export interface BarSeriesPolicy {
  intervalMs: number;
  maxGapIntervals: number;
  allowSessionGaps: boolean;
}
export interface BarSeriesAssessment {
  valid: boolean;
  missingIntervals: number[];
  errors: string[];
  warnings: string[];
}
/** Checks fixed-interval bar alignment and missing observations. Exchange holidays/session gaps require an authoritative calendar and must not be guessed. */
export function assessBarSeries(candles: Candle[], policy: BarSeriesPolicy): BarSeriesAssessment {
  const errors: string[] = [];
  const warnings: string[] = [];
  const missingIntervals: number[] = [];
  if (!Number.isSafeInteger(policy.intervalMs) || policy.intervalMs <= 0 ||
      !Number.isSafeInteger(policy.maxGapIntervals) || policy.maxGapIntervals < 0) {
    return { valid: false, missingIntervals, errors: ["Bar-series policy is invalid"], warnings };
  }
  if (candles.length < 2) return { valid: false, missingIntervals, errors: ["At least two bars are required"], warnings };
  let previous = -Infinity;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (![c.time,c.open,c.high,c.low,c.close].every(Number.isFinite) ||
        c.open <= 0 || c.high <= 0 || c.low <= 0 || c.close <= 0 ||
        c.high < Math.max(c.open,c.close,c.low) || c.low > Math.min(c.open,c.close,c.high)) {
      errors.push(`Bar ${i} has invalid OHLC or timestamp data`);
    }
    if (c.time <= previous) errors.push("Bar timestamps must be strictly increasing");
    if (c.time % policy.intervalMs !== 0) errors.push(`Bar ${i} is not aligned to the configured interval`);
    if (i > 0 && c.time > previous) {
      const delta = c.time - previous;
      if (delta % policy.intervalMs !== 0) errors.push("Bar timestamps are not an exact multiple of the configured interval");
      else {
        const missing = delta / policy.intervalMs - 1;
        if (missing > 0) {
          missingIntervals.push(missing);
          if (policy.allowSessionGaps) warnings.push(`Detected ${missing} missing interval(s); confirm against an exchange calendar`);
          else if (missing > policy.maxGapIntervals) errors.push(`Unexpected gap of ${missing} interval(s)`);
          else warnings.push(`Small gap of ${missing} interval(s) detected`);
        }
      }
    }
    previous = c.time;
  }
  return { valid: errors.length === 0, missingIntervals, errors: [...new Set(errors)], warnings };
}
