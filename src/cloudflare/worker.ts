import { TwelveDataResearchProvider, TwelveDataApiError } from "../market/twelve-data-research-provider.ts";
import type { OandaGranularity } from "../market/oanda-market-data-provider.ts";

interface Env {
  TWELVE_DATA_API_KEY: string;
  SENTINEL_API_ACCESS_TOKEN: string;
}
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
function constantTimeEqual(a:string,b:string):boolean{
  let diff=a.length^b.length;
  const n=Math.max(a.length,b.length);
  for(let i=0;i<n;i++)diff|=(a.charCodeAt(i%Math.max(1,a.length))||0)^(b.charCodeAt(i%Math.max(1,b.length))||0);
  return diff===0;
}
const intervals=new Set<OandaGranularity>(["M1","M5","M15","M30","H1","H2","H4","H8","D","W"]);
export default {
 async fetch(request:Request,env:Env):Promise<Response>{
  if(request.method!=="GET")return json({error:"method_not_allowed"},405);
  if(!env?.TWELVE_DATA_API_KEY||env.TWELVE_DATA_API_KEY.length<8||!env?.SENTINEL_API_ACCESS_TOKEN||env.SENTINEL_API_ACCESS_TOKEN.length<32)return json({error:"service_not_configured"},503);
  const authorization=request.headers.get("authorization")??"";
  const supplied=authorization.startsWith("Bearer ")?authorization.slice(7):"";
  if(!supplied||!constantTimeEqual(supplied,env.SENTINEL_API_ACCESS_TOKEN))return json({error:"unauthorized"},401);
  const url=new URL(request.url);
  if(url.pathname==="/health")return json({status:"ok",service:"sentinel-market-cloud",tradingEnabled:false});
  if(url.pathname!=="/market/forex/midpoint"&&url.pathname!=="/market/forex/candles")return json({error:"not_found"},404);
  const symbol=(url.searchParams.get("symbol")??"").toUpperCase();
  if(!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol))return json({error:"invalid_forex_symbol"},400);
  const provider=new TwelveDataResearchProvider({apiKey:env.TWELVE_DATA_API_KEY});
  try{
   if(url.pathname==="/market/forex/midpoint"){
    const result=await provider.midpoint(symbol,Date.now());
    return json({status:"RESEARCH_ONLY",executionEligible:false,...result});
   }
   const interval=(url.searchParams.get("interval")??"M5") as OandaGranularity;
   const countText=url.searchParams.get("count")??"120";
   if(!intervals.has(interval)||!/^\d{1,4}$/.test(countText))return json({error:"invalid_candle_request"},400);
   const count=Number(countText);
   if(count<30||count>5000)return json({error:"invalid_candle_count"},400);
   const candles=await provider.candles(symbol,interval,count,Date.now());
   return json({status:"RESEARCH_ONLY",executionEligible:false,symbol,interval,candles,volumeNote:"Forex is decentralized; volume is unavailable and zero means unknown, not zero traded volume."});
  }catch(error){
   if(error instanceof TypeError)return json({error:"invalid_request"},400);
   if(error instanceof TwelveDataApiError){
    const status=error.category==="RATE_LIMITED"?429:error.category==="NOT_SUPPORTED"?400:error.category==="AUTH"?503:502;
    return json({error:error.category.toLowerCase(),message:"Market data request could not be completed safely."},status);
   }
   return json({error:"internal_error"},500);
  }
 }
};
