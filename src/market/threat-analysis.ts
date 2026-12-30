import type { Candle, MarketSnapshot } from "../contracts/trading.ts";

export type ThreatSeverity = "INFO" | "CAUTION" | "HIGH" | "CRITICAL";
export type ThreatCode =
  | "INSUFFICIENT_HISTORY"
  | "PRICE_GAP"
  | "VOLATILITY_SHOCK"
  | "VOLUME_ANOMALY"
  | "EXTREME_CANDLE_RANGE"
  | "LONG_UPPER_WICK"
  | "LONG_LOWER_WICK"
  | "SPREAD_EXPANSION"
  | "SOURCE_DIVERGENCE"
  | "EVENT_RISK"
  | "STALE_OBSERVATION";

export interface MarketThreat {
  code: ThreatCode;
  severity: ThreatSeverity;
  message: string;
  observedValue?: number;
  threshold?: number;
}

export interface ThreatAnalysisConfig {
  baselineBars: number;
  maxGapMultiple: number;
  maxRangeMultiple: number;
  maxVolatilityMultiple: number;
  maxVolumeMultiple: number;
  maxSpreadBps: number;
  maxSourceDeviationBps: number;
  highEventRisk: number;
  maxAgeMs: number;
}

export const DEFAULT_THREAT_CONFIG: ThreatAnalysisConfig = {
  baselineBars: 20,
  maxGapMultiple: 2.5,
  maxRangeMultiple: 3,
  maxVolatilityMultiple: 2.5,
  maxVolumeMultiple: 4,
  maxSpreadBps: 15,
  maxSourceDeviationBps: 8,
  highEventRisk: 0.75,
  maxAgeMs: 30_000
};

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

function validConfig(config: ThreatAnalysisConfig): boolean {
  return Number.isInteger(config.baselineBars) && config.baselineBars >= 5 &&
    [config.maxGapMultiple, config.maxRangeMultiple, config.maxVolatilityMultiple,
      config.maxVolumeMultiple, config.maxSpreadBps, config.maxSourceDeviationBps,
      config.highEventRisk, config.maxAgeMs].every(v => Number.isFinite(v) && v > 0) &&
    config.highEventRisk <= 1;
}

function candleRange(candle: Candle): number {
  return candle.high - candle.low;
}

export function analyzeMarketThreats(
  snapshot: MarketSnapshot,
  now: number,
  config: ThreatAnalysisConfig = DEFAULT_THREAT_CONFIG
): MarketThreat[] {
  const threats: MarketThreat[] = [];
  if (!validConfig(config)) {
    return [{ code: "INSUFFICIENT_HISTORY", severity: "CRITICAL", message: "Threat-analysis configuration is invalid; analysis cannot be trusted" }];
  }
  if (!Number.isFinite(snapshot.observedAt) || snapshot.observedAt > now || now - snapshot.observedAt > config.maxAgeMs) {
    threats.push({ code: "STALE_OBSERVATION", severity: "CRITICAL", message: "Market observation is stale or timestamp-invalid" });
  }
  if (snapshot.eventRisk >= config.highEventRisk) {
    threats.push({ code: "EVENT_RISK", severity: "HIGH", message: "Elevated event risk; avoid initiating exposure until the event is understood", observedValue: snapshot.eventRisk, threshold: config.highEventRisk });
  }
  if (!Number.isFinite(snapshot.spreadBps) || snapshot.spreadBps < 0) {
    threats.push({ code: "SPREAD_EXPANSION", severity: "CRITICAL", message: "Spread measurement is invalid" });
  } else if (snapshot.spreadBps > config.maxSpreadBps) {
    threats.push({ code: "SPREAD_EXPANSION", severity: "HIGH", message: "Spread is unusually wide and may make execution costly", observedValue: snapshot.spreadBps, threshold: config.maxSpreadBps });
  }

  const validSources = snapshot.sources.filter(s => Number.isFinite(s.bid) && Number.isFinite(s.ask) && s.bid > 0 && s.ask >= s.bid);
  if (validSources.length >= 2) {
    const mids = validSources.map(s => (s.bid + s.ask) / 2);
    const center = median(mids);
    const deviation = center > 0 ? Math.max(...mids.map(mid => Math.abs(mid - center) / center * 10_000)) : Infinity;
    if (deviation > config.maxSourceDeviationBps) {
      threats.push({ code: "SOURCE_DIVERGENCE", severity: "CRITICAL", message: "Independent price sources materially disagree; price discovery is unreliable", observedValue: deviation, threshold: config.maxSourceDeviationBps });
    }
  } else {
    threats.push({ code: "SOURCE_DIVERGENCE", severity: "HIGH", message: "Fewer than two valid price sources are available" });
  }

  const bars = snapshot.candles;
  if (bars.length < config.baselineBars + 1) {
    threats.push({ code: "INSUFFICIENT_HISTORY", severity: "HIGH", message: "Not enough candles to establish a robust market baseline" });
    return threats;
  }
  const latest = bars[bars.length - 1];
  const baseline = bars.slice(-(config.baselineBars + 1), -1);
  const ranges = baseline.map(candleRange).filter(v => Number.isFinite(v) && v > 0);
  const typicalRange = median(ranges);
  if (ranges.length < Math.ceil(config.baselineBars * 0.8) || typicalRange <= 0) {
    threats.push({ code: "INSUFFICIENT_HISTORY", severity: "HIGH", message: "Historical candle ranges are invalid or too sparse for threat detection" });
    return threats;
  }

  const previous = bars[bars.length - 2];
  const gap = Math.abs(latest.open - previous.close);
  if (gap > typicalRange * config.maxGapMultiple) {
    threats.push({ code: "PRICE_GAP", severity: "HIGH", message: "Opening price gap is unusually large versus recent typical range", observedValue: gap / typicalRange, threshold: config.maxGapMultiple });
  }
  const currentRange = candleRange(latest);
  if (currentRange > typicalRange * config.maxRangeMultiple) {
    threats.push({ code: "EXTREME_CANDLE_RANGE", severity: "HIGH", message: "Latest candle range is extreme relative to recent history", observedValue: currentRange / typicalRange, threshold: config.maxRangeMultiple });
  }
  const recentRanges = bars.slice(-5).map(candleRange);
  const recentAverage = recentRanges.reduce((sum, value) => sum + value, 0) / recentRanges.length;
  if (recentAverage > typicalRange * config.maxVolatilityMultiple) {
    threats.push({ code: "VOLATILITY_SHOCK", severity: "HIGH", message: "Recent volatility is substantially above its baseline", observedValue: recentAverage / typicalRange, threshold: config.maxVolatilityMultiple });
  }

  const volumes = baseline.map(c => c.volume).filter((v): v is number => v !== undefined && Number.isFinite(v) && v >= 0);
  if (latest.volume !== undefined && volumes.length >= Math.ceil(config.baselineBars * 0.8)) {
    const typicalVolume = median(volumes);
    if (typicalVolume > 0 && latest.volume > typicalVolume * config.maxVolumeMultiple) {
      threats.push({ code: "VOLUME_ANOMALY", severity: "CAUTION", message: "Latest volume is unusually high; investigate news, liquidation or event-driven activity", observedValue: latest.volume / typicalVolume, threshold: config.maxVolumeMultiple });
    }
  }

  const body = Math.abs(latest.close - latest.open);
  const upperWick = latest.high - Math.max(latest.open, latest.close);
  const lowerWick = Math.min(latest.open, latest.close) - latest.low;
  if (currentRange > 0 && upperWick / currentRange > 0.7 && upperWick > body * 2) {
    threats.push({ code: "LONG_UPPER_WICK", severity: "CAUTION", message: "Strong upper-wick rejection may indicate failed upside auction or unstable liquidity" });
  }
  if (currentRange > 0 && lowerWick / currentRange > 0.7 && lowerWick > body * 2) {
    threats.push({ code: "LONG_LOWER_WICK", severity: "CAUTION", message: "Strong lower-wick rejection may indicate failed downside auction or unstable liquidity" });
  }
  return threats;
}

export function threatDecision(threats: MarketThreat[]): "CLEAR" | "CAUTION" | "WAIT" | "HALT" {
  if (threats.some(t => t.severity === "CRITICAL")) return "HALT";
  if (threats.some(t => t.severity === "HIGH")) return "WAIT";
  if (threats.some(t => t.severity === "CAUTION")) return "CAUTION";
  return "CLEAR";
}
