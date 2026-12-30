export interface PortfolioPosition {
  symbol: string;
  riskPct: number;
}

export interface PortfolioExposureLimits {
  maxTotalOpenRiskPct: number;
  maxCorrelatedPairRiskPct: number;
  correlationThreshold: number;
  requireCompleteCorrelationMatrix: boolean;
}

export type CorrelationMatrix = Record<string, number>;

function pairKey(a: string, b: string): string {
  return [a.trim().toUpperCase(), b.trim().toUpperCase()].sort().join("|");
}

/**
 * Independent portfolio-level veto. Correlations must be estimated from
 * synchronized, sufficiently long return series by a separate research layer.
 * Missing correlations fail closed when requireCompleteCorrelationMatrix=true.
 */
export function validatePortfolioExposure(
  positions: PortfolioPosition[],
  correlations: CorrelationMatrix,
  limits: PortfolioExposureLimits
): string[] {
  const errors: string[] = [];
  const numericLimits = [
    limits.maxTotalOpenRiskPct,
    limits.maxCorrelatedPairRiskPct,
    limits.correlationThreshold
  ];
  if (!numericLimits.every(Number.isFinite) ||
      limits.maxTotalOpenRiskPct <= 0 ||
      limits.maxCorrelatedPairRiskPct <= 0 ||
      limits.correlationThreshold < 0 || limits.correlationThreshold > 1) {
    return ["Portfolio exposure limits are invalid"];
  }

  const seen = new Set<string>();
  for (const position of positions) {
    const symbol = position.symbol.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) errors.push("Portfolio contains a missing or duplicate symbol");
    seen.add(symbol);
    if (!Number.isFinite(position.riskPct) || position.riskPct < 0) {
      errors.push(`Risk for ${symbol || "unknown symbol"} is invalid`);
    }
  }
  if (errors.length) return [...new Set(errors)];

  const totalRisk = positions.reduce((sum, position) => sum + position.riskPct, 0);
  if (totalRisk > limits.maxTotalOpenRiskPct) {
    errors.push("Total portfolio open risk exceeds its limit");
  }

  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      const a = positions[i];
      const b = positions[j];
      const key = pairKey(a.symbol, b.symbol);
      const correlation = correlations[key];
      if (correlation === undefined) {
        if (limits.requireCompleteCorrelationMatrix) {
          errors.push(`Correlation is unavailable for ${a.symbol} and ${b.symbol}`);
        }
        continue;
      }
      if (!Number.isFinite(correlation) || correlation < -1 || correlation > 1) {
        errors.push(`Correlation for ${a.symbol} and ${b.symbol} is invalid`);
        continue;
      }
      if (Math.abs(correlation) >= limits.correlationThreshold &&
          a.riskPct + b.riskPct > limits.maxCorrelatedPairRiskPct) {
        errors.push(`Correlated exposure for ${a.symbol} and ${b.symbol} exceeds its limit`);
      }
    }
  }
  return [...new Set(errors)];
}
