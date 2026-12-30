export interface ExecutionCostInput {
  bid: number;
  ask: number;
  quantity: number;
  contractMultiplier: number;
  commissionPerSide: number;
  slippageBpsPerSide: number;
}
export interface ExecutionCostEstimate {
  spreadCost: number;
  commissionCost: number;
  slippageCost: number;
  totalRoundTripCost: number;
  midPrice: number;
}

/**
 * Conservative round-trip estimate. All monetary outputs use the same currency
 * implied by the instrument's contract multiplier and commission inputs.
 * This is an estimate, not a broker quote or fill guarantee.
 */
export function estimateExecutionCost(input: ExecutionCostInput): ExecutionCostEstimate | null {
  const values = [input.bid, input.ask, input.quantity, input.contractMultiplier, input.commissionPerSide, input.slippageBpsPerSide];
  if (!values.every(Number.isFinite) || input.bid <= 0 || input.ask < input.bid ||
      input.quantity <= 0 || input.contractMultiplier <= 0 ||
      input.commissionPerSide < 0 || input.slippageBpsPerSide < 0 || input.slippageBpsPerSide > 10_000) return null;
  const midPrice = (input.bid + input.ask) / 2;
  const spreadCost = (input.ask - input.bid) * input.quantity * input.contractMultiplier;
  const commissionCost = input.commissionPerSide * 2;
  const slippageCost = midPrice * (input.slippageBpsPerSide / 10_000) * 2 * input.quantity * input.contractMultiplier;
  const totalRoundTripCost = spreadCost + commissionCost + slippageCost;
  if (![spreadCost, commissionCost, slippageCost, totalRoundTripCost].every(Number.isFinite)) return null;
  return { spreadCost, commissionCost, slippageCost, totalRoundTripCost, midPrice };
}
