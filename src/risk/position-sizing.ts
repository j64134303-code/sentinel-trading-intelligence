export interface PositionSizingInput {
  equity: number;
  riskPct: number;
  entryPrice: number;
  stopPrice: number;
  valuePerPriceUnitPerLot: number;
  lotStep: number;
  minLot: number;
  maxLot: number;
  estimatedRoundTripCostPerLot?: number;
}
export interface PositionSizingResult { lots: number; riskBudget: number; estimatedLoss: number; stopDistance: number; warnings: string[] }

export function calculatePositionSize(input: PositionSizingInput): PositionSizingResult | null {
  const values = [input.equity, input.riskPct, input.entryPrice, input.stopPrice, input.valuePerPriceUnitPerLot, input.lotStep, input.minLot, input.maxLot, input.estimatedRoundTripCostPerLot ?? 0];
  if (!values.every(Number.isFinite) || input.equity <= 0 || input.riskPct <= 0 || input.riskPct > 100 ||
      input.entryPrice <= 0 || input.stopPrice <= 0 || input.entryPrice === input.stopPrice ||
      input.valuePerPriceUnitPerLot <= 0 || input.lotStep <= 0 || input.minLot <= 0 || input.maxLot < input.minLot) return null;
  const distance = Math.abs(input.entryPrice - input.stopPrice);
  const budget = input.equity * input.riskPct / 100;
  const cost = Math.max(0, input.estimatedRoundTripCostPerLot ?? 0);
  const perLotLoss = distance * input.valuePerPriceUnitPerLot + cost;
  if (!Number.isFinite(perLotLoss) || perLotLoss <= 0) return null;
  const raw = budget / perLotLoss;
  const lots = Math.floor(raw / input.lotStep) * input.lotStep;
  if (lots < input.minLot) return { lots: 0, riskBudget: budget, estimatedLoss: 0, stopDistance: distance, warnings: ["Minimum broker volume would exceed the risk budget"] };
  const bounded = Math.min(lots, input.maxLot);
  const estimatedLoss = bounded * perLotLoss;
  return { lots: Number(bounded.toFixed(8)), riskBudget: budget, estimatedLoss, stopDistance: distance, warnings: estimatedLoss > budget ? ["Rounded size exceeds risk budget; reject order"] : [] };
}