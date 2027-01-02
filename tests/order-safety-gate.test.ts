import test from "node:test";
import assert from "node:assert/strict";
import { evaluateOrderSafetyGate } from "../src/execution/order-safety-gate.ts";

const now = 1_800_000_000_000;
const base = {
  systemBinding: {
    tradeId:"order-1",systemId:"trend-system",systemVersion:"1.0.0",strategyId:"fx-trend-v1",strategyVersion:"1.0.0",
    accountId:"demo-1",accountSystemId:"trend-system",accountMode:"DEMO",requestedMode:"DEMO",market:"FOREX",
    instrument:"EUR_USD",timeframe:"M5",riskProfileId:"trend-risk",riskProfileSystemId:"trend-system",
    signalSystemId:"trend-system",signalStrategyId:"fx-trend-v1",signalStrategyVersion:"1.0.0"
  },
  systemPolicy: {
    systemId:"trend-system",systemVersion:"1.0.0",strategyId:"fx-trend-v1",strategyVersion:"1.0.0",
    accountId:"demo-1",accountSystemId:"trend-system",accountMode:"DEMO",allowedMarkets:["FOREX"],
    allowedInstruments:["EUR_USD"],allowedTimeframes:["M5"],riskProfileId:"trend-risk",riskProfileSystemId:"trend-system",
    strategyEnabled:true,strategyQuarantined:false,strategyStage:"DEMO",liveExecutionEnabled:false
  },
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
} as const;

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

test("another system's signal or account cannot pass the order safety identity gate", () => {
  const result = evaluateOrderSafetyGate({...base, systemBinding:{...base.systemBinding,signalSystemId:"other-system"}});
  assert.ok(result.reasons.some(x => x.includes("System/strategy/account identity gate failed")));
});
test("strategy field must match the bound system identity", () => {
  const result = evaluateOrderSafetyGate({...base, strategyId:"other-strategy"});
  assert.ok(result.reasons.includes("Order strategy does not match its bound system identity"));
});


test("truthy non-boolean approval evidence is rejected", () => {
  const result = evaluateOrderSafetyGate({
    ...base,
    explicitApproval: "approved" as unknown as boolean
  });
  assert.ok(result.reasons.includes("Order is not in APPROVED state with explicit approval"));
});
