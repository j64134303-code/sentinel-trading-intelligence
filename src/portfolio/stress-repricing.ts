import type { AssetClass } from "../market/instruments.ts";
import type { PortfolioLeg } from "./intelligence.ts";

export interface StressScenario {
  id: string;
  /** SHA-256 fingerprint of the complete, point-in-time scenario inputs supplied to specialist pricers. */
  inputFingerprint: string;
  observedAt: number;
}

export interface RepricedPosition {
  positionId: string;
  symbol: string;
  assetClass: AssetClass;
  scenarioId: string;
  /** Specialist pricing adapter identity and immutable model version. */
  modelId: string;
  modelVersion: string;
  observedAt: number;
  /** Account-currency value immediately before and after the scenario shock. */
  baseValueAccount: number;
  stressedValueAccount: number;
  /** Must match the scenario fingerprint; this is an adapter assertion, not cryptographic proof. */
  inputFingerprint: string;
  /** Hash of the adapter's complete valuation evidence bundle. */
  evidenceHash: string;
}

export interface StressRepricingPolicy {
  maxModelAgeMs: number;
  maxReferenceMarkDeviationPct: number;
  maxTotalStressLossPct: number;
  maxSingleScenarioLossPct: number;
  maxPositions: number;
  maxScenarios: number;
}

export interface StressRepricingInput {
  equityAccount: number;
  asOf: number;
  positions: readonly Pick<PortfolioLeg, "positionId" | "symbol" | "assetClass" | "notionalAccount">[];
  scenarios: readonly StressScenario[];
  repricings: readonly RepricedPosition[];
  policy: StressRepricingPolicy;
}

export interface StressRepricingResult {
  status: "CLEAR" | "BLOCK";
  reasons: string[];
  scenarioLossPct: Record<string, number>;
  assetClassLossPct: Record<string, number>;
  positionLossAccount: Record<string, number>;
  totalConservativeLossPct: number;
  repricingCount: number;
  isTradeInstruction: false;
}

const ASSET_CLASSES = new Set<AssetClass>([
  "FOREX", "PRECIOUS_METAL", "ENERGY", "AGRICULTURE", "INDIVIDUAL_STOCK",
  "ETF", "INDEX", "CRYPTO", "BOND", "FUTURE", "OPTION"
]);
const HASH = /^[a-f0-9]{64}$/i;
const KEY = /^[A-Z0-9][A-Z0-9_.:-]{0,63}$/;

function positive(n: number): boolean { return Number.isFinite(n) && n > 0; }
function nonNegative(n: number): boolean { return Number.isFinite(n) && n >= 0; }
function normalized(s: string): string { return s.trim().toUpperCase(); }
function pair(positionId: string, scenarioId: string): string { return positionId + "::" + scenarioId; }

/**
 * Validates and aggregates marks produced by asset-class specialist repricers.
 * It deliberately contains no universal pricing formula: options, bonds,
 * futures, FX, crypto and cash equities must be valued by their own adapters.
 * Missing, stale, mismatched or incomplete marks block the whole assessment.
 */
export function assessStressRepricing(input: StressRepricingInput): StressRepricingResult {
  const reasons: string[] = [];
  const empty = (): StressRepricingResult => ({
    status: "BLOCK", reasons: [...new Set(reasons)], scenarioLossPct: {},
    assetClassLossPct: {}, positionLossAccount: {}, totalConservativeLossPct: 0,
    repricingCount: 0, isTradeInstruction: false
  });
  if (!input || typeof input !== "object") { reasons.push("Stress input is malformed"); return empty(); }
  const p = input.policy;
  if (!p || !positive(p.maxModelAgeMs) ||
      !nonNegative(p.maxReferenceMarkDeviationPct) || p.maxReferenceMarkDeviationPct > 100 ||
      !positive(p.maxTotalStressLossPct) || !positive(p.maxSingleScenarioLossPct) ||
      !Number.isInteger(p.maxPositions) || p.maxPositions < 1 ||
      !Number.isInteger(p.maxScenarios) || p.maxScenarios < 1) {
    reasons.push("Stress repricing policy is invalid"); return empty();
  }
  if (!positive(input.equityAccount) || !Number.isFinite(input.asOf) ||
      !Array.isArray(input.positions) || !Array.isArray(input.scenarios) ||
      !Array.isArray(input.repricings) || input.positions.length > p.maxPositions ||
      input.scenarios.length < 1 || input.scenarios.length > p.maxScenarios ||
      input.repricings.length > p.maxPositions * p.maxScenarios) {
    reasons.push("Stress inputs exceed limits or contain invalid account values"); return empty();
  }

  const positions = new Map<string, typeof input.positions[number]>();
  for (const position of input.positions) {
    if (!position || typeof position !== "object" ||
        typeof position.positionId !== "string" || !position.positionId.trim() ||
        typeof position.symbol !== "string" || !position.symbol.trim() ||
        !ASSET_CLASSES.has(position.assetClass) || !positive(position.notionalAccount) ||
        positions.has(position.positionId)) {
      reasons.push("Position reference is malformed, unsupported or duplicated"); return empty();
    }
    positions.set(position.positionId, position);
  }

  const scenarios = new Map<string, StressScenario>();
  for (const scenario of input.scenarios) {
    if (!scenario || typeof scenario !== "object" || typeof scenario.id !== "string" ||
        !KEY.test(normalized(scenario.id)) || scenarios.has(normalized(scenario.id)) ||
        !HASH.test(scenario.inputFingerprint) || !Number.isFinite(scenario.observedAt) ||
        scenario.observedAt > input.asOf || input.asOf - scenario.observedAt > p.maxModelAgeMs) {
      reasons.push("Scenario definition is malformed, duplicated or stale"); return empty();
    }
    scenarios.set(normalized(scenario.id), scenario);
  }

  const seen = new Set<string>();
  const scenarioLoss: Record<string, number> = {};
  const classLoss: Record<string, number> = {};
  const positionLoss: Record<string, number> = {};
  let totalLoss = 0;

  for (const mark of input.repricings) {
    if (!mark || typeof mark !== "object" || typeof mark.positionId !== "string" ||
        typeof mark.scenarioId !== "string") {
      reasons.push("A repricing record is malformed"); return empty();
    }
    const position = positions.get(mark.positionId);
    const scenario = scenarios.get(normalized(mark.scenarioId));
    const key = pair(mark.positionId, normalized(mark.scenarioId));
    if (!position || !scenario || seen.has(key) ||
        normalized(mark.symbol) !== normalized(position.symbol) ||
        mark.assetClass !== position.assetClass ||
        typeof mark.modelId !== "string" || !mark.modelId.trim() ||
        typeof mark.modelVersion !== "string" || !mark.modelVersion.trim() ||
        !Number.isFinite(mark.observedAt) || mark.observedAt > input.asOf ||
        input.asOf - mark.observedAt > p.maxModelAgeMs ||
        !positive(mark.baseValueAccount) || !positive(mark.stressedValueAccount) ||
        !HASH.test(mark.evidenceHash) ||
        mark.inputFingerprint !== scenario.inputFingerprint) {
      reasons.push("Repricing evidence is missing, stale, mismatched or invalid"); return empty();
    }
    const deviationPct = Math.abs(mark.baseValueAccount - position.notionalAccount) /
      position.notionalAccount * 100;
    if (!Number.isFinite(deviationPct) || deviationPct > p.maxReferenceMarkDeviationPct) {
      reasons.push("Specialist base mark deviates too far from the reconciled position value"); return empty();
    }
    seen.add(key);
    const loss = Math.max(0, mark.baseValueAccount - mark.stressedValueAccount);
    if (!Number.isFinite(loss)) { reasons.push("Repricing loss overflowed"); return empty(); }
    scenarioLoss[normalized(mark.scenarioId)] = (scenarioLoss[normalized(mark.scenarioId)] ?? 0) + loss;
    classLoss[position.assetClass] = (classLoss[position.assetClass] ?? 0) + loss;
    positionLoss[position.positionId] = (positionLoss[position.positionId] ?? 0) + loss;
    totalLoss += loss;
  }

  const required = positions.size * scenarios.size;
  if (seen.size !== required) {
    reasons.push("Complete position-by-scenario repricing coverage is required"); return empty();
  }
  if (![totalLoss, ...Object.values(scenarioLoss), ...Object.values(classLoss), ...Object.values(positionLoss)].every(Number.isFinite)) {
    reasons.push("Stress aggregation overflowed"); return empty();
  }
  const scenarioLossPct = Object.fromEntries(Object.entries(scenarioLoss).map(([k,v]) => [k, v / input.equityAccount * 100]));
  const assetClassLossPct = Object.fromEntries(Object.entries(classLoss).map(([k,v]) => [k, v / input.equityAccount * 100]));
  const totalConservativeLossPct = totalLoss / input.equityAccount * 100;
  if (!Number.isFinite(totalConservativeLossPct)) { reasons.push("Stress percentage overflowed"); return empty(); }
  if (totalConservativeLossPct > p.maxTotalStressLossPct) reasons.push("Combined conservative stress loss exceeds its limit");
  for (const [scenario, lossPct] of Object.entries(scenarioLossPct)) {
    if (lossPct > p.maxSingleScenarioLossPct) reasons.push("Stress scenario exceeds its individual loss limit: " + scenario);
  }
  return {
    status: reasons.length ? "BLOCK" : "CLEAR",
    reasons,
    scenarioLossPct,
    assetClassLossPct,
    positionLossAccount: positionLoss,
    totalConservativeLossPct,
    repricingCount: seen.size,
    isTradeInstruction: false
  };
}
