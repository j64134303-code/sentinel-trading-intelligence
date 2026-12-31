import type { AccountRisk, MarketSnapshot, RiskLimits } from "../contracts/trading.ts";
import { DEFAULT_LIMITS } from "../contracts/trading.ts";
import { riskGuardian } from "../risk/risk-guardian.ts";
import { evaluateTradeAuthority, type TradeApproval, type TradeProposal, type TradingAuthorityPolicy, type TradeAuthorityResult } from "./trading-authority.ts";

export interface TradeRiskContext {
  account: AccountRisk;
  snapshot: MarketSnapshot;
  limits?: RiskLimits;
}

/**
 * Computes the risk decision from the actual account and market evidence.
 * A caller-supplied boolean is deliberately not accepted as proof of safety.
 */
export function evaluateTradeAuthorityWithRisk(
  proposal: TradeProposal,
  policy: TradingAuthorityPolicy,
  context: TradeRiskContext,
  now: number,
  approval?: TradeApproval
): TradeAuthorityResult {
  const limits = context?.limits ?? DEFAULT_LIMITS;
  const snapshot = context?.snapshot;
  const account = context?.account;
  const evidenceReasons: string[] = [];

  if (!proposal || !policy || !context || !account || !snapshot || !Number.isFinite(now)) {
    evidenceReasons.push("Proposal, authority policy or independent account and market risk context is missing");
  } else {
    const limitValues = Object.values(limits);
    if (!limitValues.every(Number.isFinite) || limits.maxRiskPerTradePct <= 0 ||
        limits.maxDailyDrawdownPct <= 0 || limits.maxAggregateOpenRiskPct <= 0 ||
        limits.maxSpreadBps <= 0 || limits.maxOpenPositions < 1 ||
        limits.maxSnapshotAgeMs <= 0 || limits.minIndependentSources < 1 ||
        limits.maxSourceDeviationBps <= 0) {
      evidenceReasons.push("Risk limit configuration is invalid or non-finite");
    }
    if (typeof snapshot.symbol !== "string" || typeof proposal.symbol !== "string" ||
        snapshot.symbol.trim().toUpperCase() !== proposal.symbol.trim().toUpperCase()) {
      evidenceReasons.push("Risk snapshot symbol does not match the proposed instrument");
    }
    if (!Number.isFinite(snapshot.observedAt) || snapshot.observedAt > now ||
        now - snapshot.observedAt > limits.maxSnapshotAgeMs) {
      evidenceReasons.push("Risk snapshot is stale or has an invalid timestamp");
    }
    if (!Number.isFinite(snapshot.spreadBps) || !Number.isFinite(snapshot.eventRisk) ||
        snapshot.spreadBps < 0 || snapshot.eventRisk < 0 || snapshot.eventRisk > 1) {
      evidenceReasons.push("Risk snapshot spread or event-risk measurement is invalid");
    }
    evidenceReasons.push(...riskGuardian(account, snapshot, limits));
  }

  const result = evaluateTradeAuthority(
    proposal,
    { ...policy, riskGuardianPassed: evidenceReasons.length === 0 },
    now,
    approval
  );
  if (evidenceReasons.length === 0) return result;
  return {
    status: "BLOCKED",
    reasons: [...new Set([...evidenceReasons, ...result.reasons])],
    maySubmitOrder: false
  };
}
