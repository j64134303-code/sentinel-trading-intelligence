export type OutcomeDirection = "UP" | "DOWN" | "FLAT";
export type ForecastDecision = "UP" | "DOWN" | "ABSTAIN";

export interface ThreeWayForecastRecord {
  forecastId: string;
  systemId: string;
  assetClass: string;
  symbol: string;
  horizonMs: number;
  issuedAt: number;
  cutoffAt: number;
  modelVersion: string;
  calibrationVersion: string;
  regimeId: string;
  probabilityUp: number;
  probabilityDown: number;
  probabilityFlat: number;
  neutralBandBps: number;
  estimatedRoundTripCostBps: number;
  baseRateUp: number;
  baseRateDown: number;
  baseRateFlat: number;
  evidenceIds: readonly string[];
}

export interface RealizedForecastOutcome {
  forecastId: string;
  windowStartAt: number;
  windowEndAt: number;
  realizedAt: number;
  realizedReturnBps: number;
  realizedRoundTripCostBps: number;
}

export interface ForecastEvaluation {
  forecastId: string;
  systemId: string;
  assetClass: string;
  symbol: string;
  horizonMs: number;
  modelVersion: string;
  calibrationVersion: string;
  regimeId: string;
  probabilityUp: number;
  probabilityDown: number;
  probabilityFlat: number;
  actual: OutcomeDirection;
  decision: ForecastDecision;
  brierScore: number;
  baselineBrierScore: number;
  logLoss: number;
  netDirectionalReturnBps: number;
  realizedCostForecastErrorBps: number;
  beatBaseRate: boolean;
  evaluatedAt: number;
  isTradeInstruction: false;
}

export interface ForecastEvaluationPolicy {
  minimumDirectionalProbability: number;
  maximumProbability: number;
  maximumAbsoluteReturnBps: number;
  minimumEvidenceIds: number;
}

export const DEFAULT_OUTCOME_POLICY: ForecastEvaluationPolicy = {
  minimumDirectionalProbability: 0.60,
  maximumProbability: 1,
  maximumAbsoluteReturnBps: 1_000_000,
  minimumEvidenceIds: 1
};

function finite(value: number): boolean { return Number.isFinite(value); }
function classifyReturn(value: number, neutralBandBps: number): OutcomeDirection {
  if (value > neutralBandBps) return "UP";
  if (value < -neutralBandBps) return "DOWN";
  return "FLAT";
}
function validateDistribution(up: number, down: number, flat: number, maximum: number): boolean {
  return [up, down, flat].every(x => finite(x) && x >= 0 && x <= maximum) &&
    Math.abs(up + down + flat - 1) <= 1e-6;
}
function brier(up: number, down: number, flat: number, actual: OutcomeDirection): number {
  return (up - Number(actual === "UP")) ** 2 +
    (down - Number(actual === "DOWN")) ** 2 +
    (flat - Number(actual === "FLAT")) ** 2;
}
function logLoss(up: number, down: number, flat: number, actual: OutcomeDirection): number {
  const p = actual === "UP" ? up : actual === "DOWN" ? down : flat;
  return -Math.log(Math.max(p, 1e-15));
}

/**
 * Scores one immutable, point-in-time three-class forecast against a completed
 * future outcome. This is an evaluator, not a forecast generator or order API.
 */
export function evaluateForecastOutcome(
  forecast: ThreeWayForecastRecord,
  outcome: RealizedForecastOutcome,
  policy: ForecastEvaluationPolicy = DEFAULT_OUTCOME_POLICY
): ForecastEvaluation {
  const policyValid = finite(policy.minimumDirectionalProbability) &&
    policy.minimumDirectionalProbability > 0.5 && policy.minimumDirectionalProbability <= 1 &&
    finite(policy.maximumProbability) && policy.maximumProbability === 1 &&
    finite(policy.maximumAbsoluteReturnBps) && policy.maximumAbsoluteReturnBps > 0 &&
    Number.isInteger(policy.minimumEvidenceIds) && policy.minimumEvidenceIds > 0;
  if (!policyValid) throw new Error("Invalid forecast evaluation policy");

  const strings = [forecast.forecastId, forecast.systemId, forecast.assetClass, forecast.symbol,
    forecast.modelVersion, forecast.calibrationVersion, forecast.regimeId];
  if (strings.some(x => typeof x !== "string" || !x.trim())) throw new Error("Forecast identity is incomplete");
  if (outcome.forecastId !== forecast.forecastId) throw new Error("Forecast/outcome identity mismatch");
  if (!Number.isFinite(forecast.horizonMs) || !Number.isInteger(forecast.horizonMs) || forecast.horizonMs <= 0) throw new Error("Forecast horizon is invalid");
  if (![forecast.issuedAt, forecast.cutoffAt, outcome.windowStartAt, outcome.windowEndAt, outcome.realizedAt].every(finite)) throw new Error("Forecast chronology contains non-finite timestamps");
  if (forecast.issuedAt > forecast.cutoffAt || forecast.cutoffAt > outcome.windowStartAt) throw new Error("Look-ahead chronology violation");
  if (outcome.windowEndAt < outcome.windowStartAt + forecast.horizonMs || outcome.realizedAt < outcome.windowEndAt) throw new Error("Outcome window is incomplete or not yet observable");
  if (!finite(forecast.neutralBandBps) || forecast.neutralBandBps < 0 ||
      !finite(forecast.estimatedRoundTripCostBps) || forecast.estimatedRoundTripCostBps < 0 ||
      !finite(outcome.realizedReturnBps) || Math.abs(outcome.realizedReturnBps) > policy.maximumAbsoluteReturnBps ||
      !finite(outcome.realizedRoundTripCostBps) || outcome.realizedRoundTripCostBps < 0) throw new Error("Return or cost evidence is invalid");
  if (!Array.isArray(forecast.evidenceIds) || forecast.evidenceIds.length < policy.minimumEvidenceIds ||
      forecast.evidenceIds.some(x => typeof x !== "string" || !x.trim()) ||
      new Set(forecast.evidenceIds).size !== forecast.evidenceIds.length) throw new Error("Forecast evidence identifiers are missing or duplicated");

  const probs = [forecast.probabilityUp, forecast.probabilityDown, forecast.probabilityFlat];
  const base = [forecast.baseRateUp, forecast.baseRateDown, forecast.baseRateFlat];
  if (!validateDistribution(probs[0], probs[1], probs[2], policy.maximumProbability) ||
      !validateDistribution(base[0], base[1], base[2], policy.maximumProbability)) throw new Error("Forecast or base-rate probabilities must sum to one");

  const actual = classifyReturn(outcome.realizedReturnBps, forecast.neutralBandBps);
  const directionalProbability = Math.max(forecast.probabilityUp, forecast.probabilityDown);
  const decision: ForecastDecision = directionalProbability < policy.minimumDirectionalProbability
    ? "ABSTAIN"
    : forecast.probabilityUp >= forecast.probabilityDown ? "UP" : "DOWN";
  const netDirectionalReturnBps = decision === "ABSTAIN" ? 0 :
    (decision === "UP" ? outcome.realizedReturnBps : -outcome.realizedReturnBps) - outcome.realizedRoundTripCostBps;
  const score = brier(probs[0], probs[1], probs[2], actual);
  const baselineScore = brier(base[0], base[1], base[2], actual);
  return {
    forecastId: forecast.forecastId, systemId: forecast.systemId, assetClass: forecast.assetClass,
    symbol: forecast.symbol, horizonMs: forecast.horizonMs, modelVersion: forecast.modelVersion,
    calibrationVersion: forecast.calibrationVersion, regimeId: forecast.regimeId,
    probabilityUp: probs[0], probabilityDown: probs[1], probabilityFlat: probs[2], actual, decision, brierScore: score,
    baselineBrierScore: baselineScore, logLoss: logLoss(probs[0], probs[1], probs[2], actual),
    netDirectionalReturnBps, realizedCostForecastErrorBps: outcome.realizedRoundTripCostBps - forecast.estimatedRoundTripCostBps,
    beatBaseRate: score < baselineScore,
    evaluatedAt: outcome.realizedAt, isTradeInstruction: false
  };
}

export interface ForecastEvaluationSummary {
  systemId: string;
  assetClass: string;
  symbol: string;
  horizonMs: number;
  modelVersion: string;
  calibrationVersion: string;
  regimeId: string;
  sampleCount: number;
  meanBrierScore: number;
  meanBaselineBrierScore: number;
  meanLogLoss: number;
  directionalAccuracy: number;
  directionalAccuracyWilson95: { lower: number; upper: number } | null;
  multiclassExpectedCalibrationError: number;
  reliabilityBins: readonly { class: OutcomeDirection; bin: number; count: number; meanPredicted: number; observedFrequency: number }[];
  abstentionRate: number;
  meanNetDirectionalReturnBps: number;
  beatBaseRateCount: number;
  status: "INSUFFICIENT_EVIDENCE" | "EVALUATED";
}

/** Aggregates only exact matching system/instrument/horizon/model cohorts. */
export function summarizeForecastEvaluations(
  evaluations: readonly ForecastEvaluation[],
  minimumSamples = 100
): ForecastEvaluationSummary[] {
  if (!Number.isInteger(minimumSamples) || minimumSamples < 1) throw new Error("Minimum sample count must be a positive integer");
  const groups = new Map<string, ForecastEvaluation[]>();
  for (const item of evaluations) {
    if (![item.brierScore, item.baselineBrierScore, item.logLoss, item.netDirectionalReturnBps].every(finite) ||
        item.brierScore < 0 || item.baselineBrierScore < 0 || item.logLoss < 0 ||
        !finite(item.horizonMs) || item.horizonMs <= 0) throw new Error("Invalid evaluation record");
    const key = [item.systemId, item.assetClass, item.symbol, item.horizonMs, item.modelVersion, item.calibrationVersion, item.regimeId].join("|");
    const group = groups.get(key) ?? [];
    if (group.some(x => x.forecastId === item.forecastId)) throw new Error("Duplicate forecast evaluation");
    group.push(item);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const n = group.length;
    const mean = (f: (x: ForecastEvaluation) => number) => group.reduce((sum, x) => sum + f(x), 0) / n;
    const directional = group.filter(x => x.decision !== "ABSTAIN");
    const correct = directional.filter(x => x.decision === x.actual).length;
    let wilson: {lower:number;upper:number} | null = null;
    if (directional.length) {
      const z=1.959963984540054, nn=directional.length, phat=correct/nn, denom=1+z*z/nn;
      const center=(phat+z*z/(2*nn))/denom;
      const half=z*Math.sqrt(phat*(1-phat)/nn+z*z/(4*nn*nn))/denom;
      wilson={lower:Math.max(0,center-half),upper:Math.min(1,center+half)};
    }
    const classes: OutcomeDirection[]=["UP","DOWN","FLAT"];
    const reliabilityBins=classes.flatMap(cls=>Array.from({length:10},(_,bin)=>{
      const rows=group.map(x=>({p:cls==="UP"?x.probabilityUp:cls==="DOWN"?x.probabilityDown:x.probabilityFlat,y:Number(x.actual===cls)})).filter(x=>Math.min(9,Math.floor(x.p*10))===bin);
      return {class:cls,bin,count:rows.length,meanPredicted:rows.length?rows.reduce((s,x)=>s+x.p,0)/rows.length:0,observedFrequency:rows.length?rows.reduce((s,x)=>s+x.y,0)/rows.length:0};
    }));
    const calibrationN=group.length*3;
    const ece=reliabilityBins.reduce((sum,b)=>sum+b.count*Math.abs(b.meanPredicted-b.observedFrequency),0)/calibrationN;
    return {
      systemId: group[0].systemId, assetClass: group[0].assetClass, symbol: group[0].symbol,
      horizonMs: group[0].horizonMs, modelVersion: group[0].modelVersion,
      calibrationVersion: group[0].calibrationVersion, regimeId: group[0].regimeId, sampleCount: n,
      meanBrierScore: mean(x => x.brierScore),
      meanBaselineBrierScore: mean(x => x.baselineBrierScore),
      meanLogLoss: mean(x => x.logLoss),
      directionalAccuracy: directional.length ? correct / directional.length : 0,
      directionalAccuracyWilson95: wilson,
      multiclassExpectedCalibrationError: ece,
      reliabilityBins,
      abstentionRate: group.filter(x => x.decision === "ABSTAIN").length / n,
      meanNetDirectionalReturnBps: mean(x => x.netDirectionalReturnBps),
      beatBaseRateCount: group.filter(x => x.beatBaseRate).length,
      status: n < minimumSamples ? "INSUFFICIENT_EVIDENCE" : "EVALUATED"
    };
  });
}
