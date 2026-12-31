import type { ProviderCandle, OandaGranularity } from "./oanda-market-data-provider.ts";

export type TwelveDataInterval = "1min"|"5min"|"15min"|"30min"|"1h"|"2h"|"4h"|"8h"|"1day"|"1week";
export interface MidpointObservation {
  providerId:string;
  independenceGroup:string;
  instrument:string;
  midpoint:number;
  eventAt:number;
  receivedAt:number;
  priceType:"AGGREGATED_MIDPOINT";
}
export class TwelveDataApiError extends Error {
  readonly category:"AUTH"|"RATE_LIMITED"|"UNAVAILABLE"|"INVALID_RESPONSE"|"NOT_SUPPORTED";
  constructor(category:TwelveDataApiError["category"],message:string){super(message);this.name="TwelveDataApiError";this.category=category;}
}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const price=(v:unknown):number=>{const n=typeof v==="string"?Number(v):NaN;if(!Number.isFinite(n)||n<=0)throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data returned an invalid price");return n;};
const timestamp=(v:unknown):number=>{if(typeof v!=="string")throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data timestamp is missing");const normalized=v.replace(" ","T");const n=Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized)?normalized:normalized+"Z");if(!Number.isFinite(n))throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data timestamp is invalid");return n;};
const intervalMap:Record<OandaGranularity,TwelveDataInterval|undefined>={
 M1:"1min",M2:undefined,M4:undefined,M5:"5min",M10:undefined,M15:"15min",M30:"30min",
 H1:"1h",H2:"2h",H3:undefined,H4:"4h",H6:undefined,H8:"8h",H12:undefined,D:"1day",W:"1week"
};
const durationMs:Record<TwelveDataInterval,number>={
 "1min":60_000,"5min":300_000,"15min":900_000,"30min":1_800_000,
 "1h":3_600_000,"2h":7_200_000,"4h":14_400_000,"8h":28_800_000,
 "1day":86_400_000,"1week":604_800_000
};

/**
 * Cloud-hosted, research-only Twelve Data adapter.
 * Its FX feed is an aggregated midpoint, not broker bid/ask or an executable quote.
 * It deliberately does not implement MarketDataProvider and cannot authorize trades.
 */
export class TwelveDataResearchProvider {
 readonly providerId:string;
 readonly independenceGroup:string;
 readonly #apiKey:string;
 readonly #fetch:typeof fetch;
 readonly #timeoutMs:number;
 constructor(options:{apiKey:string;providerId?:string;independenceGroup?:string;fetchImpl?:typeof fetch;timeoutMs?:number}){
  if(!options.apiKey||options.apiKey.length<8)throw new TypeError("Twelve Data API key is required");
  this.#apiKey=options.apiKey;this.#fetch=options.fetchImpl??fetch;this.#timeoutMs=options.timeoutMs??10_000;
  this.providerId=options.providerId??"twelve-data";
  this.independenceGroup=options.independenceGroup??"twelve-data-aggregated";
 }
 #interval(g:OandaGranularity):TwelveDataInterval{
  const value=intervalMap[g];if(!value)throw new TwelveDataApiError("NOT_SUPPORTED",`Twelve Data adapter does not support ${g}`);
  return value;
 }
 async #get(path:string):Promise<unknown>{
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),this.#timeoutMs);
  try{
   const url=new URL(path,"https://api.twelvedata.com");
   const response=await this.#fetch(url,{method:"GET",headers:{Authorization:`apikey ${this.#apiKey}`,Accept:"application/json"},signal:controller.signal});
   if(response.status===401||response.status===403)throw new TwelveDataApiError("AUTH","Twelve Data rejected the API key or plan permissions");
   if(response.status===429)throw new TwelveDataApiError("RATE_LIMITED","Twelve Data rate or credit limit reached");
   if(!response.ok)throw new TwelveDataApiError("UNAVAILABLE",`Twelve Data returned HTTP ${response.status}`);
   let body:unknown;try{body=await response.json();}catch{throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data response was not valid JSON");}
   if(record(body)&&body.status==="error") {
    const code=Number(body.code);
    if(code===401||code===403)throw new TwelveDataApiError("AUTH","Twelve Data rejected the API key or plan permissions");
    if(code===429)throw new TwelveDataApiError("RATE_LIMITED","Twelve Data rate or credit limit reached");
    throw new TwelveDataApiError("UNAVAILABLE",typeof body.message==="string"?body.message:"Twelve Data reported an API error");
   }
   return body;
  }catch(e){if(e instanceof TwelveDataApiError)throw e;if(controller.signal.aborted)throw new TwelveDataApiError("UNAVAILABLE","Twelve Data request timed out");throw new TwelveDataApiError("UNAVAILABLE","Twelve Data could not be reached");}
  finally{clearTimeout(timer);}
 }
 /** Returns an aggregated midpoint observation; never converts it into bid/ask. */
 async midpoint(instrument:string,now:number):Promise<MidpointObservation>{
  if(!/^[A-Z]{3}\/[A-Z]{3}$/.test(instrument)||!Number.isFinite(now))throw new TypeError("Use a forex symbol such as EUR/USD and a valid receive timestamp");
  const params=new URLSearchParams({symbol:instrument,timezone:"UTC"});
  const body=await this.#get("/quote?"+params.toString());
  if(!record(body)||body.symbol!==instrument)throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data quote identity or shape is invalid");
  const mid=price(body.close);
  const eventAt=timestamp(body.datetime);
  return {providerId:this.providerId,independenceGroup:this.independenceGroup,instrument,midpoint:mid,eventAt,receivedAt:now,priceType:"AGGREGATED_MIDPOINT"};
 }
 /** Historical OHLC research bars; FX volume is not centralized and is represented as zero (unknown). */
 async candles(instrument:string,granularity:OandaGranularity,count:number,now=Date.now()):Promise<ProviderCandle[]>{
  if(!/^[A-Z]{3}\/[A-Z]{3}$/.test(instrument)||!Number.isInteger(count)||count<30||count>5000||!Number.isFinite(now))throw new TypeError("Invalid Twelve Data candle request");
  const interval=this.#interval(granularity);
  const params=new URLSearchParams({symbol:instrument,interval,outputsize:String(count),timezone:"UTC",order:"ASC"});
  const body=await this.#get("/time_series?"+params.toString());
  if(!record(body)||!record(body.meta)||body.meta.symbol!==instrument||body.meta.interval!==interval||!Array.isArray(body.values))throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data time-series identity or shape is invalid");
  const result=body.values.map((item):ProviderCandle=>{
   if(!record(item))throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data candle is malformed");
   const time=timestamp(item.datetime),open=price(item.open),high=price(item.high),low=price(item.low),close=price(item.close);
   if(high<Math.max(open,close,low)||low>Math.min(open,close,high))throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data candle OHLC integrity check failed");
   return {time,open,high,low,close,volume:0,complete:time+durationMs[interval]<=now};
  });
  result.sort((a,b)=>a.time-b.time);
  for(let i=1;i<result.length;i++)if(result[i]!.time<=result[i-1]!.time)throw new TwelveDataApiError("INVALID_RESPONSE","Twelve Data candles contain duplicate or unordered timestamps");
  return result;
 }
}
