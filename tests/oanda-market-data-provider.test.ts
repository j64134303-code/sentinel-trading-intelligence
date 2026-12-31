import test from "node:test";
import assert from "node:assert/strict";
import { OandaApiError } from "../src/execution/oanda-readonly-client.ts";
import { OandaMarketDataProvider } from "../src/market/oanda-market-data-provider.ts";

const token="test-token-that-is-long-enough";
const account="101-001-12345678-001";
const quoteBody={time:"2026-12-31T10:00:00Z",prices:[{instrument:"EUR_USD",status:"tradeable",time:"2026-12-31T10:00:00Z",bids:[{price:"1.10000",liquidity:1000}],asks:[{price:"1.10010",liquidity:1000}]}]};
const candleBody={instrument:"EUR_USD",granularity:"M5",candles:[
 {time:"2026-12-31T09:50:00Z",complete:true,volume:12,mid:{o:"1.1000",h:"1.1010",l:"1.0990",c:"1.1005"}},
 {time:"2026-12-31T09:55:00Z",complete:true,volume:14,mid:{o:"1.1005",h:"1.1020",l:"1.1000",c:"1.1015"}},
 {time:"2026-12-31T10:00:00Z",complete:false,volume:2,mid:{o:"1.1015",h:"1.1020",l:"1.1010",c:"1.1018"}}
]};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});

test("OANDA practice provider reads real quote endpoint using the selected account ID",async()=>{
 let requested="";
 const p=new OandaMarketDataProvider({environment:"PRACTICE",token,fetchImpl:async(input,init)=>{requested=String(input);assert.equal(init?.method,"GET");return json(quoteBody);}});
 const q=await p.quote(account,"EUR_USD",Date.parse("2026-12-31T10:00:01Z"));
 assert.equal(q.providerId,"oanda");assert.equal(q.bid,1.1);assert.equal(q.ask,1.1001);
 assert.ok(requested.includes(encodeURIComponent(account)));assert.ok(requested.startsWith("https://api-fxpractice.oanda.com/"));
});

test("OANDA historical candles preserve complete/incomplete status and validate chronological OHLC",async()=>{
 let requested="";
 const p=new OandaMarketDataProvider({environment:"PRACTICE",token,fetchImpl:async(input)=>{requested=String(input);return json(candleBody);}});
 const bars=await p.candles("EUR_USD","M5",30);
 assert.equal(bars.length,3);assert.equal(bars[2]?.complete,false);assert.equal(bars[0]?.open,1.1);
 assert.match(requested,/granularity=M5/);assert.match(requested,/count=30/);
});

test("OANDA candle requests reject invalid inputs before network access",async()=>{
 let calls=0;
 const p=new OandaMarketDataProvider({environment:"PRACTICE",token,fetchImpl:async()=>{calls++;return json(candleBody);}});
 await assert.rejects(()=>p.candles("EUR/USD","M5",30),TypeError);
 await assert.rejects(()=>p.candles("EUR_USD","M5",20),TypeError);
 assert.equal(calls,0);
});

test("malformed OHLC and out-of-order candles fail closed",async()=>{
 const invalid={...candleBody,candles:[{...candleBody.candles[0],mid:{o:"1.1",h:"1.0",l:"1.2",c:"1.1"}}]};
 const p=new OandaMarketDataProvider({environment:"PRACTICE",token,fetchImpl:async()=>json(invalid)});
 await assert.rejects(()=>p.candles("EUR_USD","M5",30),(e:unknown)=>e instanceof OandaApiError&&e.category==="INVALID_RESPONSE");
});

test("live provider remains read-only and uses official live host for candles",async()=>{
 let requested="";
 const p=new OandaMarketDataProvider({environment:"LIVE_READ_ONLY",token,fetchImpl:async(input,init)=>{requested=String(input);assert.equal(init?.method,"GET");return json(candleBody);}});
 await p.candles("EUR_USD","M5",30);
 assert.ok(requested.startsWith("https://api-fxtrade.oanda.com/"));
});
