import type { AssetClass } from "../market/instruments.ts";

export type PortfolioSide = "LONG" | "SHORT";
export type PortfolioLegState = "OPEN" | "PENDING" | "UNKNOWN";

export interface PortfolioLeg {
  positionId: string;
  symbol: string;
  assetClass: AssetClass;
  side: PortfolioSide;
  /** Unknown broker outcomes remain fully risk-counted until reconciled. */
  state: PortfolioLegState;
  /** Current absolute market value converted into account currency. */
  notionalAccount: number;
  /** Conservative loss to the defined stop, including estimated costs, in account currency. */
  riskAmountAccount: number;
  /** Signed currency exposures in account-currency equivalent. */
  currencyExposureAccount: Record<string, number>;
  /** Signed macro/market factor exposures: e.g. USD_RATE_BETA, EQUITY_BETA, DURATION, VOLATILITY. */
  factorExposureAccount: Record<string, number>;
  /** Optional sector classification; required for equity-like concentration checks by policy. */
  sector?: string;
  /** Execution venue / broker / exchange identifier. */
  venue: string;
  /** Estimated days needed to exit at the configured participation limit. */
  liquidityDaysToExit: number;
  /** Account-currency loss under named adverse scenarios; losses must be non-negative. */
  stressLossesAccount: Record<string, number>;
}

export interface PortfolioCorrelation {
  symbolA: string;
  symbolB: string;
  correlation: number;
  observedAt: number;
  sampleCount: number;
}

export interface PortfolioIntelligencePolicy {
  maxTotalStopRiskPct: number;
  maxGrossNotionalToEquity: number;
  maxSingleSymbolNotionalPct: number;
  maxAssetClassNotionalPct: number;
  maxSectorNotionalPct: number;
  maxVenueNotionalPct: number;
  maxCurrencyNetExposurePct: number;
  maxCurrencyGrossExposurePct: number;
  maxFactorNetExposurePct: number;
  maxFactorGrossExposurePct: number;
  maxCorrelatedPairRiskPct: number;
  correlationThreshold: number;
  maxStressLossPct: number;
  maxLiquidityDaysToExit: number;
  maxCorrelationAgeMs: number;
  maxPortfolioDrawdownPct: number;
  maxPositions: number;
  maxCorrelationRecords: number;
  minCorrelationSamples: number;
  requireCompleteCorrelationMatrix: boolean;
}

export interface PortfolioIntelligenceInput {
  equityAccount: number;
  portfolioDrawdownPct: number;
  asOf: number;
  positions: readonly PortfolioLeg[];
  correlations: readonly PortfolioCorrelation[];
  policy: PortfolioIntelligencePolicy;
}

export interface PortfolioIntelligenceResult {
  status: "CLEAR" | "BLOCK";
  reasons: string[];
  metrics: {
    totalStopRiskPct: number;
    grossNotionalPct: number;
    largestSymbolNotionalPct: number;
    assetClassNotionalPct: Record<string, number>;
    sectorNotionalPct: Record<string, number>;
    venueNotionalPct: Record<string, number>;
    currencyNetExposurePct: Record<string, number>;
    currencyGrossExposurePct: Record<string, number>;
    factorNetExposurePct: Record<string, number>;
    factorGrossExposurePct: Record<string, number>;
    correlatedPairs: Array<{ symbolA: string; symbolB: string; correlation: number; combinedRiskPct: number }>;
    stressLossPct: Record<string, number>;
    slowestExitDays: number;
  };
  isTradeInstruction: false;
}

function normalized(value: string): string {
  return value.trim().toUpperCase();
}

function pairKey(a: string, b: string): string {
  return [normalized(a), normalized(b)].sort().join("|");
}

const SUPPORTED_ASSET_CLASSES = new Set<AssetClass>(["FOREX","PRECIOUS_METAL","ENERGY","AGRICULTURE","INDIVIDUAL_STOCK","ETF","INDEX","CRYPTO","BOND","FUTURE","OPTION"]);

function validPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function add(map: Record<string, number>, key: string, value: number): void {
  map[key] = (map[key] ?? 0) + value;
}

function validPolicy(p: PortfolioIntelligencePolicy): boolean {
  if (!p || typeof p !== "object") return false;
  const positive = [
    p.maxTotalStopRiskPct, p.maxGrossNotionalToEquity,
    p.maxSingleSymbolNotionalPct, p.maxAssetClassNotionalPct,
    p.maxSectorNotionalPct, p.maxVenueNotionalPct,
    p.maxCurrencyNetExposurePct, p.maxCurrencyGrossExposurePct,
    p.maxFactorNetExposurePct, p.maxFactorGrossExposurePct, p.maxCorrelatedPairRiskPct,
    p.maxStressLossPct, p.maxLiquidityDaysToExit, p.maxCorrelationAgeMs
  ];
  return positive.every(validPositive) &&
    Number.isFinite(p.correlationThreshold) && p.correlationThreshold >= 0 && p.correlationThreshold <= 1 &&
    Number.isInteger(p.minCorrelationSamples) && p.minCorrelationSamples >= 2 &&
    Number.isInteger(p.maxPositions) && p.maxPositions > 0 &&
    Number.isInteger(p.maxCorrelationRecords) && p.maxCorrelationRecords >= 0 &&
    validPositive(p.maxPortfolioDrawdownPct) && p.maxPortfolioDrawdownPct <= 100 &&
    typeof p.requireCompleteCorrelationMatrix === "boolean";
}

/**
 * Independent portfolio-level risk aggregation. It consumes precomputed,
 * timestamped correlation estimates; it does not estimate correlations,
 * forecast returns, allocate capital, or authorize execution.
 *
 * Missing/stale/low-sample correlation data blocks when complete coverage is
 * required. Stress losses are added without diversification offsets.
 */
export function assessPortfolioIntelligence(
  input: PortfolioIntelligenceInput
): PortfolioIntelligenceResult {
  const reasons: string[] = [];
  const emptyMetrics: PortfolioIntelligenceResult["metrics"] = {
    totalStopRiskPct: 0, grossNotionalPct: 0, largestSymbolNotionalPct: 0,
    assetClassNotionalPct: {}, sectorNotionalPct: {}, venueNotionalPct: {},
    currencyNetExposurePct: {}, currencyGrossExposurePct: {}, factorNetExposurePct: {}, factorGrossExposurePct: {}, correlatedPairs: [], stressLossPct: {}, slowestExitDays: 0
  };
  const block = (message: string): PortfolioIntelligenceResult => ({
    status: "BLOCK", reasons: [...new Set([...reasons, message])],
    metrics: emptyMetrics, isTradeInstruction: false
  });

  if (!input || typeof input !== "object") return block("Portfolio input is malformed");
  if (!input || typeof input !== "object") return block("Portfolio input is malformed");
  if (!validPolicy(input.policy)) return block("Portfolio risk policy is invalid");
  if (!validPositive(input.equityAccount) || !Number.isFinite(input.asOf) ||
      !Number.isFinite(input.portfolioDrawdownPct) || input.portfolioDrawdownPct < 0 || input.portfolioDrawdownPct > 100) {
    return block("Portfolio equity or evaluation timestamp is invalid");
  }
  if (!Array.isArray(input.positions) || !Array.isArray(input.correlations) ||
      input.positions.length > input.policy.maxPositions || input.correlations.length > input.policy.maxCorrelationRecords) {
    return block("Portfolio positions or correlation data are malformed");
  }

  const ids = new Set<string>();
  const positionsBySymbol = new Map<string, { notional: number; risk: number }>();
  const assetNotional: Record<string, number> = {};
  const sectorNotional: Record<string, number> = {};
  const venueNotional: Record<string, number> = {};
  const currencyNet: Record<string, number> = {};
  const currencyGross: Record<string, number> = {};
  const factorNet: Record<string, number> = {};
  const factorGross: Record<string, number> = {};
  const stressLosses: Record<string, number> = {};
  let grossNotional = 0;
  let totalRisk = 0;
  let slowestExit = 0;
  let expectedStressScenarios: Set<string> | null = null;

  for (const position of input.positions) {
    if (!position || typeof position !== "object") return block("Portfolio contains a malformed position");
    const id = typeof position.positionId === "string" ? position.positionId.trim() : "";
    const symbol = typeof position.symbol === "string" ? normalized(position.symbol) : "";
    const venue = typeof position.venue === "string" ? normalized(position.venue) : "";
    if (!id || ids.has(id)) return block("Portfolio contains a missing or duplicate position ID");
    ids.add(id);
    if (!symbol || !venue) return block("Every position requires a symbol and venue");
    if (!SUPPORTED_ASSET_CLASSES.has(position.assetClass)) return block(`Position ${symbol} has an unsupported asset class`);
    if (position.sector !== undefined && typeof position.sector !== "string") return block(`Sector classification for ${symbol} is malformed`);
    if (position.side !== "LONG" && position.side !== "SHORT") return block("Portfolio position side is invalid");
    if (position.state !== "OPEN" && position.state !== "PENDING" && position.state !== "UNKNOWN") return block("Portfolio leg state is invalid");
    if (position.assetClass === "INDIVIDUAL_STOCK" && !position.sector?.trim()) return block("Individual stock positions require sector look-through");
    if (position.assetClass === "INDIVIDUAL_STOCK" && !position.sector?.trim()) return block("Individual stock positions require sector look-through");
    if (!validPositive(position.notionalAccount) ||
        !validPositive(position.riskAmountAccount) ||
        !Number.isFinite(position.liquidityDaysToExit) || position.liquidityDaysToExit < 0) {
      return block(`Position ${symbol} contains invalid notional, stop risk or liquidity values`);
    }
    const current = positionsBySymbol.get(symbol) ?? { notional: 0, risk: 0 };
    current.notional += position.notionalAccount;
    current.risk += position.riskAmountAccount;
    positionsBySymbol.set(symbol, current);
    grossNotional += position.notionalAccount;
    totalRisk += position.riskAmountAccount;
    add(assetNotional, position.assetClass, position.notionalAccount);
    if (position.sector?.trim()) add(sectorNotional, normalized(position.sector), position.notionalAccount);
    add(venueNotional, venue, position.notionalAccount);
    slowestExit = Math.max(slowestExit, position.liquidityDaysToExit);

    if (!position.factorExposureAccount || typeof position.factorExposureAccount !== "object" || Array.isArray(position.factorExposureAccount) || Object.keys(position.factorExposureAccount).length === 0) {
      return block(`Factor exposures are missing or malformed for ${symbol}`);
    }
    for (const [factor, exposure] of Object.entries(position.factorExposureAccount as Record<string, number>)) {
      const key = normalized(factor);
      if (!/^[A-Z0-9_:-]{2,40}$/.test(key) || !Number.isFinite(exposure)) return block(`Factor exposure for ${symbol} is invalid`);
      add(factorNet, key, exposure);
      add(factorGross, key, Math.abs(exposure));
    }
    if (!position.currencyExposureAccount || typeof position.currencyExposureAccount !== "object" || Array.isArray(position.currencyExposureAccount) || Object.keys(position.currencyExposureAccount).length === 0) {
      return block(`Currency exposures are missing or malformed for ${symbol}`);
    }
    for (const [currency, exposure] of Object.entries(position.currencyExposureAccount as Record<string, number>)) {
      const code = normalized(currency);
      if (!/^[A-Z]{3}$/.test(code) || !Number.isFinite(exposure)) {
        return block(`Currency exposure for ${symbol} is invalid`);
      }
      add(currencyNet, code, exposure);
      add(currencyGross, code, Math.abs(exposure));
    }
    if (!position.stressLossesAccount || typeof position.stressLossesAccount !== "object" || Array.isArray(position.stressLossesAccount) || Object.keys(position.stressLossesAccount).length === 0) {
      return block(`Stress-loss scenarios are missing or malformed for ${symbol}`);
    }
    const scenarioKeys = Object.keys(position.stressLossesAccount).map(normalized);
    if (new Set(scenarioKeys).size !== scenarioKeys.length) return block(`Stress scenarios contain duplicate names for ${symbol}`);
    const currentScenarios = new Set(scenarioKeys);
    if (expectedStressScenarios === null) expectedStressScenarios = currentScenarios;
    else if (expectedStressScenarios.size !== currentScenarios.size || [...expectedStressScenarios].some(key => !currentScenarios.has(key))) {
      return block("Every open position must provide the same complete stress-scenario set");
    }
    for (const [scenario, loss] of Object.entries(position.stressLossesAccount as Record<string, number>)) {
      if (!scenario.trim() || !Number.isFinite(loss) || loss < 0) {
        return block(`Stress loss for ${symbol} is invalid`);
      }
      add(stressLosses, normalized(scenario), loss);
    }
  }

  if (![grossNotional, totalRisk, ...Object.values(currencyNet), ...Object.values(currencyGross), ...Object.values(factorNet), ...Object.values(factorGross), ...Object.values(stressLosses)].every(Number.isFinite)) return block("Portfolio aggregation overflowed or produced a non-finite result");

  const symbolRows = [...positionsBySymbol.entries()];
  const correlationMap = new Map<string, PortfolioCorrelation>();
  for (const c of input.correlations) {
    if (!c || typeof c !== "object") return block("Correlation matrix contains a malformed record");
    const a = typeof c.symbolA === "string" ? normalized(c.symbolA) : "";
    const b = typeof c.symbolB === "string" ? normalized(c.symbolB) : "";
    if (!a || !b || a === b || !Number.isFinite(c.correlation) || c.correlation < -1 || c.correlation > 1 ||
        !Number.isFinite(c.observedAt) || c.observedAt > input.asOf ||
        input.asOf - c.observedAt > input.policy.maxCorrelationAgeMs ||
        !Number.isInteger(c.sampleCount) || c.sampleCount < input.policy.minCorrelationSamples) {
      return block("Correlation evidence is malformed, stale, future-dated or under-sampled");
    }
    if (!positionsBySymbol.has(a) || !positionsBySymbol.has(b)) return block("Correlation matrix contains a symbol outside the active portfolio");
    const key = pairKey(a, b);
    if (correlationMap.has(key)) return block("Correlation matrix contains duplicate symbol pairs");
    correlationMap.set(key, c);
  }

  const correlatedPairs: PortfolioIntelligenceResult["metrics"]["correlatedPairs"] = [];
  for (let i = 0; i < symbolRows.length; i++) {
    for (let j = i + 1; j < symbolRows.length; j++) {
      const [symbolA, a] = symbolRows[i];
      const [symbolB, b] = symbolRows[j];
      const evidence = correlationMap.get(pairKey(symbolA, symbolB));
      if (!evidence) {
        if (input.policy.requireCompleteCorrelationMatrix) {
          return block(`Required correlation evidence is missing for ${symbolA} and ${symbolB}`);
        }
        continue;
      }
      if (Math.abs(evidence.correlation) >= input.policy.correlationThreshold) {
        const combinedRiskPct = (a.risk + b.risk) / input.equityAccount * 100;
        correlatedPairs.push({ symbolA, symbolB, correlation: evidence.correlation, combinedRiskPct });
        if (combinedRiskPct > input.policy.maxCorrelatedPairRiskPct) {
          reasons.push(`Correlated risk for ${symbolA} and ${symbolB} exceeds its limit`);
        }
      }
    }
  }

  const totalStopRiskPct = totalRisk / input.equityAccount * 100;
  const grossNotionalPct = grossNotional / input.equityAccount * 100;
  const assetClassNotionalPct = Object.fromEntries(Object.entries(assetNotional).map(([k,v]) => [k,v / input.equityAccount * 100]));
  const sectorNotionalPct = Object.fromEntries(Object.entries(sectorNotional).map(([k,v]) => [k,v / input.equityAccount * 100]));
  const venueNotionalPct = Object.fromEntries(Object.entries(venueNotional).map(([k,v]) => [k,v / input.equityAccount * 100]));
  const currencyNetExposurePct = Object.fromEntries(Object.entries(currencyNet).map(([k,v]) => [k,v / input.equityAccount * 100]));
  const currencyGrossExposurePct = Object.fromEntries(Object.entries(currencyGross).map(([k,v]) => [k,v / input.equityAccount * 100]));
  const factorNetExposurePct = Object.fromEntries(Object.entries(factorNet).map(([k,v]) => [k,v / input.equityAccount * 100]));
  const factorGrossExposurePct = Object.fromEntries(Object.entries(factorGross).map(([k,v]) => [k,v / input.equityAccount * 100]));
  const stressLossPct = Object.fromEntries(Object.entries(stressLosses).map(([k,v]) => [k,v / input.equityAccount * 100]));
  const largestSymbolNotionalPct = Math.max(0, ...symbolRows.map(([,v]) => v.notional / input.equityAccount * 100));

  if (input.portfolioDrawdownPct >= input.policy.maxPortfolioDrawdownPct) reasons.push("Portfolio drawdown limit reached");
  if (totalStopRiskPct > input.policy.maxTotalStopRiskPct) reasons.push("Total portfolio stop-risk exceeds its limit");
  if (grossNotionalPct > input.policy.maxGrossNotionalToEquity * 100) reasons.push("Gross portfolio notional exceeds its leverage limit");
  if (largestSymbolNotionalPct > input.policy.maxSingleSymbolNotionalPct) reasons.push("Single-symbol concentration exceeds its limit");
  for (const [key, value] of Object.entries(assetClassNotionalPct)) if (value > input.policy.maxAssetClassNotionalPct) reasons.push(`Asset-class concentration exceeds its limit: ${key}`);
  for (const [key, value] of Object.entries(sectorNotionalPct)) if (value > input.policy.maxSectorNotionalPct) reasons.push(`Sector concentration exceeds its limit: ${key}`);
  for (const [key, value] of Object.entries(venueNotionalPct)) if (value > input.policy.maxVenueNotionalPct) reasons.push(`Venue concentration exceeds its limit: ${key}`);
  for (const [key, value] of Object.entries(currencyNetExposurePct)) if (Math.abs(value) > input.policy.maxCurrencyNetExposurePct) reasons.push(`Currency net-factor exposure exceeds its limit: ${key}`);
  for (const [key, value] of Object.entries(currencyGrossExposurePct)) if (value > input.policy.maxCurrencyGrossExposurePct) reasons.push(`Currency gross-factor exposure exceeds its limit: ${key}`);
  for (const [key, value] of Object.entries(factorNetExposurePct)) if (Math.abs(value) > input.policy.maxFactorNetExposurePct) reasons.push(`Macro-factor net exposure exceeds its limit: ${key}`);
  for (const [key, value] of Object.entries(factorGrossExposurePct)) if (value > input.policy.maxFactorGrossExposurePct) reasons.push(`Macro-factor gross exposure exceeds its limit: ${key}`);
  for (const [key, value] of Object.entries(stressLossPct)) if (value > input.policy.maxStressLossPct) reasons.push(`Stress scenario loss exceeds its limit: ${key}`);
  if (slowestExit > input.policy.maxLiquidityDaysToExit) reasons.push("At least one position exceeds the portfolio liquidity exit horizon");

  const metrics = {
    totalStopRiskPct, grossNotionalPct, largestSymbolNotionalPct,
    assetClassNotionalPct, sectorNotionalPct, venueNotionalPct,
    currencyNetExposurePct, currencyGrossExposurePct, factorNetExposurePct, factorGrossExposurePct, correlatedPairs, stressLossPct,
    slowestExitDays: slowestExit
  };
  return {
    status: reasons.length ? "BLOCK" : "CLEAR",
    reasons: [...new Set(reasons)],
    metrics,
    isTradeInstruction: false
  };
}
