import test from "node:test";
import assert from "node:assert/strict";
import { decide } from "../src/decision/decision-engine.ts";
import type { DecisionInput } from "../src/contracts/trading.ts";

test("core decision engine blocks direct callers without market-driver evidence", () => {
  const result = decide({} as DecisionInput);
  assert.equal(result.verdict, "BLOCK");
  assert.equal(result.orderSubmitted, false);
  assert.ok(result.reasons.some(reason => reason.includes("mandatory in the core decision engine")));
});

test("core decision engine rejects market-driver evidence bound to another instrument or time", () => {
  const input = {
    now: 1_800_000_000_000,
    assetClass: "FOREX",
    marketDriverHorizon: "INTRADAY",
    snapshot: { symbol: "EURUSD" },
    marketDriverEvidence: {
      symbol: "BTC/USD",
      assetClass: "CRYPTO",
      horizon: "INTRADAY",
      now: 1_800_000_000_000,
    },
    marketDriverPolicy: {},
  } as unknown as DecisionInput;
  const result = decide(input);
  assert.equal(result.verdict, "BLOCK");
  assert.equal(result.orderSubmitted, false);
  assert.ok(result.reasons.some(reason => reason.includes("does not match the core decision")));
});

test("core decision engine rejects driver evidence from another asset class", () => {
  const input = {
    now: 1_800_000_000_000,
    assetClass: "FOREX",
    marketDriverHorizon: "INTRADAY",
    snapshot: { symbol: "EURUSD" },
    marketDriverEvidence: {
      symbol: "EURUSD",
      assetClass: "CRYPTO",
      horizon: "INTRADAY",
      now: 1_800_000_000_000,
    },
    marketDriverPolicy: {},
  } as unknown as DecisionInput;
  const result = decide(input);
  assert.equal(result.verdict, "BLOCK");
  assert.equal(result.orderSubmitted, false);
  assert.ok(result.reasons.some(reason => reason.includes("asset class")));
});

test("core decision engine rejects driver evidence from another analysis horizon", () => {
  const input = {
    now: 1_800_000_000_000,
    assetClass: "FOREX",
    marketDriverHorizon: "INTRADAY",
    snapshot: { symbol: "EURUSD" },
    marketDriverEvidence: {
      symbol: "EURUSD",
      assetClass: "FOREX",
      horizon: "MONTHS_TO_YEARS",
      now: 1_800_000_000_000,
    },
    marketDriverPolicy: {},
  } as unknown as DecisionInput;
  const result = decide(input);
  assert.equal(result.verdict, "BLOCK");
  assert.equal(result.orderSubmitted, false);
  assert.ok(result.reasons.some(reason => reason.includes("analysis horizon")));
});
