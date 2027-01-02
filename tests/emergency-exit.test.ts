import test from "node:test";
import assert from "node:assert/strict";
import { assessEmergencyExit, type EmergencyExitEvidence, type EmergencyExitPolicy } from "../src/risk/emergency-exit.ts";

const policy: EmergencyExitPolicy = {
  maxDailyLossPct: 2,
  maxAccountDrawdownPct: 8,
  minFreeMarginPct: 30,
  maxAccountStateAgeMs: 5_000
};
const evidence: EmergencyExitEvidence = {
  observedAt: 1_800_000_000_000,
  accountStateObservedAt: 1_800_000_000_000,
  dailyLossPct: 0.5,
  accountDrawdownPct: 1,
  freeMarginPct: 80,
  accountCountsReconciled: true,
  brokerConnected: true,
  marketDataValid: true,
  unmanagedExposure: false,
  manualActivation: false
};

test("emergency circuit breaker stays clear only when all safety evidence is healthy", () => {
  const result = assessEmergencyExit(evidence, policy);
  assert.equal(result.status, "CLEAR");
  assert.deepEqual(result.triggers, []);
  assert.deepEqual(result.actions, []);
  assert.equal(result.executionEligible, false);
  assert.equal(result.ordersSubmitted, false);
});

test("manual emergency activation trips all protective intents", () => {
  const result = assessEmergencyExit({ ...evidence, manualActivation: true }, policy);
  assert.equal(result.status, "TRIPPED");
  assert.ok(result.triggers.includes("MANUAL"));
  assert.ok(result.actions.includes("HALT_NEW_ENTRIES"));
  assert.ok(result.actions.includes("CANCEL_ELIGIBLE_PENDING_ENTRY_ORDERS"));
  assert.ok(result.actions.includes("REQUEST_POSITION_REDUCTION_OR_CLOSE"));
  assert.ok(result.actions.includes("REQUIRE_FRESH_RECONCILIATION_BEFORE_RESET"));
});

test("daily loss and account drawdown thresholds trip independently", () => {
  assert.ok(assessEmergencyExit({ ...evidence, dailyLossPct: 2 }, policy).triggers.includes("DAILY_LOSS_LIMIT"));
  assert.ok(assessEmergencyExit({ ...evidence, accountDrawdownPct: 8 }, policy).triggers.includes("ACCOUNT_DRAWDOWN_LIMIT"));
});

test("free margin reserve breach trips the account circuit breaker", () => {
  assert.ok(assessEmergencyExit({ ...evidence, freeMarginPct: 20 }, policy).triggers.includes("MARGIN_RESERVE_BREACH"));
});

test("account count mismatch blocks new risk", () => {
  assert.ok(assessEmergencyExit({ ...evidence, accountCountsReconciled: false }, policy).triggers.includes("ACCOUNT_STATE_MISMATCH"));
});

test("stale account state trips even if reported account counts match", () => {
  const result = assessEmergencyExit({ ...evidence, accountStateObservedAt: evidence.observedAt - 5_001 }, policy);
  assert.ok(result.triggers.includes("STALE_ACCOUNT_STATE"));
});

test("broker outage and invalid market data trip independently", () => {
  const result = assessEmergencyExit({ ...evidence, brokerConnected: false, marketDataValid: false }, policy);
  assert.ok(result.triggers.includes("BROKER_DISCONNECTED"));
  assert.ok(result.triggers.includes("MARKET_DATA_INVALID"));
});

test("unmanaged positions or orders trigger operator review and protection", () => {
  assert.ok(assessEmergencyExit({ ...evidence, unmanagedExposure: true }, policy).triggers.includes("UNMANAGED_EXPOSURE"));
});

test("invalid numeric evidence fails closed", () => {
  const result = assessEmergencyExit({ ...evidence, dailyLossPct: Number.NaN }, policy);
  assert.equal(result.status, "TRIPPED");
  assert.ok(result.triggers.includes("MARKET_DATA_INVALID"));
});

test("every tripped assessment is intent-only and never claims an order was sent", () => {
  const result = assessEmergencyExit({ ...evidence, manualActivation: true }, policy);
  assert.equal(result.executionEligible, false);
  assert.equal(result.ordersSubmitted, false);
});
