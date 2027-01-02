import test from "node:test";
import assert from "node:assert/strict";
import { assessStrategyPerformance, type PerformanceTrade } from "../src/backtesting/performance.ts";
const policy={minimumTrades:3,maximumTrades:100,minimumEquity:100,maxDrawdownPct:20};
const trades:PerformanceTrade[]=[
 {id:"1",entryTime:1,exitTime:2,grossPnl:12,costs:2,netPnl:10},
 {id:"2",entryTime:3,exitTime:4,grossPnl:-7,costs:1,netPnl:-8},
 {id:"3",entryTime:5,exitTime:6,grossPnl:8,costs:2,netPnl:6}
];
test("reports net performance after costs and benchmark excess return",()=>{
 const r=assessStrategyPerformance({initialEquity:1000,trades,policy,benchmark:{id:"cash",returnPct:0.2}});
 assert.equal(r.status,"PASS"); assert.equal(r.netPnl,8); assert.equal(r.totalCosts,5);
 assert.equal(r.tradeCount,3); assert.equal(r.profitFactor,2); assert.ok(Math.abs((r.benchmark?.excessReturnPct ?? 0)-0.6)<1e-10);
 assert.ok(r.winRateWilson95Pct && r.winRateWilson95Pct.lower<r.winRatePct && r.winRateWilson95Pct.upper>r.winRatePct);
 assert.equal(r.isTradeInstruction,false);
});
test("insufficient sample is inconclusive, not a pass",()=>{
 const r=assessStrategyPerformance({initialEquity:1000,trades:trades.slice(0,2),policy});
 assert.equal(r.status,"INCONCLUSIVE");
});
test("drawdown breach fails and includes costs in the equity curve",()=>{
 const bad=[...trades,{id:"4",entryTime:7,exitTime:8,grossPnl:-250,costs:0,netPnl:-250}];
 assert.equal(assessStrategyPerformance({initialEquity:1000,trades:bad,policy}).status,"FAIL");
});
test("rejects duplicate IDs, overlapping chronology, invalid costs and inconsistent P&L",()=>{
 const cases=[
  [trades[0],trades[0]],
  [trades[0],{...trades[1],entryTime:1.5}],
  [{...trades[0],costs:-1}],
  [{...trades[0],netPnl:999}]
 ];
 for(const history of cases) assert.equal(assessStrategyPerformance({initialEquity:1000,trades:history,policy}).status,"FAIL");
});
test("rejects malformed benchmark and oversized history",()=>{
 assert.equal(assessStrategyPerformance({initialEquity:1000,trades,policy,benchmark:{id:"",returnPct:0}}).status,"FAIL");
 assert.equal(assessStrategyPerformance({initialEquity:1000,trades:Array.from({length:101},(_,i)=>({...trades[0],id:String(i),entryTime:i*2,exitTime:i*2+1})),policy}).status,"FAIL");
});
test("flat or zero-trade histories never invent Sharpe or Sortino",()=>{
 const r=assessStrategyPerformance({initialEquity:1000,trades:[],policy});
 assert.equal(r.status,"INCONCLUSIVE");assert.equal(r.sharpePerTrade,null);assert.equal(r.sortinoPerTrade,null);
});

test("labels trade-close drawdown as distinct from intratrade floating drawdown",()=>{
 const r=assessStrategyPerformance({initialEquity:1000,trades,policy});
 assert.ok(r.limitations.some(x=>x.includes("does not capture intratrade floating losses")));
});
