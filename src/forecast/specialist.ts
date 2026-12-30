import { assessForecastEnsemble, type ForecastPolicy, type ModelForecast, type ForecastAssessment } from "./ensemble.ts";
import { validateAssetClassEvidence, type MarketFeature } from "../market/asset-profiles.ts";
import type { AssetClass } from "../market/instruments.ts";

export type SpecialistMarketEvidence = {
  assetClass: AssetClass;
  symbol: string;
  horizonMs: number;
  availableFeatures: readonly MarketFeature[];
  verifiedCostInputs: readonly string[];
  forecasts: ModelForecast[];
  now: number;
};

export interface SpecialistForecastAssessment {
  assetClass: AssetClass;
  symbol: string;
  evidenceReady: boolean;
  missingFeatures: MarketFeature[];
  missingCostInputs: string[];
  forecast: ForecastAssessment;
  isTradeInstruction: false;
}

/**
 * Applies asset-specific evidence requirements before the shared calibrated
 * ensemble. This routes analysis; it does not fetch/train models or place orders.
 */
export function assessSpecialistForecast(
  input: SpecialistMarketEvidence,
  policy?: ForecastPolicy
): SpecialistForecastAssessment {
  const evidence = validateAssetClassEvidence(
    input.assetClass,
    input.availableFeatures,
    input.verifiedCostInputs
  );
  const missingFeatures = [...evidence.missingFeatures];
  const symbol = input.symbol.trim().toUpperCase();

  // BTC is crypto, but requires additional coin-level context before its
  // specialist forecast can be considered complete.
  if (input.assetClass === "CRYPTO" && (symbol.startsWith("BTC") || symbol.includes("BITCOIN"))) {
    const bitcoinRequirements: MarketFeature[] = [
      "BTC_ISSUANCE_AND_HALVING",
      "BTC_NETWORK_AND_MINER_FLOWS",
      "BTC_PERPETUAL_BASIS",
      "BTC_CROSS_VENUE_LIQUIDITY"
    ];
    for (const feature of bitcoinRequirements) {
      if (!input.availableFeatures.includes(feature)) missingFeatures.push(feature);
    }
  }

  const evidenceReady = missingFeatures.length === 0 && evidence.missingCostInputs.length === 0;
  const unavailable: ForecastAssessment = {
    direction: "UNAVAILABLE",
    acceptedModels: [],
    rejectedModels: [],
    reasons: evidenceReady ? ["Forecast assessment not run"] : [
      "Asset-specific market evidence or verified trading costs are incomplete"
    ],
    isTradeInstruction: false
  };
  const forecast = evidenceReady
    ? assessForecastEnsemble(input.forecasts, input.symbol, input.horizonMs, input.now, policy)
    : unavailable;

  return {
    assetClass: input.assetClass,
    symbol: input.symbol,
    evidenceReady,
    missingFeatures,
    missingCostInputs: [...evidence.missingCostInputs],
    forecast,
    isTradeInstruction: false
  };
}
