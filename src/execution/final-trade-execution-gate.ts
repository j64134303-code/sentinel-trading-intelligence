import { evaluateBoundTradeAuthorization, type BoundTradeAuthorizationInput } from "./bound-trade-authorization.ts";
import { evaluateOrderSafetyGate, type OrderSafetyGateInput } from "./order-safety-gate.ts";

/**
 * Last fail-closed decision boundary for any future broker adapter.
 * Both system-bound proposal authorization and fresh pre-submit safety
 * checks are mandatory. This module deliberately never submits orders.
 */
export type FinalTradeExecutionGateInput = {
  authorization: BoundTradeAuthorizationInput;
  safety: Omit<OrderSafetyGateInput, "systemBinding" | "systemPolicy" | "strategyId">;
};

export type FinalTradeExecutionGateResult = {
  allowed: false;
  reasons: string[];
  checkedAt: number;
};

export function evaluateFinalTradeExecutionGate(
  input: FinalTradeExecutionGateInput
): FinalTradeExecutionGateResult {
  if (!input || typeof input !== "object" || !input.authorization || !input.safety) {
    return { allowed: false, reasons: ["Missing final execution-gate evidence"], checkedAt: 0 };
  }

  const authorization = evaluateBoundTradeAuthorization(input.authorization);
  const safety = evaluateOrderSafetyGate({
    ...input.safety,
    strategyId: input.authorization.binding?.strategyId ?? "",
    systemBinding: input.authorization.binding,
    systemPolicy: input.authorization.systemPolicy
  });

  const reasons = [
    ...(authorization.status === "BLOCKED" ? authorization.reasons : []),
    ...safety.reasons
  ];
  if (authorization.status !== "BLOCKED" && authorization.status !== "AWAITING_APPROVAL" &&
      authorization.status !== "AUTO_AUTHORIZED" && authorization.status !== "APPROVAL_AUTHORIZED") {
    reasons.push("Trade authorization returned an unknown state");
  }
  if (authorization.status === "AWAITING_APPROVAL") reasons.push("Exact trade proposal is awaiting user approval");
  return {
    allowed: false,
    reasons: [...new Set(reasons.length ? reasons : ["Broker execution remains disabled in this release"])],
    checkedAt: Number.isFinite(input.safety.now) ? input.safety.now : 0
  };
}
