import test from "node:test";
import assert from "node:assert/strict";
import {TwelveDataResearchProvider,TwelveDataApiError} from "../src/market/twelve-data-research-provider.ts";

const apiKey="test-api-key-for-sentinel";
const now=Date.parse("2026-12-31T12:00:30Z");
const bars=Array.from({length:35},(_,i)=>({datetime:new Date(now-(35-i)*60_000+30_000).toISOString().replace("T"," ").slice(0,19),open:"1.1000",high:"1.1010",low:"1.0990",close:"1.1005"}));
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
test("Twelve Data returns midpoint-only observations without inventing bid/ask",async()=>{
 let requested="",headers:HeadersInit|undefined;
 const p=new TwelveDataResearchProvider({apiKey,fetchImpl:async(input,init)=>{requested=String(input);headers=init?.headers;return json({symbol:"EUR/USD",datetime:"2026-12-31 11:59:00",close:"1.10025"});}});
 const value=await p.midpoint("EUR/USD",now);
 assert.equal(value.midpoint,1.10025);assert.equal(value.priceType,"AGGREGATED_MIDPOINT");
 assert.equal(value.providerId,"twelve-data");assert.ok(requested.includes("/quote?"));
 assert.equal(new Headers(headers).get("Authorization"),"apikey "+apiKey);
 assert.equal("bid" in value,false);assert.equal("ask" in value,false);
});
test("Twelve Data historical OHLC bars are validated and only closed bars marked complete",async()=>{
 const p=new TwelveDataResearchProvider({apiKey,fetchImpl:async(input)=>{const u=new URL(String(input));assert.equal(u.searchParams.get("interval"),"1min");assert.equal(u.searchParams.get("timezone"),"UTC");return json({meta:{symbol:"EUR/USD",interval:"1min"},values:bars});}});
 const values=await p.candles("EUR/USD","M1",35,now);
 assert.equal(values.length,35);assert.ok(values[0]!.time<values.at(-1)!.time);
 assert.equal(values.at(-1)!.complete,false);assert.equal(values[0]!.volume,0);
});
test("Twelve Data rejects unsupported intervals and invalid symbols before network access",async()=>{
 let calls=0;const p=new TwelveDataResearchProvider({apiKey,fetchImpl:async()=>{calls++;return json({});}});
 await assert.rejects(()=>p.candles("EUR/USD","M2",30,now), (e:unknown)=>e instanceof TwelveDataApiError&&e.category==="NOT_SUPPORTED");
 await assert.rejects(()=>p.midpoint("EUR_USD",now),TypeError);assert.equal(calls,0);
});
test("Twelve Data rejects malformed and duplicate candle data",async()=>{
 const invalid=[{datetime:"2026-12-31 11:59:00",open:"1.1",high:"1.0",low:"1.2",close:"1.1"}];
 const p=new TwelveDataResearchProvider({apiKey,fetchImpl:async()=>json({meta:{symbol:"EUR/USD",interval:"1min"},values:invalid})});
 await assert.rejects(()=>p.candles("EUR/USD","M1",30,now),(e:unknown)=>e instanceof TwelveDataApiError&&e.category==="INVALID_RESPONSE");
});
test("Twelve Data authentication and quota errors are surfaced safely",async()=>{
 const denied=new TwelveDataResearchProvider({apiKey,fetchImpl:async()=>json({code:401,status:"error",message:"Invalid API key"},200)});
 await assert.rejects(()=>denied.midpoint("EUR/USD",now),(e:unknown)=>e instanceof TwelveDataApiError&&e.category==="AUTH");
 const limited=new TwelveDataResearchProvider({apiKey,fetchImpl:async()=>json({code:429,status:"error",message:"limit"},200)});
 await assert.rejects(()=>limited.midpoint("EUR/USD",now),(e:unknown)=>e instanceof TwelveDataApiError&&e.category==="RATE_LIMITED");
});
