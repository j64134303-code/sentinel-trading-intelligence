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
