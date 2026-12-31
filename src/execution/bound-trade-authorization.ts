import { evaluateTradeAuthority, type TradeApproval, type TradeProposal, type TradeAuthorityResult, type TradingAuthorityPolicy } from "./trading-authority.ts";
import { validateSystemTradeBinding, type SystemTradeBinding, type SystemTradePolicy } from "./system-trade-binding.ts";

export interface BoundTradeAuthorizationInput {
  binding: SystemTradeBinding;
  systemPolicy: SystemTradePolicy;
  proposal: TradeProposal;
  authorityPolicy: TradingAuthorityPolicy;
  now: number;
  approval?: TradeApproval;
}

/**
 * Single mandatory decision boundary for a proposed trade.
 * Identity is checked first, then proposal-to-identity consistency, then
 * freshness/risk/approval controls. It never submits an order.
 */
export function evaluateBoundTradeAuthorization(input: BoundTradeAuthorizationInput): TradeAuthorityResult {
  if (!input || typeof input !== "object") {
    return { status: "BLOCKED", reasons: ["Missing bound-trade authorization input"], maySubmitOrder: false };
  }

  const identity = validateSystemTradeBinding(input.binding, input.systemPolicy);
  if (!identity.allowed) {
    return { status: "BLOCKED", reasons: identity.reasons, maySubmitOrder: false };
  }

  const { binding, proposal } = input;
  if (!proposal || proposal.proposalId !== binding.tradeId ||
      proposal.accountId !== binding.accountId ||
      proposal.strategyId !== binding.strategyId ||
      proposal.symbol !== binding.instrument) {
    return {
      status: "BLOCKED",
      reasons: ["Trade proposal does not match its originating system, strategy, account, trade ID or instrument"],
      maySubmitOrder: false
    };
  }

  return evaluateTradeAuthority(proposal, input.authorityPolicy, input.now, input.approval);
}
