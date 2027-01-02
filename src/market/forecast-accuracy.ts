export type ForecastOutcome = "UP" | "DOWN" | "FLAT";
export type ForecastDecision = ForecastOutcome | "ABSTAIN";
export interface ForecastAccuracySample {
  id: string;
  symbol: string;
  assetClass: string;
  horizonSeconds: number;
  regimeId: string;
  modelVersion: string;
  forecastAt: number;
  outcomeAt: number;
  probabilities: { up: number; down: number; flat: number };
  decision: ForecastDecision;
  actual: ForecastOutcome;
  /** Realised instrument return after spread, fees, funding, borrow and slippage. */
  actualNetBps: number;
  /** Must identify a fully matured, untouched out-of-sample observation. */
  evaluationSetId: string;
}
export interface ForecastAccuracyEvidence {
  symbol: string;
  assetClass: string;
  horizonSeconds: number;
  modelVersion: string;
  now: number;
  evaluationSetId: string;
  trainingDataCutoffAt: number;
  pointInTimeSafe: boolean;
  costsIncluded: boolean;
  samples: readonly ForecastAccuracySample[];
}
export interface ForecastAccuracyPolicy {
  minimumSamples: number;
  minimumSamplesPerClass: number;
  minimumSamplesPerRegime: number;
  minimumCoverage: number;
  targetAccuracy: number;
  targetMinimumRegimeAccuracy: number;
  targetWilsonLowerBound: number;
  targetMinimumClassRecall: number;
  maximumBrierScore: number;
  maximumLogLoss: number;
}
export interface ForecastAccuracyResult {
  status: "TARGET_MET" | "TARGET_NOT_MET" | "INCONCLUSIVE" | "REJECTED";
  identity: { symbol: string; assetClass: string; horizonSeconds: number; modelVersion: string };
  counts: { total: number; predicted: number; abstained: number; up: number; down: number; flat: number };
  coveragePct: number;
  directionalAccuracyPct: number | null;
  wilson95LowerBoundPct: number | null;
  classRecallPct: Record<ForecastOutcome, number | null>;
  brierScore: number | null;
  logLoss: number | null;
  meanNetBps: number | null;
  positiveNetFractionPct: number | null;
  regimeMetrics: Array<{ regimeId: string; total: number; predicted: number; coveragePct: number; accuracyPct: number | null; meanNetBps: number | null }>;
  findings: string[];
  limitations: string[];
  orderAuthorised: false;
}
const outcomes: readonly ForecastOutcome[] = ["UP", "DOWN", "FLAT"];
const finite = (n: number) => Number.isFinite(n);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
function wilsonLower(wins: number, n: number): number {
  if (n <= 0) return 0;
  const z = 1.959963984540054, p = wins / n, z2 = z * z;
  return (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
}
function empty(e: ForecastAccuracyEvidence | undefined, status: ForecastAccuracyResult["status"], reason: string): ForecastAccuracyResult {
  return {
    status, identity: { symbol: e?.symbol ?? "", assetClass: e?.assetClass ?? "", horizonSeconds: e?.horizonSeconds ?? 0, modelVersion: e?.modelVersion ?? "" },
    counts: { total: 0, predicted: 0, abstained: 0, up: 0, down: 0, flat: 0 },
    coveragePct: 0, directionalAccuracyPct: null, wilson95LowerBoundPct: null,
    classRecallPct: { UP: null, DOWN: null, FLAT: null }, brierScore: null, logLoss: null,
    meanNetBps: null, positiveNetFractionPct: null, regimeMetrics: [], findings: [reason],
    limitations: ["Forecast evaluation never authorises orders."], orderAuthorised: false
  };
}
/**
 * Evaluates completed, explicitly out-of-sample three-class forecasts.
 * It does not train a model, authenticate a dataset, or authorise execution.
 * Abstentions remain in the coverage denominator so a model cannot claim high
 * accuracy by silently discarding difficult observations.
 */
export function assessForecastAccuracy(e: ForecastAccuracyEvidence, p: ForecastAccuracyPolicy): ForecastAccuracyResult {
  if (!e || !p || typeof e.symbol !== "string" || !e.symbol.trim() || typeof e.assetClass !== "string" || !e.assetClass.trim() ||
      !Number.isInteger(e.horizonSeconds) || e.horizonSeconds <= 0 || typeof e.modelVersion !== "string" || !e.modelVersion.trim() ||
      typeof e.evaluationSetId !== "string" || !e.evaluationSetId.trim() || !finite(e.now) || !finite(e.trainingDataCutoffAt) ||
      e.trainingDataCutoffAt > e.now || e.pointInTimeSafe !== true || e.costsIncluded !== true || !Array.isArray(e.samples) ||
      !Number.isInteger(p.minimumSamples) || p.minimumSamples < 30 || !Number.isInteger(p.minimumSamplesPerClass) || p.minimumSamplesPerClass < 10 ||
      !Number.isInteger(p.minimumSamplesPerRegime) || p.minimumSamplesPerRegime < 10 ||
      !finite(p.minimumCoverage) || p.minimumCoverage <= 0 || p.minimumCoverage > 1 || !finite(p.targetAccuracy) || p.targetAccuracy < 0.5 || p.targetAccuracy > 1 ||
      !finite(p.targetMinimumRegimeAccuracy) || p.targetMinimumRegimeAccuracy < 0.5 || p.targetMinimumRegimeAccuracy > 1 ||
      !finite(p.targetWilsonLowerBound) || p.targetWilsonLowerBound < 0.5 || p.targetWilsonLowerBound > 1 ||
      !finite(p.targetMinimumClassRecall) || p.targetMinimumClassRecall < 0.5 || p.targetMinimumClassRecall > 1 ||
      !finite(p.maximumBrierScore) || p.maximumBrierScore <= 0 || p.maximumBrierScore > 2 ||
      !finite(p.maximumLogLoss) || p.maximumLogLoss <= 0) return empty(e, "REJECTED", "Forecast evidence or acceptance policy is invalid, not point-in-time safe, or excludes trading costs");
  if (e.samples.length > 1_000_000) return empty(e, "REJECTED", "Evaluation sample count exceeds the hard safety bound");
  const ids = new Set<string>();
  const classTotals: Record<ForecastOutcome, number> = { UP: 0, DOWN: 0, FLAT: 0 };
  const classCorrect: Record<ForecastOutcome, number> = { UP: 0, DOWN: 0, FLAT: 0 };
  let predicted = 0, correct = 0, brier = 0, logLoss = 0, net = 0, positiveNet = 0, previousForecastAt = -Infinity;
  const regimes = new Map<string, { total: number; predicted: number; correct: number; net: number }>();
  for (const s of e.samples) {
    if (!s || typeof s.id !== "string" || !s.id.trim() || ids.has(s.id) || typeof s.symbol !== "string" || s.symbol.trim().toUpperCase() !== e.symbol.trim().toUpperCase() ||
        s.assetClass !== e.assetClass || s.horizonSeconds !== e.horizonSeconds || s.modelVersion !== e.modelVersion ||
        s.evaluationSetId !== e.evaluationSetId || typeof s.regimeId !== "string" || !s.regimeId.trim() || !finite(s.forecastAt) || !finite(s.outcomeAt) || s.forecastAt <= e.trainingDataCutoffAt ||
        s.forecastAt < previousForecastAt || s.outcomeAt - s.forecastAt < e.horizonSeconds * 1000 || s.outcomeAt > e.now || !outcomes.includes(s.actual) ||
        !["UP", "DOWN", "FLAT", "ABSTAIN"].includes(s.decision) || !s.probabilities ||
        ![s.probabilities.up, s.probabilities.down, s.probabilities.flat].every(x => finite(x) && x >= 0 && x <= 1) ||
        Math.abs(s.probabilities.up + s.probabilities.down + s.probabilities.flat - 1) > 1e-8 ||
        !finite(s.actualNetBps)) return empty(e, "REJECTED", "A sample has mismatched identity, duplicate ID, look-ahead, outcome before declared horizon maturity, invalid probabilities or missing net-cost outcome");
    const actual = s.actual as ForecastOutcome;
    ids.add(s.id); previousForecastAt = s.forecastAt; classTotals[actual]++;
    const regime = regimes.get(s.regimeId) ?? { total: 0, predicted: 0, correct: 0, net: 0 };
    regime.total++;
    const probs = [s.probabilities.up, s.probabilities.down, s.probabilities.flat];
    const max = Math.max(...probs);
    const argmax: ForecastOutcome = probs[0] === max ? "UP" : probs[1] === max ? "DOWN" : "FLAT";
    if (s.decision !== "ABSTAIN" && s.decision !== argmax) return empty(e, "REJECTED", "Declared forecast decision does not match its highest class probability");
    const truth = [actual === "UP" ? 1 : 0, actual === "DOWN" ? 1 : 0, actual === "FLAT" ? 1 : 0];
    brier += probs.reduce((sum, x, i) => sum + (x - truth[i]!) ** 2, 0);
    logLoss += -Math.log(Math.max(1e-15, probs[outcomes.indexOf(actual)]!));
    if (s.decision !== "ABSTAIN") {
      predicted++; regime.predicted++; regime.net += s.actualNetBps; net += s.actualNetBps;
      if (s.actualNetBps > 0) positiveNet++;
      if (s.decision === actual) { correct++; regime.correct++; classCorrect[actual]++; }
    }
    regimes.set(s.regimeId, regime);
  }
  const total = e.samples.length, abstained = total - predicted;
  const counts = { total, predicted, abstained, up: classTotals.UP, down: classTotals.DOWN, flat: classTotals.FLAT };
  if (total < p.minimumSamples || outcomes.some(x => classTotals[x] < p.minimumSamplesPerClass) || predicted === 0) {
    const r = empty(e, "INCONCLUSIVE", "Insufficient matured out-of-sample observations overall, per class, or after abstentions");
    return { ...r, counts, coveragePct: total ? predicted / total * 100 : 0 };
  }
  const coverage = predicted / total, accuracy = correct / predicted;
  const recalls = {
    UP: classTotals.UP ? classCorrect.UP / classTotals.UP * 100 : null,
    DOWN: classTotals.DOWN ? classCorrect.DOWN / classTotals.DOWN * 100 : null,
    FLAT: classTotals.FLAT ? classCorrect.FLAT / classTotals.FLAT * 100 : null
  };
  const brierScore = brier / total, logLossScore = logLoss / total, meanNetBps = net / predicted;
  const regimeMetrics = [...regimes.entries()].map(([regimeId, x]) => ({
    regimeId, total: x.total, predicted: x.predicted, coveragePct: x.predicted / x.total * 100,
    accuracyPct: x.predicted ? x.correct / x.predicted * 100 : null,
    meanNetBps: x.predicted ? x.net / x.predicted : null
  }));
  const findings: string[] = [];
  if (regimeMetrics.some(x => x.total < p.minimumSamplesPerRegime)) findings.push("At least one observed regime lacks the minimum independent evaluation sample count");
  if (regimeMetrics.some(x => x.predicted === 0 || (x.accuracyPct ?? 0) / 100 < p.targetMinimumRegimeAccuracy)) findings.push("At least one market regime fails the minimum directional accuracy target");
  if (regimeMetrics.some(x => x.predicted > 0 && (x.meanNetBps ?? 0) <= 0)) findings.push("At least one market regime has non-positive mean net return after costs");
  if (coverage < p.minimumCoverage) findings.push("Forecast coverage is below policy; abstentions cannot be hidden");
  if (accuracy < p.targetAccuracy) findings.push("Directional accuracy is below the requested target");
  if (wilsonLower(correct, predicted) < p.targetWilsonLowerBound) findings.push("The 95% Wilson lower confidence bound does not establish the required accuracy");
  if (outcomes.some(x => (recalls[x] ?? 0) / 100 < p.targetMinimumClassRecall)) findings.push("At least one of UP, DOWN or FLAT class recall is below policy");
  if (brierScore > p.maximumBrierScore) findings.push("Multiclass Brier score exceeds policy");
  if (logLossScore > p.maximumLogLoss) findings.push("Multiclass log loss exceeds policy");
  if (meanNetBps <= 0) findings.push("Mean realised net return after costs is not positive");
  const status = findings.length ? "TARGET_NOT_MET" : "TARGET_MET";
  return {
    status, identity: { symbol: e.symbol, assetClass: e.assetClass, horizonSeconds: e.horizonSeconds, modelVersion: e.modelVersion },
    counts, coveragePct: coverage * 100, directionalAccuracyPct: accuracy * 100,
    wilson95LowerBoundPct: wilsonLower(correct, predicted) * 100, classRecallPct: recalls,
    brierScore, logLoss: logLossScore, meanNetBps, positiveNetFractionPct: positiveNet / predicted * 100,
    regimeMetrics, findings, limitations: [
      "This evaluator measures supplied forecasts; it does not verify the authenticity or independence of the underlying dataset.",
      "Point-in-time and untouched-out-of-sample declarations require external lineage controls and an independently reproducible evaluation.",
      "Accuracy is specific to this exact symbol, asset class, model version and horizon; it cannot be transferred to another market or regime.",
      "High directional accuracy does not by itself establish stable profitability, low drawdown or safe execution.",
      "The 95% Wilson lower bound is a statistical uncertainty check, not a guarantee of future accuracy."
    ], orderAuthorised: false
  };
}
