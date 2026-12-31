import test from "node:test";
import assert from "node:assert/strict";
import { Mt5ReadOnlyClient, Mt5BridgeError } from "../src/execution/mt5-readonly-client.ts";
import { Mt5MarketDataProvider } from "../src/market/mt5-market-data-provider.ts";

const token = "test-token-that-is-at-least-24-chars";
const account = {login:123456,server:"Broker-Demo",mode:"DEMO",currency:"USD",balance:10000,equity:10000,margin:0,marginFree:10000,tradeAllowed:true};
const candles = Array.from({length:30},(_,i)=>({time:1700000000+i*60,open:1.1,high:1.101,low:1.099,close:1.1005,volume:10}));

test("MT5 client validates chronological OHLC candles from read-only endpoint",async()=>{
 const client = new Mt5ReadOnlyClient({baseUrl:"http://127.0.0.1:8765",token,fetchImpl:async(input,init)=>{
  assert.equal(init?.method,"GET");
  const url = new URL(String(input));
  return new Response(JSON.stringify({symbol:"EURUSD",timeframe:"M1",candles}),{status:200});
 }});
 assert.equal((await client.candles("EURUSD","M1",30)).length,30);
 await assert.rejects(()=>client.candles("EURUSD","M1",29),TypeError);
 const bad = new Mt5ReadOnlyClient({baseUrl:"http://127.0.0.1:8765",token,fetchImpl:async()=>new Response(JSON.stringify({symbol:"EURUSD",timeframe:"M1",candles:[...candles].reverse()}),{status:200})});
 await assert.rejects(()=>bad.candles("EURUSD","M1",30),(e:unknown)=>e instanceof Mt5BridgeError&&e.category==="INVALID_RESPONSE");
});

test("MT5 market provider contributes only explicitly identified demo-account data",async()=>{
 const provider = new Mt5MarketDataProvider({baseUrl:"http://127.0.0.1:8765",token,accountId:"123456",fetchImpl:async(input)=>{
  const url = new URL(String(input));
  if(url.pathname==="/account") return new Response(JSON.stringify(account),{status:200});
  if(url.pathname==="/tick") return new Response(JSON.stringify({symbol:"EURUSD",time:1700000000,bid:1.1,ask:1.1001,last:1.10005}),{status:200});
  return new Response(JSON.stringify({symbol:"EURUSD",timeframe:"M1",candles}),{status:200});
 }});
 const quote = await provider.quote("123456","EURUSD",1700000000000);
 assert.equal(quote.providerId,"mt5");
 assert.equal(quote.eventAt,1700000000000);
 assert.equal((await provider.candles("EURUSD","M1",30)).length,30);
 await assert.rejects(()=>provider.quote("999","EURUSD",1700000000000),TypeError);
});

test("MT5 market provider refuses real accounts",async()=>{
 const provider = new Mt5MarketDataProvider({baseUrl:"http://127.0.0.1:8765",token,accountId:"123456",fetchImpl:async()=>new Response(JSON.stringify({...account,mode:"REAL"}),{status:200})});
 await assert.rejects(()=>provider.quote("123456","EURUSD",1700000000000),/restricted to explicitly identified DEMO/);
});
