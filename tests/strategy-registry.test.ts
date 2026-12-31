import test from "node:test";
import assert from "node:assert/strict";
import { canPromoteStrategy, promoteStrategy, type StrategyRecord } from "../src/strategy/registry.ts";

const base: StrategyRecord = {
  id:"eurusd-m5",version:"v3",stage:"WALK_FORWARD",markets:["EURUSD"],timeframes:["M5"],createdAt:100
};
test("cannot enter demo without a passing independent promotion gate",()=>{
  assert.equal(canPromoteStrategy(base,"DEMO"),false);
  assert.equal(canPromoteStrategy({...base,promotionGateStatus:"INCONCLUSIVE"},"DEMO"),false);
  assert.equal(canPromoteStrategy({...base,promotionGateStatus:"BLOCKED"},"DEMO"),false);
  assert.equal(canPromoteStrategy({...base,promotionGateStatus:"ELIGIBLE_FOR_DEMO"},"DEMO"),true);
});
test("demo promotion records the gated stage transition",()=>{
  const result=promoteStrategy({...base,promotionGateStatus:"ELIGIBLE_FOR_DEMO"},"DEMO");
  assert.equal(result.stage,"DEMO");
});
test("approved promotion still requires minimum measured performance",()=>{
  const demo: StrategyRecord={...base,stage:"DEMO",metrics:{trades:99,expectancyR:0.2,maxDrawdownPct:5,profitFactor:1.4}};
  assert.equal(canPromoteStrategy(demo,"APPROVED"),false);
  assert.equal(canPromoteStrategy({...demo,metrics:{...demo.metrics!,trades:100}},"APPROVED"),true);
});
