export type OrderState = "DRAFT" | "AWAITING_APPROVAL" | "APPROVED" | "SUBMITTING" | "ACKNOWLEDGED" | "PARTIALLY_FILLED" | "FILLED" | "CANCEL_PENDING" | "CANCELLED" | "REJECTED" | "UNKNOWN";
export type OrderEvent = "PREPARE" | "REQUEST_APPROVAL" | "APPROVE" | "REJECT_APPROVAL" | "SUBMIT" | "ACK" | "PARTIAL_FILL" | "FILL" | "CANCEL" | "CANCEL_ACK" | "BROKER_REJECT" | "TIMEOUT" | "RECONCILE";
const transitions: Record<OrderState, Partial<Record<OrderEvent, OrderState>>> = {
  DRAFT: { REQUEST_APPROVAL: "AWAITING_APPROVAL" },
  AWAITING_APPROVAL: { APPROVE: "APPROVED", REJECT_APPROVAL: "CANCELLED" },
  APPROVED: { SUBMIT: "SUBMITTING", CANCEL: "CANCELLED" },
  SUBMITTING: { ACK: "ACKNOWLEDGED", PARTIAL_FILL: "PARTIALLY_FILLED", FILL: "FILLED", BROKER_REJECT: "REJECTED", TIMEOUT: "UNKNOWN" },
  ACKNOWLEDGED: { PARTIAL_FILL: "PARTIALLY_FILLED", FILL: "FILLED", CANCEL: "CANCEL_PENDING", BROKER_REJECT: "REJECTED", TIMEOUT: "UNKNOWN" },
  PARTIALLY_FILLED: { PARTIAL_FILL: "PARTIALLY_FILLED", FILL: "FILLED", CANCEL: "CANCEL_PENDING", TIMEOUT: "UNKNOWN" },
  CANCEL_PENDING: { CANCEL_ACK: "CANCELLED", PARTIAL_FILL: "PARTIALLY_FILLED", FILL: "FILLED", TIMEOUT: "UNKNOWN" },
  UNKNOWN: { RECONCILE: "ACKNOWLEDGED", CANCEL_ACK: "CANCELLED", FILL: "FILLED", BROKER_REJECT: "REJECTED" },
  FILLED: {}, CANCELLED: {}, REJECTED: {}
};
export function transitionOrder(state: OrderState, event: OrderEvent): OrderState {
  const next = transitions[state][event];
  if (!next) throw new Error(`Illegal order transition: ${state} + ${event}`);
  return next;
}
export function maySubmitOrder(state: OrderState, explicitApproval: boolean): boolean {
  return state === "APPROVED" && explicitApproval;
}