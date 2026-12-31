import test from "node:test";
import assert from "node:assert/strict";
import { validateSystemTradeBinding, type SystemTradeBinding, type SystemTradePolicy } from "../src/execution/system-trade-binding.ts";

const trade: SystemTradeBinding = {
  tradeId:"trade-1",systemId:"trend-system",systemVersion:"1.2.0",strategyId:"ema-breakout",
  strategyVersion:"3.1.0",accountId:"demo-1",accountSystemId:"trend-system",accountMode:"DEMO",
  requestedMode:"DEMO",market:"FOREX",instrument:"EUR_USD",timeframe:"M5",riskProfileId:"trend-risk",
  riskProfileSystemId:"trend-system",signalSystemId:"trend-system",signalStrategyId:"ema-breakout",
  signalStrategyVersion:"3.1.0"
};
const policy: SystemTradePolicy = {
  systemId:"trend-system",systemVersion:"1.2.0",strategyId:"ema-breakout",strategyVersion:"3.1.0",
  accountId:"demo-1",accountSystemId:"trend-system",accountMode:"DEMO",allowedMarkets:["FOREX"],
  allowedInstruments:["EUR_USD"],allowedTimeframes:["M5"],riskProfileId:"trend-risk",
  riskProfileSystemId:"trend-system",strategyEnabled:true,strategyQuarantined:false,
  strategyStage:"DEMO",liveExecutionEnabled:false
};

test("matching system, strategy, account, market, timeframe and risk profile pass the identity gate",()=>{
  assert.equal(validateSystemTradeBinding(trade,policy).allowed,true);
});
test("another system's strategy or account cannot authorize this trade",()=>{
  const result=validateSystemTradeBinding({...trade,signalSystemId:"swing-system",accountSystemId:"swing-system"},{...policy});
  assert.equal(result.allowed,false);
  if(!result.allowed) assert.ok(result.reasons.some(x=>x.includes("Signal system")) && result.reasons.some(x=>x.includes("Account ownership")));
});
test("strategy version mismatch blocks stale signals",()=>{
  assert.equal(validateSystemTradeBinding({...trade,signalStrategyVersion:"2.0.0"},policy).allowed,false);
});
test("wrong market, instrument, timeframe or risk profile is blocked",()=>{
  for(const changed of [
    {...trade,market:"CRYPTO"}, {...trade,instrument:"GBP_USD"}, {...trade,timeframe:"H1"},
    {...trade,riskProfileId:"other-risk"}
  ]) assert.equal(validateSystemTradeBinding(changed,policy).allowed,false);
});
test("quarantined, disabled or unqualified strategies cannot trade",()=>{
  assert.equal(validateSystemTradeBinding(trade,{...policy,strategyQuarantined:true}).allowed,false);
  assert.equal(validateSystemTradeBinding(trade,{...policy,strategyEnabled:false}).allowed,false);
  assert.equal(validateSystemTradeBinding(trade,{...policy,strategyStage:"RESEARCH"}).allowed,false);
});
test("live accounts remain recommendation-only in Phase 1",()=>{
  const liveTrade={...trade,accountMode:"LIVE_READ_ONLY" as const,requestedMode:"LIVE_READ_ONLY" as const};
  const livePolicy={...policy,accountMode:"LIVE_READ_ONLY" as const};
  const result=validateSystemTradeBinding(liveTrade,livePolicy);
  assert.equal(result.allowed,false);
  if(!result.allowed) assert.ok(result.reasons.some(x=>x.includes("read-only")));
});
test("no system can enable live execution during Phase 1",()=>{
  const liveTrade={...trade,accountMode:"LIVE_EXECUTION" as const,requestedMode:"LIVE_EXECUTION" as const};
  const livePolicy={...policy,accountMode:"LIVE_EXECUTION" as const,liveExecutionEnabled:true};
  assert.equal(validateSystemTradeBinding(liveTrade,livePolicy).allowed,false);
});
test("malformed identity data fails closed",()=>{
  assert.equal(validateSystemTradeBinding({...trade,systemId:" "},policy).allowed,false);
  assert.equal(validateSystemTradeBinding(trade,undefined as unknown as SystemTradePolicy).allowed,false);
});
