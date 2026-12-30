import test from "node:test";
import assert from "node:assert/strict";
import { estimatePairCorrelation, type ReturnObservation } from "../src/portfolio/correlation.ts";

const asOf=1_800_000_000_000;
const policy={minSamples:5,maxObservationAgeMs:60_000,maxObservationsPerSeries:100};
const times=Array.from({length:8},(_,i)=>asOf-7_000+i*1_000);
const a: ReturnObservation[]=times.map((timestamp,i)=>({timestamp,returnPct:i-3}));
const positive: ReturnObservation[]=times.map((timestamp,i)=>({timestamp,returnPct:(i-3)*2}));
const inverse: ReturnObservation[]=times.map((timestamp,i)=>({timestamp,returnPct:(3-i)*4}));

test("estimates near-perfect positive and negative correlations from aligned returns",()=>{
 const pos=estimatePairCorrelation({symbol:"EURUSD",observations:a},{symbol:"GBPUSD",observations:positive},asOf,policy);
 const neg=estimatePairCorrelation({symbol:"EURUSD",observations:a},{symbol:"USDJPY",observations:inverse},asOf,policy);
 assert.equal(pos.status,"ESTIMATED");
 assert.ok(pos.status==="ESTIMATED" && pos.correlation>.999);
 assert.ok(neg.status==="ESTIMATED" && neg.correlation<-.999);
});

test("does not interpolate or forward-fill asynchronous timestamps",()=>{
 const sparse=positive.filter((_,i)=>i%2===0);
 const result=estimatePairCorrelation({symbol:"A",observations:a},{symbol:"B",observations:sparse},asOf,policy);
 assert.equal(result.status,"UNAVAILABLE");
});

test("rejects stale, future-dated, duplicate and non-finite observations",()=>{
 const stale=a.map(x=>({...x,timestamp:x.timestamp-100_000}));
 const future=a.map((x,i)=>i===7?{...x,timestamp:asOf+1}:x);
 const duplicate=a.map((x,i)=>i===7?{...x,timestamp:a[6].timestamp}:x);
 const invalid=a.map((x,i)=>i===2?{...x,returnPct:Number.NaN}:x);
 for(const series of [stale,future,duplicate,invalid]){
  assert.equal(estimatePairCorrelation({symbol:"A",observations:series},{symbol:"B",observations:positive},asOf,policy).status,"UNAVAILABLE");
 }
});

test("zero-variance series and insufficient history cannot create a correlation",()=>{
 const flat=times.map(timestamp=>({timestamp,returnPct:0}));
 assert.equal(estimatePairCorrelation({symbol:"A",observations:flat},{symbol:"B",observations:positive},asOf,policy).status,"UNAVAILABLE");
 assert.equal(estimatePairCorrelation({symbol:"A",observations:a.slice(0,3)},{symbol:"B",observations:positive.slice(0,3)},asOf,policy).status,"UNAVAILABLE");
});

test("invalid limits, duplicate symbols and oversized inputs fail closed",()=>{
 assert.equal(estimatePairCorrelation({symbol:"A",observations:a},{symbol:"A",observations:positive},asOf,policy).status,"UNAVAILABLE");
 assert.equal(estimatePairCorrelation({symbol:"A",observations:a},{symbol:"B",observations:positive},asOf,{...policy,minSamples:1}).status,"UNAVAILABLE");
 assert.equal(estimatePairCorrelation({symbol:"A",observations:[...a,...a]},{symbol:"B",observations:positive},asOf,policy).status,"UNAVAILABLE");
});
