export type StrategyStage = "RESEARCH" | "BACKTESTED" | "OUT_OF_SAMPLE" | "WALK_FORWARD" | "DEMO" | "APPROVED" | "SUSPENDED" | "RETIRED";
export interface StrategyRecord {
  id: string;
  version: string;
  stage: StrategyStage;
  markets: string[];
  timeframes: string[];
  createdAt: number;
  metrics?: { trades: number; expectancyR: number; maxDrawdownPct: number; profitFactor: number; };
  promotionGateStatus?: "ELIGIBLE_FOR_DEMO" | "BLOCKED" | "INCONCLUSIVE";
}
const order: StrategyStage[] = ["RESEARCH", "BACKTESTED", "OUT_OF_SAMPLE", "WALK_FORWARD", "DEMO", "APPROVED"];
export function canPromoteStrategy(strategy: StrategyRecord, next: StrategyStage): boolean {
  const current = order.indexOf(strategy.stage);
  const target = order.indexOf(next);
  if (current < 0 || target !== current + 1 || !strategy.id.trim() || !strategy.version.trim()) return false;
  if (next === "DEMO" && strategy.promotionGateStatus !== "ELIGIBLE_FOR_DEMO") return false;
  if (next === "APPROVED") {
    const m = strategy.metrics;
    return Boolean(m && m.trades >= 100 && Number.isFinite(m.expectancyR) && m.expectancyR > 0 &&
      Number.isFinite(m.maxDrawdownPct) && m.maxDrawdownPct >= 0 && m.maxDrawdownPct <= 10 &&
      Number.isFinite(m.profitFactor) && m.profitFactor > 1);
  }
  return true;
}
export function promoteStrategy(strategy: StrategyRecord, next: StrategyStage): StrategyRecord {
  if (!canPromoteStrategy(strategy, next)) throw new Error("Strategy promotion requirements not met");
  return { ...strategy, stage: next };
}