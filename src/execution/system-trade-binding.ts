/**
 * Hard identity boundary between a trading system and every trade it proposes.
 * This is an additional fail-closed gate; it does not submit or approve orders.
 */
export type SystemTradeMode = "DEMO" | "LIVE_READ_ONLY" | "LIVE_EXECUTION";
export interface SystemTradeBinding {
  tradeId: string;
  systemId: string;
  systemVersion: string;
  strategyId: string;
  strategyVersion: string;
  accountId: string;
  accountSystemId: string;
  accountMode: SystemTradeMode;
  requestedMode: SystemTradeMode;
  market: string;
  instrument: string;
  timeframe: string;
  riskProfileId: string;
  riskProfileSystemId: string;
  signalSystemId: string;
  signalStrategyId: string;
  signalStrategyVersion: string;
}
export interface SystemTradePolicy {
  systemId: string;
  systemVersion: string;
  strategyId: string;
  strategyVersion: string;
  accountId: string;
  accountSystemId: string;
  accountMode: SystemTradeMode;
  allowedMarkets: readonly string[];
  allowedInstruments: readonly string[];
  allowedTimeframes: readonly string[];
  riskProfileId: string;
  riskProfileSystemId: string;
  strategyEnabled: boolean;
  strategyQuarantined: boolean;
  strategyStage: "RESEARCH" | "BACKTESTED" | "OUT_OF_SAMPLE" | "WALK_FORWARD" | "DEMO" | "APPROVED" | "SUSPENDED" | "RETIRED";
  liveExecutionEnabled: boolean;
}
export type SystemTradeBindingResult =
  | { allowed: true; systemId: string; strategyId: string; accountId: string; mode: SystemTradeMode }
  | { allowed: false; reasons: string[] };

const validText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const modes: readonly string[] = ["DEMO", "LIVE_READ_ONLY", "LIVE_EXECUTION"];

/**
 * Enforces exact system/strategy/account/risk-profile identity and capability
 * boundaries. LIVE_EXECUTION remains denied by this Phase-1 platform even if
 * all identities match; a separate future execution release is required.
 */
export function validateSystemTradeBinding(
  trade: SystemTradeBinding,
  policy: SystemTradePolicy
): SystemTradeBindingResult {
  const reasons: string[] = [];
  if (!trade || !policy || typeof trade !== "object" || typeof policy !== "object") {
    return { allowed: false, reasons: ["Trade binding or system policy is missing"] };
  }
  const requiredTrade = [
    trade.tradeId, trade.systemId, trade.systemVersion, trade.strategyId, trade.strategyVersion,
    trade.accountId, trade.accountSystemId, trade.market, trade.instrument, trade.timeframe,
    trade.riskProfileId, trade.riskProfileSystemId, trade.signalSystemId,
    trade.signalStrategyId, trade.signalStrategyVersion
  ];
  const requiredPolicy = [
    policy.systemId, policy.systemVersion, policy.strategyId, policy.strategyVersion,
    policy.accountId, policy.accountSystemId, policy.riskProfileId, policy.riskProfileSystemId
  ];
  if (!requiredTrade.every(validText) || !requiredPolicy.every(validText) ||
      !modes.includes(trade.requestedMode) || !modes.includes(trade.accountMode) ||
      !modes.includes(policy.accountMode) || !Array.isArray(policy.allowedMarkets) ||
      !Array.isArray(policy.allowedInstruments) || !Array.isArray(policy.allowedTimeframes) ||
      ![policy.strategyEnabled, policy.strategyQuarantined, policy.liveExecutionEnabled].every(v => typeof v === "boolean")) {
    return { allowed: false, reasons: ["Trade binding or policy is malformed"] };
  }

  const exact = (label: string, a: string, b: string) => { if (a !== b) reasons.push(label + " does not match this trading system"); };
  exact("System identity", trade.systemId, policy.systemId);
  exact("System version", trade.systemVersion, policy.systemVersion);
  exact("Strategy identity", trade.strategyId, policy.strategyId);
  exact("Strategy version", trade.strategyVersion, policy.strategyVersion);
  exact("Account identity", trade.accountId, policy.accountId);
  exact("Account ownership", trade.accountSystemId, policy.systemId);
  exact("Account policy ownership", policy.accountSystemId, policy.systemId);
  exact("Account mode", trade.accountMode, policy.accountMode);
  exact("Requested account mode", trade.requestedMode, policy.accountMode);
  exact("Risk profile identity", trade.riskProfileId, policy.riskProfileId);
  exact("Risk profile ownership", trade.riskProfileSystemId, policy.systemId);
  exact("Risk policy ownership", policy.riskProfileSystemId, policy.systemId);
  exact("Signal system identity", trade.signalSystemId, policy.systemId);
  exact("Signal strategy identity", trade.signalStrategyId, policy.strategyId);
  exact("Signal strategy version", trade.signalStrategyVersion, policy.strategyVersion);

  if (!policy.allowedMarkets.includes(trade.market)) reasons.push("Market is not enabled for this system");
  if (!policy.allowedInstruments.includes(trade.instrument)) reasons.push("Instrument is not enabled for this system");
  if (!policy.allowedTimeframes.includes(trade.timeframe)) reasons.push("Timeframe is not enabled for this system");
  if (!policy.strategyEnabled) reasons.push("Strategy is disabled");
  if (policy.strategyQuarantined) reasons.push("Strategy is quarantined");
  if (policy.strategyStage === "SUSPENDED" || policy.strategyStage === "RETIRED" || policy.strategyStage === "RESEARCH" ||
      policy.strategyStage === "BACKTESTED" || policy.strategyStage === "OUT_OF_SAMPLE" || policy.strategyStage === "WALK_FORWARD") {
    reasons.push("Strategy has not reached an eligible trading stage");
  }
  if (trade.requestedMode === "LIVE_READ_ONLY") reasons.push("Live accounts are read-only in Phase 1; recommendations only");
  if (trade.requestedMode === "LIVE_EXECUTION" || policy.liveExecutionEnabled) reasons.push("Live order execution is disabled in Phase 1");
  if (trade.requestedMode === "DEMO" && policy.strategyStage !== "DEMO" && policy.strategyStage !== "APPROVED") {
    reasons.push("Strategy is not approved for demo trading");
  }

  return reasons.length
    ? { allowed: false, reasons: [...new Set(reasons)] }
    : { allowed: true, systemId: policy.systemId, strategyId: policy.strategyId, accountId: policy.accountId, mode: trade.requestedMode };
}
