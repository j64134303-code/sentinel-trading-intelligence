export type EmergencyTrigger =
  | "MANUAL"
  | "DAILY_LOSS_LIMIT"
  | "ACCOUNT_DRAWDOWN_LIMIT"
  | "MARGIN_RESERVE_BREACH"
  | "ACCOUNT_STATE_MISMATCH"
  | "STALE_ACCOUNT_STATE"
  | "BROKER_DISCONNECTED"
  | "MARKET_DATA_INVALID"
  | "UNMANAGED_EXPOSURE";

export interface EmergencyExitPolicy {
  maxDailyLossPct: number;
  maxAccountDrawdownPct: number;
  minFreeMarginPct: number;
  maxAccountStateAgeMs: number;
}

export interface EmergencyExitEvidence {
  observedAt: number;
  accountStateObservedAt: number;
  dailyLossPct: number;
  accountDrawdownPct: number;
  freeMarginPct: number;
  accountCountsReconciled: boolean;
  brokerConnected: boolean;
  marketDataValid: boolean;
  unmanagedExposure: boolean;
  manualActivation: boolean;
}

export interface EmergencyExitAssessment {
  contractVersion: "1.0";
  status: "CLEAR" | "TRIPPED";
  triggers: EmergencyTrigger[];
  actions: Array<
    | "HALT_NEW_ENTRIES"
    | "CANCEL_ELIGIBLE_PENDING_ENTRY_ORDERS"
    | "REQUEST_POSITION_REDUCTION_OR_CLOSE"
    | "REQUIRE_OPERATOR_REVIEW"
    | "REQUIRE_FRESH_RECONCILIATION_BEFORE_RESET"
  >;
  executionEligible: false;
  ordersSubmitted: false;
  assessedAt: number;
}

function validNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/**
 * Pure, fail-closed emergency circuit-breaker assessment.
 *
 * This module only produces safety decisions/intents. It deliberately has no
 * broker mutation capability: a separate, explicitly authorised execution
 * adapter must later validate and execute each action and reconcile fills.
 */
export function assessEmergencyExit(
  evidence: EmergencyExitEvidence,
  policy: EmergencyExitPolicy
): EmergencyExitAssessment {
  const invalid =
    !Number.isFinite(evidence.observedAt) ||
    !Number.isFinite(evidence.accountStateObservedAt) ||
    evidence.accountStateObservedAt > evidence.observedAt ||
    !validNonNegative(evidence.dailyLossPct) ||
    !validNonNegative(evidence.accountDrawdownPct) ||
    !validNonNegative(evidence.freeMarginPct) ||
    !validNonNegative(policy.maxDailyLossPct) ||
    !validNonNegative(policy.maxAccountDrawdownPct) ||
    !validNonNegative(policy.minFreeMarginPct) ||
    !Number.isSafeInteger(policy.maxAccountStateAgeMs) ||
    policy.maxAccountStateAgeMs <= 0;

  const triggers: EmergencyTrigger[] = [];
  if (invalid) {
    triggers.push("STALE_ACCOUNT_STATE");
    triggers.push("MARKET_DATA_INVALID");
  } else {
    if (evidence.manualActivation) triggers.push("MANUAL");
    if (evidence.dailyLossPct >= policy.maxDailyLossPct) triggers.push("DAILY_LOSS_LIMIT");
    if (evidence.accountDrawdownPct >= policy.maxAccountDrawdownPct) triggers.push("ACCOUNT_DRAWDOWN_LIMIT");
    if (evidence.freeMarginPct <= policy.minFreeMarginPct) triggers.push("MARGIN_RESERVE_BREACH");
    if (!evidence.accountCountsReconciled) triggers.push("ACCOUNT_STATE_MISMATCH");
    if (evidence.observedAt - evidence.accountStateObservedAt > policy.maxAccountStateAgeMs) triggers.push("STALE_ACCOUNT_STATE");
    if (!evidence.brokerConnected) triggers.push("BROKER_DISCONNECTED");
    if (!evidence.marketDataValid) triggers.push("MARKET_DATA_INVALID");
    if (evidence.unmanagedExposure) triggers.push("UNMANAGED_EXPOSURE");
  }

  const tripped = triggers.length > 0;
  return {
    contractVersion: "1.0",
    status: tripped ? "TRIPPED" : "CLEAR",
    triggers,
    actions: tripped
      ? [
          "HALT_NEW_ENTRIES",
          "CANCEL_ELIGIBLE_PENDING_ENTRY_ORDERS",
          "REQUEST_POSITION_REDUCTION_OR_CLOSE",
          "REQUIRE_OPERATOR_REVIEW",
          "REQUIRE_FRESH_RECONCILIATION_BEFORE_RESET"
        ]
      : [],
    executionEligible: false,
    ordersSubmitted: false,
    assessedAt: evidence.observedAt
  };
}
