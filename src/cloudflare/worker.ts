import { OandaApiError, OandaReadOnlyClient } from "../execution/oanda-readonly-client.ts";
import { OandaMarketDataProvider, type OandaGranularity, type ProviderCandle } from "../market/oanda-market-data-provider.ts";
import { scanOpportunity } from "../market/opportunity-scanner.ts";
import { EcbDataApiError, EcbStatisticalDataProvider } from "../market/ecb-statistical-data-provider.ts";
import { CTraderDemoReadOnlyClient, CTraderOpenApiError } from "../execution/ctrader-demo-readonly-client.ts";
import { validateCTraderDemoAccountId } from "../execution/ctrader-openapi-json.ts";
import { TwelveDataApiError, TwelveDataResearchProvider } from "../market/twelve-data-research-provider.ts";
import { MarketObservationStore } from "./market-observation-store.ts";
export { MarketObservationStore };
export { CTraderTokenVault } from "../execution/ctrader-token-vault.ts";

interface CTraderVaultStub { fetch(request:Request):Promise<Response>; }
interface CTraderVaultNamespace { idFromName(name:string):unknown; get(id:unknown):CTraderVaultStub; }
interface ObservationStoreStub { fetch(request:Request):Promise<Response>; }
interface ObservationStoreNamespace { idFromName(name:string):unknown; get(id:unknown):ObservationStoreStub; }
interface Env { SENTINEL_API_ACCESS_TOKEN: string; TWELVE_DATA_API_KEY?: string; SENTINEL_MARKET_OBSERVATIONS?:ObservationStoreNamespace; OANDA_API_TOKEN?: string; OANDA_ACCOUNT_ID?: string; OANDA_ENVIRONMENT?: "LIVE_READ_ONLY"; CTRADER_CLIENT_ID?:string; CTRADER_CLIENT_SECRET?:string; CTRADER_REDIRECT_URI?:string; CTRADER_TOKEN_VAULT?:CTraderVaultNamespace; }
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
 async scheduled(_controller:unknown,env:Env,ctx:{waitUntil(promise:Promise<unknown>):void}):Promise<void>{
  if(!env.TWELVE_DATA_API_KEY||!env.SENTINEL_MARKET_OBSERVATIONS)return;
  const work=(async()=>{
   const store=env.SENTINEL_MARKET_OBSERVATIONS!.get(env.SENTINEL_MARKET_OBSERVATIONS!.idFromName("sentinel-market-observations-v1"));
   const provider=new TwelveDataResearchProvider({apiKey:env.TWELVE_DATA_API_KEY!});
   for(const symbol of ["EUR/USD","GBP/USD","USD/JPY"]){
    try{
     const now=Date.now(),observation=await provider.midpoint(symbol,now),age=now-observation.eventAt;
     if(age< -500||age>120_000)continue;
     await store.fetch(new Request("https://market-observation-store.internal/observations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(observation)}));
    }catch{/* Failed symbols are skipped; the next scheduled run retries. */}
   }
  })();
  ctx.waitUntil(work);
 },
 async fetch(request:Request,env:Env):Promise<Response>{
  const url=new URL(request.url);
  const accountSelectionPost=url.pathname==="/market/ctrader/demo/account/select"&&request.method==="POST";
  if(request.method!=="GET"&&!accountSelectionPost)return json({error:"method_not_allowed"},405);
  // Public, read-only health check. Market-data routes remain bearer-protected.
  if(url.pathname==="/health"){
   const configured=!!env?.SENTINEL_API_ACCESS_TOKEN&&env.SENTINEL_API_ACCESS_TOKEN.length>=32;
   const oandaConfigured=!!env?.OANDA_API_TOKEN&&env.OANDA_API_TOKEN.length>=16&&!!env?.OANDA_ACCOUNT_ID&&/^[A-Za-z0-9_-]{3,128}$/.test(env.OANDA_ACCOUNT_ID)&&env?.OANDA_ENVIRONMENT==="LIVE_READ_ONLY";
   const ctraderConfigured=!!env?.CTRADER_CLIENT_ID&&!!env?.CTRADER_CLIENT_SECRET&&!!env?.CTRADER_REDIRECT_URI&&!!env?.CTRADER_TOKEN_VAULT;
   return json({status:configured?"ok":"degraded",service:"sentinel-market-cloud",providers:{biquote:"PUBLIC_INDICATIVE_RESEARCH",twelveData:env?.TWELVE_DATA_API_KEY?"CONFIGURED_RESEARCH_MIDPOINT":"NOT_CONFIGURED",oanda:oandaConfigured?"CONFIGURED_LIVE_READ_ONLY":"NOT_CONFIGURED",ctrader:ctraderConfigured?"CONFIGURED_DEMO_READ_ONLY":"NOT_CONFIGURED"},authenticationRequired:true,tradingEnabled:false},configured?200:503);
  }
  if(!env?.SENTINEL_API_ACCESS_TOKEN||env.SENTINEL_API_ACCESS_TOKEN.length<32)return json({error:"service_not_configured"},503);
  // OAuth callback is intentionally unauthenticated at the HTTP layer; the
  // one-time, ten-minute state value is validated and consumed by the token vault.
  if(url.pathname==="/market/ctrader/oauth/callback"){
   if(!env.CTRADER_CLIENT_ID||!env.CTRADER_CLIENT_SECRET||!env.CTRADER_REDIRECT_URI||!env.CTRADER_TOKEN_VAULT)
    return json({error:"ctrader_oauth_not_configured"},503);
   const expectedRedirect=env.CTRADER_REDIRECT_URI;
   if(url.origin+url.pathname!==expectedRedirect)return json({error:"ctrader_redirect_uri_mismatch"},400);
   if(url.searchParams.has("error"))return json({error:"ctrader_authorization_denied_or_failed"},400);
   const code=url.searchParams.get("code")??"",state=url.searchParams.get("state")??"";
   if(!code||!state||code.length>2048||state.length!==64)return json({error:"invalid_ctrader_oauth_callback"},400);
   try{
    const vault=env.CTRADER_TOKEN_VAULT.get(env.CTRADER_TOKEN_VAULT.idFromName("sentinel-ctrader-oauth"));
    const response=await vault.fetch(new Request("https://ctrader-token-vault.internal/authorize/callback",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code,state,redirectUri:expectedRedirect,clientId:env.CTRADER_CLIENT_ID,clientSecret:env.CTRADER_CLIENT_SECRET})}));
    if(!response.ok)return json({error:"ctrader_oauth_callback_rejected"},400);
    const result=await response.json() as {connected?:unknown;expiresAt?:unknown};
    if(result.connected!==true||typeof result.expiresAt!=="number")return json({error:"ctrader_oauth_callback_invalid_result"},503);
    return json({status:"CTRADER_DEMO_OAUTH_CONNECTED",connected:true,scope:"accounts",tokenExpiresAt:result.expiresAt,accountSelectionRequired:true,tradingEnabled:false,message:"cTrader authorization succeeded. Tokens are stored server-side; no token values are exposed."});
   }catch{return json({error:"ctrader_oauth_callback_unavailable"},503);}
  }
  const authorization=request.headers.get("authorization")??"";
  const supplied=authorization.startsWith("Bearer ")?authorization.slice(7):"";
  if(!supplied||!constantTimeEqual(supplied,env.SENTINEL_API_ACCESS_TOKEN))return json({error:"unauthorized"},401);
  if(url.pathname==="/market/observations"){
   if(!env.SENTINEL_MARKET_OBSERVATIONS)return json({error:"market_observation_store_not_configured",executionEligible:false},503);
   const symbol=(url.searchParams.get("symbol")??"").toUpperCase();
   if(!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol))return json({error:"invalid_forex_symbol",executionEligible:false},400);
   try{
    const store=env.SENTINEL_MARKET_OBSERVATIONS.get(env.SENTINEL_MARKET_OBSERVATIONS.idFromName("sentinel-market-observations-v1"));
    const response=await store.fetch(new Request("https://market-observation-store.internal/observations?symbol="+encodeURIComponent(symbol)));
    if(!response.ok)return json({error:"market_observation_store_unavailable",executionEligible:false},503);
    const body=await response.json() as Record<string,unknown>;
    return json({...body,executionEligible:false});
   }catch{return json({error:"market_observation_store_unavailable",executionEligible:false},503);}
  }
  if(url.pathname==="/market/twelve-data/quote"||url.pathname==="/market/twelve-data/candles"){
   if(!env.TWELVE_DATA_API_KEY||env.TWELVE_DATA_API_KEY.length<8)return json({error:"twelve_data_not_configured",executionEligible:false},503);
   const symbol=(url.searchParams.get("symbol")??"").toUpperCase();
   if(!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol))return json({error:"invalid_forex_symbol",executionEligible:false},400);
   const provider=new TwelveDataResearchProvider({apiKey:env.TWELVE_DATA_API_KEY});
   try{
    if(url.pathname==="/market/twelve-data/quote"){
     const quote=await provider.midpoint(symbol,Date.now());
     const age=Date.now()-quote.eventAt;
     if(age< -500||age>120_000)return json({error:"twelve_data_midpoint_stale_or_future",quoteAgeMs:age,executionEligible:false},502);
     return json({status:"RESEARCH_ONLY",providerId:quote.providerId,independenceGroup:quote.independenceGroup,symbol:quote.instrument,midpoint:quote.midpoint,eventAt:quote.eventAt,receivedAt:quote.receivedAt,quoteAgeMs:age,priceType:quote.priceType,executionEligible:false,warning:"Aggregated midpoint only: no bid/ask, broker executable price, or order authority."});
    }
    const granularity=(url.searchParams.get("granularity")??"M5") as OandaGranularity;
    const supported=["M1","M5","M15","M30","H1","H2","H4","H8","D","W"];
    const countText=url.searchParams.get("count")??"120";
    if(!supported.includes(granularity)||!/^\d{1,4}$/.test(countText))return json({error:"invalid_twelve_data_candle_request",executionEligible:false},400);
    const count=Number(countText);if(count<30||count>5000)return json({error:"invalid_twelve_data_candle_count",executionEligible:false},400);
    const candles=await provider.candles(symbol,granularity,count,Date.now());
    const complete=candles.filter(c=>c.complete);
    if(complete.length<30)return json({status:"NO_TRADE",reason:"Insufficient completed Twelve Data candles",completeCandles:complete.length,executionEligible:false},502);
    return json({status:"RESEARCH_ONLY",providerId:provider.providerId,independenceGroup:provider.independenceGroup,symbol,granularity,candles,completedCandles:complete.length,executionEligible:false,volumeNote:"Forex has no centralized traded volume; zero means unknown, not zero market activity.",warning:"Research OHLC only; not broker executable pricing."});
   }catch(error){
    if(error instanceof TwelveDataApiError){
     const status=error.category==="AUTH"?401:error.category==="RATE_LIMITED"?429:error.category==="INVALID_RESPONSE"?502:error.category==="NOT_SUPPORTED"?400:503;
     return json({error:error.category,message:error.message,executionEligible:false},status);
    }
    return json({error:"twelve_data_unavailable",executionEligible:false},503);
   }
  }
  if(url.pathname==="/market/ctrader/oauth/start"){
   if(!env.CTRADER_CLIENT_ID||!env.CTRADER_CLIENT_SECRET||!env.CTRADER_REDIRECT_URI||!env.CTRADER_TOKEN_VAULT)
    return json({error:"ctrader_oauth_not_configured"},503);
   try{
    const vault=env.CTRADER_TOKEN_VAULT.get(env.CTRADER_TOKEN_VAULT.idFromName("sentinel-ctrader-oauth"));
    const stateResponse=await vault.fetch(new Request("https://ctrader-token-vault.internal/authorize/start",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({redirectUri:env.CTRADER_REDIRECT_URI})}));
    if(!stateResponse.ok)return json({error:"ctrader_oauth_state_creation_failed"},503);
    const stateBody=await stateResponse.json() as {state?:unknown};
    if(typeof stateBody.state!=="string"||stateBody.state.length!==64)return json({error:"ctrader_oauth_state_invalid"},503);
    const authorizationUrl=new URL("https://id.ctrader.com/my/settings/openapi/grantingaccess/");
    authorizationUrl.searchParams.set("client_id",env.CTRADER_CLIENT_ID);
    authorizationUrl.searchParams.set("redirect_uri",env.CTRADER_REDIRECT_URI);
    authorizationUrl.searchParams.set("scope","accounts");
    authorizationUrl.searchParams.set("product","web");
    authorizationUrl.searchParams.set("state",stateBody.state);
    return json({status:"CTRADER_OAUTH_AUTHORIZATION_REQUIRED",authorizationUrl:authorizationUrl.toString(),scope:"accounts",redirectUri:env.CTRADER_REDIRECT_URI,stateExpiresInSeconds:600,tradingEnabled:false,notice:"This grants view-only account access. It does not authorize trading."});
   }catch{return json({error:"ctrader_oauth_start_unavailable"},503);}
  }
  if(url.pathname==="/market/ctrader/demo/accounts"||url.pathname==="/market/ctrader/demo/account/select"){
   if(!env.CTRADER_CLIENT_ID||!env.CTRADER_CLIENT_SECRET||!env.CTRADER_TOKEN_VAULT)return json({error:"ctrader_demo_read_only_not_configured"},503);
   const vault=env.CTRADER_TOKEN_VAULT.get(env.CTRADER_TOKEN_VAULT.idFromName("sentinel-ctrader-oauth"));
   if(url.pathname==="/market/ctrader/demo/account/select"){
    let body:unknown;try{body=await request.json();}catch{return json({error:"invalid_account_selection"},400);}
    if(!record(body)||typeof body.accountId!=="string"||!validateCTraderDemoAccountId(body.accountId))return json({error:"invalid_account_selection"},400);
    const response=await vault.fetch(new Request("https://ctrader-token-vault.internal/accounts/select",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({accountId:body.accountId})}));
    if(!response.ok)return json({error:"account_not_granted_or_not_demo"},403);
    return json({status:"CTRADER_DEMO_ACCOUNT_SELECTED",...(await response.json() as Record<string,unknown>),tradingEnabled:false});
   }
   try{
    const tokenResponse=await vault.fetch(new Request("https://ctrader-token-vault.internal/refresh",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({clientId:env.CTRADER_CLIENT_ID,clientSecret:env.CTRADER_CLIENT_SECRET})}));
    if(!tokenResponse.ok)return json({error:"ctrader_demo_oauth_not_connected"},409);
    const tokenBody=await tokenResponse.json() as {accessToken?:unknown};
    if(typeof tokenBody.accessToken!=="string")return json({error:"ctrader_token_vault_invalid_response"},503);
    const client=new CTraderDemoReadOnlyClient({clientId:env.CTRADER_CLIENT_ID,clientSecret:env.CTRADER_CLIENT_SECRET,accessToken:tokenBody.accessToken,timeoutMs:8000});
    const accounts=await client.discoverGrantedAccounts();
    const saved=await vault.fetch(new Request("https://ctrader-token-vault.internal/accounts/save",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({accounts})}));
    if(!saved.ok)return json({error:"ctrader_account_list_persistence_failed"},503);
    const demos=accounts.filter(a=>a.isLive===false).map(a=>({accountId:a.ctidTraderAccountId,environment:"DEMO",brokerTitle:a.brokerTitle??null,traderLogin:a.traderLogin??null,accountType:a.accountType??null}));
    const selectedResponse=await vault.fetch(new Request("https://ctrader-token-vault.internal/accounts/selected",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}));
    const selected=selectedResponse.ok?await selectedResponse.json() as {accountId?:unknown}:{};
    return json({status:"CTRADER_OAUTH_GRANTED_DEMO_ACCOUNTS",accounts:demos,selectedAccountId:typeof selected.accountId==="string"?selected.accountId:null,selectionRequired:typeof selected.accountId!=="string",tradingEnabled:false});
   }catch(error){
    if(error instanceof CTraderOpenApiError)return json({error:error.category,message:error.message},error.category==="AUTHENTICATION"?401:error.category==="TIMEOUT"?504:502);
    return json({error:"ctrader_account_discovery_unavailable"},503);
   }
  }
  if(url.pathname==="/market/ctrader/demo/quote"){
   const symbol=(url.searchParams.get("symbol")??"").toUpperCase();
   if(!/^[A-Z0-9._-]{3,32}$/.test(symbol))return json({error:"invalid_ctrader_symbol"},400);
   if(!env.CTRADER_CLIENT_ID||!env.CTRADER_CLIENT_SECRET||!env.CTRADER_TOKEN_VAULT)
    return json({error:"ctrader_demo_read_only_not_configured",executionEligible:false},503);
   const vault=env.CTRADER_TOKEN_VAULT.get(env.CTRADER_TOKEN_VAULT.idFromName("sentinel-ctrader-oauth"));
   const selectedResponse=await vault.fetch(new Request("https://ctrader-token-vault.internal/accounts/selected",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}));
   if(!selectedResponse.ok)return json({error:"ctrader_account_selection_unavailable",executionEligible:false},503);
   const selectedBody=await selectedResponse.json() as {accountId?:unknown};
   if(typeof selectedBody.accountId!=="string"||!validateCTraderDemoAccountId(selectedBody.accountId))return json({error:"ctrader_demo_account_not_selected",executionEligible:false,accountSelectionRequired:true},409);
   const selectedAccountId=selectedBody.accountId;
   let accessToken:string;
   try{
    const tokenResponse=await vault.fetch(new Request("https://ctrader-token-vault.internal/refresh",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({clientId:env.CTRADER_CLIENT_ID,clientSecret:env.CTRADER_CLIENT_SECRET})}));
    if(!tokenResponse.ok)return json({error:"ctrader_demo_token_refresh_unavailable",executionEligible:false},503);
    const tokenBody=await tokenResponse.json() as {accessToken?:unknown};
    if(typeof tokenBody.accessToken!=="string"||tokenBody.accessToken.length<16)return json({error:"ctrader_demo_token_vault_invalid_response",executionEligible:false},503);
    accessToken=tokenBody.accessToken;
   }catch{return json({error:"ctrader_demo_token_vault_unavailable",executionEligible:false},503);}
   const client=new CTraderDemoReadOnlyClient({clientId:env.CTRADER_CLIENT_ID,clientSecret:env.CTRADER_CLIENT_SECRET,accessToken,accountId:selectedAccountId,timeoutMs:8000});
   try{
    const snapshot=await client.connectAndReconcile();
    const catalogue=await client.listSymbols();
    const match=catalogue.find(item=>item.symbolName.toUpperCase()===symbol&&item.enabled);
    if(!match)return json({error:"ctrader_symbol_unavailable_or_disabled",symbol,executionEligible:false},404);
    const quote=await client.readFreshSpotQuote(match.symbolId,5000);
    if(quote.bid===undefined||quote.ask===undefined||quote.ask<quote.bid)return json({error:"ctrader_quote_missing_two_sided_market",executionEligible:false},502);
    const quoteAgeMs=Date.now()-quote.timestamp;
    if(quoteAgeMs< -500||quoteAgeMs>5000)return json({error:"ctrader_quote_stale_or_future",quoteAgeMs,executionEligible:false},502);
    return json({status:"DEMO_READ_ONLY_FRESH_QUOTE",providerId:"ctrader",accountId:snapshot.accountId,environment:"DEMO",permissionScope:snapshot.permissionScope,symbol,symbolId:match.symbolId,bid:quote.bid,ask:quote.ask,mid:(quote.bid+quote.ask)/2,spread:quote.ask-quote.bid,eventAt:quote.timestamp,receivedAt:quote.receivedAt,quoteAgeMs,priceType:"CTRADER_DEMO_BROKER_SPOT",executionEligible:false,orderSubmissionAvailable:false,session:"ON_DEMAND_CLOSED_AFTER_RESPONSE"});
   }catch(error){
    if(error instanceof CTraderOpenApiError){
     const status=error.category==="AUTHENTICATION"?401:error.category==="ACCOUNT_MISMATCH"?403:error.category==="CONFIGURATION"?503:error.category==="TIMEOUT"?504:error.category==="INVALID_RESPONSE"||error.category==="PROVIDER"?502:503;
     return json({error:error.category,message:error.message,executionEligible:false},status);
    }
    return json({error:"ctrader_demo_quote_unavailable",executionEligible:false},503);
   }finally{client.close();}
  }
  if(url.pathname==="/market/oanda/account-state"){
   if(!env.OANDA_API_TOKEN||env.OANDA_API_TOKEN.length<16||!env.OANDA_ACCOUNT_ID||!/^[A-Za-z0-9_-]{3,128}$/.test(env.OANDA_ACCOUNT_ID)||env.OANDA_ENVIRONMENT!=="LIVE_READ_ONLY")return json({error:"oanda_live_read_only_not_configured"},503);
   try{
    const client=new OandaReadOnlyClient({environment:"LIVE_READ_ONLY",token:env.OANDA_API_TOKEN});
    const [account,exposure]=await Promise.all([client.readAccountSummary(env.OANDA_ACCOUNT_ID),client.readAccountExposure(env.OANDA_ACCOUNT_ID)]);
    const countsMatch=account.openTradeCount===exposure.openTrades.length&&account.openPositionCount===exposure.openPositions.length&&account.pendingOrderCount===exposure.pendingOrders.length;
    return json({status:countsMatch?"LIVE_ACCOUNT_STATE_READ_ONLY":"ACCOUNT_STATE_MISMATCH",executionEligible:false,accountId:account.id,currency:account.currency,balance:account.balance,equity:account.NAV,marginAvailable:account.marginAvailable,marginUsed:account.marginUsed,reportedCounts:{openTrades:account.openTradeCount,openPositions:account.openPositionCount,pendingOrders:account.pendingOrderCount},observedCounts:{openTrades:exposure.openTrades.length,openPositions:exposure.openPositions.length,pendingOrders:exposure.pendingOrders.length},countsMatch,observedAt:exposure.observedAt,openTrades:exposure.openTrades,openPositions:exposure.openPositions,pendingOrders:exposure.pendingOrders,useForSizing:false});
   }catch(error){
    if(error instanceof OandaApiError){const status=error.category==="UNAUTHENTICATED"?401:error.category==="NOT_FOUND"?404:error.category==="RATE_LIMITED"?429:error.category==="INVALID_RESPONSE"?502:503;return json({error:error.category,message:error.message},status);}
    return json({error:"oanda_account_state_unavailable"},503);
   }
  }
  if(url.pathname==="/market/oanda/account-summary"){
   if(!env.OANDA_API_TOKEN||env.OANDA_API_TOKEN.length<16||!env.OANDA_ACCOUNT_ID||!/^[A-Za-z0-9_-]{3,128}$/.test(env.OANDA_ACCOUNT_ID)||env.OANDA_ENVIRONMENT!=="LIVE_READ_ONLY")return json({error:"oanda_live_read_only_not_configured"},503);
   try{
    const client=new OandaReadOnlyClient({environment:"LIVE_READ_ONLY",token:env.OANDA_API_TOKEN});
    const account=await client.readAccountSummary(env.OANDA_ACCOUNT_ID);
    return json({status:"LIVE_ACCOUNT_READ_ONLY",executionEligible:false,providerId:"oanda",accountId:account.id,currency:account.currency,balance:account.balance,equity:account.NAV,marginAvailable:account.marginAvailable,marginUsed:account.marginUsed,openTradeCount:account.openTradeCount,openPositionCount:account.openPositionCount,pendingOrderCount:account.pendingOrderCount,observedAt:Date.now(),useForSizing:false,warning:"This is a live account snapshot, not a risk approval. Sentinel must reconcile it with positions, open orders, pending exposure, currency conversion and strategy-specific limits before calculating or authorising any trade."});
   }catch(error){
    if(error instanceof OandaApiError){const status=error.category==="UNAUTHENTICATED"?401:error.category==="NOT_FOUND"?404:error.category==="RATE_LIMITED"?429:error.category==="INVALID_RESPONSE"?502:503;return json({error:error.category,message:error.message},status);}
    return json({error:"oanda_account_snapshot_unavailable"},503);
   }
  }
  if(url.pathname==="/market/oanda/quote"||url.pathname==="/market/oanda/candles"||url.pathname==="/market/oanda/scan"){
   if(!env.OANDA_API_TOKEN||env.OANDA_API_TOKEN.length<16||!env.OANDA_ACCOUNT_ID||!/^[A-Za-z0-9_-]{3,128}$/.test(env.OANDA_ACCOUNT_ID)||env.OANDA_ENVIRONMENT!=="LIVE_READ_ONLY")return json({error:"oanda_live_read_only_not_configured"},503);
   const instrument=(url.searchParams.get("instrument")??"").toUpperCase();
   if(!/^[A-Z0-9_]{3,32}$/.test(instrument))return json({error:"invalid_oanda_instrument"},400);
   try{
    const provider=new OandaMarketDataProvider({environment:"LIVE_READ_ONLY",token:env.OANDA_API_TOKEN});
    if(url.pathname==="/market/oanda/quote"||url.pathname==="/market/oanda/scan"){
     const now=Date.now(),quote=await provider.quote(env.OANDA_ACCOUNT_ID,instrument,now);
     const age=now-quote.eventAt;
     if(age< -500||age>5_000)return json({error:"stale_or_future_oanda_quote",quoteAgeMs:age},502);
     if(url.pathname==="/market/oanda/quote")return json({status:"LIVE_READ_ONLY",executionEligible:false,providerId:quote.providerId,independenceGroup:quote.providerGroup,instrument:quote.symbol,bid:quote.bid,ask:quote.ask,mid:(quote.bid+quote.ask)/2,spread:quote.ask-quote.bid,eventAt:quote.eventAt,receivedAt:quote.receivedAt,quoteAgeMs:age,marketState:"TRADEABLE",priceType:"OANDA_ACCOUNT_LIVE_PRICING"});
     const granularity=(url.searchParams.get("granularity")??"M5") as OandaGranularity;
     const supported=["M1","M2","M4","M5","M10","M15","M30","H1","H2","H3","H4","H6","H8","H12","D","W"];
     const countText=url.searchParams.get("count")??"120";
     if(!supported.includes(granularity)||!/^\d{1,3}$/.test(countText))return json({error:"invalid_oanda_scan_request"},400);
     const count=Number(countText);if(count<30||count>500)return json({error:"invalid_oanda_scan_count"},400);
     const candles=await provider.candles(instrument,granularity,count);
     const complete=candles.filter(x=>x.complete);
     const duration:Record<string,number>={M1:60_000,M2:120_000,M4:240_000,M5:300_000,M10:600_000,M15:900_000,M30:1_800_000,H1:3_600_000,H2:7_200_000,H3:10_800_000,H4:14_400_000,H6:21_600_000,H8:28_800_000,H12:43_200_000,D:86_400_000,W:604_800_000};
     const latest=complete.at(-1);
     if(complete.length<30||!latest||now-latest.time>duration[granularity]!*3||latest.time>now+500)return json({status:"NO_TRADE",executionEligible:false,reason:"Insufficient or stale completed broker candles",instrument,granularity,completeCandles:complete.length});
     const opportunity=scanOpportunity({instrument:quote.symbol,time:new Date(quote.eventAt).toISOString(),bid:quote.bid,ask:quote.ask,tradeable:true},complete.map(x=>({time:new Date(x.time).toISOString(),open:x.open,high:x.high,low:x.low,close:x.close})),now,{maxQuoteAgeMs:5_000});
     return json({status:"LIVE_SCREENED_SINGLE_SOURCE",executionEligible:false,accuracyClaim:false,providerId:provider.providerId,instrument,granularity,quoteAgeMs:age,completedCandles:complete.length,opportunity,limitations:["This is a deterministic technical screening heuristic, not a trained predictive model or a 95-98% accuracy claim.","Only one broker price source is used; independent-source consensus and the mandatory market-driver evidence gate are not satisfied.","The result is not an order, trade instruction or execution authorisation."]});
    }
    const granularity=(url.searchParams.get("granularity")??"M5") as OandaGranularity;
    const supported=["M1","M2","M4","M5","M10","M15","M30","H1","H2","H3","H4","H6","H8","H12","D","W"];
    const countText=url.searchParams.get("count")??"120";
    if(!supported.includes(granularity)||!/^\d{1,3}$/.test(countText))return json({error:"invalid_oanda_candle_request"},400);
    const count=Number(countText);if(count<30||count>500)return json({error:"invalid_oanda_candle_count"},400);
    const candles:ProviderCandle[]=await provider.candles(instrument,granularity,count);
    if(candles.length===0)return json({error:"oanda_returned_no_candles"},502);
    return json({status:"LIVE_READ_ONLY",executionEligible:false,providerId:provider.providerId,instrument,granularity,candles,receivedAt:Date.now(),volumeNote:"OANDA candle volume is provider-reported activity; it is not a consolidated global market volume."});
   }catch(error){
    if(error instanceof OandaApiError){const status=error.category==="UNAUTHENTICATED"?401:error.category==="NOT_FOUND"?404:error.category==="RATE_LIMITED"?429:error.category==="INVALID_RESPONSE"?502:503;return json({error:error.category,message:error.message},status);}
    return json({error:"oanda_market_data_unavailable"},503);
   }
  }
  if(url.pathname==="/macro/ecb/observations"){
   const flow=url.searchParams.get("flow")??"";
   const key=url.searchParams.get("key")??"";
   const countText=url.searchParams.get("count")??"120";
   if(!/^\d{1,4}$/.test(countText))return json({error:"invalid_observation_count"},400);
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
