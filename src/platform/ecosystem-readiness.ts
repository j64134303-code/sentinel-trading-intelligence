export type CapabilityStatus = "NOT_STARTED" | "IN_PROGRESS" | "IMPLEMENTED_UNVERIFIED" | "TESTED" | "PRODUCTION_VERIFIED";
export type EcosystemDomain =
  | "MARKET_DATA" | "MARKET_INTELLIGENCE" | "FUNDAMENTALS" | "NEWS_AND_EVENTS"
  | "STRATEGIES" | "RESEARCH_AND_BACKTESTING" | "PORTFOLIO_AND_RISK"
  | "EXECUTION_AND_BROKERS" | "MONITORING_AND_RECOVERY" | "SECURITY_AND_AUDIT"
  | "USER_EXPERIENCE" | "INFRASTRUCTURE_AND_OPERATIONS";

export interface Capability {
  id: string;
  domain: EcosystemDomain;
  description: string;
  status: CapabilityStatus;
  criticalForLive: boolean;
  evidenceRefs: string[];
}

export interface ReadinessReport {
  overall: "DEVELOPMENT" | "TESTING" | "NOT_LIVE_READY";
  liveReady: false;
  domainCoverage: Record<EcosystemDomain, { total: number; verified: number; incomplete: number }>;
  blockers: string[];
}

/**
 * A fail-closed release gate. It deliberately never declares live readiness:
 * production certification requires external operational evidence and human review
 * that this repository's unit tests cannot establish.
 */
export function assessEcosystemReadiness(capabilities: Capability[]): ReadinessReport {
  const domains: EcosystemDomain[] = [
    "MARKET_DATA","MARKET_INTELLIGENCE","FUNDAMENTALS","NEWS_AND_EVENTS","STRATEGIES",
    "RESEARCH_AND_BACKTESTING","PORTFOLIO_AND_RISK","EXECUTION_AND_BROKERS",
    "MONITORING_AND_RECOVERY","SECURITY_AND_AUDIT","USER_EXPERIENCE","INFRASTRUCTURE_AND_OPERATIONS"
  ];
  const domainCoverage = Object.fromEntries(domains.map(domain => {
    const items = capabilities.filter(c => c.domain === domain);
    const verified = items.filter(c => c.status === "PRODUCTION_VERIFIED").length;
    return [domain, { total: items.length, verified, incomplete: items.length - verified }];
  })) as ReadinessReport["domainCoverage"];

  const blockers: string[] = [];
  const ids = new Set<string>();
  for (const capability of capabilities) {
    if (!capability.id.trim() || ids.has(capability.id)) blockers.push("Capability identifiers must be non-empty and unique");
    ids.add(capability.id);
    if (!capability.description.trim()) blockers.push(`Capability ${capability.id || "(unnamed)"} has no description`);
    if (capability.criticalForLive && capability.status !== "PRODUCTION_VERIFIED") {
      blockers.push(`Live-critical capability is not production-verified: ${capability.id}`);
    }
    if (capability.status === "PRODUCTION_VERIFIED" && capability.evidenceRefs.length === 0) {
      blockers.push(`Production verification has no evidence reference: ${capability.id}`);
    }
  }
  for (const domain of domains) {
    if (domainCoverage[domain].total === 0) blockers.push(`Ecosystem domain has no registered capabilities: ${domain}`);
  }
  const hasProductionEvidence = capabilities.some(c => c.status === "PRODUCTION_VERIFIED" && c.evidenceRefs.length > 0);
  const hasTests = capabilities.some(c => c.status === "TESTED");
  const overall = blockers.length > 0 ? "DEVELOPMENT" : hasTests || hasProductionEvidence ? "TESTING" : "DEVELOPMENT";

  return {
    overall,
    liveReady: false,
    domainCoverage,
    blockers: [...new Set(blockers)]
  };
}

export const SENTINEL_ECOSYSTEM: Capability[] = [
  { id:"multi-asset-instrument-contracts",domain:"MARKET_DATA",description:"Instrument metadata and trading constraints across asset classes",status:"TESTED",criticalForLive:true,evidenceRefs:["tests/instruments.test.ts"] },
  { id:"quote-and-candle-integrity",domain:"MARKET_DATA",description:"Freshness, chronology, quote-source and candle validation",status:"TESTED",criticalForLive:true,evidenceRefs:["tests/sentinel.test.ts"] },
  { id:"technical-market-analysis",domain:"MARKET_INTELLIGENCE",description:"Indicators, market structure, regimes and multi-timeframe analysis",status:"IN_PROGRESS",criticalForLive:true,evidenceRefs:[] },
  { id:"calibrated-forecast-ensemble",domain:"MARKET_INTELLIGENCE",description:"Independent calibrated model forecast aggregation with disagreement and stale-output suppression; forecasts are not trade instructions",status:"TESTED",criticalForLive:true,evidenceRefs:["src/forecast/ensemble.ts","tests/forecast-ensemble.test.ts"] },
  { id:"equity-fundamentals-screen",domain:"FUNDAMENTALS",description:"Initial growth, balance-sheet quality, cash-flow and sector-relative valuation screening",status:"TESTED",criticalForLive:true,evidenceRefs:["tests/equity-analysis.test.ts"] },
  { id:"news-calendar-risk",domain:"NEWS_AND_EVENTS",description:"External news and economic calendar ingestion with timestamp and revision controls",status:"IN_PROGRESS",criticalForLive:true,evidenceRefs:[] },
  { id:"strategy-lifecycle",domain:"STRATEGIES",description:"Versioned strategy research and promotion gates",status:"TESTED",criticalForLive:true,evidenceRefs:["tests/advanced-tools.test.ts"] },
  { id:"chronological-backtesting",domain:"RESEARCH_AND_BACKTESTING",description:"Chronological simulation with next-bar entries and cost assumptions",status:"TESTED",criticalForLive:true,evidenceRefs:["tests/backtesting.test.ts"] },
  { id:"walk-forward-validation",domain:"RESEARCH_AND_BACKTESTING",description:"Held-out sequential validation and parameter sensitivity",status:"TESTED",criticalForLive:true,evidenceRefs:["tests/backtesting-validation.test.ts"] },
  { id:"risk-guardian",domain:"PORTFOLIO_AND_RISK",description:"Independent deterministic risk veto",status:"TESTED",criticalForLive:true,evidenceRefs:["tests/sentinel.test.ts"] },
  { id:"portfolio-exposure",domain:"PORTFOLIO_AND_RISK",description:"Aggregate and correlated exposure validation",status:"TESTED",criticalForLive:true,evidenceRefs:["tests/advanced-tools.test.ts"] },
  { id:"broker-connectors",domain:"EXECUTION_AND_BROKERS",description:"Broker-specific market data, order submission and reconciliation adapters",status:"NOT_STARTED",criticalForLive:true,evidenceRefs:[] },
  { id:"jurisdiction-product-eligibility",domain:"SECURITY_AND_AUDIT",description:"Jurisdiction, provider, venue, customer eligibility and payoff disclosure gates; live execution remains disabled",status:"TESTED",criticalForLive:true,evidenceRefs:["src/instruments/product-eligibility.ts","tests/product-eligibility.test.ts"] },
  { id:"regulated-payment-rails",domain:"EXECUTION_AND_BROKERS",description:"KES M-Pesa and bank deposit/withdrawal intents with authenticated confirmation and external settlement reconciliation; no custody or direct payout enabled",status:"IN_PROGRESS",criticalForLive:true,evidenceRefs:["src/payments/money-movements.ts","tests/payments.test.ts"] },
  { id:"trade-monitoring",domain:"MONITORING_AND_RECOVERY",description:"Live position monitoring, failover, recovery and emergency halt",status:"NOT_STARTED",criticalForLive:true,evidenceRefs:[] },
  { id:"credential-security",domain:"SECURITY_AND_AUDIT",description:"Secret isolation, encryption, least privilege and rotation",status:"NOT_STARTED",criticalForLive:true,evidenceRefs:[] },
  { id:"audit-trail",domain:"SECURITY_AND_AUDIT",description:"Tamper-evident decision, approval, order and operator audit history",status:"NOT_STARTED",criticalForLive:true,evidenceRefs:[] },
  { id:"operator-console",domain:"USER_EXPERIENCE",description:"Natural-language command centre and transparent trade approvals",status:"NOT_STARTED",criticalForLive:false,evidenceRefs:[] },
  { id:"deployment-observability",domain:"INFRASTRUCTURE_AND_OPERATIONS",description:"Production deployment, alerting, health checks, backup and incident procedures",status:"NOT_STARTED",criticalForLive:true,evidenceRefs:[] }
];
