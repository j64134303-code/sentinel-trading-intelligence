export type TradingProduct = "SPOT_FX" | "CFD" | "SPOT_CRYPTO" | "EQUITY" | "ETF" | "INDEX" | "COMMODITY" | "BOND" | "FUTURE" | "OPTION" | "BINARY_OPTION";
export interface ProductAccessEvidence {
  jurisdiction: string;
  providerAuthorised: boolean;
  productPermitted: boolean;
  venueVerified: boolean;
  customerEligible: boolean;
  maxLossKnown: boolean;
  payoutAndFeesKnown: boolean;
  expiryAndSettlementKnown: boolean;
  conflictsDisclosed: boolean;
}
export interface ProductAccessAssessment {
  allowedForResearch: boolean;
  allowedForDemo: boolean;
  allowedForLiveExecution: false;
  blockers: string[];
}
/** Live execution is intentionally impossible in this foundation. Binary options require every legal, venue and payoff disclosure gate even for demo access. */
export function assessProductAccess(product: TradingProduct, evidence: ProductAccessEvidence): ProductAccessAssessment {
  const blockers: string[] = [];
  if (!evidence.jurisdiction.trim()) blockers.push("Customer jurisdiction is unknown");
  if (!evidence.providerAuthorised) blockers.push("Provider authorisation is not verified");
  if (!evidence.productPermitted) blockers.push("Product permission in this jurisdiction is not verified");
  if (!evidence.venueVerified) blockers.push("Trading venue is not verified");
  if (!evidence.customerEligible) blockers.push("Customer eligibility is not verified");
  if (!evidence.maxLossKnown) blockers.push("Maximum loss is not established");
  if (!evidence.payoutAndFeesKnown) blockers.push("Payout and fee schedule is not verified");
  if (!evidence.expiryAndSettlementKnown) blockers.push("Expiry and settlement rules are not verified");
  if (!evidence.conflictsDisclosed) blockers.push("Provider conflicts of interest are not disclosed");
  const binaryBlocked = product === "BINARY_OPTION" && blockers.length > 0;
  return {
    allowedForResearch: true,
    allowedForDemo: blockers.length === 0 && !binaryBlocked,
    allowedForLiveExecution: false,
    blockers: [...new Set(blockers)]
  };
}
