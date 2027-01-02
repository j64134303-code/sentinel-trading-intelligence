import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/cloudflare/worker.ts";

const env={SENTINEL_API_ACCESS_TOKEN:"sentinel-test-token-that-is-longer-than-32-chars"};
const auth={Authorization:"Bearer "+env.SENTINEL_API_ACCESS_TOKEN};
async function withFetch<T>(mock:typeof fetch,run:()=>Promise<T>):Promise<T>{
 const original=globalThis.fetch;globalThis.fetch=mock;
 try{return await run();}finally{globalThis.fetch=original;}
}
test("cloud Worker exposes read-only health and protects market data with bearer auth",async()=>{
 const health=await worker.fetch(new Request("https://sentinel.test/health"),env);
 const healthBody=await health.json() as Record<string,unknown>;
 assert.equal(health.status,200);
 assert.equal(healthBody.status,"ok");
 assert.equal(healthBody.authenticationRequired,true);
 assert.equal(healthBody.tradingEnabled,false);
 const unauthorized=await worker.fetch(new Request("https://sentinel.test/market/forex/quote?symbol=EUR/USD"),env);
 assert.equal(unauthorized.status,401);
 const mutation=await worker.fetch(new Request("https://sentinel.test/health",{method:"POST",headers:auth}),env);
 assert.equal(mutation.status,405);
});
test("Twelve Data Worker endpoints are protected, midpoint-only and research-only",async()=>{
 const twelveEnv={...env,TWELVE_DATA_API_KEY:"test-twelve-data-key"};
 const unauthorized=await worker.fetch(new Request("https://sentinel.test/market/twelve-data/quote?symbol=EUR/USD"),twelveEnv);
 assert.equal(unauthorized.status,401);
 const missing=await worker.fetch(new Request("https://sentinel.test/market/twelve-data/quote?symbol=EUR/USD",{headers:auth}),env);
 assert.equal(missing.status,503);
 await withFetch(async(input,init)=>{
  const url=new URL(String(input));
  assert.equal(url.hostname,"api.twelvedata.com");
  assert.equal(url.pathname,"/quote");
  assert.equal(new Headers(init?.headers).get("Authorization"),"apikey test-twelve-data-key");
  return new Response(JSON.stringify({symbol:"EUR/USD",datetime:new Date().toISOString().replace("T"," ").slice(0,19),close:"1.10025"}),{status:200});
 },async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/twelve-data/quote?symbol=EUR/USD",{headers:auth}),twelveEnv);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);
  assert.equal(body.status,"RESEARCH_ONLY");
  assert.equal(body.executionEligible,false);
  assert.equal(body.midpoint,1.10025);
  assert.equal(body.priceType,"AGGREGATED_MIDPOINT");
  assert.equal("bid" in body,false);
  assert.equal("ask" in body,false);
 });
});
test("Twelve Data Worker rejects invalid intervals before provider access",async()=>{
 let calls=0;
 await withFetch(async()=>{calls++;return new Response("{}",{status:200});},async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/twelve-data/candles?symbol=EUR/USD&granularity=M2&count=30",{headers:auth}),{...env,TWELVE_DATA_API_KEY:"test-twelve-data-key"});
  assert.equal(response.status,400);
  assert.equal(calls,0);
 });
});

test("cloud Worker returns validated Biquote bid/ask research quote, never executable pricing",async()=>{
 await withFetch(async(input)=>{
  assert.match(String(input),/https:\/\/biquote\.io\/api\/EURUSD\?allowStale=false/);
  return new Response(JSON.stringify({symbol:"EURUSD",bid:1.1,ask:1.1002,mid:1.1001,timestamp:new Date(Date.now()-1_000).toISOString(),quoteAgeSeconds:1,stale:false,marketState:"open",source:"test-feed"}),{status:200});
 },async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/forex/quote?symbol=EUR/USD",{headers:auth}),env);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);assert.equal(body.status,"RESEARCH_ONLY");assert.equal(body.executionEligible,false);
  assert.equal(body.bid,1.1);assert.equal(body.ask,1.1002);assert.equal(body.mid,1.1001);
  assert.equal(body.source,"test-feed");assert.equal(body.quoteAgeSeconds,1);
  assert.equal(body.priceType,"INDICATIVE_THIRD_PARTY_QUOTE");
 });
});
test("cloud Worker validates Biquote candle requests and marks result research-only",async()=>{
 const bars=Array.from({length:30},(_,i)=>({openTime:new Date(Date.now()-(30-i)*300_000).toISOString(),open:1.1,high:1.101,low:1.099,close:1.1005,volume:0,tickVolume:20,isOpen:false}));
 await withFetch(async(input)=>{
  assert.match(String(input),/https:\/\/biquote\.io\/api\/EURUSD\/ohlc\?interval=5m&limit=30/);
  return new Response(JSON.stringify({symbol:"EURUSD",interval:"5m",bars}),{status:200});
 },async()=>{
  const bad=await worker.fetch(new Request("https://sentinel.test/market/forex/candles?symbol=EUR/USD&interval=M2&count=30",{headers:auth}),env);
  assert.equal(bad.status,400);
  const good=await worker.fetch(new Request("https://sentinel.test/market/forex/candles?symbol=EUR/USD&interval=M5&count=30",{headers:auth}),env);
  const body=await good.json() as Record<string,unknown>;
  assert.equal(good.status,200);assert.equal(body.status,"RESEARCH_ONLY");assert.equal(body.executionEligible,false);
  assert.equal(Array.isArray(body.candles),true);
  assert.equal((body.candles as Array<{complete:boolean}>).every(c=>c.complete),true);
 });
});
test("cloud Worker rejects stale and future source timestamps even when provider age claims fresh",async()=>{
 for(const timestamp of [new Date(Date.now()-301_000).toISOString(),new Date(Date.now()+60_000).toISOString()]){
  await withFetch(async()=>new Response(JSON.stringify({symbol:"EURUSD",bid:1.1,ask:1.1002,mid:1.1001,timestamp,quoteAgeSeconds:1,stale:false,marketState:"open"}),{status:200}),async()=>{
   const response=await worker.fetch(new Request("https://sentinel.test/market/forex/quote?symbol=EUR/USD",{headers:auth}),env);
   assert.equal(response.status,502);
  });
 }
});
test("cloud Worker rejects stale and closed Biquote quotes",async()=>{
 for(const patch of [{stale:true},{marketState:"closed"},{quoteAgeSeconds:400}]){
  await withFetch(async()=>new Response(JSON.stringify({symbol:"EURUSD",bid:1.1,ask:1.1002,mid:1.1001,timestamp:new Date(Date.now()-1_000).toISOString(),quoteAgeSeconds:1,stale:false,marketState:"open",...patch}),{status:200}),async()=>{
   const response=await worker.fetch(new Request("https://sentinel.test/market/forex/quote?symbol=EUR/USD",{headers:auth}),env);
   assert.equal(response.status,502);
  });
 }
});
test("cloud Worker fails closed when application secret is absent or weak",async()=>{
 const weak={SENTINEL_API_ACCESS_TOKEN:"short"};
 const response=await worker.fetch(new Request("https://sentinel.test/health",{headers:{Authorization:"Bearer short"}}),weak);
 assert.equal(response.status,503);
});

test("cloud Worker exposes protected read-only ECB macro observations with revision warning",async()=>{
 await withFetch(async(input,init)=>{
  assert.match(String(input),/https:\/\/data-api\.ecb\.europa\.eu\/service\/data\/ICP\/M\.U2\.N\.000000\.4\.ANR/);
  assert.equal(init?.method,"GET");
  return new Response("KEY,TIME_PERIOD,OBS_VALUE\nD.U2.EUR,2026-01,2.4\nD.U2.EUR,2026-02,2.5\n",{status:200,headers:{"content-type":"text/csv"}});
 },async()=>{
  const unauthorized=await worker.fetch(new Request("https://sentinel.test/macro/ecb/observations?flow=ICP&key=M.U2.N.000000.4.ANR"),env);
  assert.equal(unauthorized.status,401);
  const response=await worker.fetch(new Request("https://sentinel.test/macro/ecb/observations?flow=ICP&key=M.U2.N.000000.4.ANR&count=12",{headers:auth}),env);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);assert.equal(body.status,"RESEARCH_ONLY");assert.equal(body.executionEligible,false);
  assert.equal(body.pointInTimeSafe,false);assert.equal(Array.isArray(body.observations),true);
  assert.equal((body.observations as Array<{value:number}>)[1]!.value,2.5);
 });
});
test("cloud Worker rejects invalid ECB count before making a provider request",async()=>{
 let calls=0;
 await withFetch(async()=>{calls++;return new Response("",{status:200});},async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/macro/ecb/observations?flow=ICP&key=SERIES&count=10000",{headers:auth}),env);
  assert.equal(response.status,400);assert.equal(calls,0);
 });
});

const liveOandaEnv={...env,OANDA_API_TOKEN:"oanda-live-read-only-token-for-test",OANDA_ACCOUNT_ID:"001-001-1234567-001",OANDA_ENVIRONMENT:"LIVE_READ_ONLY" as const};
test("protected OANDA endpoint reads actual live-account pricing and labels it read-only",async()=>{
 await withFetch(async(input,init)=>{
  assert.match(String(input),/^https:\/\/api-fxtrade\.oanda\.com\/v3\/accounts\//);
  assert.match(String(input),/pricing\?instruments=EUR_USD$/);
  assert.equal(new Headers(init?.headers).get("authorization"),"Bearer "+liveOandaEnv.OANDA_API_TOKEN);
  assert.equal(init?.method,"GET");
  return new Response(JSON.stringify({time:new Date().toISOString(),prices:[{instrument:"EUR_USD",status:"tradeable",time:new Date().toISOString(),bids:[{price:"1.10000",liquidity:1000000}],asks:[{price:"1.10020",liquidity:1000000}]}]}),{status:200});
 },async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/oanda/quote?instrument=EUR_USD",{headers:auth}),liveOandaEnv);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);assert.equal(body.status,"LIVE_READ_ONLY");assert.equal(body.executionEligible,false);
  assert.equal(body.providerId,"oanda");assert.equal(body.bid,1.1);assert.equal(body.ask,1.1002);
  assert.equal(body.priceType,"OANDA_ACCOUNT_LIVE_PRICING");
 });
});
test("protected OANDA candle endpoint retrieves real read-only broker candles",async()=>{
 await withFetch(async(input,init)=>{
  assert.match(String(input),/^https:\/\/api-fxtrade\.oanda\.com\/v3\/instruments\/EUR_USD\/candles\?/);
  assert.equal(init?.method,"GET");
  const now=Date.now();
  return new Response(JSON.stringify({instrument:"EUR_USD",granularity:"M5",candles:Array.from({length:30},(_,i)=>({time:new Date(now-(30-i)*300_000).toISOString(),mid:{o:"1.1000",h:"1.1010",l:"1.0990",c:"1.1005"},volume:25,complete:true}))}),{status:200});
 },async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/oanda/candles?instrument=EUR_USD&granularity=M5&count=30",{headers:auth}),liveOandaEnv);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);assert.equal(body.status,"LIVE_READ_ONLY");assert.equal(body.executionEligible,false);
  assert.equal((body.candles as unknown[]).length,30);
 });
});
test("OANDA live routes reject missing credentials, bad symbols and stale prices",async()=>{
 const missing=await worker.fetch(new Request("https://sentinel.test/market/oanda/quote?instrument=EUR_USD",{headers:auth}),env);
 assert.equal(missing.status,503);
 const invalid=await worker.fetch(new Request("https://sentinel.test/market/oanda/quote?instrument=EUR/USD",{headers:auth}),liveOandaEnv);
 assert.equal(invalid.status,400);
 await withFetch(async()=>new Response(JSON.stringify({time:new Date().toISOString(),prices:[{instrument:"EUR_USD",status:"tradeable",time:new Date(Date.now()-10_000).toISOString(),bids:[{price:"1.1",liquidity:1}],asks:[{price:"1.1002",liquidity:1}]}]}),{status:200}),async()=>{
  const stale=await worker.fetch(new Request("https://sentinel.test/market/oanda/quote?instrument=EUR_USD",{headers:auth}),liveOandaEnv);
  assert.equal(stale.status,502);
 });
});

test("live OANDA scan consumes broker quote and completed broker candles but never authorises execution",async()=>{
 await withFetch(async(input,init)=>{
  const url=new URL(String(input));
  assert.equal(url.hostname,"api-fxtrade.oanda.com");
  assert.equal(init?.method,"GET");
  if(url.pathname.endsWith("/pricing"))return new Response(JSON.stringify({time:new Date().toISOString(),prices:[{instrument:"EUR_USD",status:"tradeable",time:new Date().toISOString(),bids:[{price:"1.10000",liquidity:1000000}],asks:[{price:"1.10020",liquidity:1000000}]}]}),{status:200});
  assert.match(url.pathname,/\/instruments\/EUR_USD\/candles$/);
  const now=Date.now();
  return new Response(JSON.stringify({instrument:"EUR_USD",granularity:"M5",candles:Array.from({length:30},(_,i)=>({time:new Date(now-(30-i)*300_000).toISOString(),mid:{o:"1.1000",h:"1.1010",l:"1.0990",c:"1.1005"},volume:25,complete:true}))}),{status:200});
 },async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/oanda/scan?instrument=EUR_USD&granularity=M5&count=30",{headers:auth}),liveOandaEnv);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);assert.equal(body.status,"LIVE_SCREENED_SINGLE_SOURCE");
  assert.equal(body.executionEligible,false);assert.equal(body.accuracyClaim,false);
  assert.equal(body.providerId,"oanda");assert.equal(body.completedCandles,30);
  assert.ok(Array.isArray(body.limitations));
  const opportunity=body.opportunity as Record<string,unknown>;
  assert.ok(["NO_TRADE","WATCH"].includes(String(opportunity.decision)));
 });
});


test("protected OANDA account-summary endpoint reads live account equity and margin without enabling trades",async()=>{
 await withFetch(async(input,init)=>{
  assert.match(String(input),/^https:\/\/api-fxtrade\.oanda\.com\/v3\/accounts\/001-001-1234567-001\/summary$/);
  assert.equal(init?.method,"GET");
  assert.equal(new Headers(init?.headers).get("authorization"),"Bearer "+liveOandaEnv.OANDA_API_TOKEN);
  return new Response(JSON.stringify({account:{id:"001-001-1234567-001",currency:"USD",balance:"10000.00",NAV:"10125.50",marginAvailable:"9500.00",marginUsed:"625.50",openTradeCount:1,openPositionCount:1,pendingOrderCount:0}}),{status:200});
 },async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/oanda/account-summary",{headers:auth}),liveOandaEnv);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);
  assert.equal(body.status,"LIVE_ACCOUNT_READ_ONLY");
  assert.equal(body.executionEligible,false);
  assert.equal(body.accountId,"001-001-1234567-001");
  assert.equal(body.equity,"10125.50");
  assert.equal(body.marginAvailable,"9500.00");
  assert.equal(body.pendingOrderCount,0);
  assert.equal(body.useForSizing,false);
 });
});

test("OANDA account-summary endpoint rejects missing credentials and invalid account identity",async()=>{
 const missing=await worker.fetch(new Request("https://sentinel.test/market/oanda/account-summary",{headers:auth}),env);
 assert.equal(missing.status,503);
 const badEnv={...liveOandaEnv,OANDA_ACCOUNT_ID:"../other"};
 const invalid=await worker.fetch(new Request("https://sentinel.test/market/oanda/account-summary",{headers:auth}),badEnv);
 assert.equal(invalid.status,503);
});


test("OANDA account-state endpoint reconciles account counts with actual open trades, positions and pending orders",async()=>{
 const seen:string[]=[];
 await withFetch(async(input,init)=>{
  assert.equal(init?.method,"GET");
  const url=new URL(String(input));seen.push(url.pathname);
  if(url.pathname.endsWith("/summary"))return new Response(JSON.stringify({account:{id:liveOandaEnv.OANDA_ACCOUNT_ID,currency:"USD",balance:"10000",NAV:"10100",marginAvailable:"9000",marginUsed:"1100",openTradeCount:1,openPositionCount:1,pendingOrderCount:1}}),{status:200});
  if(url.pathname.endsWith("/openTrades"))return new Response(JSON.stringify({trades:[{id:"t1",instrument:"EUR_USD",currentUnits:"1000",price:"1.1",openTime:"2027-01-02T08:00:00Z",unrealizedPL:"5",state:"OPEN"}]}),{status:200});
  if(url.pathname.endsWith("/openPositions"))return new Response(JSON.stringify({positions:[{instrument:"EUR_USD",long:{units:"1000",averagePrice:"1.1",unrealizedPL:"5"},short:{units:"0"}}]}),{status:200});
  if(url.pathname.endsWith("/pendingOrders"))return new Response(JSON.stringify({orders:[{id:"o1",type:"LIMIT",instrument:"GBP_USD",units:"500",price:"1.25",createTime:"2027-01-02T08:00:00Z",state:"PENDING"}]}),{status:200});
  throw new Error("unexpected OANDA endpoint");
 },async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/oanda/account-state",{headers:auth}),liveOandaEnv);
  const body=await response.json() as Record<string,any>;
  assert.equal(response.status,200);
  assert.equal(body.status,"LIVE_ACCOUNT_STATE_READ_ONLY");
  assert.equal(body.executionEligible,false);
  assert.equal(body.countsMatch,true);
  assert.equal(body.openTrades.length,1);
  assert.equal(body.openPositions.length,1);
  assert.equal(body.pendingOrders.length,1);
  assert.equal(body.useForSizing,false);
  assert.equal(seen.length,4);
 });
});

test("OANDA account-state endpoint reports count mismatches and fails closed on missing credentials",async()=>{
 const missing=await worker.fetch(new Request("https://sentinel.test/market/oanda/account-state",{headers:auth}),env);
 assert.equal(missing.status,503);
 await withFetch(async(input)=>{
  const path=new URL(String(input)).pathname;
  if(path.endsWith("/summary"))return new Response(JSON.stringify({account:{id:liveOandaEnv.OANDA_ACCOUNT_ID,currency:"USD",balance:"10000",NAV:"10000",marginAvailable:"10000",marginUsed:"0",openTradeCount:1,openPositionCount:0,pendingOrderCount:0}}),{status:200});
  if(path.endsWith("/openTrades"))return new Response(JSON.stringify({trades:[]}),{status:200});
  if(path.endsWith("/openPositions"))return new Response(JSON.stringify({positions:[]}),{status:200});
  return new Response(JSON.stringify({orders:[]}),{status:200});
 },async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/oanda/account-state",{headers:auth}),liveOandaEnv);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);
  assert.equal(body.status,"ACCOUNT_STATE_MISMATCH");
  assert.equal(body.countsMatch,false);
  assert.equal(body.executionEligible,false);
 });
});


test("cTrader OAuth start returns accounts-only authorization URL with one-time state",async()=>{
 const tokenVault={idFromName:(name:string)=>name,get:()=>({fetch:async(request:Request)=>{
  assert.equal(new URL(request.url).pathname,"/authorize/start");
  const body=await request.json() as {redirectUri:string};
  assert.equal(body.redirectUri,"https://sentinel.test/market/ctrader/oauth/callback");
  return new Response(JSON.stringify({state:"a".repeat(64)}),{status:200,headers:{"content-type":"application/json"}});
 }})};
 const configured={...env,CTRADER_CLIENT_ID:"app-id",CTRADER_CLIENT_SECRET:"app-secret",CTRADER_REDIRECT_URI:"https://sentinel.test/market/ctrader/oauth/callback",CTRADER_DEMO_ACCOUNT_ID:"1234567890123",CTRADER_TOKEN_VAULT:tokenVault};
 const response=await worker.fetch(new Request("https://sentinel.test/market/ctrader/oauth/start",{headers:auth}),configured);
 const body=await response.json() as {authorizationUrl:string;scope:string;tradingEnabled:boolean};
 const link=new URL(body.authorizationUrl);
 assert.equal(response.status,200);assert.equal(body.scope,"accounts");assert.equal(body.tradingEnabled,false);
 assert.equal(link.origin,"https://id.ctrader.com");assert.equal(link.searchParams.get("client_id"),"app-id");
 assert.equal(link.searchParams.get("scope"),"accounts");assert.equal(link.searchParams.get("state"),"a".repeat(64));
 assert.equal(link.searchParams.get("redirect_uri"),configured.CTRADER_REDIRECT_URI);
});

test("cTrader OAuth callback is state-gated and does not require exposing Sentinel bearer token",async()=>{
 const callbackBodies:Record<string,unknown>[]=[];
 const tokenVault={idFromName:(name:string)=>name,get:()=>({fetch:async(request:Request)=>{
  assert.equal(new URL(request.url).pathname,"/authorize/callback");
  callbackBodies.push(await request.json() as Record<string,unknown>);
  return new Response(JSON.stringify({connected:true,expiresAt:123456}),{status:200,headers:{"content-type":"application/json"}});
 }})};
 const configured={...env,CTRADER_CLIENT_ID:"app-id",CTRADER_CLIENT_SECRET:"app-secret",CTRADER_REDIRECT_URI:"https://sentinel.test/market/ctrader/oauth/callback",CTRADER_DEMO_ACCOUNT_ID:"1234567890123",CTRADER_TOKEN_VAULT:tokenVault};
 const response=await worker.fetch(new Request("https://sentinel.test/market/ctrader/oauth/callback?code=temporary-code&state="+ "b".repeat(64)),configured);
 const body=await response.json() as Record<string,unknown>;
 assert.equal(response.status,200);assert.equal(body.connected,true);assert.equal(body.tradingEnabled,false);
 const callbackBody=callbackBodies[0]!;
 assert.equal(callbackBody.code,"temporary-code");assert.equal(callbackBody.state,"b".repeat(64));
 assert.equal(callbackBody.clientSecret,"app-secret");
});

test("cTrader OAuth callback rejects wrong redirect origin and missing state",async()=>{
 const configured={...env,CTRADER_CLIENT_ID:"app-id",CTRADER_CLIENT_SECRET:"app-secret",CTRADER_REDIRECT_URI:"https://sentinel.test/market/ctrader/oauth/callback",CTRADER_DEMO_ACCOUNT_ID:"1234567890123",CTRADER_TOKEN_VAULT:{idFromName:()=>"",get:()=>({fetch:async()=>new Response("unexpected",{status:500})})}};
 const wrong=await worker.fetch(new Request("https://attacker.test/market/ctrader/oauth/callback?code=x&state="+"c".repeat(64)),configured);
 const missing=await worker.fetch(new Request("https://sentinel.test/market/ctrader/oauth/callback?code=x"),configured);
 assert.equal(wrong.status,400);assert.equal(missing.status,400);
});

test("cTrader demo quote endpoint requires configured demo-only credentials and a valid symbol",async()=>{
 const missing=await worker.fetch(new Request("https://sentinel.test/market/ctrader/demo/quote?symbol=EURUSD",{headers:auth}),env);
 assert.equal(missing.status,503);
 const configured={...env,CTRADER_CLIENT_ID:"app-id",CTRADER_CLIENT_SECRET:"app-secret",CTRADER_REDIRECT_URI:"https://sentinel.test/market/ctrader/oauth/callback",CTRADER_DEMO_ACCOUNT_ID:"1234567890123"};
 const invalid=await worker.fetch(new Request("https://sentinel.test/market/ctrader/demo/quote?symbol=EUR/USD",{headers:auth}),configured);
 assert.equal(invalid.status,400);
});

test("cTrader demo quote route opens, authenticates, reads a fresh quote and closes the socket",async()=>{
 const accountId="1234567890123";
 class RouteSocket{
  readyState=0;listeners=new Map<string,Set<(event:{data?:unknown})=>void>>();
  constructor(){setTimeout(()=>{this.readyState=1;this.emit("open",{});},0);}
  addEventListener(type:string,fn:(event:{data?:unknown})=>void){const set=this.listeners.get(type)??new Set();set.add(fn);this.listeners.set(type,set);}
  removeEventListener(type:string,fn:(event:{data?:unknown})=>void){this.listeners.get(type)?.delete(fn);}
  emit(type:string,event:{data?:unknown}){for(const fn of this.listeners.get(type)??[])fn(event);}
  send(raw:string){
   const req=JSON.parse(raw) as {clientMsgId:string;payloadType:number};
   const p={
    2100:{type:2101,payload:{}},
    2149:{type:2150,payload:{permissionScope:"SCOPE_VIEW",ctidTraderAccount:[{ctidTraderAccountId:accountId,isLive:false}]}},
    2102:{type:2103,payload:{ctidTraderAccountId:accountId}},
    2121:{type:2122,payload:{ctidTraderAccountId:accountId,trader:{balance:100000,moneyDigits:2}}},
    2124:{type:2125,payload:{ctidTraderAccountId:accountId,position:[],order:[]}},
    2114:{type:2115,payload:{ctidTraderAccountId:accountId,symbol:[{symbolId:1,symbolName:"EURUSD",enabled:true}]}},
    2127:{type:2128,payload:{ctidTraderAccountId:accountId}}
   } as Record<number,{type:number;payload:Record<string,unknown>}>;
   const reply=p[req.payloadType];if(!reply)return;
   setTimeout(()=>{
    this.emit("message",{data:JSON.stringify({clientMsgId:req.clientMsgId,payloadType:reply.type,payload:reply.payload})});
    if(req.payloadType===2127)this.emit("message",{data:JSON.stringify({payloadType:2131,payload:{ctidTraderAccountId:accountId,symbolId:1,bid:110000,ask:110020,timestamp:Date.now()}})});
   },0);
  }
  close(){this.readyState=3;this.emit("close",{});}
 }
 const original=(globalThis as unknown as {WebSocket?:unknown}).WebSocket;
 Object.defineProperty(globalThis,"WebSocket",{value:RouteSocket,configurable:true,writable:true});
 try{
  const tokenVault={idFromName:(name:string)=>name,get:(_id:unknown)=>({fetch:async(request:Request)=>{
   const path=new URL(request.url).pathname;
   const body=path==="/accounts/selected"?{accountId}:path==="/refresh"?{accessToken:"access-token-from-vault"}:{};
   return new Response(JSON.stringify(body),{status:200,headers:{"content-type":"application/json"}});
  }})};
  const configured={...env,CTRADER_CLIENT_ID:"app-id",CTRADER_CLIENT_SECRET:"app-secret",CTRADER_REDIRECT_URI:"https://sentinel.test/market/ctrader/oauth/callback",CTRADER_TOKEN_VAULT:tokenVault};
  const response=await worker.fetch(new Request("https://sentinel.test/market/ctrader/demo/quote?symbol=EURUSD",{headers:auth}),configured);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);assert.equal(body.status,"DEMO_READ_ONLY_FRESH_QUOTE");
  assert.equal(body.environment,"DEMO");assert.equal(body.executionEligible,false);assert.equal(body.orderSubmissionAvailable,false);
  assert.equal(body.bid,1.1);assert.equal(body.ask,1.1002);assert.equal(body.priceType,"CTRADER_DEMO_BROKER_SPOT");
 }finally{
  if(original===undefined)delete (globalThis as unknown as {WebSocket?:unknown}).WebSocket;
  else Object.defineProperty(globalThis,"WebSocket",{value:original,configurable:true,writable:true});
 }
});


test("cTrader demo account discovery and selection routes require Sentinel bearer authentication",async()=>{
 const calls:string[]=[];
 const tokenVault={idFromName:(name:string)=>name,get:(_id:unknown)=>({fetch:async(request:Request)=>{
  const path=new URL(request.url).pathname;calls.push(path);
  if(path==="/accounts/select")return new Response(JSON.stringify({selected:true,accountId:"1234567890123"}),{status:200,headers:{"content-type":"application/json"}});
  return new Response("unexpected",{status:500});
 }})};
 const configured={...env,CTRADER_CLIENT_ID:"app-id",CTRADER_CLIENT_SECRET:"app-secret",CTRADER_TOKEN_VAULT:tokenVault};
 const denied=await worker.fetch(new Request("https://sentinel.test/market/ctrader/demo/account/select",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({accountId:"1234567890123"})}),configured);
 assert.equal(denied.status,401);
 const selected=await worker.fetch(new Request("https://sentinel.test/market/ctrader/demo/account/select",{method:"POST",headers:{...auth,"content-type":"application/json"},body:JSON.stringify({accountId:"1234567890123"})}),configured);
 const body=await selected.json() as Record<string,unknown>;
 assert.equal(selected.status,200);
 assert.equal(body.status,"CTRADER_DEMO_ACCOUNT_SELECTED");
 assert.equal(body.tradingEnabled,false);
 assert.deepEqual(calls,["/accounts/select"]);
 const discoveryDenied=await worker.fetch(new Request("https://sentinel.test/market/ctrader/demo/accounts"),configured);
 assert.equal(discoveryDenied.status,401);
});
