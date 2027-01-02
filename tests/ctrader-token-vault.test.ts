import test from "node:test";
import assert from "node:assert/strict";
import { CTraderTokenVault } from "../src/execution/ctrader-token-vault.ts";

class MemoryStorage {
  values=new Map<string,unknown>();
  async get<T>(key:string):Promise<T|undefined>{return this.values.get(key) as T|undefined;}
  async put<T>(key:string,value:T):Promise<void>{this.values.set(key,value);}
}
const response=(accessToken:string,refreshToken:string,expiresIn=3600)=>new Response(JSON.stringify({accessToken,refreshToken,expiresIn}),{status:200,headers:{"content-type":"application/json"}});

test("cTrader token vault persists rotated refresh token before returning access token",async()=>{
 const storage=new MemoryStorage();const vault=new CTraderTokenVault({storage},{});
 const original=globalThis.fetch;let requestUrl="";
 globalThis.fetch=async(input)=>{requestUrl=String(input);return response("access-2","refresh-2");};
 try{
  const result=await vault.getValidTokens("app","secret","refresh-1",1_000_000);
  assert.equal(result.accessToken,"access-2");assert.equal(result.expiresAt,4_600_000);
  assert.match(requestUrl,/grant_type=refresh_token/);
  const stored=await storage.get<{refreshToken:string;accessToken:string}>("token_bundle");
  assert.equal(stored?.refreshToken,"refresh-2");assert.equal(stored?.accessToken,"access-2");
  assert.deepEqual(await vault.getStatus(1_000_001),{configured:true,expiresAt:4_600_000,refreshRequired:false});
 }finally{globalThis.fetch=original;}
});

test("cTrader token vault coalesces concurrent refreshes so rotated tokens cannot race",async()=>{
 const storage=new MemoryStorage();const vault=new CTraderTokenVault({storage},{});
 const original=globalThis.fetch;let calls=0;let release:(value:Response)=>void=()=>{};
 globalThis.fetch=async()=>{calls++;return await new Promise<Response>(resolve=>{release=resolve;});};
 try{
  const a=vault.getValidTokens("app","secret","refresh-1",2_000_000);
  const b=vault.getValidTokens("app","secret","refresh-1",2_000_000);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(calls,1);
  release(response("access-3","refresh-3"));
  const [one,two]=await Promise.all([a,b]);
  assert.equal(one.accessToken,"access-3");assert.equal(two.accessToken,"access-3");
  const stored=await storage.get<{refreshToken:string}>("token_bundle");
  assert.equal(stored?.refreshToken,"refresh-3");
 }finally{globalThis.fetch=original;}
});

test("cTrader token vault never overwrites durable tokens when provider refresh fails",async()=>{
 const storage=new MemoryStorage();
 await storage.put("token_bundle",{accessToken:"old-access",refreshToken:"old-refresh",expiresAt:0,updatedAt:0});
 const vault=new CTraderTokenVault({storage},{});
 const original=globalThis.fetch;globalThis.fetch=async()=>new Response("denied",{status:401});
 try{
  await assert.rejects(vault.getValidTokens("app","secret","bootstrap",3_000_000));
  const stored=await storage.get<{refreshToken:string}>("token_bundle");
  assert.equal(stored?.refreshToken,"old-refresh");
 }finally{globalThis.fetch=original;}
});
