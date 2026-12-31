import { assessQuoteConsensus, type QuotePolicy, DEFAULT_QUOTE_POLICY } from "./market-data.ts";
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
export async function scanAcrossProviders(
  sources: readonly ProviderAccountSource[],
  request: ProviderScanRequest
): Promise<ProviderScanResult> {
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
  if(reasons.length)return {status:"NO_TRADE",instrument:request.instrument,providerConsensusSafe:false,providerCount:0,independentGroups:0,rejectedProviders:[],opportunities:[],reasons};

  const reads:SourceRead[]=await Promise.all(sources.map(async source=>{
    try{
      const [quote,candles]=await Promise.all([
        source.provider.quote(source.accountId,request.instrument,request.now),
        source.provider.candles(request.instrument,request.granularity,count)
      ]);
      return {source,quote,candles};
    }catch(e){return {source,error:e instanceof Error?e.message:"Provider request failed"};}
  }));
  const good=reads.filter((x):x is SourceRead&{quote:NonNullable<SourceRead["quote"]>;candles:ProviderCandle[]}=>!!x.quote&&!!x.candles);
  const rejected=reads.filter(x=>x.error).map(x=>({providerId:x.source.provider.providerId,reason:x.error!}));
  const assessment=assessQuoteConsensus(good.map(x=>x.quote),request.instrument,request.now,request.quotePolicy??DEFAULT_QUOTE_POLICY);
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
