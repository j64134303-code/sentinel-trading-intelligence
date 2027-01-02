import { assessQuoteConsensus, type QuotePolicy, DEFAULT_QUOTE_POLICY } from "./market-data.ts";
import type { DecisionInput, Candle } from "../contracts/trading.ts";
import { decideWithFullMarketContext, type FullMarketContextInput, type FullMarketContextAssessment } from "../decision/full-market-context.ts";
import { scanOpportunity, type Opportunity, type ScanConfig } from "./opportunity-scanner.ts";
import type { MarketDataProvider, OandaGranularity, ProviderCandle } from "./oanda-market-data-provider.ts";

export interface ProviderAccountSource {
  provider: MarketDataProvider;
  accountId: string;
}
export interface ProviderScanRequest {
  instrument: string;
  granularity: OandaGranularity;
  candleCount?: number;
  now: number;
  maxCandleAgeMs?: number;
  quotePolicy?: QuotePolicy;
  scanConfig?: Partial<ScanConfig>;
}
export interface ProviderScanResult {
  status: "SCANNED" | "NO_TRADE";
  instrument: string;
  providerConsensusSafe: boolean;
  consensusMid?: number;
  providerCount: number;
  independentGroups: number;
  rejectedProviders: Array<{providerId:string;reason:string}>;
  opportunities: Array<{providerId:string;accountId:string;opportunity:Opportunity}>;
  reasons: string[];
}
interface SourceRead {
  source:ProviderAccountSource;
  quote?:Awaited<ReturnType<MarketDataProvider["quote"]>>;
  candles?:ProviderCandle[];
  error?:string;
}

/**
 * Multi-provider orchestration. Account IDs and provider quotes remain isolated.
 * Consensus is a safety filter only: each scanner uses that provider's own bid/ask,
 * never a synthetic blended executable price. This module never places orders.
 */
function validateScanRequest(sources: readonly ProviderAccountSource[], request: ProviderScanRequest): string[] {
  const reasons:string[]=[];
  if(!/^[A-Z0-9_]{3,32}$/.test(request.instrument))reasons.push("Instrument is invalid");
  if(!Number.isFinite(request.now))reasons.push("Scan time is invalid");
  const count=request.candleCount??120;
  const maxCandleAge=request.maxCandleAgeMs??300_000;
  if(!Number.isInteger(count)||count<30||count>5000)reasons.push("Candle count must be between 30 and 5000");
  if(!Number.isFinite(maxCandleAge)||maxCandleAge<=0)reasons.push("Maximum candle age is invalid");
  if(sources.length<2)reasons.push("At least two independent market-data providers are required");
  const ids=new Set<string>();
  for(const s of sources){
    if(!s?.provider||!s.accountId.trim())reasons.push("Every provider requires an explicit account identity");
    else if(ids.has(s.provider.providerId))reasons.push("Duplicate provider identity is not allowed");
    else ids.add(s.provider.providerId);
  }
  return reasons;
}

async function readProviderSnapshots(sources: readonly ProviderAccountSource[], request: ProviderScanRequest, count: number): Promise<SourceRead[]> {
  return Promise.all(sources.map(async source=>{
    try{
      const [quote,candles]=await Promise.all([
        source.provider.quote(source.accountId,request.instrument,request.now),
        source.provider.candles(request.instrument,request.granularity,count)
      ]);
      return {source,quote,candles};
    }catch(e){return {source,error:e instanceof Error?e.message:"Provider request failed"};}
  }));
}

async function scanProviderReads(
  sources: readonly ProviderAccountSource[],
  request: ProviderScanRequest,
  providedReads: readonly SourceRead[]
): Promise<ProviderScanResult> {
  const reasons=validateScanRequest(sources,request);
  const count=request.candleCount??120;
  const maxCandleAge=request.maxCandleAgeMs??300_000;
  if(reasons.length)return {status:"NO_TRADE",instrument:request.instrument,providerConsensusSafe:false,providerCount:0,independentGroups:0,rejectedProviders:[],opportunities:[],reasons};

  const reads:SourceRead[]=[...providedReads];
  const good=reads.filter((x):x is SourceRead&{quote:NonNullable<SourceRead["quote"]>;candles:ProviderCandle[]}=>!!x.quote&&!!x.candles);
  const rejected=reads.filter(x=>x.error).map(x=>({providerId:x.source.provider.providerId,reason:x.error!}));
  const identityMismatches=good.filter(x =>
    x.quote.providerId !== x.source.provider.providerId ||
    x.quote.providerGroup !== x.source.provider.independenceGroup
  );
  for (const mismatch of identityMismatches) {
    rejected.push({providerId:mismatch.source.provider.providerId,reason:"Quote provider identity or independence group does not match the registered provider"});
    reasons.push("Provider quote identity and registered independence group do not match");
  }
  const assessment=assessQuoteConsensus(good.filter(x=>!identityMismatches.includes(x)).map(x=>x.quote),request.instrument,request.now,request.quotePolicy??DEFAULT_QUOTE_POLICY);
  rejected.push(...assessment.rejected);
  if(good.length!==sources.length)reasons.push("One or more providers failed; partial-source scans are blocked");
  if(!assessment.safe)reasons.push(...assessment.reasons);
  const opportunities:Array<{providerId:string;accountId:string;opportunity:Opportunity}>=[];
  if(reasons.length===0){
    for(const read of good){
      const completed=read.candles.filter(c=>c.complete);
      const latest=completed.at(-1);
      if(!latest||request.now-latest.time>maxCandleAge||latest.time>request.now+500){
        opportunities.push({providerId:read.source.provider.providerId,accountId:read.source.accountId,opportunity:{
          decision:"NO_TRADE",instrument:request.instrument,reasons:["Completed candle history is stale, missing or future-dated"],evaluatedAt:new Date(request.now).toISOString()
        }});
        continue;
      }
      const candles=completed.map(c=>({time:new Date(c.time).toISOString(),open:c.open,high:c.high,low:c.low,close:c.close}));
      const q=read.quote;
      opportunities.push({providerId:read.source.provider.providerId,accountId:read.source.accountId,opportunity:scanOpportunity({
        instrument:q.symbol,time:new Date(q.eventAt).toISOString(),bid:q.bid,ask:q.ask,tradeable:true
      },candles,request.now,request.scanConfig)});
    }
  }
  if(!opportunities.length&&reasons.length===0)reasons.push("No provider produced a validated opportunity scan");
  return {
    status:reasons.length||opportunities.some(x=>x.opportunity.decision==="NO_TRADE")?"NO_TRADE":"SCANNED",
    instrument:request.instrument,providerConsensusSafe:assessment.safe,consensusMid:assessment.consensusMid,
    providerCount:good.length,independentGroups:assessment.independentGroups,rejectedProviders:rejected,opportunities,reasons
  };
}


export async function scanAcrossProviders(
  sources: readonly ProviderAccountSource[],
  request: ProviderScanRequest
): Promise<ProviderScanResult> {
  const validationErrors = validateScanRequest(sources, request);
  if (validationErrors.length) {
    return { status:"NO_TRADE", instrument:request.instrument, providerConsensusSafe:false,
      providerCount:0, independentGroups:0, rejectedProviders:[], opportunities:[], reasons:validationErrors };
  }
  const reads = await readProviderSnapshots(sources, request, request.candleCount ?? 120);
  return scanProviderReads(sources, request, reads);
}


/**
 * A scanner result is only a candidate. This second-stage API is the mandatory
 * provider-bound final decision route for callers that want an actionable
 * decision assessment. Every provider must supply a complete, independently
 * constructed context; no evidence is synthesized from consensus or another
 * provider. This function never submits orders.
 */
export interface ProviderDecisionContext extends Omit<FullMarketContextInput, "decision"> {
  decision: DecisionInput;
}
export interface ProviderDecisionResult {
  status: "EVALUATED" | "NO_TRADE";
  instrument: string;
  providerConsensusSafe: boolean;
  decisions: Array<{
    providerId: string;
    accountId: string;
    assessment: FullMarketContextAssessment;
  }>;
  rejectedProviders: Array<{ providerId: string; reason: string }>;
  reasons: string[];
}
function sameBars(a: readonly Candle[], b: readonly ProviderCandle[]): boolean {
  const complete = b.filter(x => x.complete);
  return a.length === complete.length && a.every((x, i) => {
    const y = complete[i];
    return !!y && x.time === y.time && x.open === y.open && x.high === y.high &&
      x.low === y.low && x.close === y.close && (x.volume ?? y.volume) === y.volume;
  });
}
function timeframeForGranularity(value: OandaGranularity): string {
  return value;
}

/**
 * Provider-bound final decision pipeline. The context map is keyed by exact
 * provider ID and must contain the provider's own full evidence bundle.
 */
export async function evaluateAcrossProviders(
  sources: readonly ProviderAccountSource[],
  request: ProviderScanRequest,
  contexts: Readonly<Record<string, ProviderDecisionContext>>
): Promise<ProviderDecisionResult> {
  const validationErrors = validateScanRequest(sources, request);
  if (validationErrors.length) {
    return { status:"NO_TRADE", instrument:request.instrument, providerConsensusSafe:false, decisions:[],
      rejectedProviders:[], reasons:validationErrors };
  }
  const reads = await readProviderSnapshots(sources, request, request.candleCount ?? 120);
  const scan = await scanProviderReads(sources, request, reads);
  if (scan.status !== "SCANNED" || !scan.providerConsensusSafe) {
    return {
      status: "NO_TRADE", instrument: request.instrument,
      providerConsensusSafe: scan.providerConsensusSafe, decisions: [],
      rejectedProviders: scan.rejectedProviders,
      reasons: [...scan.reasons, "Provider scan did not pass; final decisions are blocked"]
    };
  }

  const decisions: ProviderDecisionResult["decisions"] = [];
  const rejectedProviders: ProviderDecisionResult["rejectedProviders"] = [];
  for (const read of reads) {
    const providerId = read.source.provider.providerId;
    if (!("quote" in read) || !read.quote || !("candles" in read) || !read.candles) {
      rejectedProviders.push({ providerId, reason: "Provider snapshot is unavailable for final evidence binding" });
      continue;
    }
    const context = contexts?.[providerId];
    if (!context) {
      rejectedProviders.push({ providerId, reason: "Provider-specific full market decision context is missing" });
      continue;
    }
    const quote = read.quote;
    const snapshot = context.decision?.snapshot;
    const sourceMatch = snapshot?.sources?.some(s =>
      s.id === quote.providerId && s.independenceGroup === quote.providerGroup &&
      s.bid === quote.bid && s.ask === quote.ask && s.observedAt === quote.eventAt
    );
    const micro = context.microstructure;
    const barsMatch = sameBars(context.bars, read.candles) &&
      sameBars(snapshot?.candles ?? [], read.candles);
    const identityMatch =
      snapshot?.symbol?.trim().toUpperCase() === request.instrument &&
      micro?.symbol?.trim().toUpperCase() === request.instrument &&
      micro?.now === request.now && micro?.bid === quote.bid && micro?.ask === quote.ask &&
      micro?.observedAt === quote.eventAt && micro?.receivedAt === quote.receivedAt &&
      context.decision.now === request.now &&
      context.portfolio?.asOf === request.now &&
      context.regimePolicy?.timeframe === timeframeForGranularity(request.granularity) &&
      context.expectedTimeframe === timeframeForGranularity(request.granularity);
    if (!sourceMatch || !barsMatch || !identityMatch) {
      rejectedProviders.push({
        providerId,
        reason: "Provider quote, chronological candles, microstructure, portfolio timestamp or timeframe do not bind to this provider's live read"
      });
      continue;
    }
    const assessment = decideWithFullMarketContext(context);
    decisions.push({ providerId, accountId: read.source.accountId, assessment });
  }
  const anyReady = decisions.some(x => x.assessment.status === "READY");
  const allProvidersEvaluated = decisions.length === sources.length && rejectedProviders.length === 0;
  return {
    status: allProvidersEvaluated && anyReady ? "EVALUATED" : "NO_TRADE",
    instrument: request.instrument,
    providerConsensusSafe: true,
    decisions,
    rejectedProviders,
    reasons: [
      ...(!allProvidersEvaluated ? ["Every provider must have a complete, correctly bound decision context"] : []),
      ...(!anyReady ? ["No provider passed the full market-context decision gate"] : [])
    ]
  };
}
