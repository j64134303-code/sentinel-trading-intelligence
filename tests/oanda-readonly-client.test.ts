import test from "node:test";
import assert from "node:assert/strict";
import {OandaApiError,OandaReadOnlyClient} from "../src/execution/oanda-readonly-client.ts";

function response(body:unknown,status=200,headers:Record<string,string>={}) {
  return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json",...headers}});
}
const summary={account:{id:"101-001-12345678-001",currency:"USD",balance:"10000.00",NAV:"10000.00",marginAvailable:"10000.00",marginUsed:"0.00",openTradeCount:0,openPositionCount:0,pendingOrderCount:0}};

test("practice client uses the official practice host and GET-only requests",async()=>{
  let calledUrl="";
  const client=new OandaReadOnlyClient({environment:"PRACTICE",token:"test-token-that-is-long-enough",fetchImpl:async(input,init)=>{
    calledUrl=String(input);assert.equal(init?.method,"GET");return response({accounts:[{id:"101-001-12345678-001"}]});
  }});
  assert.deepEqual(await client.listAccounts(),[{id:"101-001-12345678-001"}]);
  assert.ok(calledUrl.startsWith("https://api-fxpractice.oanda.com/"));
});

test("live environment is explicitly read-only and uses the official live host",async()=>{
  let calledUrl="";
  const client=new OandaReadOnlyClient({environment:"LIVE_READ_ONLY",token:"test-token-that-is-long-enough",fetchImpl:async(input,init)=>{
    calledUrl=String(input);assert.equal(init?.method,"GET");return response(summary);
  }});
  assert.equal((await client.readAccountSummary("101-001-12345678-001")).currency,"USD");
  assert.ok(calledUrl.startsWith("https://api-fxtrade.oanda.com/"));
});

test("account identity mismatch and malformed account numbers are rejected",async()=>{
  const client=new OandaReadOnlyClient({environment:"PRACTICE",token:"test-token-that-is-long-enough",fetchImpl:async()=>response({account:{...summary.account,id:"wrong"}})});
  await assert.rejects(()=>client.readAccountSummary("101-001-12345678-001"),(e:unknown)=>e instanceof OandaApiError&&e.category==="INVALID_RESPONSE");
  await assert.rejects(()=>client.readAccountSummary("../../other"),TypeError);
});

test("pricing validates instruments and normalizes bid/ask levels",async()=>{
  const client=new OandaReadOnlyClient({environment:"PRACTICE",token:"test-token-that-is-long-enough",fetchImpl:async(input)=>{
    assert.match(String(input),/instruments=EUR_USD/);
    return response({time:"2026-12-31T00:00:00Z",prices:[{instrument:"EUR_USD",status:"tradeable",time:"2026-12-31T00:00:00Z",bids:[{price:"1.04000",liquidity:100000}],asks:[{price:"1.04010",liquidity:90000}]}]});
  }});
  const result=await client.readPricing("101-001-12345678-001",["EUR_USD"]);
  assert.equal(result.prices[0]?.bids[0]?.price,"1.04000");
  await assert.rejects(()=>client.readPricing("101-001-12345678-001",["EUR/USD"]),TypeError);
});

test("authentication, rate limits and server failures fail closed without leaking token",async()=>{
  const cases=[{status:401,category:"UNAUTHENTICATED"},{status:429,category:"RATE_LIMITED"},{status:503,category:"UNAVAILABLE"}] as const;
  for(const item of cases){
    const secret="test-token-that-is-long-enough";
    const client=new OandaReadOnlyClient({environment:"PRACTICE",token:secret,fetchImpl:async()=>response({},item.status,{"retry-after":"2"})});
    await assert.rejects(()=>client.listAccounts(),(e:unknown)=>{
      assert.ok(e instanceof OandaApiError);assert.equal(e.category,item.category);assert.ok(!e.message.includes(secret));return true;
    });
  }
});

test("invalid credentials and unsafe timeouts are rejected before requests",()=>{
  assert.throws(()=>new OandaReadOnlyClient({environment:"PRACTICE",token:"short"}),TypeError);
  assert.throws(()=>new OandaReadOnlyClient({environment:"PRACTICE",token:"test-token-that-is-long-enough",timeoutMs:50}),TypeError);
});


test("read-only account exposure retrieves and validates open trades, positions and pending orders",async()=>{
 const calls:string[]=[];
 const client=new OandaReadOnlyClient({environment:"PRACTICE",token:"test-token-that-is-long-enough",fetchImpl:async(input,init)=>{
  assert.equal(init?.method,"GET");
  const url=new URL(String(input));calls.push(url.pathname);
  if(url.pathname.endsWith("/openTrades"))return response({trades:[{id:"t1",instrument:"EUR_USD",currentUnits:"1000",price:"1.1",openTime:"2026-12-31T00:00:00Z",unrealizedPL:"2.50",state:"OPEN"}]});
  if(url.pathname.endsWith("/openPositions"))return response({positions:[{instrument:"EUR_USD",long:{units:"1000",averagePrice:"1.1",unrealizedPL:"2.50"},short:{units:"0"}}]});
  if(url.pathname.endsWith("/pendingOrders"))return response({orders:[{id:"o1",type:"LIMIT",instrument:"GBP_USD",units:"500",price:"1.25",createTime:"2026-12-31T00:00:00Z",state:"PENDING"}]});
  throw new Error("unexpected endpoint");
 }});
 const result=await client.readAccountExposure("101-001-12345678-001",123456);
 assert.equal(result.observedAt,123456);
 assert.equal(result.openTrades.length,1);
 assert.equal(result.openPositions.length,1);
 assert.equal(result.pendingOrders.length,1);
 assert.deepEqual(calls.sort(),["/v3/accounts/101-001-12345678-001/openPositions","/v3/accounts/101-001-12345678-001/openTrades","/v3/accounts/101-001-12345678-001/pendingOrders"].sort());
});

test("read-only account exposure rejects malformed records and unsafe account IDs",async()=>{
 const client=new OandaReadOnlyClient({environment:"PRACTICE",token:"test-token-that-is-long-enough",fetchImpl:async(input)=>{
  const path=new URL(String(input)).pathname;
  if(path.endsWith("/openTrades"))return response({trades:[{id:"t1",instrument:"EUR_USD",currentUnits:"bad",price:"1.1",openTime:"2026-12-31T00:00:00Z",unrealizedPL:"0",state:"OPEN"}]});
  return response({positions:[]});
 }});
 await assert.rejects(()=>client.readAccountExposure("101-001-12345678-001"),(e:unknown)=>e instanceof OandaApiError&&e.category==="INVALID_RESPONSE");
 await assert.rejects(()=>client.readOpenTrades("../../bad"),TypeError);
});
