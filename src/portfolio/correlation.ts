export interface ReturnObservation {
  timestamp: number;
  returnPct: number;
}

export interface ReturnSeries {
  symbol: string;
  observations: readonly ReturnObservation[];
}

export interface CorrelationEstimatePolicy {
  minSamples: number;
  maxObservationAgeMs: number;
  maxObservationsPerSeries: number;
}

export type CorrelationEstimateResult =
  | { status: "ESTIMATED"; symbolA: string; symbolB: string; correlation: number; sampleCount: number; observedAt: number }
  | { status: "UNAVAILABLE"; symbolA: string; symbolB: string; reason: string };

/**
 * Pairwise Pearson correlation over exact timestamp intersections only.
 * No forward-fill/interpolation is performed: asynchronous observations
 * are not treated as simultaneous. This is a risk diagnostic, not a forecast.
 */
export function estimatePairCorrelation(
  a: ReturnSeries,
  b: ReturnSeries,
  asOf: number,
  policy: CorrelationEstimatePolicy
): CorrelationEstimateResult {
  const symbolA = typeof a?.symbol === "string" ? a.symbol.trim().toUpperCase() : "";
  const symbolB = typeof b?.symbol === "string" ? b.symbol.trim().toUpperCase() : "";
  const unavailable = (reason: string): CorrelationEstimateResult => ({
    status: "UNAVAILABLE", symbolA, symbolB, reason
  });
  if (!symbolA || !symbolB || symbolA === symbolB) return unavailable("Correlation requires two distinct valid symbols");
  if (!Number.isFinite(asOf) || !Number.isInteger(policy?.minSamples) || policy.minSamples < 3 ||
      !Number.isFinite(policy.maxObservationAgeMs) || policy.maxObservationAgeMs <= 0 ||
      !Number.isInteger(policy.maxObservationsPerSeries) || policy.maxObservationsPerSeries < policy.minSamples) {
    return unavailable("Correlation estimation policy or evaluation time is invalid");
  }
  if (!Array.isArray(a.observations) || !Array.isArray(b.observations) ||
      a.observations.length > policy.maxObservationsPerSeries || b.observations.length > policy.maxObservationsPerSeries) {
    return unavailable("Return series are malformed or exceed the configured observation limit");
  }

  const validate = (observations: readonly ReturnObservation[]): string | null => {
    let previous = -Infinity;
    for (const item of observations) {
      if (!item || !Number.isFinite(item.timestamp) || !Number.isFinite(item.returnPct)) return "Return series contains malformed or non-finite observations";
      if (item.timestamp <= previous) return "Return timestamps must be strictly increasing and unique";
      if (item.timestamp > asOf) return "Return series contains a future-dated observation";
      previous = item.timestamp;
    }
    if (!observations.length || asOf - observations[observations.length - 1].timestamp > policy.maxObservationAgeMs) {
      return "Return series is empty or stale";
    }
    return null;
  };
  const invalidA = validate(a.observations);
  if (invalidA) return unavailable(`Series ${symbolA}: ${invalidA}`);
  const invalidB = validate(b.observations);
  if (invalidB) return unavailable(`Series ${symbolB}: ${invalidB}`);

  const bByTime = new Map(b.observations.map(x => [x.timestamp, x.returnPct]));
  const aligned: Array<[number, number]> = [];
  for (const item of a.observations) {
    const other = bByTime.get(item.timestamp);
    if (other !== undefined) aligned.push([item.returnPct, other]);
  }
  if (aligned.length < policy.minSamples) return unavailable("Insufficient exactly time-aligned return observations");

  const meanA = aligned.reduce((sum, x) => sum + x[0], 0) / aligned.length;
  const meanB = aligned.reduce((sum, x) => sum + x[1], 0) / aligned.length;
  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (const [x, y] of aligned) {
    const dx = x - meanA;
    const dy = y - meanB;
    covariance += dx * dy;
    varianceA += dx * dx;
    varianceB += dy * dy;
  }
  if (varianceA <= 0 || varianceB <= 0 || ![covariance, varianceA, varianceB].every(Number.isFinite)) {
    return unavailable("Correlation is undefined because at least one return series has zero variance or invalid aggregate statistics");
  }
  const correlation = covariance / Math.sqrt(varianceA * varianceB);
  if (!Number.isFinite(correlation)) return unavailable("Correlation calculation produced a non-finite result");
  return {
    status: "ESTIMATED",
    symbolA,
    symbolB,
    correlation: Math.max(-1, Math.min(1, correlation)),
    sampleCount: aligned.length,
    observedAt: Math.min(a.observations[a.observations.length - 1].timestamp, b.observations[b.observations.length - 1].timestamp)
  };
}
