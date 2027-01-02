import test from "node:test";
import assert from "node:assert/strict";
import { CTraderTokenVault } from "../src/execution/ctrader-token-vault.ts";

class MemoryStorage {
  values=new Map<string,unknown>();
  async get<T>(key:string):Promise<T|undefined>{return this.values.get(key) as T|undefined;}
  async put<T>(key:string,value:T):Promise<void>{this.values.set(key,value);}
  async delete(key:string):Promise<boolean>{return this.values.delete(key);}
}
const response=(accessToken:string,refreshToken:string,expiresIn=3600)=>new Response(JSON.stringify({accessToken,refreshToken,expiresIn}),{status:200,headers:{"content-type":"application/json"}});
const redirectUri="https://sentinel.example.workers.dev/market/ctrader/oauth/callback";

test("cTrader OAuth state is random, short-lived and tied to the exact registered callback",async()=>{
 const storage=new MemoryStorage();const vault=new CTraderTokenVault({storage},{});
 const one=await vault.beginAuthorization(redirectUri,1000);
 const two=await vault.beginAuthorization(redirectUri,1000);
 assert.equal(one.length,64);assert.notEqual(one,two);
 await assert.rejects(vault.beginAuthorization("http://sentinel.test/market/ctrader/oauth/callback",1000));
});

test("cTrader OAuth callback exchanges code and securely persists initial tokens",async()=>{
 const storage=new MemoryStorage();const vault=new CTraderTokenVault({storage},{});
 const state=await vault.beginAuthorization(redirectUri,1_000_000);
 const original=globalThis.fetch;let requestUrl="";
 globalThis.fetch=async(input,init)=>{requestUrl=String(input);assert.equal(init?.method,"GET");return response("initial-access","initial-refresh",3600);};
 try{
  const result=await vault.completeAuthorization({code:"one-time-code",state,redirectUri,clientId:"app-id",clientSecret:"app-secret"},1_000_000);
  assert.deepEqual(result,{connected:true,expiresAt:4_600_000});
  const request=new URL(requestUrl);
  assert.equal(request.searchParams.get("grant_type"),"authorization_code");
  assert.equal(request.searchParams.get("code"),"one-time-code");
  assert.equal(request.searchParams.get("redirect_uri"),redirectUri);
  const stored=await storage.get<{accessToken:string;refreshToken:string}>("token_bundle");
  assert.equal(stored?.accessToken,"initial-access");assert.equal(stored?.refreshToken,"initial-refresh");
 }finally{globalThis.fetch=original;}
});

test("cTrader OAuth state is single-use and rejected after expiry or redirect mismatch",async()=>{
 const storage=new MemoryStorage();const vault=new CTraderTokenVault({storage},{});
 const state=await vault.beginAuthorization(redirectUri,1_000);
 await assert.rejects(vault.completeAuthorization({code:"code",state,redirectUri:"https://other.example/market/ctrader/oauth/callback",clientId:"app",clientSecret:"secret"},2_000));
 await assert.rejects(vault.completeAuthorization({code:"code",state,redirectUri,clientId:"app",clientSecret:"secret"},700_000));
 const state2=await vault.beginAuthorization(redirectUri,1_000_000);
 const original=globalThis.fetch;globalThis.fetch=async()=>response("access","refresh");
 try{
  await vault.completeAuthorization({code:"code",state:state2,redirectUri,clientId:"app",clientSecret:"secret"},1_001_000);
  await assert.rejects(vault.completeAuthorization({code:"code",state:state2,redirectUri,clientId:"app",clientSecret:"secret"},1_002_000));
 }finally{globalThis.fetch=original;}
});

test("cTrader token vault refreshes and persists the rotated refresh token before returning",async()=>{
 const storage=new MemoryStorage();const vault=new CTraderTokenVault({storage},{});
 const original=globalThis.fetch;let requestUrl="";
 await storage.put("token_bundle",{accessToken:"old-access",refreshToken:"old-refresh",expiresAt:0,updatedAt:0});
 globalThis.fetch=async(input)=>{requestUrl=String(input);return response("access-2","refresh-2");};
 try{
  const result=await vault.getValidTokens("app","secret",1_000_000);
  assert.equal(result.accessToken,"access-2");assert.equal(result.expiresAt,4_600_000);
  assert.match(requestUrl,/grant_type=refresh_token/);
  const stored=await storage.get<{refreshToken:string;accessToken:string}>("token_bundle");
  assert.equal(stored?.refreshToken,"refresh-2");assert.equal(stored?.accessToken,"access-2");
  assert.deepEqual(await vault.getStatus(1_000_001),{configured:true,expiresAt:4_600_000,refreshRequired:false});
 }finally{globalThis.fetch=original;}
});

test("cTrader token vault coalesces concurrent refreshes and preserves token rotation",async()=>{
 const storage=new MemoryStorage();const vault=new CTraderTokenVault({storage},{});
 await storage.put("token_bundle",{accessToken:"expired",refreshToken:"refresh-1",expiresAt:0,updatedAt:0});
 const original=globalThis.fetch;let calls=0;let release:(value:Response)=>void=()=>{};
 globalThis.fetch=async()=>{calls++;return await new Promise<Response>(resolve=>{release=resolve;});};
 try{
  const a=vault.getValidTokens("app","secret",2_000_000);
  const b=vault.getValidTokens("app","secret",2_000_000);
  await new Promise(resolve=>setTimeout(resolve,0));assert.equal(calls,1);
  release(response("access-3","refresh-3"));
  const [one,two]=await Promise.all([a,b]);
  assert.equal(one.accessToken,"access-3");assert.equal(two.accessToken,"access-3");
  const stored=await storage.get<{refreshToken:string}>("token_bundle");assert.equal(stored?.refreshToken,"refresh-3");
 }finally{globalThis.fetch=original;}
});

test("failed provider refresh never overwrites the last durable refresh token",async()=>{
 const storage=new MemoryStorage();await storage.put("token_bundle",{accessToken:"old-access",refreshToken:"old-refresh",expiresAt:0,updatedAt:0});
 const vault=new CTraderTokenVault({storage},{});const original=globalThis.fetch;globalThis.fetch=async()=>new Response("denied",{status:401});
 try{
  await assert.rejects(vault.getValidTokens("app","secret",3_000_000));
  const stored=await storage.get<{refreshToken:string}>("token_bundle");assert.equal(stored?.refreshToken,"old-refresh");
 }finally{globalThis.fetch=original;}
});


test("cTrader vault only selects an explicitly OAuth-granted demo account",async()=>{
 const storage=new MemoryStorage();const vault=new CTraderTokenVault({storage},{});
 await vault.saveGrantedAccounts([{ctidTraderAccountId:"1234567890123",isLive:false},{ctidTraderAccountId:"1234567890124",isLive:true}]);
 await assert.rejects(vault.selectDemoAccount("1234567890124"));
 await assert.rejects(vault.selectDemoAccount("1234567890125"));
 const selected=await vault.selectDemoAccount("1234567890123");
 assert.deepEqual(selected,{selected:true,accountId:"1234567890123"});
 assert.equal(await vault.getSelectedDemoAccount(),"1234567890123");
 await vault.saveGrantedAccounts([{ctidTraderAccountId:"1234567890124",isLive:true}]);
 assert.equal(await vault.getSelectedDemoAccount(),null);
});
