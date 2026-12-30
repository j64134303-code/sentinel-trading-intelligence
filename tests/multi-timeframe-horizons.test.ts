import test from "node:test";
import assert from "node:assert/strict";
import {assessMultiTimeframe,type SupportedTimeframe} from "../src/market/multi-timeframe.ts";
import type {Candle} from "../src/contracts/trading.ts";

const now=1_800_000_000_000;
function candles(step:number):Candle[]{
 return Array.from({length:40},(_,i)=>{const close=100+i*0.1;return {time:now-(39-i)*step,open:close-0.05,high:close+0.1,low:close-0.1,close,volume:1000+i};});
}
test("multi-timeframe engine accepts minute, hourly, daily, weekly, monthly and yearly series",()=>{
 const frames:SupportedTimeframe[]=["M1","M4","M5","M15","M30","H1","H2","H4","H8","D1","W1","MN1","Y1"];
 const steps:Record<SupportedTimeframe,number>={M1:60_000,M2:120_000,M3:180_000,M4:240_000,M5:300_000,M10:600_000,M15:900_000,M30:1_800_000,H1:3_600_000,H2:7_200_000,H4:14_400_000,H8:28_800_000,D1:86_400_000,W1:604_800_000,MN1:2_678_400_000,Y1:31_536_000_000};
 const result=assessMultiTimeframe(frames.map(timeframe=>({timeframe,candles:candles(steps[timeframe])})),{now,minimumBars:30});
 assert.equal(result.views.length,frames.length);
 assert.deepEqual(result.views.map(x=>x.timeframe),frames);
});
test("monthly and yearly candles are subject to freshness checks",()=>{
 const result=assessMultiTimeframe([{timeframe:"MN1",candles:candles(2_678_400_000)}],{now:now+2_000,maxLatestBarAgeMs:1000});
 assert.equal(result.alignment,"INSUFFICIENT");
 assert.ok(result.reasons.some(x=>x.includes("stale")));
});
