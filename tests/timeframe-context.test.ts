import test from "node:test";
import assert from "node:assert/strict";
import {assessTimeframeContext} from "../src/market/timeframe-context.ts";
import type {AlignmentResult,SupportedTimeframe,TimeframeView} from "../src/market/multi-timeframe.ts";
const view=(timeframe:SupportedTimeframe,bias:TimeframeView["bias"])=>({timeframe,bias,regime:"TRENDING",structure:{} as never}) as TimeframeView;
const alignment=(views:TimeframeView[])=>({views,alignment:"BULLISH",score:1,reasons:[]} as AlignmentResult);
const policy={minimumHigherTimeframes:2,minimumDirectionalAgreement:0.7,allowCountertrend:false,maximumHigherTimeframeDisagreement:0.25};
test("lower timeframe execution receives higher timeframe trend context",()=>{
 const result=assessTimeframeContext(alignment([view("M5","BULLISH"),view("H1","BULLISH"),view("H4","BULLISH"),view("D1","BULLISH")]),"M5",policy);
 assert.equal(result.context,"WITH_TREND");assert.equal(result.higherTimeframeBias,"BULLISH");assert.equal(result.readyForReview,true);assert.equal(result.orderAuthorised,false);
});
test("countertrend execution is identified and withheld by default",()=>{
 const result=assessTimeframeContext(alignment([view("M5","BEARISH"),view("H1","BULLISH"),view("H4","BULLISH"),view("D1","BULLISH")]),"M5",policy);
 assert.equal(result.context,"COUNTERTREND");assert.equal(result.readyForReview,false);
});
test("conflicting higher timeframes cannot be hidden by a majority label",()=>{
 const result=assessTimeframeContext(alignment([view("M15","BULLISH"),view("H1","BULLISH"),view("H4","BEARISH"),view("D1","BULLISH")]),"M15",{...policy,maximumHigherTimeframeDisagreement:0});
 assert.equal(result.context,"CONFLICTED");assert.equal(result.readyForReview,false);
});
test("missing execution timeframe fails closed",()=>{
 const result=assessTimeframeContext(alignment([view("H1","BULLISH"),view("H4","BULLISH")]),"M5",policy);
 assert.equal(result.readyForReview,false);assert.equal(result.orderAuthorised,false);
});
test("hourly to yearly hierarchy is handled",()=>{
 const result=assessTimeframeContext(alignment([view("H1","BULLISH"),view("D1","BULLISH"),view("W1","BULLISH"),view("MN1","BULLISH"),view("Y1","BULLISH")]),"H1",policy);
 assert.deepEqual(result.higherTimeframes,["D1","W1","MN1","Y1"]);assert.equal(result.readyForReview,true);
});
