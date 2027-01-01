import type { Decision, DecisionInput } from "../contracts/trading.ts";
import { decide } from "./decision-engine.ts";
import { assessPortfolioIntelligence, type PortfolioIntelligenceInput } from "../portfolio/intelligence.ts";

/**
 * Portfolio-aware decision entry point. The portfolio snapshot and decision
 * evaluation must share the exact same timestamp so stale portfolio state
 * cannot silently authorise a new signal.
 */
export function decideWithPortfolio(
  input: DecisionInput,
  portfolio: PortfolioIntelligenceInput
): Decision {
  if (!portfolio || portfolio.asOf !== input.now) {
    return {
      contractVersion: "1.0",
      verdict: "BLOCK",
      reasons: ["Portfolio and decision evaluation timestamps do not match"],
      orderSubmitted: false
    };
  }
  const assessment = assessPortfolioIntelligence(portfolio);
  if (assessment.status !== "CLEAR") {
    return {
      contractVersion: "1.0",
      verdict: "BLOCK",
      reasons: ["Central portfolio risk guardian vetoed the decision", ...assessment.reasons],
      orderSubmitted: false
    };
  }
  return decide(input);
}
