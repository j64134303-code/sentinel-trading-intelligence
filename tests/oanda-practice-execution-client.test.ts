import test from "node:test";
import assert from "node:assert/strict";
import {OandaPracticeExecutionClient,OandaPracticeExecutionError,type OandaDemoAuthorization} from "../src/execution/oanda-practice-execution-client.ts";
const auth:OandaDemoAuthorization={environment:"PRACTICE",demoExecutionEnabled:true,explicitApproval:true,systemId:"sys-1",strategyId:"strat-1",accountId:"101-001-1234567-001",proposalId:"proposal-1",approvalReference:"approval-123"};
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
const authorizer={authorize:async(a:OandaDemoAuthorization)=>a.explicitApproval===true&&a.environment==="PRACTICE"};
const client=(fetchImpl:typeof fetch)=>new OandaPracticeExecutionClient({environment:"PRACTICE",token:"practice-token-long-enough",authorizer,fetchImpl});
test("Practice adapter hardcodes practice host and submits only after exact demo approval",async()=>{
 let seenUrl="",seenMethod="",seenBody:any;
 const c=client(async(input,init)=>{seenUrl=String(input);seenMethod=String(init?.method);seenBody=JSON.parse(String(init?.body));return response({lastTransactionID:"9001",orderCreateTransaction:{id:"8999",instrument:"EUR_USD"}} ,201);});
 const r=await c.submitMarketOrder(auth.accountId,{instrument:"EUR_USD",units:100,clientOrderId:"sentinel-12345678",stopLossPrice:1.05},auth);
 assert.equal(new URL(seenUrl).hostname,"api-fxpractice.oanda.com");
 assert.equal(seenMethod,"POST");assert.equal(seenBody.order.type,"MARKET");assert.equal(seenBody.order.timeInForce,"FOK");
 assert.equal(r.status,"ACCEPTED");assert.equal(r.orderId,"8999");
});
test("Practice adapter rejects missing explicit approval before any network call",async()=>{
 let calls=0;const c=client(async()=>{calls++;return response({});});
 await assert.rejects(()=>c.submitMarketOrder(auth.accountId,{instrument:"EUR_USD",units:100,clientOrderId:"sentinel-12345678",stopLossPrice:1.05},{...auth,explicitApproval:false}),OandaPracticeExecutionError);
 assert.equal(calls,0);
});
test("Practice adapter rejects cross-account authorization",async()=>{
 let calls=0;const c=client(async()=>{calls++;return response({});});
 await assert.rejects(()=>c.submitMarketOrder(auth.accountId,{instrument:"EUR_USD",units:100,clientOrderId:"sentinel-12345678",stopLossPrice:1.05},{...auth,accountId:"other-account"}),OandaPracticeExecutionError);
 assert.equal(calls,0);
});
test("Practice adapter validates confirmed fills and preserves broker trade identity",async()=>{
 const c=client(async()=>response({lastTransactionID:"9002",orderFillTransaction:{id:"9002",orderID:"8998",instrument:"EUR_USD",units:"100",price:"1.08123",time:"2027-01-02T09:00:00Z",tradeOpened:{tradeID:"7001"}}},201));
 const r=await c.submitMarketOrder(auth.accountId,{instrument:"EUR_USD",units:100,clientOrderId:"sentinel-12345678",stopLossPrice:1.05},auth);
 assert.equal(r.status,"FILLED");if(r.status==="FILLED"){assert.equal(r.fill?.tradeId,"7001");assert.equal(r.fill?.price,1.08123);}
});
test("Practice account verification checks exact account identity",async()=>{
 const c=client(async()=>response({account:{id:auth.accountId,currency:"USD",balance:"10000",NAV:"10000",openTradeCount:0}}));
 const a=await c.verifyAccount(auth.accountId);assert.equal(a.accountId,auth.accountId);assert.equal(a.NAV,10000);
});
test("Practice adapter never accepts a live environment",()=>{
 assert.throws(()=>new OandaPracticeExecutionClient({environment:"LIVE" as "PRACTICE",token:"practice-token-long-enough",authorizer}),TypeError);
});
