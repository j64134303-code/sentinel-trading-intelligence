import test from "node:test";
import assert from "node:assert/strict";
import { scanOpportunity, type Candle } from "../src/market/opportunity-scanner.ts";

function risingCandles(): Candle[] {
  const result:Candle[]=[];
  const base=Date.parse("2026-12-30T00:00:00Z");
  for(let i=0;i<35;i++){
    const close=1+i*0.001;
    result.push({time:new Date(base+i*60_000).toISOString(),open:close-0.0002,low:close-0.0004,high:close+0.0004,close});
  }
  const last=result[result.length-1]!;
  last.high=last.close+0.001;
  last.close=last.high;
  last.open=last.close-0.0003;
  return result;
}
const now=Date.parse("2026-12-31T00:00:00Z");
const quote={instrument:"EUR_USD",time:new Date(now).toISOString(),bid:1.0350,ask:1.0351,tradeable:true};

test("scanner fails closed on insufficient candles",()=>{
  assert.equal(scanOpportunity(quote,[],now).decision,"NO_TRADE");
});
test("scanner rejects stale quotes and wide spreads",()=>{
  assert.equal(scanOpportunity({...quote,time:"2026-12-30T00:00:00Z"},risingCandles(),now).decision,"NO_TRADE");
  assert.equal(scanOpportunity({...quote,ask:1.04},risingCandles(),now).decision,"NO_TRADE");
});
test("scanner rejects malformed candles and invalid risk configuration",()=>{
  const bad=risingCandles();bad[4]!.high=0;
  assert.equal(scanOpportunity(quote,bad,now).decision,"NO_TRADE");
  assert.equal(scanOpportunity(quote,risingCandles(),now,{targetRiskMultiple:1,minRiskReward:2}).decision,"NO_TRADE");
});
test("scanner never claims probability and emits WATCH only with explicit setup levels",()=>{
  const result=scanOpportunity(quote,risingCandles(),now,{maxSpreadBps:20});
  if(result.decision!=="NO_TRADE"){
    assert.equal(result.decision,"WATCH");
    assert.ok(result.stopLoss>0);
    assert.ok(result.takeProfit>result.entry);
    assert.ok(result.riskReward>=2);
    assert.ok(!("probability" in result));
  }
});
test("scanner rejects non-tradeable symbols",()=>{
  assert.equal(scanOpportunity({...quote,tradeable:false},risingCandles(),now).decision,"NO_TRADE");
});
