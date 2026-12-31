export type PaperSide = "BUY" | "SELL";
export interface PaperBookLevel { price: number; quantity: number; }
export interface PaperBookSnapshot {
  snapshotId: string;
  providerId: string;
  providerGroup: string;
  symbol: string;
  eventAt: number;
  receivedAt: number;
  sequence: number;
  authenticationProof: string;
  bids: readonly PaperBookLevel[];
  asks: readonly PaperBookLevel[];
}
export interface PaperIOCOrder {
  orderId: string;
  strategyId: string;
  symbol: string;
  side: PaperSide;
  quantity: number;
  limitPrice: number;
  submittedAt: number;
  arrivalAt: number;
}
export interface PaperExecutionPolicy {
  maxBookAgeMs: number;
  maxFutureSkewMs: number;
  maximumLevels: number;
  adverseSlippageBps: number;
  commissionBps: number;
}
export interface PaperFill {
  levelIndex: number;
  displayedPrice: number;
  simulatedFillPrice: number;
  quantity: number;
  notional: number;
}
export interface PaperExecutionResult {
  status: "REJECTED" | "NO_FILL" | "PARTIAL_FILL" | "FILLED";
  orderId: string;
  snapshotId: string | null;
  fills: PaperFill[];
  filledQuantity: number;
  remainingQuantity: number;
  averageFillPrice: number | null;
  grossNotional: number;
  commission: number;
  totalCostOrProceeds: number;
  reasons: string[];
  remainderAction: "NONE" | "CANCELLED_IOC";
  isPaperOnly: true;
  canSubmitLiveOrder: false;
}
const finite = (n: number) => Number.isFinite(n);
function validLevels(levels: readonly PaperBookLevel[], side: PaperSide): boolean {
  if (!Array.isArray(levels) || levels.length === 0) return false;
  let previous = side === "BUY" ? Number.POSITIVE_INFINITY : 0;
  for (const level of levels) {
    if (!level || !finite(level.price) || !finite(level.quantity) || level.price <= 0 || level.quantity <= 0) return false;
    if (side === "BUY" ? level.price >= previous : level.price <= previous) return false;
    previous = level.price;
  }
  return true;
}
/**
 * Deterministic, conservative IOC paper fill simulation against a timestamped
 * order-book snapshot. This is not a broker fill, queue model or live order API.
 */
export function simulatePaperIOC(
  order: PaperIOCOrder,
  book: PaperBookSnapshot,
  policy: PaperExecutionPolicy,
  now: number
): PaperExecutionResult {
  const reasons: string[] = [];
  const rejected = (reason: string): PaperExecutionResult => ({
    status: "REJECTED", orderId: typeof order?.orderId === "string" ? order.orderId : "unknown",
    snapshotId: typeof book?.snapshotId === "string" ? book.snapshotId : null,
    fills: [], filledQuantity: 0, remainingQuantity: finite(order?.quantity) && order.quantity > 0 ? order.quantity : 0,
    averageFillPrice: null, grossNotional: 0, commission: 0, totalCostOrProceeds: 0,
    reasons: [reason], remainderAction: "NONE", isPaperOnly: true, canSubmitLiveOrder: false
  });
  if (!order || !book || !policy || typeof order !== "object" || typeof book !== "object" || typeof policy !== "object") {
    return rejected("Order, book snapshot or policy is missing");
  }
  const numbers = [order.quantity, order.limitPrice, order.submittedAt, order.arrivalAt, book.eventAt,
    book.receivedAt, book.sequence, now, policy.maxBookAgeMs, policy.maxFutureSkewMs,
    policy.maximumLevels, policy.adverseSlippageBps, policy.commissionBps];
  if (![order.orderId, order.strategyId, order.symbol, book.snapshotId, book.providerId, book.providerGroup].every(x => typeof x === "string" && x.trim()) ||
      !["BUY", "SELL"].includes(order.side) || typeof book.symbol !== "string" || !numbers.every(finite) ||
      order.quantity <= 0 || order.limitPrice <= 0 || order.submittedAt > order.arrivalAt || order.arrivalAt > now ||
      book.eventAt > book.receivedAt || book.receivedAt > order.submittedAt ||
      order.arrivalAt - book.receivedAt > policy.maxBookAgeMs || book.eventAt > order.arrivalAt + policy.maxFutureSkewMs ||
      book.sequence < 0 || !Number.isSafeInteger(book.sequence) ||
      !Number.isInteger(policy.maximumLevels) || policy.maximumLevels < 1 ||
      policy.maxBookAgeMs <= 0 || policy.maxFutureSkewMs < 0 ||
      policy.adverseSlippageBps < 0 || policy.adverseSlippageBps > 1_000 ||
      policy.commissionBps < 0 || policy.commissionBps > 1_000) {
    return rejected("Paper order, snapshot chronology or execution policy is invalid/stale");
  }
  if (order.symbol.trim().toUpperCase() !== book.symbol.trim().toUpperCase()) return rejected("Order and book symbols do not match");
  if (!validLevels(book.bids, "BUY") || !validLevels(book.asks, "SELL")) return rejected("Order-book levels are malformed, unsorted or empty");
  if (book.bids[0].price >= book.asks[0].price) return rejected("Order book is crossed or locked; no paper fill is permitted");
  const levels = (order.side === "BUY" ? book.asks : book.bids).slice(0, policy.maximumLevels);
  const fills: PaperFill[] = [];
  let remaining = order.quantity;
  let grossNotional = 0;
  for (let i = 0; i < levels.length && remaining > 0; i++) {
    const level = levels[i];
    const adjusted = level.price * (order.side === "BUY"
      ? 1 + policy.adverseSlippageBps / 10_000
      : 1 - policy.adverseSlippageBps / 10_000);
    const withinLimit = order.side === "BUY" ? adjusted <= order.limitPrice : adjusted >= order.limitPrice;
    if (!withinLimit) break;
    const quantity = Math.min(remaining, level.quantity);
    const notional = quantity * adjusted;
    if (!finite(notional) || notional <= 0) return rejected("Simulated fill arithmetic overflowed or became invalid");
    fills.push({ levelIndex: i, displayedPrice: level.price, simulatedFillPrice: adjusted, quantity, notional });
    grossNotional += notional;
    remaining -= quantity;
  }
  const filledQuantity = order.quantity - remaining;
  const commission = grossNotional * policy.commissionBps / 10_000;
  if (![grossNotional, commission].every(finite)) return rejected("Simulated cost calculation is invalid");
  if (filledQuantity === 0) reasons.push("No displayed liquidity was executable within the bounded limit price after adverse slippage");
  if (remaining > 0 && filledQuantity > 0) reasons.push("Visible executable depth was insufficient; unfilled IOC remainder is cancelled");
  const averageFillPrice = filledQuantity > 0 ? grossNotional / filledQuantity : null;
  return {
    status: filledQuantity === 0 ? "NO_FILL" : remaining > 0 ? "PARTIAL_FILL" : "FILLED",
    orderId: order.orderId, snapshotId: book.snapshotId, fills, filledQuantity, remainingQuantity: remaining,
    averageFillPrice, grossNotional, commission,
    totalCostOrProceeds: order.side === "BUY" ? grossNotional + commission : grossNotional - commission,
    reasons, remainderAction: remaining > 0 ? "CANCELLED_IOC" : "NONE",
    isPaperOnly: true, canSubmitLiveOrder: false
  };
}
