export type AssetClass =
  | "FOREX"
  | "PRECIOUS_METAL"
  | "ENERGY"
  | "AGRICULTURE"
  | "INDIVIDUAL_STOCK"
  | "ETF"
  | "INDEX"
  | "CRYPTO"
  | "BOND"
  | "FUTURE"
  | "OPTION";

export type TradingSession = "CONTINUOUS" | "EXCHANGE" | "BROKER_DEFINED";

export interface InstrumentSpec {
  symbol: string;
  assetClass: AssetClass;
  quoteCurrency: string;
  accountCurrency: string;
  contractSize: number;
  tickSize: number;
  tickValue: number;
  minQuantity: number;
  quantityStep: number;
  maxLeverage: number;
  tradingSession: TradingSession;
  shortSellingAllowed: boolean;
  fractionalQuantityAllowed: boolean;
  expiryAt?: number;
  exchange?: string;
  sector?: string;
}

export interface FundamentalSnapshot {
  symbol: string;
  observedAt: number;
  fiscalPeriod: string;
  revenueGrowthPct?: number;
  earningsGrowthPct?: number;
  debtToEquity?: number;
  freeCashFlow?: number;
  priceToEarnings?: number;
  priceToSales?: number;
  dividendYieldPct?: number;
  source: string;
}

const CURRENCY = /^[A-Z]{3}$/;

export function validateInstrument(spec: InstrumentSpec, now: number): string[] {
  const errors: string[] = [];
  if (!spec || typeof spec !== "object") return ["Instrument specification is required"];
  if (!Number.isFinite(now)) errors.push("Instrument validation time must be finite");
  if (typeof spec.symbol !== "string" || !spec.symbol.trim()) errors.push("Instrument symbol is required");
  if (!(["FOREX","PRECIOUS_METAL","ENERGY","AGRICULTURE","INDIVIDUAL_STOCK","ETF","INDEX","CRYPTO","BOND","FUTURE","OPTION"] as const).includes(spec.assetClass)) errors.push("Asset class is not supported");
  if (!(["CONTINUOUS","EXCHANGE","BROKER_DEFINED"] as const).includes(spec.tradingSession)) errors.push("Trading session is not supported");
  if (typeof spec.shortSellingAllowed !== "boolean") errors.push("Short-selling permission must be an explicit boolean");
  if (typeof spec.fractionalQuantityAllowed !== "boolean") errors.push("Fractional-quantity permission must be an explicit boolean");
  if (!CURRENCY.test(spec.quoteCurrency) || !CURRENCY.test(spec.accountCurrency)) {
    errors.push("Quote and account currencies must be ISO-style three-letter codes");
  }
  for (const [name, value] of Object.entries({
    contractSize: spec.contractSize,
    tickSize: spec.tickSize,
    tickValue: spec.tickValue,
    minQuantity: spec.minQuantity,
    quantityStep: spec.quantityStep,
    maxLeverage: spec.maxLeverage
  })) {
    if (!Number.isFinite(value) || value <= 0) errors.push(`${name} must be greater than zero`);
  }
  if (spec.fractionalQuantityAllowed === false && Number.isFinite(spec.minQuantity) && Number.isFinite(spec.quantityStep) && (!Number.isInteger(spec.minQuantity) || !Number.isInteger(spec.quantityStep))) errors.push("Non-fractional instruments require integer minimum quantity and quantity step");
  if (spec.expiryAt !== undefined && (!Number.isFinite(spec.expiryAt) || spec.expiryAt <= now)) {
    errors.push("Expiring instrument has an invalid or elapsed expiry");
  }
  if (spec.assetClass === "INDIVIDUAL_STOCK" && !spec.exchange?.trim()) {
    errors.push("Individual stocks require an exchange identifier");
  }
  if (spec.assetClass === "INDIVIDUAL_STOCK" && !spec.sector?.trim()) {
    errors.push("Individual stocks require sector classification");
  }
  return errors;
}

export function validateFundamentals(
  data: FundamentalSnapshot,
  instrument: InstrumentSpec,
  now: number,
  maxAgeMs: number
): string[] {
  const errors: string[] = [];
  if (instrument.assetClass !== "INDIVIDUAL_STOCK" && instrument.assetClass !== "ETF") {
    return ["Fundamental equity analysis is only applicable to stocks and ETFs"];
  }
  if (data.symbol.toUpperCase() !== instrument.symbol.toUpperCase()) errors.push("Fundamental data symbol does not match instrument");
  if (!data.source.trim() || !data.fiscalPeriod.trim()) errors.push("Fundamental data source and fiscal period are required");
  if (!Number.isFinite(data.observedAt) || data.observedAt > now || now - data.observedAt > maxAgeMs) {
    errors.push("Fundamental data is stale or has an invalid timestamp");
  }
  const fields: Array<[string, number | undefined]> = [
    ["revenueGrowthPct", data.revenueGrowthPct],
    ["earningsGrowthPct", data.earningsGrowthPct],
    ["debtToEquity", data.debtToEquity],
    ["freeCashFlow", data.freeCashFlow],
    ["priceToEarnings", data.priceToEarnings],
    ["priceToSales", data.priceToSales],
    ["dividendYieldPct", data.dividendYieldPct]
  ];
  for (const [name, value] of fields) {
    if (value !== undefined && !Number.isFinite(value)) errors.push(`${name} is not finite`);
  }
  if (data.debtToEquity !== undefined && data.debtToEquity < 0) errors.push("Debt-to-equity cannot be negative");
  if (data.priceToEarnings !== undefined && data.priceToEarnings <= 0) errors.push("Price-to-earnings must be positive when reported");
  if (data.priceToSales !== undefined && data.priceToSales <= 0) errors.push("Price-to-sales must be positive when reported");
  if (data.dividendYieldPct !== undefined && data.dividendYieldPct < 0) errors.push("Dividend yield cannot be negative");
  return [...new Set(errors)];
}

export function canProposeSide(spec: InstrumentSpec, side: "LONG" | "SHORT"): boolean {
  return side === "LONG" || spec.shortSellingAllowed;
}
