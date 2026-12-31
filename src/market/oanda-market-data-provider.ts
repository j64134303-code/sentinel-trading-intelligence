import { OandaApiError, OandaReadOnlyClient, type OandaFetch, type OandaEnvironment } from "../execution/oanda-readonly-client.ts";
import type { RawQuote } from "./market-data.ts";

export type OandaGranularity = "M1"|"M2"|"M4"|"M5"|"M10"|"M15"|"M30"|"H1"|"H2"|"H3"|"H4"|"H6"|"H8"|"H12"|"D"|"W";
export interface ProviderCandle { time:number; open:number; high:number; low:number; close:number; volume:number; complete:boolean; }
export interface MarketDataProvider {
  readonly providerId:string;
  readonly independenceGroup:string;
  quote(accountId:string,instrument:string,now:number):Promise<RawQuote>;
  candles(instrument:string,granularity:OandaGranularity,count:number):Promise<ProviderCandle[]>;
}
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function num(v:unknown):number { const n=typeof v==="string"?Number(v):NaN; if(!Number.isFinite(n)||n<=0)throw new OandaApiError("INVALID_RESPONSE","OANDA candle contains invalid price data"); return n; }
function epoch(v:unknown):number { if(typeof v!=="string")throw new OandaApiError("INVALID_RESPONSE","OANDA candle timestamp is missing"); const n=Date.parse(v);if(!Number.isFinite(n))throw new OandaApiError("INVALID_RESPONSE","OANDA candle timestamp is invalid");return n; }

/** Read-only OANDA market-data adapter. Account state and trading permissions are deliberately separate. */
export class OandaMarketDataProvider implements MarketDataProvider {
  readonly providerId:string;
  readonly independenceGroup:string;
  readonly #client:OandaReadOnlyClient;
  readonly #fetch:OandaFetch;
  readonly #base:string;
  readonly #token:string;
  readonly #timeoutMs:number;
  constructor(options:{environment:OandaEnvironment;token:string;providerId?:string;independenceGroup?:string;fetchImpl?:OandaFetch;timeoutMs?:number}){
    this.#client=new OandaReadOnlyClient(options);
    this.#fetch=options.fetchImpl??fetch;
    this.#base=options.environment==="PRACTICE"?"https://api-fxpractice.oanda.com":"https://api-fxtrade.oanda.com";
    this.#token=options.token;
    this.#timeoutMs=options.timeoutMs??10_000;
    this.providerId=options.providerId??"oanda";
    this.independenceGroup=options.independenceGroup??"oanda";
  }
  async quote(accountId:string,instrument:string,now:number):Promise<RawQuote>{
    if(!/^[A-Z0-9_-]{3,128}$/.test(accountId)||!/^[A-Z0-9_]{3,32}$/.test(instrument)||!Number.isFinite(now))throw new TypeError("Invalid OANDA quote request");
    const snapshot=await this.#client.readPricing(accountId,[instrument]);
    const p=snapshot.prices.find(x=>x.instrument===instrument);
    if(!p||p.status!=="tradeable"||!p.bids.length||!p.asks.length)throw new OandaApiError("INVALID_RESPONSE","OANDA did not return a tradeable two-sided quote");
    const bid=Math.max(...p.bids.map(x=>Number(x.price))),ask=Math.min(...p.asks.map(x=>Number(x.price)));
    const eventAt=Date.parse(p.time);
    if(!Number.isFinite(eventAt)||!Number.isFinite(bid)||!Number.isFinite(ask)||bid<=0||ask<bid)throw new OandaApiError("INVALID_RESPONSE","OANDA quote failed timestamp or bid/ask validation");
    return {providerId:this.providerId,providerGroup:this.independenceGroup,symbol:instrument,bid,ask,eventAt,receivedAt:now};
  }
  async candles(instrument:string,granularity:OandaGranularity,count:number):Promise<ProviderCandle[]>{
    if(!/^[A-Z0-9_]{3,32}$/.test(instrument)||!["M1","M2","M4","M5","M10","M15","M30","H1","H2","H3","H4","H6","H8","H12","D","W"].includes(granularity)||!Number.isInteger(count)||count<30||count>5000)throw new TypeError("Invalid OANDA candle request");
    const url=new URL(`/v3/instruments/${encodeURIComponent(instrument)}/candles`,this.#base);
    url.search=new URLSearchParams({price:"M",granularity,count:String(count)}).toString();
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),this.#timeoutMs);
    try{
      const response=await this.#fetch(url,{method:"GET",headers:{Authorization:`Bearer ${this.#token}`,Accept:"application/json"},signal:controller.signal});
      if(response.status===401||response.status===403)throw new OandaApiError("UNAUTHENTICATED","OANDA rejected the market-data credentials");
      if(response.status===404)throw new OandaApiError("NOT_FOUND","OANDA instrument or candle endpoint was not found");
      if(response.status===429)throw new OandaApiError("RATE_LIMITED","OANDA candle rate limit reached");
      if(!response.ok)throw new OandaApiError("UNAVAILABLE",`OANDA candles returned HTTP ${response.status}`);
      let body:unknown;try{body=await response.json();}catch{throw new OandaApiError("INVALID_RESPONSE","OANDA candle response is not valid JSON");}
      if(!record(body)||body.instrument!==instrument||body.granularity!==granularity||!Array.isArray(body.candles))throw new OandaApiError("INVALID_RESPONSE","OANDA candle response identity or shape is invalid");
      const result=body.candles.map((item):ProviderCandle=>{
        if(!record(item)||!record(item.mid)||typeof item.complete!=="boolean"||!Number.isSafeInteger(item.volume)||Number(item.volume)<0)throw new OandaApiError("INVALID_RESPONSE","OANDA candle record is malformed");
        const c={time:epoch(item.time),open:num(item.mid.o),high:num(item.mid.h),low:num(item.mid.l),close:num(item.mid.c),volume:Number(item.volume),complete:item.complete};
        if(c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close,c.high))throw new OandaApiError("INVALID_RESPONSE","OANDA candle OHLC integrity check failed");
        return c;
      });
      for(let i=1;i<result.length;i++)if(result[i]!.time<=result[i-1]!.time)throw new OandaApiError("INVALID_RESPONSE","OANDA candles are not strictly chronological");
      return result;
    }catch(e){if(e instanceof OandaApiError)throw e;if(controller.signal.aborted)throw new OandaApiError("UNAVAILABLE","OANDA candle request timed out");throw new OandaApiError("UNAVAILABLE","OANDA candle service could not be reached");}
    finally{clearTimeout(timer);}
  }
}
