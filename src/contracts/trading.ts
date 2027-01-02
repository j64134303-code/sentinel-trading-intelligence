export type Side = "LONG" | "SHORT";
export type Verdict = Side | "WAIT" | "BLOCK" | "HALT";
export type MarketRegime = "TRENDING" | "RANGING" | "VOLATILE" | "TRANSITIONAL" | "UNKNOWN";

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface PriceSource {
  id: string;
  /** Vendor/venue ownership group; distinct IDs from one provider do not count as independent. */
  independenceGroup: string;
  bid: number;
  ask: number;
  observedAt: number;
}

export interface MarketSnapshot {
  symbol: string;
  observedAt: number;
  candles: Candle[];
  sources: PriceSource[];
  spreadBps: number;
  eventRisk: number;
}

export interface DirectionEvidence {
  side: Side;
  trendConfirmed: boolean;
  structureConfirmed: boolean;
  momentumConfirmed: boolean;
  trapRisk: number;
  falseBreakoutRisk: number;
  entryQualityRisk: number;
  stopPrice: number;
  targetPrice: number;
  rationale: string[];
}

export interface AccountRisk {
  equity: number;
  freeMargin: number;
  dailyDrawdownPct: number;
  aggregateOpenRiskPct: number;
  openPositions: number;
  proposedRiskPct: number;
}

export interface RiskLimits {
  maxRiskPerTradePct: number;
  maxDailyDrawdownPct: number;
  maxAggregateOpenRiskPct: number;
  maxSpreadBps: number;
  maxOpenPositions: number;
  minRewardRisk: number;
  maxTrapRisk: number;
  maxFalseBreakoutRisk: number;
  maxEntryQualityRisk: number;
  maxSnapshotAgeMs: number;
  minIndependentSources: number;
  maxSourceDeviationBps: number;
}

export const DEFAULT_LIMITS: RiskLimits = {
  maxRiskPerTradePct: 0.5,
  maxDailyDrawdownPct: 2,
  maxAggregateOpenRiskPct: 1.5,
  maxSpreadBps: 12,
  maxOpenPositions: 3,
  minRewardRisk: 2,
  maxTrapRisk: 0.25,
  maxFalseBreakoutRisk: 0.25,
  maxEntryQualityRisk: 0.35,
  maxSnapshotAgeMs: 30_000,
  minIndependentSources: 2,
  maxSourceDeviationBps: 8
};

export interface DecisionInput {
  /** Explicit decision identity prevents evidence from another asset class or horizon being reused. */
  assetClass: import("../market/instruments.ts").AssetClass;
  marketDriverHorizon: import("../market/market-driver-intelligence.ts").DriverHorizon;
  /** Runtime validation remains fail-closed even if an untyped caller omits these fields. */
  marketDriverEvidence?: import("../market/market-driver-intelligence.ts").DriverIntelligenceInput;
  marketDriverPolicy?: import("../market/market-driver-intelligence.ts").DriverIntelligencePolicy;
  now: number;
  eventCalendar?: { relevantCurrencies: string[]; events: Array<{ id: string; name: string; currency: string; impact: "LOW" | "MEDIUM" | "HIGH"; scheduledAt: number }>; blackoutBeforeMs: number; blackoutAfterMs: number };
  snapshot: MarketSnapshot;
  account: AccountRisk;
  long?: DirectionEvidence;
  short?: DirectionEvidence;
  limits?: RiskLimits;
}

export interface Decision {
  contractVersion: "1.0";
  verdict: Verdict;
  reasons: string[];
  rewardRisk?: number;
  orderSubmitted: false;
}