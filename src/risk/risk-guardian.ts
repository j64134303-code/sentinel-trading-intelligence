import { DEFAULT_LIMITS, type AccountRisk, type MarketSnapshot, type RiskLimits } from "../contracts/trading.ts";

export function riskGuardian(account: AccountRisk, snapshot: MarketSnapshot, limits: RiskLimits = DEFAULT_LIMITS): string[] {
  const reasons: string[] = [];
  const numeric = [account.equity, account.freeMargin, account.dailyDrawdownPct, account.aggregateOpenRiskPct, account.proposedRiskPct, snapshot.spreadBps, snapshot.eventRisk];
  const limitNumbers = [limits.maxRiskPerTradePct, limits.maxDailyDrawdownPct, limits.maxAggregateOpenRiskPct,
    limits.maxSpreadBps, limits.maxOpenPositions, limits.minRewardRisk, limits.maxTrapRisk,
    limits.maxFalseBreakoutRisk, limits.maxEntryQualityRisk, limits.maxSnapshotAgeMs,
    limits.minIndependentSources, limits.maxSourceDeviationBps];
  if (!numeric.every(Number.isFinite)) return ["Risk inputs contain non-finite values"];
  if (!limitNumbers.every(Number.isFinite) ||
      limits.maxRiskPerTradePct <= 0 || limits.maxDailyDrawdownPct <= 0 ||
      limits.maxAggregateOpenRiskPct <= 0 || limits.maxSpreadBps < 0 ||
      !Number.isInteger(limits.maxOpenPositions) || limits.maxOpenPositions < 1 ||
      limits.minRewardRisk <= 0 ||
      ![limits.maxTrapRisk, limits.maxFalseBreakoutRisk, limits.maxEntryQualityRisk].every(x => x >= 0 && x <= 1) ||
      limits.maxSnapshotAgeMs <= 0 || !Number.isInteger(limits.minIndependentSources) ||
      limits.minIndependentSources < 1 || limits.maxSourceDeviationBps < 0) {
    return ["Risk limits are malformed or outside safe bounds"];
  }
  if (account.equity <= 0 || account.freeMargin <= 0 || account.dailyDrawdownPct < 0 ||
      account.aggregateOpenRiskPct < 0 || account.proposedRiskPct < 0 ||
      !Number.isInteger(account.openPositions) || account.openPositions < 0 ||
      snapshot.spreadBps < 0 || snapshot.eventRisk < 0 || snapshot.eventRisk > 1) {
    return ["Risk inputs are outside valid bounds"];
  }
  if (account.equity <= 0 || account.freeMargin <= 0) reasons.push("Account equity or free margin is not positive");
  if (account.proposedRiskPct <= 0 || account.proposedRiskPct > limits.maxRiskPerTradePct) reasons.push("Proposed trade risk exceeds the per-trade limit");
  if (account.dailyDrawdownPct < 0 || account.dailyDrawdownPct >= limits.maxDailyDrawdownPct) reasons.push("Daily drawdown limit reached or invalid");
  if (account.aggregateOpenRiskPct < 0 || account.aggregateOpenRiskPct + account.proposedRiskPct > limits.maxAggregateOpenRiskPct) reasons.push("Aggregate open-risk limit would be exceeded");
  if (!Number.isInteger(account.openPositions) || account.openPositions < 0 || account.openPositions >= limits.maxOpenPositions) reasons.push("Open-position limit reached or invalid");
  if (snapshot.spreadBps > limits.maxSpreadBps) reasons.push("Spread exceeds the configured limit");
  if (snapshot.eventRisk >= 0.8) reasons.push("High event risk blocks new entries");
  return reasons;
}