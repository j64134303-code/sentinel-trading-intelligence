import test from "node:test";
import assert from "node:assert/strict";
import {Mt5BridgeError,Mt5ReadOnlyClient} from "../src/execution/mt5-readonly-client.ts";
const token="test-token-that-is-at-least-24-chars";
test("MT5 client restricts bridge to loopback",()=>{
 assert.throws(()=>new Mt5ReadOnlyClient({baseUrl:"https://example.com",token}),TypeError);
 assert.throws(()=>new Mt5ReadOnlyClient({baseUrl:"http://192.168.1.2:8765",token}),TypeError);
});
test("MT5 client reads health and account using GET only",async()=>{
 const client=new Mt5ReadOnlyClient({baseUrl:"http://127.0.0.1:8765",token,fetchImpl:async(input,init)=>{
  assert.equal(init?.method,"GET");assert.equal(new Headers(init?.headers).get("authorization"),`Bearer ${token}`);
  return new Response(JSON.stringify(String(input).endsWith("/health")?{connected:true,terminal:"MetaTrader 5"}:{login:123456,server:"Demo",currency:"USD",balance:10000,equity:10000,margin:0,marginFree:10000,tradeAllowed:true}),{status:200});
 }});
 assert.equal((await client.health()).connected,true);
 assert.equal((await client.account()).balance,10000);
});
test("MT5 client validates tick values and symbol",async()=>{
 const client=new Mt5ReadOnlyClient({baseUrl:"http://localhost:8765",token,fetchImpl:async()=>new Response(JSON.stringify({symbol:"EURUSD",time:1,bid:1.1,ask:1.1001,last:1.10005}),{status:200})});
 assert.equal((await client.tick("EURUSD")).ask,1.1001);
 await assert.rejects(()=>client.tick("../account"),TypeError);
});
test("MT5 auth errors fail closed",async()=>{
 const client=new Mt5ReadOnlyClient({baseUrl:"http://127.0.0.1:8765",token,fetchImpl:async()=>new Response("{}",{status:401})});
 await assert.rejects(()=>client.health(),(e:unknown)=>e instanceof Mt5BridgeError&&e.category==="AUTH");
});
