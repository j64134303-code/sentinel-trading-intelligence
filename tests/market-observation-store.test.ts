import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/cloudflare/worker.ts";
import { MarketObservationStore } from "../src/cloudflare/market-observation-store.ts";

const env={SENTINEL_API_ACCESS_TOKEN:"sentinel-test-token-that-is-longer-than-32-chars"};

test("observation store rejects invalid prices and persists ordered midpoint observations",async()=>{
 const data=new Map<string,unknown>();
 const storage={
  async put<T>(key:string,value:T){data.set(key,value);},
  async delete(key:string){return data.delete(key);},
  async list<T>(options?:{prefix?:string;limit?:number;reverse?:boolean}){
   let entries=[...data.entries()].filter(([k])=>!options?.prefix||k.startsWith(options.prefix)).sort(([a],[b])=>a.localeCompare(b));
   if(options?.reverse)entries.reverse();if(options?.limit)entries=entries.slice(0,options.limit);
   return new Map(entries) as Map<string,T>;
  }
 };
 const store=new MarketObservationStore({storage},{});
 const bad=await store.fetch(new Request("https://store.test/observations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({instrument:"EUR/USD",providerId:"twelve-data",independenceGroup:"twelve-data-aggregated",midpoint:-1,eventAt:1,receivedAt:1,priceType:"AGGREGATED_MIDPOINT"})}));
 assert.equal(bad.status,400);
 for(let i=1;i<=3;i++){
  const response=await store.fetch(new Request("https://store.test/observations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({instrument:"EUR/USD",providerId:"twelve-data",independenceGroup:"twelve-data-aggregated",midpoint:1.1+i/10000,eventAt:1000*i,receivedAt:1000*i,priceType:"AGGREGATED_MIDPOINT"})}));
  assert.equal(response.status,200);
 }
 const result=await store.fetch(new Request("https://store.test/observations?symbol=EUR%2FUSD"));
 const body=await result.json() as {status:string;executionEligible:boolean;count:number;observations:Array<{eventAt:number}>};
 assert.equal(body.status,"RESEARCH_ONLY");assert.equal(body.executionEligible,false);assert.equal(body.count,3);
 assert.deepEqual(body.observations.map(x=>x.eventAt),[1000,2000,3000]);
});

test("scheduled collector does nothing when feed credentials or storage are missing",async()=>{
 let waits=0;
 await worker.scheduled?.({},env,{waitUntil(){waits++;}});
 assert.equal(waits,0);
});

test("scheduled collector stores fresh midpoint observations for the configured watchlist",async()=>{
 const stored:unknown[]=[];
 const ns={idFromName:(name:string)=>name,get:()=>({async fetch(request:Request){
  stored.push(await request.json());return Response.json({stored:true});
 }})};
 const original=globalThis.fetch;
 globalThis.fetch=async(input)=>{
  const url=new URL(String(input));const symbol=url.searchParams.get("symbol")!;
  return new Response(JSON.stringify({symbol,datetime:new Date().toISOString().replace("T"," ").slice(0,19),close:"1.10025"}),{status:200});
 };
 try{
  let task:Promise<unknown>|undefined;
  await worker.scheduled?.({}, {...env,TWELVE_DATA_API_KEY:"test-twelve-data-key",SENTINEL_MARKET_OBSERVATIONS:ns},{waitUntil(p){task=p;}});
  assert.ok(task);await task;
  assert.equal(stored.length,3);
  assert.equal(stored.every(x=>(x as {priceType:string}).priceType==="AGGREGATED_MIDPOINT"),true);
 }finally{globalThis.fetch=original;}
});
