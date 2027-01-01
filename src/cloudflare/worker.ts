import type { OandaGranularity, ProviderCandle } from "../market/oanda-market-data-provider.ts";
import { EcbDataApiError, EcbStatisticalDataProvider } from "../market/ecb-statistical-data-provider.ts";

interface Env { SENTINEL_API_ACCESS_TOKEN: string; }
type JsonRecord = Record<string, unknown>;
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const record=(v:unknown):v is JsonRecord=>!!v&&typeof v==="object"&&!Array.isArray(v);
function constantTimeEqual(a:string,b:string):boolean{
 let diff=a.length^b.length;const n=Math.max(a.length,b.length);
 for(let i=0;i<n;i++)diff|=(a.charCodeAt(i%Math.max(1,a.length))||0)^(b.charCodeAt(i%Math.max(1,b.length))||0);
 return diff===0;
}
const intervalMap:Partial<Record<OandaGranularity,string>>={M1:"1m",M5:"5m",M15:"15m",M30:"30m",H1:"1h",H4:"4h",D:"1d"};
function finitePositive(v:unknown):number{const n=typeof v==="number"?v:Number(v);if(!Number.isFinite(n)||n<=0)throw new Error("invalid_price");return n;}
async function getJson(url:string):Promise<unknown>{
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),8_000);
 try{
  const response=await fetch(url,{method:"GET",headers:{accept:"application/json"},signal:controller.signal});
  if(!response.ok)throw new Error(response.status===429?"upstream_rate_limited":response.status===404?"upstream_not_found":"upstream_unavailable");
  return await response.json();
 }catch(e){if(e instanceof Error&&e.message.startsWith("upstream_"))throw e;throw new Error(controller.signal.aborted?"upstream_timeout":"upstream_unavailable");}
 finally{clearTimeout(timer);}
}
export default {
 async fetch(request:Request,env:Env):Promise<Response>{
  if(request.method!=="GET")return json({error:"method_not_allowed"},405);
  const url=new URL(request.url);
  // Public, read-only health check. Market-data routes remain bearer-protected.
  if(url.pathname==="/health"){
   const configured=!!env?.SENTINEL_API_ACCESS_TOKEN&&env.SENTINEL_API_ACCESS_TOKEN.length>=32;
   return json({status:configured?"ok":"degraded",service:"sentinel-market-cloud",provider:"biquote",authenticationRequired:true,tradingEnabled:false},configured?200:503);
  }
  if(!env?.SENTINEL_API_ACCESS_TOKEN||env.SENTINEL_API_ACCESS_TOKEN.length<32)return json({error:"service_not_configured"},503);
  const authorization=request.headers.get("authorization")??"";
  const supplied=authorization.startsWith("Bearer ")?authorization.slice(7):"";
  if(!supplied||!constantTimeEqual(supplied,env.SENTINEL_API_ACCESS_TOKEN))return json({error:"unauthorized"},401);
  if(url.pathname==="/macro/ecb/observations"){
   const flow=url.searchParams.get("flow")??"";
   const key=url.searchParams.get("key")??"";
   const countText=url.searchParams.get("count")??"120";
   if(!/^\\d{1,4}$/.test(countText))return json({error:"invalid_observation_count"},400);
   try{
    const observations=await new EcbStatisticalDataProvider().observations(flow,key,Number(countText),Date.now());
    return json({status:"RESEARCH_ONLY",executionEligible:false,providerId:"ecb-data-portal",observations,pointInTimeSafe:false,warning:"Latest-revised statistical observations do not contain historical publication vintages and must not be used as if known at the observation period date."});
   }catch(error){
    if(error instanceof EcbDataApiError){const status=error.category==="INVALID_REQUEST"?400:error.category==="RATE_LIMITED"?429:error.category==="INVALID_RESPONSE"?502:503;return json({error:error.category,message:error.message},status);}
    return json({error:"upstream_unavailable"},503);
   }
  }
  if(url.pathname!=="/market/forex/quote"&&url.pathname!=="/market/forex/candles")return json({error:"not_found"},404);
  const symbol=(url.searchParams.get("symbol")??"").toUpperCase();
  if(!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol))return json({error:"invalid_forex_symbol"},400);
  const compact=symbol.replace("/","");
  try{
   if(url.pathname==="/market/forex/quote"){
    const body=await getJson("https://biquote.io/api/"+encodeURIComponent(compact)+"?allowStale=false");
    if(!record(body)||body.symbol!==compact)throw new Error("invalid_upstream_response");
    const bid=finitePositive(body.bid),ask=finitePositive(body.ask),mid=finitePositive(body.mid);
    const eventAt=typeof body.timestamp==="string"?Date.parse(body.timestamp):NaN;
    const age=typeof body.quoteAgeSeconds==="number"?body.quoteAgeSeconds:NaN;
    const now=Date.now();
    const timestampAgeSeconds=(now-eventAt)/1000;
    // Validate the actual source timestamp independently; never trust a provider's age flag alone.
    if(!Number.isFinite(eventAt)||eventAt>now+30_000||timestampAgeSeconds>300||
       !Number.isFinite(age)||age<0||age>300||
       Math.abs(timestampAgeSeconds-age)>30||
       ask<bid||mid<(bid+ask)/2-0.0000000001||mid>(bid+ask)/2+0.0000000001||
       body.stale!==false||body.marketState!=="open")throw new Error("stale_or_invalid_quote");
    return json({status:"RESEARCH_ONLY",executionEligible:false,providerId:"biquote",independenceGroup:"biquote-upstream-feed",symbol,bid,ask,mid,spread:ask-bid,eventAt,receivedAt:Date.now(),quoteAgeSeconds:age,source:typeof body.source==="string"?body.source:"unknown",marketState:body.marketState,priceType:"INDICATIVE_THIRD_PARTY_QUOTE"});
   }
   const requested=(url.searchParams.get("interval")??"M5") as OandaGranularity;
   const interval=intervalMap[requested];
   const countText=url.searchParams.get("count")??"120";
   if(!interval||!/^\d{1,3}$/.test(countText))return json({error:"invalid_candle_request"},400);
   const count=Number(countText);if(count<30||count>500)return json({error:"invalid_candle_count"},400);
   const body=await getJson("https://biquote.io/api/"+encodeURIComponent(compact)+"/ohlc?interval="+interval+"&limit="+count);
   if(!record(body)||body.symbol!==compact||body.interval!==interval||!Array.isArray(body.bars))throw new Error("invalid_upstream_response");
   const candles:ProviderCandle[]=body.bars.map((item):ProviderCandle=>{
    if(!record(item)||typeof item.openTime!=="string"||typeof item.isOpen!=="boolean")throw new Error("invalid_upstream_response");
    const time=Date.parse(item.openTime),open=finitePositive(item.open),high=finitePositive(item.high),low=finitePositive(item.low),close=finitePositive(item.close);
    if(!Number.isFinite(time)||high<Math.max(open,close,low)||low>Math.min(open,close,high))throw new Error("invalid_upstream_response");
    return {time,open,high,low,close,volume:0,complete:!item.isOpen};
   });
   candles.sort((a,b)=>a.time-b.time);
   for(let i=1;i<candles.length;i++)if(candles[i]!.time<=candles[i-1]!.time)throw new Error("invalid_upstream_response");
   return json({status:"RESEARCH_ONLY",executionEligible:false,providerId:"biquote",independenceGroup:"biquote-upstream-feed",symbol,interval:requested,candles,volumeNote:"Forex has no centralized traded volume; volume is unknown, not zero traded activity.",sourceNote:"Third-party indicative feed; not guaranteed broker execution pricing."});
  }catch(error){
   const message=error instanceof Error?error.message:"upstream_unavailable";
   const status=message==="upstream_rate_limited"?429:message==="upstream_not_found"?404:message==="stale_or_invalid_quote"||message==="invalid_upstream_response"?502:503;
   return json({error:message==="stale_or_invalid_quote"?"stale_or_invalid_quote":message==="invalid_upstream_response"?"invalid_upstream_response":message,message:"Biquote data could not be validated safely."},status);
  }
 }
};
