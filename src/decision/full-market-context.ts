import type { Decision, DecisionInput } from "../contracts/trading.ts";
import { decideWithPortfolio } from "./guarded-decision.ts";
import type { PortfolioIntelligenceInput } from "../portfolio/intelligence.ts";
import { assessAdaptiveRegime, type RegimePolicy } from "../market/adaptive-regime.ts";
import { assessStructure } from "../market/structure.ts";
import { assessMicrostructure, type MicrostructureSnapshot, type MicrostructurePolicy } from "../market/microstructure-intelligence.ts";
import { assessMarketDriverIntelligence } from "../market/market-driver-intelligence.ts";
import type { Candle } from "../contracts/trading.ts";

/**
 * Mandatory higher-level decision route for callers that have complete
 * market-context feeds. It deliberately fails closed: no partial provider,
 * stale context, uncertain regime, or directional disagreement is tradable.
 * This is a decision gate only; it never submits orders.
 */
export interface FullMarketContextInput {
  decision: DecisionInput;
  portfolio: PortfolioIntelligenceInput;
  bars: readonly Candle[];
  regimePolicy: RegimePolicy;
  microstructure: MicrostructureSnapshot;
  microstructurePolicy: MicrostructurePolicy;
  expectedSystem: RegimePolicy["system"];
  expectedTimeframe: string;
}

export interface FullMarketContextAssessment {
  status: "READY" | "WAIT" | "BLOCK";
  reasons: string[];
  regime: ReturnType<typeof assessAdaptiveRegime>;
  structure: ReturnType<typeof assessStructure>;
  microstructure: ReturnType<typeof assessMicrostructure>;
  driver: ReturnType<typeof assessMarketDriverIntelligence>;
  decision: Decision;
}

function blocked(reasons: string[], regime: FullMarketContextAssessment["regime"], structure: FullMarketContextAssessment["structure"], microstructure: FullMarketContextAssessment["microstructure"], driver: FullMarketContextAssessment["driver"]): FullMarketContextAssessment {
  return { status: "BLOCK", reasons, regime, structure, microstructure, driver, decision: { contractVersion: "1.0", verdict: "BLOCK", reasons, orderSubmitted: false } };
}

export function decideWithFullMarketContext(input: FullMarketContextInput): FullMarketContextAssessment {
  const fallbackRegimePolicy: RegimePolicy = { system: "FOREX", timeframe: "M15", fastEma: 2, slowEma: 3, atrPeriod: 2, efficiencyLookback: 2, volatilityLookback: 5, minimumBars: 7, volatilePercentile: 0.8, maximumAtrToPrice: 0.02, minimumTrendStrengthAtr: 0.5, minimumEfficiencyRatio: 0.5, maximumRangeEfficiencyRatio: 0.2, maximumRangeTrendStrengthAtr: 0.2 };
  const emptyRegime = assessAdaptiveRegime([], input?.regimePolicy ?? fallbackRegimePolicy);
  const emptyStructure = assessStructure([]);
  const emptyMicro = assessMicrostructure(input?.microstructure as MicrostructureSnapshot, input?.microstructurePolicy as MicrostructurePolicy);
  const emptyDriver = input?.decision?.marketDriverEvidence && input?.decision?.marketDriverPolicy
    ? assessMarketDriverIntelligence(input.decision.marketDriverEvidence, input.decision.marketDriverPolicy)
    : { status: "BLOCK" as const, symbol: "", assetClass: "FOREX" as const, horizon: "INTRADAY" as const, regimeId: "", contributions: [], netEstimatedImpactBps: null, grossEstimatedImpactBps: null, disagreementRatio: null, confidence: 0, findings: [{ code: "DRIVER_MISSING", severity: "BLOCK" as const, message: "Market-driver evidence and policy are required" }], isCausalProof: false as const, isTradeSignal: false as const, orderAuthorised: false as const };

  if (!input || !input.decision || !input.decision.snapshot || typeof input.decision.snapshot.symbol !== "string" || !input.portfolio || !Array.isArray(input.bars) || !input.regimePolicy || !input.microstructure || !input.microstructurePolicy) {
    return blocked(["Complete decision, portfolio and chronological market context are required"], emptyRegime, emptyStructure, emptyMicro, emptyDriver);
  }

  const regime = assessAdaptiveRegime(input.bars, input.regimePolicy);
  const structure = assessStructure([...input.bars]);
  const micro = assessMicrostructure(input.microstructure, input.microstructurePolicy);
  const driver = input.decision.marketDriverEvidence && input.decision.marketDriverPolicy
    ? assessMarketDriverIntelligence(input.decision.marketDriverEvidence, input.decision.marketDriverPolicy)
    : emptyDriver;
  const reasons: string[] = [];

  if (input.regimePolicy.system !== input.expectedSystem || input.regimePolicy.timeframe !== input.expectedTimeframe || typeof input.expectedTimeframe !== "string" || !input.expectedTimeframe.trim()) {
    reasons.push("Regime policy is not bound to the expected trading system and timeframe");
  }
  if (!regime.ready || regime.regime === "UNKNOWN" || regime.regime === "TRANSITIONAL") {
    reasons.push("Market regime is unavailable or transitional; wait for a classifiable regime");
  }
  if (input.microstructure.symbol.trim().toUpperCase() !== input.decision.snapshot.symbol.trim().toUpperCase() ||
      input.microstructure.now !== input.decision.now || input.microstructure.observedAt > input.decision.now) {
    reasons.push("Microstructure evidence does not match the decision instrument and timestamp");
  }
  if (!micro.readyForOpportunityReview || micro.status === "BLOCK" || micro.status === "WAIT") {
    reasons.push("Microstructure evidence is not eligible for opportunity review: " + micro.findings.map(x => x.message).join("; "));
  }
  if (driver.status !== "READY") reasons.push(...driver.findings.map(x => x.message));
  if (input.portfolio.asOf !== input.decision.now) reasons.push("Portfolio and market decision timestamps do not match");

  const candidate = input.decision.long ? "LONG" : input.decision.short ? "SHORT" : null;
  if (!candidate) reasons.push("No directional setup was supplied");
  if (candidate === "LONG" && (regime.direction !== "UP" || structure.trend !== "BULLISH" && !structure.bullishLiquiditySweep)) {
    reasons.push("Long setup conflicts with regime direction or market structure");
  }
  if (candidate === "SHORT" && (regime.direction !== "DOWN" || structure.trend !== "BEARISH" && !structure.bearishLiquiditySweep)) {
    reasons.push("Short setup conflicts with regime direction or market structure");
  }
  if (candidate === "LONG" && structure.bearishLiquiditySweep) reasons.push("Recent bearish liquidity sweep conflicts with the long setup");
  if (candidate === "SHORT" && structure.bullishLiquiditySweep) reasons.push("Recent bullish liquidity sweep conflicts with the short setup");

  if (reasons.length) {
    const hard = reasons.some(x => x.includes("does not match") || x.includes("not bound") || x.includes("not fully ready") || x.includes("required"));
    const assessment = blocked(reasons, regime, structure, micro, driver);
    if (!hard && reasons.every(x => x.includes("wait") || x.includes("transitional") || x.includes("conflicts") || x.includes("No directional"))) {
      return { ...assessment, status: "WAIT", decision: { ...assessment.decision, verdict: "WAIT" } };
    }
    return assessment;
  }

  const decision = decideWithPortfolio(input.decision, input.portfolio);
  return {
    status: decision.verdict === "LONG" || decision.verdict === "SHORT" ? "READY" : decision.verdict === "WAIT" ? "WAIT" : "BLOCK",
    reasons: decision.reasons,
    regime, structure, microstructure: micro, driver, decision
  };
}
