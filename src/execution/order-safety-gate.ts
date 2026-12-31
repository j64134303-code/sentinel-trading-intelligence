import { maySubmitOrder, type OrderState } from "./order-state.ts";
import { validateSystemTradeBinding, type SystemTradeBinding, type SystemTradePolicy } from "./system-trade-binding.ts";

export interface OrderSafetyGateInput {
  orderState: OrderState;
  systemBinding: SystemTradeBinding;
  systemPolicy: SystemTradePolicy;
  explicitApproval: boolean;
  strategyId: string;
  strategyQuarantined: boolean;
  globalKillSwitchActive: boolean;
  brokerState: "RECONCILED" | "UNKNOWN" | "DISCONNECTED";
  marketDataIntegrity: "VALID" | "SUSPECT" | "INVALID";
  accountDrawdownPct: number;
  maxAccountDrawdownPct: number;
  evaluatedAt: number;
  now: number;
  maxStateAgeMs: number;
}

export interface OrderSafetyGateResult {
  allowed: false;
  reasons: string[];
  checkedAt: number;
}

/**
 * Mandatory fail-closed pre-submission guard.
 * This function never submits an order. A future broker gateway must call it
 * immediately before every submit/amend request using fresh, authoritative
 * state, and must fail closed if the guard cannot be evaluated.
 */
export function evaluateOrderSafetyGate(input: OrderSafetyGateInput): OrderSafetyGateResult {
  const reasons: string[] = [];
  const fail = (reason: string) => reasons.push(reason);

  if (!input || typeof input !== "object") {
    return { allowed: false, reasons: ["Missing safety state"], checkedAt: 0 };
  }
  if (typeof input.strategyId !== "string" || !input.strategyId.trim()) fail("Missing strategy identity");
  const identity = validateSystemTradeBinding(input.systemBinding, input.systemPolicy);
  if (!identity.allowed) fail("System/strategy/account identity gate failed: " + identity.reasons.join("; "));
  else if (identity.strategyId !== input.strategyId) fail("Order strategy does not match its bound system identity");
  if (!Number.isFinite(input.evaluatedAt) || !Number.isFinite(input.now) ||
      !Number.isFinite(input.maxStateAgeMs) || input.maxStateAgeMs < 0 ||
      input.evaluatedAt > input.now || input.now - input.evaluatedAt > input.maxStateAgeMs) {
    fail("Safety state is stale, future-dated or invalid");
  }
  if (input.globalKillSwitchActive !== false) fail("Global kill switch is active or unavailable");
  if (input.strategyQuarantined !== false) fail("Strategy is quarantined or quarantine state is unavailable");
  if (input.brokerState !== "RECONCILED") fail("Broker exposure is not fully reconciled");
  if (input.marketDataIntegrity !== "VALID") fail("Market data is not verified as valid");
  if (!Number.isFinite(input.accountDrawdownPct) || input.accountDrawdownPct < 0 ||
      input.accountDrawdownPct > 100 || !Number.isFinite(input.maxAccountDrawdownPct) ||
      input.maxAccountDrawdownPct <= 0 || input.maxAccountDrawdownPct > 100 ||
      input.accountDrawdownPct >= input.maxAccountDrawdownPct) {
    fail("Account drawdown limit is breached or its evidence is invalid");
  }
  if (!maySubmitOrder(input.orderState, input.explicitApproval)) {
    fail("Order is not in APPROVED state with explicit approval");
  }

  return { allowed: false, reasons: [...new Set(reasons.length ? reasons : ["Execution is disabled in this build"])], checkedAt: input.now };
}
