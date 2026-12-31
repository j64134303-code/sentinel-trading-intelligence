import type { WalkForwardReport } from "../backtesting/validation.ts";

export interface IndependentHoldoutEvidence {
  datasetId: string;
  datasetFingerprint: string;
  sourceGroups: readonly { id: string; observationCount: number }[];
  trainingDataEndAt: number;
  holdoutStartAt: number;
  holdoutEndAt: number;
  evaluatedAt: number;
  isChronological: boolean;
  isIndependent: boolean;
}
export interface RegimePromotionEvidence {
  regimeId: string;
  sampleCount: number;
  minimumSamples: number;
  netExpectancyPerTrade: number;
  maxDrawdownPct: number;
  status: "PASS" | "FAIL" | "INCONCLUSIVE";
}
export interface CostStressEvidence {
  baselineNetReturnPct: number;
  stressedNetReturnPct: number;
  stressMultiplier: number;
  includesCommission: boolean;
  includesSpread: boolean;
  includesSlippage: boolean;
  includesFundingAndBorrow: boolean;
}
export interface PromotionGatePolicy {
  minimumFolds: number;
  minimumTrades: number;
  minimumProfitableFoldPct: number;
  maximumMedianDrawdownPct: number;
  minimumRegimes: number;
  maximumSourceConcentrationPct: number;
  minimumCostStressMultiplier: number;
}
export interface StrategyPromotionEvidence {
  strategyId: string;
  strategyVersion: string;
  market: string;
  timeframe: string;
  holdout: IndependentHoldoutEvidence;
  walkForward: WalkForwardReport;
  regimes: readonly RegimePromotionEvidence[];
  costStress: CostStressEvidence;
}
export interface StrategyPromotionGateReport {
  status: "ELIGIBLE_FOR_DEMO" | "BLOCKED" | "INCONCLUSIVE";
  strategyId: string;
  strategyVersion: string;
  reasons: string[];
  sourceConcentrationPct: number;
  totalRegimeSamples: number;
  isTradeInstruction: false;
}

function finite(n: number): boolean { return Number.isFinite(n); }

/**
 * Independent, fail-closed research gate. Passing grants eligibility for a
 * separately monitored demo stage only; it never approves live orders.
 */
export function assessStrategyPromotion(
  evidence: StrategyPromotionEvidence,
  policy: PromotionGatePolicy
): StrategyPromotionGateReport {
  const reasons: string[] = [];
  const identity = [evidence?.strategyId, evidence?.strategyVersion, evidence?.market, evidence?.timeframe,
    evidence?.holdout?.datasetId, evidence?.holdout?.datasetFingerprint];
  if (!evidence || identity.some(x => typeof x !== "string" || !x.trim())) {
    throw new Error("Promotion evidence identity is incomplete");
  }
  if (!policy) throw new Error("Promotion gate policy is required");
  const p = [policy.minimumFolds, policy.minimumTrades, policy.minimumProfitableFoldPct,
    policy.maximumMedianDrawdownPct, policy.minimumRegimes,
    policy.maximumSourceConcentrationPct, policy.minimumCostStressMultiplier];
  if (!p.every(finite) || !Number.isInteger(policy.minimumFolds) || policy.minimumFolds < 2 ||
      !Number.isInteger(policy.minimumTrades) || policy.minimumTrades < 1 ||
      !Number.isInteger(policy.minimumRegimes) || policy.minimumRegimes < 2 ||
      policy.minimumProfitableFoldPct < 0 || policy.minimumProfitableFoldPct > 100 ||
      policy.maximumMedianDrawdownPct < 0 || policy.maximumSourceConcentrationPct <= 0 ||
      policy.maximumSourceConcentrationPct > 100 || policy.minimumCostStressMultiplier < 1) {
    throw new Error("Promotion gate policy is invalid");
  }
  const h = evidence.holdout;
  if (!Array.isArray(h.sourceGroups) || h.sourceGroups.length < 2 ||
      h.sourceGroups.some(x => !x || typeof x.id !== "string" || !x.id.trim() || !Number.isInteger(x.observationCount) || x.observationCount < 1) ||
      new Set(h.sourceGroups.map(x => x.id)).size !== h.sourceGroups.length) {
    reasons.push("Independent holdout requires at least two distinct source groups with positive observation counts");
  }
  if (!h.isChronological || !h.isIndependent || ![h.trainingDataEndAt,h.holdoutStartAt,h.holdoutEndAt,h.evaluatedAt].every(finite) ||
      h.trainingDataEndAt >= h.holdoutStartAt || h.holdoutStartAt >= h.holdoutEndAt ||
      h.evaluatedAt < h.holdoutEndAt) {
    reasons.push("Independent holdout chronology or independence is not verified");
  }
  const sourceGroups = Array.isArray(h.sourceGroups) ? h.sourceGroups : [];
  const sourceTotal = sourceGroups.reduce((sum, x) => sum + (finite(x?.observationCount) ? x.observationCount : 0), 0);
  const concentration = sourceTotal > 0 ? Math.max(...sourceGroups.map(x => finite(x?.observationCount) ? x.observationCount : 0)) / sourceTotal * 100 : 100;
  if (concentration > policy.maximumSourceConcentrationPct) {
    reasons.push("Evidence source concentration exceeds the promotion policy");
  }
  const wf = evidence.walkForward;
  if (!wf || wf.status === "INCONCLUSIVE") reasons.push("Walk-forward validation is inconclusive and has not passed");
  else if (wf.status === "FAIL") reasons.push("Walk-forward validation failed its predeclared thresholds");
  if (!wf || !Array.isArray(wf.folds) || wf.folds.length < policy.minimumFolds) reasons.push("Insufficient walk-forward folds");
  const folds = wf && Array.isArray(wf.folds) ? wf.folds : [];
  let foldsChronological = folds.length > 0;
  for (let i=0;i<folds.length;i++) {
    const fold=folds[i];
    const previous = i > 0 ? folds[i-1] : undefined;
    if (!fold || !Number.isInteger(fold.index) || fold.index !== i+1 ||
        !finite(fold.trainStart) || !finite(fold.trainEnd) || !finite(fold.testStart) || !finite(fold.testEnd) ||
        fold.trainStart !== 0 || fold.trainEnd >= fold.testStart || fold.testEnd < fold.testStart ||
        !fold.sufficientTrades || !fold.result || !Number.isInteger(fold.result.tradeCount) || fold.result.tradeCount < 0 ||
        !finite(fold.result.netPnl) || !finite(fold.result.maxDrawdownPct) || fold.result.maxDrawdownPct < 0 ||
        (i>0 && (!previous || fold.testStart <= previous.testEnd || fold.trainEnd <= previous.trainEnd))) foldsChronological=false;
  }
  if (!foldsChronological) reasons.push("Walk-forward folds are malformed, overlapping, or not expanding chronologically");
  if (!wf || !finite(wf.totalTrades) || wf.totalTrades < policy.minimumTrades) reasons.push("Insufficient aggregate walk-forward trades");
  if (!wf || !finite(wf.profitableFoldPct) || wf.profitableFoldPct < policy.minimumProfitableFoldPct) {
    reasons.push("Profitable-fold consistency is below threshold");
  }
  if (!wf || !finite(wf.medianDrawdownPct) || wf.medianDrawdownPct > policy.maximumMedianDrawdownPct) {
    reasons.push("Walk-forward median drawdown exceeds threshold");
  }
  const regimes = evidence.regimes;
  if (!Array.isArray(regimes) || regimes.length < policy.minimumRegimes) {
    reasons.push("Insufficient independently assessed market regimes");
  }
  const regimeIds = new Set<string>();
  let totalRegimeSamples = 0;
  for (const regime of regimes ?? []) {
    if (!regime || typeof regime.regimeId !== "string" || !regime.regimeId.trim() || regimeIds.has(regime.regimeId) ||
        !Number.isInteger(regime.sampleCount) || !Number.isInteger(regime.minimumSamples) ||
        regime.minimumSamples < 1 || !finite(regime.netExpectancyPerTrade) ||
        !finite(regime.maxDrawdownPct) || regime.maxDrawdownPct < 0) {
      reasons.push("Regime evidence is malformed or duplicated");
      continue;
    }
    regimeIds.add(regime.regimeId);
    totalRegimeSamples += regime.sampleCount;
    if (regime.sampleCount < regime.minimumSamples || regime.status === "INCONCLUSIVE") {
      reasons.push(`Regime ${regime.regimeId} has insufficient evidence`);
    } else if (regime.status !== "PASS" || regime.netExpectancyPerTrade <= 0) {
      reasons.push(`Regime ${regime.regimeId} failed its predeclared performance gate`);
    }
  }
  const cost = evidence.costStress;
  if (!cost || ![cost.baselineNetReturnPct,cost.stressedNetReturnPct,cost.stressMultiplier].every(finite) ||
      cost.stressMultiplier < policy.minimumCostStressMultiplier ||
      !cost.includesCommission || !cost.includesSpread || !cost.includesSlippage || !cost.includesFundingAndBorrow) {
    reasons.push("Cost stress is incomplete or below the required severity");
  } else if (cost.stressedNetReturnPct <= 0) {
    reasons.push("Strategy does not retain positive net return under stressed trading costs");
  }
  return {
    status: reasons.length ? (reasons.some(x => x.includes("insufficient") || x.includes("not verified") || x.includes("not passed")) ? "INCONCLUSIVE" : "BLOCKED") : "ELIGIBLE_FOR_DEMO",
    strategyId: evidence.strategyId, strategyVersion: evidence.strategyVersion, reasons,
    sourceConcentrationPct: concentration, totalRegimeSamples, isTradeInstruction: false
  };
}
