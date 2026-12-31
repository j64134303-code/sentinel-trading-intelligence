/**
 * Deterministic, explainable market setup scanner.
 * This is a screening heuristic, not a predictive model or investment advice.
 * It never places orders and emits NO_TRADE when data or risk checks fail.
 */
export type Candle = {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
};
export type Quote = {
  instrument: string;
  time: string;
  bid: number;
  ask: number;
  tradeable: boolean;
};
export type ScanConfig = {
  maxSpreadBps: number;
  minRiskReward: number;
  maxQuoteAgeMs: number;
  stopAtrMultiple: number;
  targetRiskMultiple: number;
};
export type Opportunity =
  | { decision: "NO_TRADE"; instrument: string; reasons: string[]; evaluatedAt: string }
  | {
      decision: "WATCH" | "BUY" | "SELL";
      instrument: string;
      side: "BUY" | "SELL";
      entry: number;
      stopLoss: number;
      takeProfit: number;
      riskReward: number;
      spreadBps: number;
      heuristicScore: number;
      evidence: string[];
      invalidation: string;
      evaluatedAt: string;
    };

const DEFAULTS: ScanConfig = {
  maxSpreadBps: 8,
  minRiskReward: 2,
  maxQuoteAgeMs: 120_000,
  stopAtrMultiple: 1.5,
  targetRiskMultiple: 2.5
};
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
function noTrade(instrument: string, reasons: string[], evaluatedAt: string): Opportunity {
  return { decision: "NO_TRADE", instrument, reasons, evaluatedAt };
}
function mean(values: number[]): number {
  return values.reduce((sum, x) => sum + x, 0) / values.length;
}
function ema(values: number[], period: number): number {
  const alpha = 2 / (period + 1);
  let current = mean(values.slice(0, period));
  for (const value of values.slice(period)) current = alpha * value + (1 - alpha) * current;
  return current;
}
function atr(candles: Candle[], period = 14): number {
  const ranges = candles.slice(-period).map((c, i, arr) => {
    const previous = i === 0 ? candles[candles.length - period - 1]?.close ?? c.close : arr[i - 1]!.close;
    return Math.max(c.high - c.low, Math.abs(c.high - previous), Math.abs(c.low - previous));
  });
  return mean(ranges);
}
export function scanOpportunity(
  quote: Quote,
  candles: readonly Candle[],
  nowMs = Date.now(),
  config: Partial<ScanConfig> = {}
): Opportunity {
  const cfg = { ...DEFAULTS, ...config };
  const evaluatedAt = new Date(nowMs).toISOString();
  const reasons: string[] = [];
  if (!quote || typeof quote.instrument !== "string" || !/^[A-Z0-9_]{3,32}$/.test(quote.instrument)) reasons.push("Invalid instrument");
  if (!quote || !finite(quote.bid) || !finite(quote.ask) || quote.bid <= 0 || quote.ask <= 0 || quote.ask < quote.bid) reasons.push("Invalid bid/ask quote");
  if (!quote || typeof quote.time !== "string" || !Number.isFinite(Date.parse(quote.time))) reasons.push("Invalid quote timestamp");
  if (!quote || quote.tradeable !== true) reasons.push("Instrument is not tradeable");
  if (!Array.isArray(candles) || candles.length < 30) reasons.push("At least 30 candles are required");
  if (!finite(nowMs) || !finite(cfg.maxSpreadBps) || cfg.maxSpreadBps <= 0 ||
      !finite(cfg.minRiskReward) || cfg.minRiskReward < 1 ||
      !finite(cfg.maxQuoteAgeMs) || cfg.maxQuoteAgeMs <= 0 ||
      !finite(cfg.stopAtrMultiple) || cfg.stopAtrMultiple <= 0 ||
      !finite(cfg.targetRiskMultiple) || cfg.targetRiskMultiple < cfg.minRiskReward) reasons.push("Invalid scan or risk configuration");
  if (reasons.length) return noTrade(quote?.instrument ?? "UNKNOWN", reasons, evaluatedAt);

  const age = nowMs - Date.parse(quote.time);
  if (age < -5_000 || age > cfg.maxQuoteAgeMs) reasons.push("Quote is stale or timestamp is in the future");
  const mid = (quote.bid + quote.ask) / 2;
  const spreadBps = ((quote.ask - quote.bid) / mid) * 10_000;
  if (!finite(spreadBps) || spreadBps > cfg.maxSpreadBps) reasons.push("Spread exceeds configured maximum");

  const data = candles as readonly Candle[];
  for (let i = 0; i < data.length; i++) {
    const c = data[i]!;
    if (!c || !Number.isFinite(Date.parse(c.time)) || ![c.open,c.high,c.low,c.close].every(finite) ||
        c.low <= 0 || c.high < c.low || c.open < c.low || c.open > c.high || c.close < c.low || c.close > c.high ||
        (i > 0 && Date.parse(c.time) <= Date.parse(data[i-1]!.time))) {
      reasons.push("Candles contain invalid or unordered OHLC data"); break;
    }
  }
  if (reasons.length) return noTrade(quote.instrument, reasons, evaluatedAt);

  const closes = data.map(c => c.close);
  const fast = ema(closes.slice(-30), 9);
  const slow = ema(closes.slice(-30), 21);
  const volatility = atr(data as Candle[]);
  if (!finite(volatility) || volatility <= 0) return noTrade(quote.instrument, ["ATR is invalid or zero"], evaluatedAt);

  const recentHigh = Math.max(...data.slice(-6, -1).map(c => c.high));
  const recentLow = Math.min(...data.slice(-6, -1).map(c => c.low));
  const bullish = fast > slow && mid > fast && data[data.length - 1]!.close > recentHigh;
  const bearish = fast < slow && mid < fast && data[data.length - 1]!.close < recentLow;
  if (!bullish && !bearish) return noTrade(quote.instrument, [...reasons, "No aligned trend and breakout confirmation"], evaluatedAt);

  const direction = bullish ? "BUY" : "SELL";
  const entry = mid;
  const distance = volatility * cfg.stopAtrMultiple;
  const stopLoss = direction === "BUY" ? entry - distance : entry + distance;
  const takeProfit = direction === "BUY" ? entry + distance * cfg.targetRiskMultiple : entry - distance * cfg.targetRiskMultiple;
  const riskReward = Math.abs(takeProfit - entry) / Math.abs(entry - stopLoss);
  if (![entry,stopLoss,takeProfit,riskReward].every(finite) || stopLoss <= 0 || takeProfit <= 0 || riskReward < cfg.minRiskReward) {
    return noTrade(quote.instrument, ["Proposed levels failed risk validation"], evaluatedAt);
  }

  const evidence = [
    direction === "BUY" ? "9-period EMA is above 21-period EMA" : "9-period EMA is below 21-period EMA",
    direction === "BUY" ? "Latest close confirms a five-candle high breakout" : "Latest close confirms a five-candle low breakout",
    "Spread and quote freshness are within configured limits",
    `Stop distance is ${cfg.stopAtrMultiple} ATR; target is ${cfg.targetRiskMultiple}R`
  ];
  const heuristicScore = Math.min(95, 55 + (spreadBps <= cfg.maxSpreadBps / 2 ? 10 : 0) + (Math.abs(fast-slow) / volatility > 0.5 ? 10 : 0) + 10);
  return {
    decision: "WATCH",
    instrument: quote.instrument,
    side: direction,
    entry,
    stopLoss,
    takeProfit,
    riskReward,
    spreadBps,
    heuristicScore,
    evidence,
    invalidation: direction === "BUY" ? "Trend alignment fails or price closes back below the breakout level." : "Trend alignment fails or price closes back above the breakdown level.",
    evaluatedAt
  };
}
