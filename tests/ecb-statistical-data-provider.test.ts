import test from "node:test";
import assert from "node:assert/strict";
import {EcbDataApiError,EcbStatisticalDataProvider} from "../src/market/ecb-statistical-data-provider.ts";
const csv=(body:string,status=200)=>new Response(body,{status,headers:{"content-type":"text/csv"}});
test("ECB adapter reads official statistical observations and marks revised history unsafe for point-in-time use",async()=>{
 let requested="";const now=1_800_000_000_000;
 const p=new EcbStatisticalDataProvider({fetchImpl:async(input,init)=>{requested=String(input);assert.equal(init?.method,"GET");return csv("KEY,TIME_PERIOD,OBS_VALUE,OBS_STATUS\nD.U2.EUR,2026-01,2.4,A\nD.U2.EUR,2026-02,2.5,A\n");}});
 const xs=await p.observations("ICP","M.U2.N.000000.4.ANR",12,now);
 assert.equal(xs.length,2);assert.equal(xs[1]!.value,2.5);assert.equal(xs[0]!.retrievedAt,now);
 assert.equal(xs[0]!.vintageMode,"LATEST_REVISED");assert.equal(xs[0]!.pointInTimeSafe,false);
 assert.ok(requested.includes("format=csvdata"));assert.ok(requested.includes("lastNObservations=12"));
});
test("ECB adapter rejects invalid request before making a network call",async()=>{
 let calls=0;const p=new EcbStatisticalDataProvider({fetchImpl:async()=>{calls++;return csv("");}});
 await assert.rejects(()=>p.observations("../bad","x",12),(e:unknown)=>e instanceof EcbDataApiError&&e.category==="INVALID_REQUEST");
 assert.equal(calls,0);
});
test("ECB adapter rejects malformed, duplicate and non-numeric observations",async()=>{
 const invalid=["KEY,TIME_PERIOD,OBS_VALUE\na,2026-01,2\na,2026-01,3","KEY,TIME_PERIOD,OBS_VALUE\na,2026-01,not-a-number","KEY,OBS_VALUE\na,2"];
 for(const body of invalid){const p=new EcbStatisticalDataProvider({fetchImpl:async()=>csv(body)});await assert.rejects(()=>p.observations("ICP","SERIES",10));}
});
test("ECB adapter fails closed on provider quota and service failures",async()=>{
 const limited=new EcbStatisticalDataProvider({fetchImpl:async()=>csv("",429)});
 await assert.rejects(()=>limited.observations("ICP","SERIES",10),(e:unknown)=>e instanceof EcbDataApiError&&e.category==="RATE_LIMITED");
 const down=new EcbStatisticalDataProvider({fetchImpl:async()=>csv("",503)});
 await assert.rejects(()=>down.observations("ICP","SERIES",10),(e:unknown)=>e instanceof EcbDataApiError&&e.category==="UNAVAILABLE");
});
