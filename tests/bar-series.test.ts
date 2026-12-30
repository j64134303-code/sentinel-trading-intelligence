import test from "node:test";
import assert from "node:assert/strict";
import { assessBarSeries } from "../src/market/bar-series.ts";
const bars = Array.from({length:5},(_,i)=>({time:1_800_000_000_000+i*60_000,open:100,high:101,low:99,close:100.5}));
test("accepts contiguous interval-aligned bars",()=>assert.equal(assessBarSeries(bars,{intervalMs:60_000,maxGapIntervals:0,allowSessionGaps:false}).valid,true));
test("detects missing historical intervals",()=>{
 const result=assessBarSeries([bars[0],bars[1],bars[3],bars[4]],{intervalMs:60_000,maxGapIntervals:0,allowSessionGaps:false});
 assert.equal(result.valid,false); assert.deepEqual(result.missingIntervals,[1]);
});
test("flags possible session gaps instead of inventing bars",()=>{
 const result=assessBarSeries([bars[0],bars[1],bars[3]],{intervalMs:60_000,maxGapIntervals:0,allowSessionGaps:true});
 assert.equal(result.valid,true); assert.ok(result.warnings.length>0);
});
test("rejects misaligned timestamps and malformed OHLC",()=>{
 const result=assessBarSeries([{...bars[0],time:bars[0].time+1},{...bars[1],high:90}],{intervalMs:60_000,maxGapIntervals:0,allowSessionGaps:false});
 assert.equal(result.valid,false);
});
