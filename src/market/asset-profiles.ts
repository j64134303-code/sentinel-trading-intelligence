import type { AssetClass, InstrumentSpec } from "./instruments.ts";

export type MarketFeature =
  | "MACRO_CURRENCY_EVENTS"
  | "SESSION_LIQUIDITY"
  | "ROLLOVER_AND_SWAP_COST"
  | "EXCHANGE_ORDER_BOOK"
  | "FUNDING_AND_BASIS"
  | "ON_CHAIN_ACTIVITY"
  | "TOKEN_CONTRACT_AND_NETWORK_RISK"
  | "EARNINGS_AND_FILINGS"
  | "CORPORATE_ACTIONS"
  | "SECTOR_AND_PEER_DATA"
  | "DIVIDEND_AND_SPLIT_ADJUSTMENTS"
  | "UNDERLYING_TRACKING_ERROR"
  | "FUND_FLOW_AND_NAV"
  | "EXPIRY_AND_ROLL_SCHEDULE"
  | "TERM_STRUCTURE_AND_CURVE"
  | "DELIVERY_AND_SETTLEMENT"
  | "VOLATILITY_SURFACE"
  | "GREEKS_AND_EXERCISE_STYLE"
  | "LIQUIDITY_AND_SPREAD"
  | "VENUE_AND_COUNTERPARTY_RISK"
  | "BTC_ISSUANCE_AND_HALVING"
  | "BTC_NETWORK_AND_MINER_FLOWS"
  | "BTC_PERPETUAL_BASIS"
  | "BTC_CROSS_VENUE_LIQUIDITY";

export type StrategyFamily =
  | "TREND_FOLLOWING"
  | "MEAN_REVERSION"
  | "BREAKOUT"
  | "CARRY_AND_ROLLOVER"
  | "RELATIVE_VALUE"
  | "MARKET_MAKING"
  | "ARBITRAGE"
  | "FUNDAMENTAL"
  | "MOMENTUM"
  | "VOLATILITY"
  | "EVENT_DRIVEN";

export interface AssetClassProfile {
  assetClass: AssetClass;
  marketHours: "24_7" | "WEEKDAY_OTC" | "EXCHANGE_SESSION" | "CONTRACT_DEFINED";
  primaryDrivers: string[];
  requiredFeatures: MarketFeature[];
  preferredStrategyFamilies: StrategyFamily[];
  mandatoryCostInputs: string[];
  specialRiskControls: string[];
  defaultLeverageCeiling: 1;
  liveExecutionEnabled: false;
}

const profiles: Record<AssetClass, AssetClassProfile> = {
  FOREX: {
    assetClass: "FOREX", marketHours: "WEEKDAY_OTC",
    primaryDrivers: ["relative interest rates", "central-bank policy", "inflation and employment", "geopolitics", "currency flows", "session liquidity"],
    requiredFeatures: ["MACRO_CURRENCY_EVENTS", "SESSION_LIQUIDITY", "ROLLOVER_AND_SWAP_COST", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["TREND_FOLLOWING", "MEAN_REVERSION", "BREAKOUT", "CARRY_AND_ROLLOVER", "EVENT_DRIVEN", "RELATIVE_VALUE"],
    mandatoryCostInputs: ["bid-ask spread", "commission", "swap/rollover", "slippage", "currency conversion"],
    specialRiskControls: ["currency-pair and base/quote exposure aggregation", "weekend and market-close gap risk", "central-bank and macro event blackouts", "broker-specific contract and margin validation"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  CRYPTO: {
    assetClass: "CRYPTO", marketHours: "24_7",
    primaryDrivers: ["spot demand and supply", "exchange liquidity", "perpetual funding and basis", "network activity", "token supply and unlocks", "regulatory and protocol events"],
    requiredFeatures: ["EXCHANGE_ORDER_BOOK", "FUNDING_AND_BASIS", "ON_CHAIN_ACTIVITY", "TOKEN_CONTRACT_AND_NETWORK_RISK", "VENUE_AND_COUNTERPARTY_RISK", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["TREND_FOLLOWING", "MOMENTUM", "BREAKOUT", "MEAN_REVERSION", "MARKET_MAKING", "ARBITRAGE", "RELATIVE_VALUE", "EVENT_DRIVEN"],
    mandatoryCostInputs: ["maker/taker fees", "spread", "slippage and market impact", "funding payments", "borrow costs where applicable", "network and withdrawal fees"],
    specialRiskControls: ["exchange solvency and custody exposure limits", "venue outage and withdrawal suspension monitoring", "24/7 monitoring and weekend staffing-free automation safeguards", "liquidation and funding-rate stress", "token contract, bridge and governance risk", "thin order-book and manipulation detection"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  PRECIOUS_METAL: {
    assetClass: "PRECIOUS_METAL", marketHours: "CONTRACT_DEFINED",
    primaryDrivers: ["real yields", "US dollar", "central-bank demand", "inflation expectations", "geopolitical safe-haven demand"],
    requiredFeatures: ["MACRO_CURRENCY_EVENTS", "SESSION_LIQUIDITY", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["TREND_FOLLOWING", "BREAKOUT", "MEAN_REVERSION", "EVENT_DRIVEN", "RELATIVE_VALUE"],
    mandatoryCostInputs: ["spread", "commission", "swap or futures roll", "slippage", "contract multiplier"],
    specialRiskControls: ["overnight and weekend gaps", "macro event shocks", "spot-versus-futures basis", "contract and delivery specification"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  ENERGY: {
    assetClass: "ENERGY", marketHours: "CONTRACT_DEFINED",
    primaryDrivers: ["inventory reports", "production and OPEC decisions", "weather", "geopolitics", "transport and storage constraints", "term structure"],
    requiredFeatures: ["EXPIRY_AND_ROLL_SCHEDULE", "TERM_STRUCTURE_AND_CURVE", "DELIVERY_AND_SETTLEMENT", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["TREND_FOLLOWING", "BREAKOUT", "RELATIVE_VALUE", "EVENT_DRIVEN", "MEAN_REVERSION"],
    mandatoryCostInputs: ["spread", "commission", "slippage", "contract multiplier", "roll cost", "delivery/settlement cost"],
    specialRiskControls: ["expiry and first-notice-date blocks", "limit-up/limit-down and gap controls", "storage and delivery constraints", "curve and calendar-spread stress"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  AGRICULTURE: {
    assetClass: "AGRICULTURE", marketHours: "CONTRACT_DEFINED",
    primaryDrivers: ["weather", "crop reports", "seasonality", "inventories", "trade policy", "transport and logistics"],
    requiredFeatures: ["EXPIRY_AND_ROLL_SCHEDULE", "TERM_STRUCTURE_AND_CURVE", "DELIVERY_AND_SETTLEMENT", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["SEASONAL", "TREND_FOLLOWING", "RELATIVE_VALUE", "EVENT_DRIVEN"].filter(x => x !== "SEASONAL") as StrategyFamily[],
    mandatoryCostInputs: ["spread", "commission", "slippage", "contract multiplier", "roll cost", "delivery/settlement cost"],
    specialRiskControls: ["crop-calendar and weather shock monitoring", "expiry and delivery blocks", "seasonality validation across independent years", "limit moves and thin liquidity"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  INDIVIDUAL_STOCK: {
    assetClass: "INDIVIDUAL_STOCK", marketHours: "EXCHANGE_SESSION",
    primaryDrivers: ["earnings and cash flow", "valuation", "sector and peer performance", "rates", "corporate guidance", "ownership and flows"],
    requiredFeatures: ["EARNINGS_AND_FILINGS", "CORPORATE_ACTIONS", "SECTOR_AND_PEER_DATA", "DIVIDEND_AND_SPLIT_ADJUSTMENTS", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["FUNDAMENTAL", "MOMENTUM", "TREND_FOLLOWING", "MEAN_REVERSION", "EVENT_DRIVEN", "RELATIVE_VALUE"],
    mandatoryCostInputs: ["commission", "spread", "slippage", "exchange and regulatory fees", "borrow availability and borrow fee for shorts"],
    specialRiskControls: ["earnings and corporate-action gap blocks", "delisting and survivorship-bias controls", "halt and auction handling", "short locate and borrow recall checks"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  ETF: {
    assetClass: "ETF", marketHours: "EXCHANGE_SESSION",
    primaryDrivers: ["underlying basket", "net asset value", "fund flows", "tracking error", "sector and index exposures"],
    requiredFeatures: ["UNDERLYING_TRACKING_ERROR", "FUND_FLOW_AND_NAV", "CORPORATE_ACTIONS", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["TREND_FOLLOWING", "MOMENTUM", "MEAN_REVERSION", "RELATIVE_VALUE", "FUNDAMENTAL"],
    mandatoryCostInputs: ["commission", "spread", "slippage", "expense ratio", "tracking difference"],
    specialRiskControls: ["premium/discount to NAV", "underlying basket liquidity", "creation/redemption and market-hours mismatch", "concentration look-through"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  INDEX: {
    assetClass: "INDEX", marketHours: "EXCHANGE_SESSION",
    primaryDrivers: ["constituent breadth", "index concentration", "rates", "earnings cycle", "volatility and macro regime"],
    requiredFeatures: ["SECTOR_AND_PEER_DATA", "SESSION_LIQUIDITY", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["TREND_FOLLOWING", "MOMENTUM", "MEAN_REVERSION", "BREAKOUT", "VOLATILITY", "EVENT_DRIVEN"],
    mandatoryCostInputs: ["spread", "commission", "slippage", "index product tracking and financing costs"],
    specialRiskControls: ["constituent concentration and breadth", "cash/futures basis", "market open/close auction gaps", "volatility halt rules"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  BOND: {
    assetClass: "BOND", marketHours: "EXCHANGE_SESSION",
    primaryDrivers: ["yield curve", "duration", "credit spreads", "central-bank policy", "inflation and default risk"],
    requiredFeatures: ["TERM_STRUCTURE_AND_CURVE", "LIQUIDITY_AND_SPREAD", "VENUE_AND_COUNTERPARTY_RISK"],
    preferredStrategyFamilies: ["CARRY_AND_ROLLOVER", "RELATIVE_VALUE", "FUNDAMENTAL", "EVENT_DRIVEN"],
    mandatoryCostInputs: ["clean/dirty price convention", "accrued interest", "spread", "commission", "slippage", "financing"],
    specialRiskControls: ["duration and convexity stress", "issuer and credit concentration", "callability and settlement checks", "liquidity gaps"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  FUTURE: {
    assetClass: "FUTURE", marketHours: "CONTRACT_DEFINED",
    primaryDrivers: ["underlying spot market", "carry and financing", "inventory", "term structure", "contract-specific supply/demand"],
    requiredFeatures: ["EXPIRY_AND_ROLL_SCHEDULE", "TERM_STRUCTURE_AND_CURVE", "DELIVERY_AND_SETTLEMENT", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["TREND_FOLLOWING", "BREAKOUT", "MEAN_REVERSION", "RELATIVE_VALUE", "ARBITRAGE"],
    mandatoryCostInputs: ["tick value", "exchange fees", "broker commission", "slippage", "margin", "roll and delivery costs"],
    specialRiskControls: ["expiry and notice dates", "contract month liquidity migration", "variation margin stress", "delivery eligibility and settlement"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  },
  OPTION: {
    assetClass: "OPTION", marketHours: "CONTRACT_DEFINED",
    primaryDrivers: ["underlying price", "implied and realised volatility", "skew and term structure", "rates", "dividends", "time decay"],
    requiredFeatures: ["VOLATILITY_SURFACE", "GREEKS_AND_EXERCISE_STYLE", "EXPIRY_AND_ROLL_SCHEDULE", "LIQUIDITY_AND_SPREAD"],
    preferredStrategyFamilies: ["VOLATILITY", "RELATIVE_VALUE", "EVENT_DRIVEN", "MEAN_REVERSION"],
    mandatoryCostInputs: ["option spread", "commission", "slippage", "exercise/assignment costs", "margin", "volatility surface"],
    specialRiskControls: ["delta/gamma/vega/theta limits", "early exercise and assignment", "expiry pin and settlement risk", "volatility crush and gap stress"],
    defaultLeverageCeiling: 1, liveExecutionEnabled: false
  }
};

export function getAssetClassProfile(assetClass: AssetClass): AssetClassProfile {
  const profile = profiles[assetClass];
  return {
    ...profile,
    primaryDrivers: [...profile.primaryDrivers],
    requiredFeatures: [...profile.requiredFeatures],
    preferredStrategyFamilies: [...profile.preferredStrategyFamilies],
    mandatoryCostInputs: [...profile.mandatoryCostInputs],
    specialRiskControls: [...profile.specialRiskControls]
  };
}

export function validateAssetClassEvidence(
  assetClass: AssetClass,
  availableFeatures: readonly MarketFeature[],
  verifiedCostInputs: readonly string[]
): { readyForAnalysis: boolean; missingFeatures: MarketFeature[]; missingCostInputs: string[]; liveExecutionEnabled: false } {
  const profile = profiles[assetClass];
  const available = new Set(availableFeatures);
  const costs = new Set(verifiedCostInputs.map(x => x.trim().toLowerCase()));
  const missingFeatures = profile.requiredFeatures.filter(feature => !available.has(feature));
  const missingCostInputs = profile.mandatoryCostInputs.filter(cost => !costs.has(cost.toLowerCase()));
  return { readyForAnalysis: missingFeatures.length === 0 && missingCostInputs.length === 0, missingFeatures, missingCostInputs, liveExecutionEnabled: false };
}

export function profileForInstrument(instrument: InstrumentSpec): AssetClassProfile {
  return getAssetClassProfile(instrument.assetClass);
}

/** Bitcoin receives explicit coin-level risk controls while remaining within the crypto engine. */
export function cryptoAssetRiskAdditions(symbol: string): string[] {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized.startsWith("BTC") && !normalized.includes("BITCOIN")) return [];
  return [
    "Bitcoin-specific halving and issuance schedule monitoring",
    "Bitcoin network hash-rate, difficulty and miner-flow context",
    "BTC spot-versus-perpetual basis and funding dislocation",
    "Cross-venue BTC liquidity and exchange concentration"
  ];
}
