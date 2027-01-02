import test from "node:test";
import assert from "node:assert/strict";
import {CTraderDemoReadOnlyClient,CTraderOpenApiError,exchangeCTraderOAuthToken,type CTraderSocket,type CTraderSocketEvent} from "../src/execution/ctrader-demo-readonly-client.ts";
import {CTRADER_OPEN_API_PAYLOAD} from "../src/execution/ctrader-openapi-json.ts";
class FakeSocket implements CTraderSocket{
 readyState=0;sent:Record<string,unknown>[]=[];listeners=new Map<string,Set<(e:CTraderSocketEvent)=>void>>();private scenario:"ok"|"wrong-account"|"malformed-reconcile"|"trade-scope"|"missing-environment";
 constructor(scenario:"ok"|"wrong-account"|"malformed-reconcile"|"trade-scope"|"missing-environment"="ok"){this.scenario=scenario;setTimeout(()=>{this.readyState=1;this.emit("open",{});},0);}
 addEventListener(type:"open"|"message"|"error"|"close",fn:(e:CTraderSocketEvent)=>void){const s=this.listeners.get(type)??new Set();s.add(fn);this.listeners.set(type,s);}
 removeEventListener(type:"open"|"message"|"error"|"close",fn:(e:CTraderSocketEvent)=>void){this.listeners.get(type)?.delete(fn);}
 emit(type:string,event:CTraderSocketEvent){for(const fn of this.listeners.get(type)??[])fn(event);}
 send(raw:string){
  const req=JSON.parse(raw) as {clientMsgId:string;payloadType:number;payload:Record<string,unknown>};this.sent.push(req);
  const accountId="1234567890123";
  const replies:Record<number,{type:number;payload:Record<string,unknown>}>={
   [CTRADER_OPEN_API_PAYLOAD.APPLICATION_AUTH_REQ]:{type:CTRADER_OPEN_API_PAYLOAD.APPLICATION_AUTH_RES,payload:{}},
   [CTRADER_OPEN_API_PAYLOAD.GET_ACCOUNT_LIST_BY_ACCESS_TOKEN_REQ]:{type:CTRADER_OPEN_API_PAYLOAD.GET_ACCOUNT_LIST_BY_ACCESS_TOKEN_RES,payload:{permissionScope:this.scenario==="trade-scope"?"SCOPE_TRADE":"SCOPE_VIEW",ctidTraderAccount:[{ctidTraderAccountId:accountId,...(this.scenario==="missing-environment"?{}:{isLive:false})}]}},
   [CTRADER_OPEN_API_PAYLOAD.ACCOUNT_AUTH_REQ]:{type:CTRADER_OPEN_API_PAYLOAD.ACCOUNT_AUTH_RES,payload:{ctidTraderAccountId:this.scenario==="wrong-account"?"1234567890124":accountId}},
   [CTRADER_OPEN_API_PAYLOAD.TRADER_REQ]:{type:CTRADER_OPEN_API_PAYLOAD.TRADER_RES,payload:{ctidTraderAccountId:accountId,trader:{balance:100000,moneyDigits:2,leverage:100}}},
   [CTRADER_OPEN_API_PAYLOAD.RECONCILE_REQ]:{type:CTRADER_OPEN_API_PAYLOAD.RECONCILE_RES,payload:{ctidTraderAccountId:accountId,position:this.scenario==="malformed-reconcile"?{}:[],order:[]}},
   [CTRADER_OPEN_API_PAYLOAD.SYMBOLS_LIST_REQ]:{type:CTRADER_OPEN_API_PAYLOAD.SYMBOLS_LIST_RES,payload:{ctidTraderAccountId:accountId,symbol:[{symbolId:1,symbolName:"EURUSD",enabled:true},{symbolId:2,symbolName:"GBPUSD",enabled:false}]}},
   [CTRADER_OPEN_API_PAYLOAD.SUBSCRIBE_SPOTS_REQ]:{type:CTRADER_OPEN_API_PAYLOAD.SUBSCRIBE_SPOTS_RES,payload:{ctidTraderAccountId:accountId}}
  };
  const reply=replies[req.payloadType];if(reply)setTimeout(()=>{this.emit("message",{data:JSON.stringify({clientMsgId:req.clientMsgId,payloadType:reply.type,payload:reply.payload})});if(req.payloadType===CTRADER_OPEN_API_PAYLOAD.SUBSCRIBE_SPOTS_REQ)this.emit("message",{data:JSON.stringify({payloadType:CTRADER_OPEN_API_PAYLOAD.SPOT_EVENT,payload:{ctidTraderAccountId:accountId,symbolId:1,bid:110000,ask:110010,timestamp:1700000000000}})});},0);
 }
 close(){this.readyState=3;this.emit("close",{});}
}
const options={clientId:"client-id",clientSecret:"client-secret",accessToken:"access-token",accountId:"1234567890123",timeoutMs:1000,now:()=>1700000000000};
test("performs demo-only app auth, account discovery, account auth and read-only reconciliation",async()=>{
 let socket:FakeSocket|undefined;const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>socket=new FakeSocket()});
 const snapshot=await c.connectAndReconcile();
 assert.equal(snapshot.environment,"DEMO");assert.equal(snapshot.authenticated,true);assert.equal(snapshot.permissionScope,"SCOPE_VIEW");assert.deepEqual(snapshot.positions,[]);assert.deepEqual(snapshot.pendingOrders,[]);assert.equal(snapshot.observedAt,1700000000000);
 assert.deepEqual(socket?.sent.map(x=>x.payloadType),[2100,2149,2102,2121,2124]);
 const authPayload=socket?.sent[2]?.payload as Record<string,unknown>;const traderPayload=socket?.sent[3]?.payload as Record<string,unknown>;const reconcilePayload=socket?.sent[4]?.payload as Record<string,unknown>;
 assert.equal(typeof authPayload.ctidTraderAccountId,"number");assert.equal(authPayload.ctidTraderAccountId,1234567890123);
 assert.equal(typeof traderPayload.ctidTraderAccountId,"number");assert.equal(typeof reconcilePayload.ctidTraderAccountId,"number");c.close();
});
test("rejects an account-auth response for a different account",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket("wrong-account")});
 await assert.rejects(()=>c.connectAndReconcile(),(e:unknown)=>e instanceof CTraderOpenApiError&&e.category==="ACCOUNT_MISMATCH");
});
test("rejects malformed broker reconciliation rather than substituting empty positions",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket("malformed-reconcile")});
 await assert.rejects(()=>c.connectAndReconcile(),(e:unknown)=>e instanceof CTraderOpenApiError&&e.category==="INVALID_RESPONSE");
});
test("refuses account identifiers that cannot be represented exactly",()=>{
 assert.throws(()=>new CTraderDemoReadOnlyClient({...options,accountId:"9007199254740992"}),CTraderOpenApiError);
});
test("exchanges OAuth authorization codes using server-side credentials and validates response",async()=>{
 let seen:URL|undefined;
 const tokens=await exchangeCTraderOAuthToken({clientId:"app-id",clientSecret:"app-secret",grantType:"authorization_code",code:"one-time-code",redirectUri:"https://sentinel.example/callback",fetchImpl:async(input)=>{seen=new URL(String(input));return new Response(JSON.stringify({accessToken:"access",refreshToken:"refresh",expiresIn:2628000}),{status:200});}});
 assert.equal(tokens.accessToken,"access");assert.equal(seen?.searchParams.get("grant_type"),"authorization_code");assert.equal(seen?.searchParams.get("redirect_uri"),"https://sentinel.example/callback");
});
test("uses POST for cTrader refresh-token exchange",async()=>{
 let method="";await exchangeCTraderOAuthToken({clientId:"app-id",clientSecret:"app-secret",grantType:"refresh_token",refreshToken:"refresh-token",fetchImpl:async(_input,init)=>{method=String(init?.method);return new Response(JSON.stringify({accessToken:"new-access",refreshToken:"new-refresh",expiresIn:2628000}),{status:200});}});assert.equal(method,"POST");
});
test("rejects OAuth responses missing refresh credentials",async()=>{
 await assert.rejects(()=>exchangeCTraderOAuthToken({clientId:"app-id",clientSecret:"app-secret",grantType:"refresh_token",refreshToken:"refresh",fetchImpl:async()=>new Response(JSON.stringify({accessToken:"access",expiresIn:10}),{status:200})}),CTraderOpenApiError);
});

test("discovers broker symbols and receives normalized read-only bid/ask spot events",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket()});
 await c.connectAndReconcile();
 const symbols=await c.listSymbols();
 assert.deepEqual(symbols.map(s=>s.symbolName),["EURUSD","GBPUSD"]);
 assert.equal(symbols[0].enabled,true);assert.equal(symbols[1].enabled,false);
 let quote:unknown;
 await c.subscribeToSpots([1],q=>{quote=q;});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(quote,{accountId:"1234567890123",symbolId:1,bid:1.1,ask:1.1001,timestamp:1700000000000,receivedAt:1700000000000});
 c.close();
});
test("does not allow symbol discovery or quote subscriptions before account authentication",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket()});
 await assert.rejects(()=>c.listSymbols(),CTraderOpenApiError);
 await assert.rejects(()=>c.subscribeToSpots([1],()=>{}),CTraderOpenApiError);
 c.close();
});

test("ignores spot events for symbols that were not subscribed",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket()});
 await c.connectAndReconcile();
 let delivered=false;
 await c.subscribeToSpots([2],()=>{delivered=true;});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(delivered,false);
 c.close();
});
test("clears authenticated and subscription state when the socket closes",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket()});
 await c.connectAndReconcile();
 c.close();
 await assert.rejects(()=>c.listSymbols(),CTraderOpenApiError);
 await assert.rejects(()=>c.subscribeToSpots([1],()=>{}),CTraderOpenApiError);
});

test("reads one fresh broker quote inside a bounded demo session",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket()});
 await c.connectAndReconcile();
 const quote=await c.readFreshSpotQuote(1,5000);
 assert.equal(quote.symbolId,1);
 assert.equal(quote.bid,1.1);
 assert.equal(quote.ask,1.1001);
 assert.equal(quote.accountId,options.accountId);
 c.close();
});
test("rejects a disabled symbol before subscribing to its prices",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket()});
 await c.connectAndReconcile();
 await assert.rejects(()=>c.readFreshSpotQuote(2,5000),(e:unknown)=>e instanceof CTraderOpenApiError&&e.category==="CONFIGURATION");
 c.close();
});


test("discovers only explicitly OAuth-granted cTrader accounts without authenticating a selected account",async()=>{
 let socket:FakeSocket|undefined;
 const client=new CTraderDemoReadOnlyClient({clientId:"client-id",clientSecret:"client-secret",accessToken:"access-token",timeoutMs:1000,now:()=>1700000000000,socketFactory:()=>socket=new FakeSocket()});
 const accounts=await client.discoverGrantedAccounts();
 assert.deepEqual(accounts,[{ctidTraderAccountId:"1234567890123",isLive:false}]);
 assert.deepEqual(socket?.sent.map(x=>x.payloadType),[2100,2149]);
});


test("rejects a cTrader OAuth grant with trading scope on the read-only quote connector",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket("trade-scope")});
 await assert.rejects(()=>c.connectAndReconcile(),(e:unknown)=>e instanceof CTraderOpenApiError&&e.category==="AUTHENTICATION");
});
test("rejects a cTrader account whose demo/live environment is not explicitly supplied",async()=>{
 const c=new CTraderDemoReadOnlyClient({...options,socketFactory:()=>new FakeSocket("missing-environment")});
 await assert.rejects(()=>c.connectAndReconcile(),(e:unknown)=>e instanceof CTraderOpenApiError&&e.category==="ACCOUNT_MISMATCH");
});
