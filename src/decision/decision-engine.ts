import { DEFAULT_LIMITS, type Decision, type DecisionInput, type DirectionEvidence } from "../contracts/trading.ts";
import { validateSnapshot } from "../market/data-quality.ts";
import { riskGuardian } from "../risk/risk-guardian.ts";
import { analyzeMarketThreats, threatDecision } from "../market/threat-analysis.ts";
import { assessEventRisk } from "../market/event-risk.ts";
import { assessMarketDriverIntelligence } from "../market/market-driver-intelligence.ts";

function ratio(e: DirectionEvidence, marketPrice: number): number | null {
  const risk = Math.abs(marketPrice - e.stopPrice);
  const reward = Math.abs(e.targetPrice - marketPrice);
  if (risk <= 0 || reward <= 0) return null;
  return reward / risk;
}

export function decide(input: DecisionInput): Decision {
  // The core decision engine is the mandatory integration point. No caller,
  // including legacy/direct callers, may bypass market-driver validation.
  if (!input.marketDriverEvidence || !input.marketDriverPolicy) {
    return { contractVersion: "1.0", verdict: "BLOCK", reasons: ["Market-driver evidence and its validation policy are mandatory in the core decision engine"], orderSubmitted: false };
  }
  const driverIdentityMatches =
    input.marketDriverEvidence.symbol.trim().toUpperCase() === input.snapshot.symbol.trim().toUpperCase() &&
    input.marketDriverEvidence.assetClass === input.assetClass &&
    input.marketDriverEvidence.horizon === input.marketDriverHorizon &&
    input.marketDriverEvidence.now === input.now;
  if (!driverIdentityMatches) {
    return { contractVersion: "1.0", verdict: "BLOCK", reasons: ["Market-driver evidence symbol, asset class, analysis horizon or timestamp does not match the core decision"], orderSubmitted: false };
  }
  const driverAssessment = assessMarketDriverIntelligence(input.marketDriverEvidence, input.marketDriverPolicy);
  if (driverAssessment.status !== "READY") {
    return { contractVersion: "1.0", verdict: "BLOCK", reasons: [...driverAssessment.findings.map(x => x.message), ...(!driverAssessment.findings.length ? ["Market-driver evidence is not ready"] : [])], orderSubmitted: false };
  }

  const limits = input.limits ?? DEFAULT_LIMITS;
  const dataErrors = validateSnapshot(input.snapshot, input.now, limits);
  if (dataErrors.length) return { contractVersion: "1.0", verdict: "BLOCK", reasons: dataErrors, orderSubmitted: false };
  if (input.eventCalendar) {
    const calendar = assessEventRisk({ ...input.eventCalendar, now: input.now });
    if (calendar.blocked) return { contractVersion: "1.0", verdict: "WAIT", reasons: calendar.reasons, orderSubmitted: false };
  }
  const threats = analyzeMarketThreats(input.snapshot, input.now);
  const threatStatus = threatDecision(threats);
  if (threatStatus === "HALT") return { contractVersion: "1.0", verdict: "HALT", reasons: threats.map(t => t.message), orderSubmitted: false };
  if (threatStatus === "WAIT") return { contractVersion: "1.0", verdict: "WAIT", reasons: threats.map(t => t.message), orderSubmitted: false };
  const riskErrors = riskGuardian(input.account, input.snapshot, limits);
  if (riskErrors.length) return { contractVersion: "1.0", verdict: "HALT", reasons: riskErrors, orderSubmitted: false };

  const marketPrice = input.snapshot.sources.reduce((sum, s) => sum + (s.bid + s.ask) / 2, 0) / input.snapshot.sources.length;
  const candidates = [input.long, input.short].filter((e): e is DirectionEvidence => Boolean(e));
  if (candidates.length === 0) return { contractVersion: "1.0", verdict: "WAIT", reasons: ["No validated directional setup"], orderSubmitted: false };
  if (input.long && input.short) return { contractVersion: "1.0", verdict: "WAIT", reasons: ["Conflicting long and short setups require independent resolution"], orderSubmitted: false };

  const e = candidates[0];
  const rr = ratio(e, marketPrice);
  const valid = e.trendConfirmed && e.structureConfirmed && e.momentumConfirmed &&
    [e.trapRisk, e.falseBreakoutRisk, e.entryQualityRisk].every(v => Number.isFinite(v) && v >= 0 && v <= 1) &&
    e.trapRisk <= limits.maxTrapRisk &&
    e.falseBreakoutRisk <= limits.maxFalseBreakoutRisk &&
    e.entryQualityRisk <= limits.maxEntryQualityRisk &&
    Number.isFinite(e.stopPrice) && Number.isFinite(e.targetPrice) &&
    (e.side === "LONG" ? e.stopPrice < marketPrice && e.targetPrice > marketPrice : e.stopPrice > marketPrice && e.targetPrice < marketPrice) &&
    rr !== null && rr >= limits.minRewardRisk;
  if (!valid) return { contractVersion: "1.0", verdict: "WAIT", reasons: ["Setup failed one or more entry-quality, direction, stop, target, or reward/risk checks"], orderSubmitted: false };
  return { contractVersion: "1.0", verdict: e.side, reasons: [...e.rationale, ...(threatStatus === "CAUTION" ? threats.map(t => t.message) : []), "Risk and data gates passed; execution is not enabled in this build"], rewardRisk: rr!, orderSubmitted: false };
}