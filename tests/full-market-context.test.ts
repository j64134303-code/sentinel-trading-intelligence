import test from "node:test";
import assert from "node:assert/strict";
import { decideWithFullMarketContext } from "../src/decision/full-market-context.ts";

test("full market context gate fails closed when context is absent", () => {
  const result = decideWithFullMarketContext({} as never);
  assert.equal(result.status, "BLOCK");
  assert.equal(result.decision.verdict, "BLOCK");
  assert.equal(result.decision.orderSubmitted, false);
  assert.ok(result.reasons.length > 0);
});

test("full market context gate rejects an unclassified regime", () => {
  const result = decideWithFullMarketContext({
    decision: {} as never,
    portfolio: {} as never,
    bars: [],
    regimePolicy: {} as never,
    microstructure: {} as never,
    microstructurePolicy: {} as never,
    expectedSystem: "FOREX",
    expectedTimeframe: "M15"
  });
  assert.equal(result.status, "BLOCK");
  assert.equal(result.decision.orderSubmitted, false);
});
