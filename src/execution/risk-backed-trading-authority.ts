import type { AccountRisk, MarketSnapshot, RiskLimits } from "../contracts/trading.ts";
import { DEFAULT_LIMITS } from "../contracts/trading.ts";
import { riskGuardian } from "../risk/risk-guardian.ts";
import { evaluateTradeAuthority, type TradeApproval, type TradeProposal, type TradingAuthorityPolicy, type TradeAuthorityResult } from "./trading-authority.ts";

export interface TradeRiskContext {
  account: AccountRisk;
  snapshot: MarketSnapshot;
  limits?: RiskLimits;
}

function validateRiskEvidence(proposal: TradeProposal, account: AccountRisk, snapshot: MarketSnapshot, limits: RiskLimits, now: number): string[] {
  const reasons: string[] = [];
  const limitValues = Object.values(limits);
  if (!limitValues.every(Number.isFinite) || limits.maxRiskPerTradePct <= 0 ||
      limits.maxDailyDrawdownPct <= 0 || limits.maxAggregateOpenRiskPct <= 0 ||
      limits.maxSpreadBps <= 0 || !Number.isSafeInteger(limits.maxOpenPositions) || limits.maxOpenPositions < 1 ||
      limits.minRewardRisk <= 0 || limits.maxTrapRisk < 0 || limits.maxTrapRisk > 1 ||
      limits.maxFalseBreakoutRisk < 0 || limits.maxFalseBreakoutRisk > 1 ||
      limits.maxEntryQualityRisk < 0 || limits.maxEntryQualityRisk > 1 ||
      limits.maxSnapshotAgeMs <= 0 || !Number.isSafeInteger(limits.minIndependentSources) ||
      limits.minIndependentSources < 1 || limits.maxSourceDeviationBps <= 0) {
    reasons.push("Risk limit configuration is invalid or non-finite");
  }

  if (typeof snapshot.symbol !== "string" || typeof proposal.symbol !== "string" ||
      snapshot.symbol.trim().toUpperCase() !== proposal.symbol.trim().toUpperCase()) {
    reasons.push("Risk snapshot symbol does not match the proposed instrument");
  }
  if (!Number.isFinite(snapshot.observedAt) || snapshot.observedAt > now ||
      now - snapshot.observedAt > limits.maxSnapshotAgeMs) {
    reasons.push("Risk snapshot is stale or has an invalid timestamp");
  }
  if (!Number.isFinite(snapshot.spreadBps) || !Number.isFinite(snapshot.eventRisk) ||
      snapshot.spreadBps < 0 || snapshot.eventRisk < 0 || snapshot.eventRisk > 1) {
    reasons.push("Risk snapshot spread or event-risk measurement is invalid");
  }

  const sources = Array.isArray(snapshot.sources) ? snapshot.sources : [];
  const uniqueSources = new Set<string>();
  const mids: number[] = [];
  for (const source of sources) {
    if (!source || typeof source.id !== "string" || !source.id.trim() ||
        !Number.isFinite(source.bid) || !Number.isFinite(source.ask) ||
        source.bid <= 0 || source.ask < source.bid ||
        !Number.isFinite(source.observedAt) || source.observedAt > now ||
        now - source.observedAt > limits.maxSnapshotAgeMs) {
      reasons.push("Market source contains invalid, crossed or stale quote evidence");
      continue;
    }
    if (uniqueSources.has(source.id)) {
      reasons.push("Market snapshot contains duplicate source identities");
      continue;
    }
    uniqueSources.add(source.id);
    mids.push((source.bid + source.ask) / 2);
  }
  if (uniqueSources.size < limits.minIndependentSources) {
    reasons.push("Insufficient distinct market sources for independent price confirmation");
  } else if (mids.length >= limits.minIndependentSources) {
    const sorted = [...mids].sort((a, b) => a - b);
    const median = sorted.length % 2
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    if (mids.some(mid => Math.abs(mid - median) / median * 10_000 > limits.maxSourceDeviationBps)) {
      reasons.push("Market sources disagree beyond the configured price-deviation limit");
    }
  }

  const candles = Array.isArray(snapshot.candles) ? snapshot.candles : [];
  for (const candle of candles) {
    if (!candle || ![candle.time, candle.open, candle.high, candle.low, candle.close].every(Number.isFinite) ||
        candle.open <= 0 || candle.high <= 0 || candle.low <= 0 || candle.close <= 0 ||
        candle.high < Math.max(candle.open, candle.close, candle.low) ||
        candle.low > Math.min(candle.open, candle.close, candle.high) ||
        (candle.volume !== undefined && (!Number.isFinite(candle.volume) || candle.volume < 0))) {
      reasons.push("Candle history contains malformed OHLCV evidence");
      break;
    }
  }

  const accountNumbers = [account.equity, account.freeMargin, account.dailyDrawdownPct,
    account.aggregateOpenRiskPct, account.proposedRiskPct, account.openPositions];
  if (!accountNumbers.every(Number.isFinite)) reasons.push("Account risk contains non-finite values");
  if (Math.abs(account.proposedRiskPct - proposal.riskPctOfEquity) > 0.000001) {
    reasons.push("Account risk context does not match the proposal's declared risk percentage");
  }
  reasons.push(...riskGuardian(account, snapshot, limits));
  return [...new Set(reasons)];
}

/**
 * Computes the risk decision from account state and validated market evidence.
 * A caller-supplied boolean is never accepted as proof of safety.
 */
export function evaluateTradeAuthorityWithRisk(
  proposal: TradeProposal,
  policy: TradingAuthorityPolicy,
  context: TradeRiskContext,
  now: number,
  approval?: TradeApproval
): TradeAuthorityResult {
  const limits = context?.limits ?? DEFAULT_LIMITS;
  const evidenceReasons = !proposal || !policy || !context || !context.account || !context.snapshot || !Number.isFinite(now)
    ? ["Proposal, authority policy or independent account and market risk context is missing"]
    : validateRiskEvidence(proposal, context.account, context.snapshot, limits, now);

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
