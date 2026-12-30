import test from "node:test";
import assert from "node:assert/strict";
import {assessAdaptiveRegime,type RegimePolicy} from "../src/market/adaptive-regime.ts";
const p:RegimePolicy={system:"FOREX",timeframe:"H1",fastEma:8,slowEma:21,atrPeriod:5,efficiencyLookback:8,volatilityLookback:30,minimumBars:40,volatilePercentile:0.9,maximumAtrToPrice:0.03,minimumTrendStrengthAtr:0.8,minimumEfficiencyRatio:0.45,maximumRangeEfficiencyRatio:0.2,maximumRangeTrendStrengthAtr:0.3};
function bars(kind:"trend"|"range"|"volatile"="trend"){return Array.from({length:80},(_,i)=>{const close=kind==="trend"?100+i*0.3:kind==="range"?100+Math.sin(i*2)*0.15:100+Math.sin(i*2)*i*0.08;const spread=kind==="volatile"?Math.max(0.1,i*0.02):0.1;return {time:i+1,open:close-0.02,high:close+spread,low:close-spread,close,volume:100+i};});}
test("adaptive regime identifies directional trends with ATR-normalised efficiency",()=>{const r=assessAdaptiveRegime(bars(),p);assert.equal(r.ready,true);assert.equal(r.regime,"TRENDING");assert.equal(r.direction,"UP");});
test("adaptive regime uses a timeframe/system-specific policy and identifies range",()=>{const r=assessAdaptiveRegime(bars("range"),p);assert.equal(r.ready,true);assert.equal(r.regime,"RANGING");});
test("malformed, stale-order and insufficient inputs fail closed",()=>{assert.equal(assessAdaptiveRegime(bars().slice(0,10),p).regime,"UNKNOWN");const bad=bars();bad[5]={...bad[5],time:bad[4].time};assert.equal(assessAdaptiveRegime(bad,p).ready,false);assert.equal(assessAdaptiveRegime(bars(),{...p,system:"CRYPTO",slowEma:3}).ready,false);});
test("all outputs are diagnostics, not trade authorisation",()=>{const r=assessAdaptiveRegime(bars(),p);assert.equal("orderSubmitted" in r,false);});
