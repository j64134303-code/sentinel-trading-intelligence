import type { Decision, DecisionInput } from "../contracts/trading.ts";
import { decide } from "./decision-engine.ts";
import { assessPortfolioIntelligence, type PortfolioIntelligenceInput } from "../portfolio/intelligence.ts";
import { assessMarketDriverIntelligence } from "../market/market-driver-intelligence.ts";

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
  if (!input.marketDriverEvidence || !input.marketDriverPolicy) {
    return {
      contractVersion: "1.0",
      verdict: "BLOCK",
      reasons: ["Market-driver evidence and its validation policy are mandatory for guarded decisions"],
      orderSubmitted: false
    };
  }
  const drivers = assessMarketDriverIntelligence(input.marketDriverEvidence, input.marketDriverPolicy);
  const identityMatches = input.marketDriverEvidence.symbol.trim().toUpperCase() === input.snapshot.symbol.trim().toUpperCase()
    && input.marketDriverEvidence.now === input.now;
  if (!identityMatches || drivers.status !== "READY") {
    return {
      contractVersion: "1.0",
      verdict: "BLOCK",
      reasons: [
        ...(!identityMatches ? ["Market-driver evidence symbol or timestamp does not match the decision"] : []),
        ...drivers.findings.map(x => x.message),
        ...(!drivers.findings.length ? ["Market-driver evidence is not ready"] : [])
      ],
      orderSubmitted: false
    };
  }
  return decide(input);
}
