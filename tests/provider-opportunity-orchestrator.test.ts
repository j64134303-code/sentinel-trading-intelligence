import test from "node:test";
import assert from "node:assert/strict";
import {scanAcrossProviders} from "../src/market/provider-opportunity-orchestrator.ts";
import type {MarketDataProvider,ProviderCandle} from "../src/market/oanda-market-data-provider.ts";

const now=Date.parse("2026-12-31T12:00:00Z");
const bars:ProviderCandle[]=Array.from({length:40},(_,i)=>{const p=1.1+i*0.0001;return {time:now-(40-i)*60_000,open:p-0.00005,high:p+0.0001,low:p-0.0001,close:p,volume:100,complete:true};});
function provider(id:string,group:string,bid:number,fail=false):MarketDataProvider{
 return {providerId:id,independenceGroup:group,
  async quote(accountId,instrument,receivedAt){assert.ok(accountId.length>0);return {providerId:id,providerGroup:group,symbol:instrument,bid,ask:bid+0.0001,eventAt:receivedAt-100,receivedAt};},
  async candles(){if(fail)throw new Error("feed down");return bars;}
 };
}
const request={instrument:"EUR_USD",granularity:"M1" as const,candleCount:40,now,maxCandleAgeMs:120_000};
test("orchestrator keeps account identity and provider-specific prices separate",async()=>{
 const a=provider("feed-a","venue-a",1.1),b=provider("feed-b","venue-b",1.10002);
 const result=await scanAcrossProviders([{provider:a,accountId:"account-A"},{provider:b,accountId:"account-B"}],request);
 assert.equal(result.providerCount,2);assert.equal(result.independentGroups,2);assert.equal(result.providerConsensusSafe,true);
 assert.equal(result.opportunities[0]?.accountId,"account-A");assert.equal(result.opportunities[1]?.accountId,"account-B");
 assert.equal(result.opportunities.length,2);assert.notEqual(result.opportunities[0]?.providerId,result.opportunities[1]?.providerId);
});
test("single provider cannot authorize a scan",async()=>{
 const result=await scanAcrossProviders([{provider:provider("one","one",1.1),accountId:"A"}],request);
 assert.equal(result.status,"NO_TRADE");assert.equal(result.providerConsensusSafe,false);assert.match(result.reasons.join(" "),/two independent/);
});
test("partial provider outage blocks all recommendations",async()=>{
 const result=await scanAcrossProviders([{provider:provider("one","one",1.1),accountId:"A"},{provider:provider("two","two",1.1,true),accountId:"B"}],request);
 assert.equal(result.status,"NO_TRADE");assert.equal(result.opportunities.length,0);assert.equal(result.rejectedProviders.length,1);
});
test("duplicate provider IDs and missing account identity are rejected before calls",async()=>{
 const p=provider("same","venue",1.1);
 const duplicate=await scanAcrossProviders([{provider:p,accountId:"A"},{provider:p,accountId:"B"}],request);
 assert.match(duplicate.reasons.join(" "),/Duplicate provider/);
 const missing=await scanAcrossProviders([{provider:p,accountId:" "},{provider:provider("two","two",1.1),accountId:"B"}],request);
 assert.match(missing.reasons.join(" "),/explicit account/);
});
test("divergent independent prices fail consensus and prevent scanning",async()=>{
 const result=await scanAcrossProviders([{provider:provider("one","one",1.1),accountId:"A"},{provider:provider("two","two",1.11),accountId:"B"}],request);
 assert.equal(result.providerConsensusSafe,false);assert.equal(result.opportunities.length,0);
});


import {evaluateAcrossProviders} from "../src/market/provider-opportunity-orchestrator.ts";

test("final provider decision route never treats a scanner candidate as authorization when context is absent",async()=>{
 const sources=[
  {provider:provider("gate-a","gate-venue-a",1.1),accountId:"gate-account-A"},
  {provider:provider("gate-b","gate-venue-b",1.10002),accountId:"gate-account-B"}
 ];
 const result=await evaluateAcrossProviders(sources,request,{});
 assert.equal(result.status,"NO_TRADE");
 assert.equal(result.decisions.length,0);
 assert.equal(result.providerConsensusSafe,true);
 assert.equal(result.rejectedProviders.length,0);
 assert.ok(result.reasons.length>0 || result.status==="NO_TRADE");
});



test("missing provider contexts reject actual WATCH candidates after the shared scan",async()=>{
 const candidateBars:ProviderCandle[]=Array.from({length:40},(_,i)=>{
  const p=1.097+i*0.0001;
  const close=i===39?p+0.0003:p;
  return {time:now-(40-i)*60_000,open:p-0.00004,high:Math.max(p+0.00005,close+0.00005),low:p-0.0001,close,volume:100,complete:true};
 });
 const candidateProvider=(id:string,group:string,bid:number):MarketDataProvider=>{
  const base=provider(id,group,bid);
  return {...base,async candles(){return candidateBars;}};
 };
 const sources=[
  {provider:candidateProvider("candidate-a","candidate-venue-a",1.1014),accountId:"candidate-account-A"},
  {provider:candidateProvider("candidate-b","candidate-venue-b",1.10142),accountId:"candidate-account-B"}
 ];
 const result=await evaluateAcrossProviders(sources,request,{});
 assert.equal(result.status,"NO_TRADE");
 assert.equal(result.providerConsensusSafe,true);
 assert.equal(result.decisions.length,0);
 assert.equal(result.rejectedProviders.length,2);
 assert.ok(result.rejectedProviders.every(x=>/context is missing/.test(x.reason)));
});
test("final decision pipeline reads each provider quote and candle snapshot exactly once",async()=>{
 const counts={quoteA:0,candlesA:0,quoteB:0,candlesB:0};
 const wrap=(id:string,group:string,bid:number,key:"A"|"B"):MarketDataProvider=>{
  const base=provider(id,group,bid);
  return {...base,
   async quote(accountId,instrument,receivedAt){counts[`quote${key}`]++;return base.quote(accountId,instrument,receivedAt);},
   async candles(instrument,granularity,count){counts[`candles${key}`]++;return base.candles(instrument,granularity,count);}
  };
 };
 const sources=[
  {provider:wrap("snapshot-a","snapshot-venue-a",1.1,"A"),accountId:"snapshot-account-A"},
  {provider:wrap("snapshot-b","snapshot-venue-b",1.10002,"B"),accountId:"snapshot-account-B"}
 ];
 await evaluateAcrossProviders(sources,request,{});
 assert.deepEqual(counts,{quoteA:1,candlesA:1,quoteB:1,candlesB:1});
});

test("provider cannot spoof its registered independence group in a quote",async()=>{
 const registered=provider("spoofed-feed","registered-vendor",1.1);
 const spoofed:MarketDataProvider={...registered,async quote(accountId,instrument,receivedAt){
  const quote=await registered.quote(accountId,instrument,receivedAt);
  return {...quote,providerGroup:"forged-vendor"};
 }};
 const result=await scanAcrossProviders([
  {provider:spoofed,accountId:"spoof-account-A"},
  {provider:provider("honest-feed","honest-vendor",1.10002),accountId:"spoof-account-B"}
 ],request);
 assert.equal(result.status,"NO_TRADE");
 assert.equal(result.providerConsensusSafe,false);
 assert.ok(result.rejectedProviders.some(x=>x.providerId==="spoofed-feed"&&x.reason.includes("registered provider")));
});
