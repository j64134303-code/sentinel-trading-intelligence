import test from "node:test";
import assert from "node:assert/strict";
import { evaluateOrderSafetyGate } from "../src/execution/order-safety-gate.ts";

const now = 1_800_000_000_000;
const base = {
  orderState: "APPROVED" as const,
  explicitApproval: true,
  strategyId: "fx-trend-v1",
  strategyQuarantined: false,
  globalKillSwitchActive: false,
  brokerState: "RECONCILED" as const,
  marketDataIntegrity: "VALID" as const,
  accountDrawdownPct: 1,
  maxAccountDrawdownPct: 5,
  evaluatedAt: now,
  now,
  maxStateAgeMs: 2_000
};

test("guard remains fail-closed even when all preconditions pass; no live gateway is enabled", () => {
  const result = evaluateOrderSafetyGate(base);
  assert.equal(result.allowed, false);
  assert.deepEqual(result.reasons, ["Execution is disabled in this build"]);
});

test("global kill switch blocks order submission", () => {
  const result = evaluateOrderSafetyGate({ ...base, globalKillSwitchActive: true });
  assert.ok(result.reasons.includes("Global kill switch is active or unavailable"));
});

test("quarantined strategy cannot submit", () => {
  const result = evaluateOrderSafetyGate({ ...base, strategyQuarantined: true });
  assert.ok(result.reasons.includes("Strategy is quarantined or quarantine state is unavailable"));
});

test("unknown broker state and suspect data block submission", () => {
  const result = evaluateOrderSafetyGate({ ...base, brokerState: "UNKNOWN", marketDataIntegrity: "SUSPECT" });
  assert.ok(result.reasons.includes("Broker exposure is not fully reconciled"));
  assert.ok(result.reasons.includes("Market data is not verified as valid"));
});

test("stale state and drawdown breach block submission", () => {
  const result = evaluateOrderSafetyGate({ ...base, evaluatedAt: now - 3_000, accountDrawdownPct: 5 });
  assert.ok(result.reasons.includes("Safety state is stale, future-dated or invalid"));
  assert.ok(result.reasons.includes("Account drawdown limit is breached or its evidence is invalid"));
});

test("missing explicit approval or wrong order state blocks submission", () => {
  const result = evaluateOrderSafetyGate({ ...base, orderState: "SUBMITTING", explicitApproval: false });
  assert.ok(result.reasons.includes("Order is not in APPROVED state with explicit approval"));
});
