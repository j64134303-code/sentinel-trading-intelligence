import type { InstrumentSpec } from "../market/instruments.ts";

export interface InstrumentSizingInput {
  equity: number;
  freeMargin: number;
  riskPct: number;
  entryPrice: number;
  stopPrice: number;
  instrument: InstrumentSpec;
  /** Explicit quote-currency to account-currency conversion rate. */
  quoteToAccountRate: number;
  /** Tick value for one quantity unit, denominated in quote currency. */
  tickValuePerQuantityQuote: number;
  /** Initial margin required for one quantity unit, in account currency. */
  marginPerQuantityAccount: number;
  estimatedRoundTripCostPerQuantityAccount?: number;
}
export interface InstrumentSizingResult {
  quantity: number;
  riskBudgetAccount: number;
  estimatedStopLossAccount: number;
  estimatedRoundTripCostsAccount: number;
  estimatedMarginAccount: number;
  stopTicks: number;
  warnings: string[];
}

export function calculateInstrumentPositionSize(input: InstrumentSizingInput): InstrumentSizingResult | null {
  const spec = input.instrument;
  const values = [
    input.equity, input.freeMargin, input.riskPct, input.entryPrice, input.stopPrice,
    input.quoteToAccountRate, input.tickValuePerQuantityQuote, input.marginPerQuantityAccount,
    input.estimatedRoundTripCostPerQuantityAccount ?? 0,
    spec.tickSize, spec.minQuantity, spec.quantityStep, spec.maxLeverage
  ];
  if (!values.every(Number.isFinite) || input.equity <= 0 || input.freeMargin < 0 ||
      input.riskPct <= 0 || input.riskPct > 100 || input.entryPrice <= 0 ||
      input.stopPrice <= 0 || input.entryPrice === input.stopPrice ||
      input.quoteToAccountRate <= 0 || input.tickValuePerQuantityQuote <= 0 ||
      input.marginPerQuantityAccount <= 0 || spec.tickSize <= 0 ||
      spec.minQuantity <= 0 || spec.quantityStep <= 0 || spec.maxLeverage <= 0 ||
      (input.estimatedRoundTripCostPerQuantityAccount !== undefined &&
        input.estimatedRoundTripCostPerQuantityAccount < 0) ||
      (spec.fractionalQuantityAllowed !== true && spec.fractionalQuantityAllowed !== false) ||
      (spec.fractionalQuantityAllowed === false &&
        (!Number.isInteger(spec.minQuantity) || !Number.isInteger(spec.quantityStep)))) return null;
  const distance = Math.abs(input.entryPrice - input.stopPrice);
  const stopTicks = Math.ceil(distance / spec.tickSize - 1e-10);
  if (!Number.isSafeInteger(stopTicks) || stopTicks < 1) return null;
  const costPerQuantity = input.estimatedRoundTripCostPerQuantityAccount ?? 0;
  const stopLossPerQuantity = stopTicks * input.tickValuePerQuantityQuote * input.quoteToAccountRate;
  const totalRiskPerQuantity = stopLossPerQuantity + costPerQuantity;
  if (!Number.isFinite(totalRiskPerQuantity) || totalRiskPerQuantity <= 0) return null;
  const riskBudgetAccount = input.equity * input.riskPct / 100;
  const riskLimited = Math.floor((riskBudgetAccount / totalRiskPerQuantity) / spec.quantityStep) * spec.quantityStep;
  const marginLimited = Math.floor((input.freeMargin / input.marginPerQuantityAccount) / spec.quantityStep) * spec.quantityStep;
  const quantity = Math.min(riskLimited, marginLimited);
  if (!Number.isFinite(quantity) || quantity < spec.minQuantity) {
    return {
      quantity: 0, riskBudgetAccount, estimatedStopLossAccount: 0,
      estimatedRoundTripCostsAccount: 0, estimatedMarginAccount: 0, stopTicks,
      warnings: ["Minimum tradable quantity exceeds risk or available-margin limits; reject the trade"]
    };
  }
  if (!spec.fractionalQuantityAllowed && !Number.isInteger(quantity)) return null;
  const estimatedStopLossAccount = quantity * stopLossPerQuantity;
  const estimatedRoundTripCostsAccount = quantity * costPerQuantity;
  const estimatedMarginAccount = quantity * input.marginPerQuantityAccount;
  const warnings: string[] = [];
  if (estimatedStopLossAccount + estimatedRoundTripCostsAccount > riskBudgetAccount + 1e-8) warnings.push("Estimated loss exceeds risk budget; reject");
  if (estimatedMarginAccount > input.freeMargin + 1e-8) warnings.push("Estimated margin exceeds free margin; reject");
  return {
    quantity: Number(quantity.toFixed(8)), riskBudgetAccount,
    estimatedStopLossAccount, estimatedRoundTripCostsAccount,
    estimatedMarginAccount, stopTicks, warnings
  };
}
