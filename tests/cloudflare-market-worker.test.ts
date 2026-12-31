import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/cloudflare/worker.ts";

const env={TWELVE_DATA_API_KEY:"twelve-data-test-key",SENTINEL_API_ACCESS_TOKEN:"sentinel-test-token-that-is-longer-than-32-chars"};
const auth={Authorization:"Bearer "+env.SENTINEL_API_ACCESS_TOKEN};
async function withFetch<T>(mock:typeof fetch,run:()=>Promise<T>):Promise<T>{
 const original=globalThis.fetch;globalThis.fetch=mock;
 try{return await run();}finally{globalThis.fetch=original;}
}
test("cloud Worker requires bearer auth and rejects non-GET methods",async()=>{
 const unauthorized=await worker.fetch(new Request("https://sentinel.test/health"),env);
 assert.equal(unauthorized.status,401);
 const mutation=await worker.fetch(new Request("https://sentinel.test/health",{method:"POST",headers:auth}),env);
 assert.equal(mutation.status,405);
});
test("cloud Worker returns only midpoint research data, never executable bid/ask",async()=>{
 await withFetch(async()=>new Response(JSON.stringify({symbol:"EUR/USD",datetime:"2026-12-31 11:59:00",close:"1.10025"}),{status:200}),async()=>{
  const response=await worker.fetch(new Request("https://sentinel.test/market/forex/midpoint?symbol=EUR/USD",{headers:auth}),env);
  const body=await response.json() as Record<string,unknown>;
  assert.equal(response.status,200);assert.equal(body.status,"RESEARCH_ONLY");assert.equal(body.executionEligible,false);
  assert.equal("bid" in body,false);assert.equal("ask" in body,false);assert.equal(body.midpoint,1.10025);
 });
});
test("cloud Worker validates candle requests and marks result research-only",async()=>{
 const values=Array.from({length:30},(_,i)=>({datetime:new Date(Date.now()-(30-i)*60_000).toISOString().replace("T"," ").slice(0,19),open:"1.1",high:"1.101",low:"1.099",close:"1.1005"}));
 await withFetch(async()=>new Response(JSON.stringify({meta:{symbol:"EUR/USD",interval:"5min"},values}),{status:200}),async()=>{
  const bad=await worker.fetch(new Request("https://sentinel.test/market/forex/candles?symbol=EUR/USD&interval=M2&count=30",{headers:auth}),env);
  assert.equal(bad.status,400);
  const good=await worker.fetch(new Request("https://sentinel.test/market/forex/candles?symbol=EUR/USD&interval=M5&count=30",{headers:auth}),env);
  const body=await good.json() as Record<string,unknown>;
  assert.equal(good.status,200);assert.equal(body.status,"RESEARCH_ONLY");assert.equal(body.executionEligible,false);
  assert.equal(Array.isArray(body.candles),true);
 });
});
test("cloud Worker fails closed when application secrets are absent or weak",async()=>{
 const weak={TWELVE_DATA_API_KEY:"tiny",SENTINEL_API_ACCESS_TOKEN:"short"};
 const response=await worker.fetch(new Request("https://sentinel.test/health",{headers:{Authorization:"Bearer short"}}),weak);
 assert.equal(response.status,503);
});
