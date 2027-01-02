import type { Candle, MarketSnapshot, RiskLimits } from "../contracts/trading.ts";

export function validateCandles(candles: Candle[]): string[] {
  const errors: string[] = [];
  if (candles.length < 2) return ["At least two candles are required"];
  let previousTime = -Infinity;
  for (const [index, candle] of candles.entries()) {
    const values = [candle.time, candle.open, candle.high, candle.low, candle.close];
    if (!values.every(Number.isFinite)) errors.push(`Candle ${index} contains a non-finite value`);
    if (candle.time <= previousTime) errors.push("Candle timestamps must be strictly increasing");
    if (candle.high < Math.max(candle.open, candle.close, candle.low)) errors.push(`Candle ${index} has invalid high`);
    if (candle.low > Math.min(candle.open, candle.close, candle.high)) errors.push(`Candle ${index} has invalid low`);
    if (candle.volume !== undefined && (!Number.isFinite(candle.volume) || candle.volume < 0)) errors.push(`Candle ${index} has invalid volume`);
    previousTime = candle.time;
  }
  return errors;
}

export function validateSnapshot(snapshot: MarketSnapshot, now: number, limits: RiskLimits): string[] {
  const errors = validateCandles(snapshot.candles);
  if (typeof snapshot.symbol !== "string" || !snapshot.symbol.trim()) errors.push("Symbol is missing");
  if (!Number.isFinite(snapshot.observedAt) || snapshot.observedAt > now) errors.push("Snapshot timestamp is invalid or in the future");
  if (now - snapshot.observedAt > limits.maxSnapshotAgeMs) errors.push("Market snapshot is stale");
  if (!Number.isFinite(snapshot.spreadBps) || snapshot.spreadBps < 0) errors.push("Spread is invalid");
  if (!Number.isFinite(snapshot.eventRisk) || snapshot.eventRisk < 0 || snapshot.eventRisk > 1) errors.push("Event risk must be between 0 and 1");
  if (!Array.isArray(snapshot.sources) || snapshot.sources.length < limits.minIndependentSources) errors.push("Insufficient independent price sources");
  const sourceIds = new Set(snapshot.sources.map(source => source.id));
  if (sourceIds.size !== snapshot.sources.length) errors.push("Duplicate price source identifiers");
  const groups = new Set<string>();
  for (const source of snapshot.sources) {
    if (typeof source.independenceGroup !== "string" || !source.independenceGroup.trim()) {
      errors.push("A price source is missing its verified independence group");
    } else {
      groups.add(source.independenceGroup.trim().toLowerCase());
    }
    if (typeof source.id !== "string" || !source.id.trim() || !Number.isFinite(source.bid) || !Number.isFinite(source.ask) || source.bid <= 0 || source.ask < source.bid) {
      errors.push("A price source has invalid bid/ask data");
    }
    if (!Number.isFinite(source.observedAt) || source.observedAt > now || now - source.observedAt > limits.maxSnapshotAgeMs) {
      errors.push("A price source is stale or has an invalid timestamp");
    }
  }
  if (groups.size < limits.minIndependentSources) errors.push("Insufficient distinct independent price-source groups");
  if (snapshot.sources.length >= 2 && snapshot.sources.every(s => Number.isFinite(s.bid) && Number.isFinite(s.ask) && s.bid > 0 && s.ask >= s.bid)) {
    const mids = snapshot.sources.map(s => (s.bid + s.ask) / 2);
    const reference = mids.reduce((a, b) => a + b, 0) / mids.length;
    if (reference > 0 && mids.some(mid => Math.abs(mid - reference) / reference * 10_000 > limits.maxSourceDeviationBps)) {
      errors.push("Price sources disagree beyond the allowed deviation");
    }
  }
  return [...new Set(errors)];
}