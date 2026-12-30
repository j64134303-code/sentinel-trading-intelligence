import type { FundamentalSnapshot } from "./instruments.ts";

export type EquityAssessment = "ATTRACTIVE" | "MIXED" | "WEAK" | "INCONCLUSIVE";

export interface SectorValuationReference {
  sector: string;
  medianPriceToEarnings: number;
  medianPriceToSales: number;
  sampleSize: number;
  observedAt: number;
}

export interface EquityAnalysis {
  assessment: EquityAssessment;
  coverage: number;
  growthScore: number | null;
  financialQualityScore: number | null;
  relativeValuationScore: number | null;
  compositeScore: number | null;
  warnings: string[];
  explanation: string[];
  isTradeSignal: false;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function scoreGrowth(revenue: number, earnings: number): number {
  const revenueScore = clamp(50 + revenue * 2);
  const earningsScore = clamp(50 + earnings * 1.5);
  return (revenueScore + earningsScore) / 2;
}

function scoreQuality(debtToEquity: number, freeCashFlow: number): number {
  const leverageScore = clamp(100 - debtToEquity * 20);
  const cashFlowScore = freeCashFlow > 0 ? 100 : freeCashFlow === 0 ? 50 : 0;
  return (leverageScore + cashFlowScore) / 2;
}

function relativeValuation(actual: number, sectorMedian: number): number {
  if (actual <= 0 || sectorMedian <= 0) return 0;
  return clamp(50 + ((sectorMedian - actual) / sectorMedian) * 50);
}

/**
 * Transparent, sector-relative screening only. It is not a fair-value model,
 * investment recommendation, or standalone trading signal.
 */
export function analyzeEquityFundamentals(
  data: FundamentalSnapshot,
  reference: SectorValuationReference,
  now: number,
  maxAgeMs: number
): EquityAnalysis {
  const warnings: string[] = [];
  const explanation: string[] = [];
  const required: Array<number | undefined> = [
    data.revenueGrowthPct, data.earningsGrowthPct, data.debtToEquity,
    data.freeCashFlow, data.priceToEarnings, data.priceToSales
  ];
  const coverage = required.filter(v => v !== undefined && Number.isFinite(v)).length / required.length;

  if (!data.symbol.trim() || !data.source.trim() || !data.fiscalPeriod.trim()) warnings.push("Missing instrument, source, or reporting-period identity");
  if (!Number.isFinite(data.observedAt) || data.observedAt > now || now - data.observedAt > maxAgeMs) warnings.push("Fundamental data is stale or has an invalid timestamp");
  if (!reference.sector.trim() || reference.sampleSize < 5 || !Number.isFinite(reference.medianPriceToEarnings) ||
      !Number.isFinite(reference.medianPriceToSales) || reference.medianPriceToEarnings <= 0 ||
      reference.medianPriceToSales <= 0 || !Number.isFinite(reference.observedAt) ||
      reference.observedAt > now || now - reference.observedAt > maxAgeMs) {
    warnings.push("Sector valuation reference is missing, weakly sampled, invalid, or stale");
  }
  if (coverage < 1) warnings.push("Fundamental coverage is incomplete; no composite assessment is issued");
  if (required.some(v => v !== undefined && !Number.isFinite(v))) warnings.push("Fundamental data contains non-finite values");
  if (data.debtToEquity !== undefined && data.debtToEquity < 0) warnings.push("Debt-to-equity is invalid");
  if (data.priceToEarnings !== undefined && data.priceToEarnings <= 0) warnings.push("Price-to-earnings must be positive");
  if (data.priceToSales !== undefined && data.priceToSales <= 0) warnings.push("Price-to-sales must be positive");

  if (warnings.length) {
    return { assessment: "INCONCLUSIVE", coverage, growthScore: null, financialQualityScore: null,
      relativeValuationScore: null, compositeScore: null, warnings, explanation, isTradeSignal: false };
  }

  const growthScore = scoreGrowth(data.revenueGrowthPct!, data.earningsGrowthPct!);
  const financialQualityScore = scoreQuality(data.debtToEquity!, data.freeCashFlow!);
  const peScore = relativeValuation(data.priceToEarnings!, reference.medianPriceToEarnings);
  const psScore = relativeValuation(data.priceToSales!, reference.medianPriceToSales);
  const relativeValuationScore = (peScore + psScore) / 2;
  const compositeScore = growthScore * 0.35 + financialQualityScore * 0.4 + relativeValuationScore * 0.25;

  explanation.push(`Growth score: ${growthScore.toFixed(1)}/100`);
  explanation.push(`Financial quality score: ${financialQualityScore.toFixed(1)}/100`);
  explanation.push(`Sector-relative valuation score: ${relativeValuationScore.toFixed(1)}/100`);
  explanation.push(`Valuation is compared with ${reference.sector} reference data (sample n=${reference.sampleSize})`);
  if (data.freeCashFlow! < 0) warnings.push("Negative free cash flow requires deeper cash-flow and funding analysis");
  if (data.debtToEquity! > 2) warnings.push("High leverage requires industry-specific review");
  if (data.earningsGrowthPct! < 0 && data.revenueGrowthPct! > 0) warnings.push("Revenue growth with falling earnings may indicate margin pressure");

  const assessment: EquityAssessment =
    compositeScore >= 65 && warnings.length === 0 ? "ATTRACTIVE" :
    compositeScore < 40 || financialQualityScore < 25 ? "WEAK" : "MIXED";

  return { assessment, coverage, growthScore, financialQualityScore, relativeValuationScore,
    compositeScore, warnings, explanation, isTradeSignal: false };
}
