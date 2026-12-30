export type ForecastDirection = "UP" | "DOWN" | "NO_EDGE" | "UNAVAILABLE";

export interface ModelForecast {
  modelId: string;
  independenceGroup: string;
  symbol: string;
  horizonMs: number;
  probabilityUp: number;
  brierScore: number;
  calibrationSamples: number;
  generatedAt: number;
}

export interface ForecastPolicy {
  maxAgeMs: number;
  minIndependentGroups: number;
  minCalibrationSamples: number;
  maxBrierScore: number;
  maxModelDisagreement: number;
  minDirectionalProbability: number;
}

export interface ForecastAssessment {
  direction: ForecastDirection;
  probabilityUp?: number;
  confidence?: number;
  acceptedModels: string[];
  rejectedModels: Array<{ modelId: string; reason: string }>;
  reasons: string[];
  isTradeInstruction: false;
}

export const DEFAULT_FORECAST_POLICY: ForecastPolicy = {
  maxAgeMs: 60_000,
  minIndependentGroups: 2,
  minCalibrationSamples: 100,
  maxBrierScore: 0.22,
  maxModelDisagreement: 0.25,
  minDirectionalProbability: 0.60
};

/**
 * Combines independently developed, historically calibrated model forecasts.
 * It does not train models, fetch data, or submit trades. Insufficient evidence
 * produces UNAVAILABLE; disagreement produces NO_EDGE.
 */
export function assessForecastEnsemble(
  forecasts: ModelForecast[],
  symbol: string,
  horizonMs: number,
  now: number,
  policy: ForecastPolicy = DEFAULT_FORECAST_POLICY
): ForecastAssessment {
  const reasons: string[] = [];
  const rejectedModels: Array<{ modelId: string; reason: string }> = [];
  const accepted: ModelForecast[] = [];
  const seen = new Set<string>();
  const policyValid =
    Number.isFinite(now) && Number.isFinite(horizonMs) && horizonMs > 0 &&
    Number.isFinite(policy.maxAgeMs) && policy.maxAgeMs > 0 &&
    Number.isInteger(policy.minIndependentGroups) && policy.minIndependentGroups >= 2 &&
    Number.isInteger(policy.minCalibrationSamples) && policy.minCalibrationSamples > 0 &&
    Number.isFinite(policy.maxBrierScore) && policy.maxBrierScore > 0 && policy.maxBrierScore <= 1 &&
    Number.isFinite(policy.maxModelDisagreement) && policy.maxModelDisagreement >= 0 && policy.maxModelDisagreement <= 1 &&
    Number.isFinite(policy.minDirectionalProbability) && policy.minDirectionalProbability > 0.5 && policy.minDirectionalProbability <= 1;
  if (!policyValid) {
    return { direction: "UNAVAILABLE", acceptedModels: [], rejectedModels, reasons: ["Forecast policy or request is invalid"], isTradeInstruction: false };
  }

  for (const f of forecasts) {
    let reason = "";
    if (!f.modelId.trim() || !f.independenceGroup.trim() || !f.symbol.trim()) reason = "Model identity, independence group and symbol are required";
    else if (seen.has(f.modelId)) reason = "Duplicate model observation";
    else if (f.symbol.trim().toUpperCase() !== symbol.trim().toUpperCase()) reason = "Symbol mismatch";
    else if (f.horizonMs !== horizonMs) reason = "Forecast horizon mismatch";
    else if (![f.probabilityUp, f.brierScore, f.generatedAt, f.calibrationSamples].every(Number.isFinite)) reason = "Forecast contains non-finite values";
    else if (f.probabilityUp < 0 || f.probabilityUp > 1) reason = "Probability is outside 0..1";
    else if (f.brierScore < 0 || f.brierScore > policy.maxBrierScore) reason = "Model calibration error exceeds policy";
    else if (!Number.isInteger(f.calibrationSamples) || f.calibrationSamples < policy.minCalibrationSamples) reason = "Insufficient out-of-sample calibration history";
    else if (f.generatedAt > now || now - f.generatedAt > policy.maxAgeMs) reason = "Forecast is future-dated or stale";
    if (reason) rejectedModels.push({ modelId: f.modelId || "unknown", reason });
    else { seen.add(f.modelId); accepted.push(f); }
  }

  const groups = new Set(accepted.map(f => f.independenceGroup));
  if (groups.size < policy.minIndependentGroups) {
    reasons.push("Insufficient independent, calibrated model groups");
    return { direction: "UNAVAILABLE", acceptedModels: accepted.map(f => f.modelId), rejectedModels, reasons, isTradeInstruction: false };
  }
  const probabilities = accepted.map(f => f.probabilityUp);
  const disagreement = Math.max(...probabilities) - Math.min(...probabilities);
  if (disagreement > policy.maxModelDisagreement) {
    reasons.push("Independent models disagree beyond the permitted range");
    return { direction: "NO_EDGE", acceptedModels: accepted.map(f => f.modelId), rejectedModels, reasons, isTradeInstruction: false };
  }

  const weighted = accepted.reduce((sum, f) => sum + f.probabilityUp / Math.max(f.brierScore, 0.01), 0);
  const weights = accepted.reduce((sum, f) => sum + 1 / Math.max(f.brierScore, 0.01), 0);
  const probabilityUp = weighted / weights;
  const confidence = Math.max(probabilityUp, 1 - probabilityUp);
  const direction: ForecastDirection = confidence >= policy.minDirectionalProbability
    ? probabilityUp >= 0.5 ? "UP" : "DOWN"
    : "NO_EDGE";
  if (direction === "NO_EDGE") reasons.push("Forecast probability does not meet the directional confidence threshold");
  return { direction, probabilityUp, confidence, acceptedModels: accepted.map(f => f.modelId), rejectedModels, reasons, isTradeInstruction: false };
}
