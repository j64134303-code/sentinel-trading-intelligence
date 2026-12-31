import test from "node:test";
import assert from "node:assert/strict";
import { evaluateOperationalGate, type OperationalSnapshot } from "../src/platform/operational-controls.ts";

const healthy: OperationalSnapshot = {
  observedAt:1000,
  marketFeed:{state:"HEALTHY",ageMs:100,maxAgeMs:1000,sourceCount:2,minimumSources:2},
  broker:{state:"HEALTHY",authenticated:true,accountReconciled:true,lastHeartbeatAgeMs:100,maxHeartbeatAgeMs:1000},
  venue:{state:"HEALTHY",sessionOpen:true,instrumentTradable:true},
  clock:{state:"HEALTHY",absoluteSkewMs:10,maximumSkewMs:100},
  security:{state:"HEALTHY",secretsEncrypted:true,leastPrivilege:true,credentialRotationOverdue:false},
  controls:{killSwitchActive:false,manualApprovalRequired:true,auditTrailWritable:true},
  recovery:{backupAgeMs:1000,maximumBackupAgeMs:10000,recoveryTestPassed:true}
};

test("healthy operations allow analysis and order preparation but never submit orders", () => {
  const result = evaluateOperationalGate(healthy,1000);
  assert.equal(result.permittedToAnalyse,true);
  assert.equal(result.permittedToPrepareOrder,true);
  assert.equal(result.permittedToSubmitOrder,false);
});

test("stale market data blocks operation", () => {
  const result = evaluateOperationalGate({...healthy,marketFeed:{...healthy.marketFeed,ageMs:5000}},1000);
  assert.equal(result.permittedToPrepareOrder,false);
  assert.ok(result.reasons.some(r => r.includes("Market data")));
});

test("broker reconciliation failure blocks operation", () => {
  const result = evaluateOperationalGate({...healthy,broker:{...healthy.broker,accountReconciled:false}},1000);
  assert.equal(result.permittedToPrepareOrder,false);
});

test("kill switch, missing audit trail and insecure secrets each fail closed", () => {
  const result = evaluateOperationalGate({...healthy,
    controls:{...healthy.controls,killSwitchActive:true,auditTrailWritable:false},
    security:{...healthy.security,secretsEncrypted:false}
  },1000);
  assert.ok(result.reasons.some(r => r.includes("kill switch")));
  assert.ok(result.reasons.some(r => r.includes("Audit trail")));
  assert.ok(result.reasons.some(r => r.includes("Security")));
});

test("closed market, clock skew and failed recovery block operation", () => {
  const result = evaluateOperationalGate({...healthy,
    venue:{...healthy.venue,sessionOpen:false},
    clock:{...healthy.clock,absoluteSkewMs:500},
    recovery:{...healthy.recovery,recoveryTestPassed:false}
  },1000);
  assert.equal(result.permittedToPrepareOrder,false);
  assert.ok(result.reasons.length >= 3);
});

test("stale operational snapshot blocks operation", () => {
  const result = evaluateOperationalGate(healthy,100000);
  assert.ok(result.reasons.some(r => r.includes("snapshot is stale")));
});

test("NaN, infinity and missing numeric evidence fail closed", () => {
  const cases = [
    {...healthy, marketFeed:{...healthy.marketFeed, ageMs:Number.NaN}},
    {...healthy, broker:{...healthy.broker, maxHeartbeatAgeMs:Number.POSITIVE_INFINITY}},
    {...healthy, clock:{...healthy.clock, absoluteSkewMs:Number.NaN}},
    {...healthy, recovery:{...healthy.recovery, maximumBackupAgeMs:Number.NaN}}
  ];
  for (const snapshot of cases) {
    const result = evaluateOperationalGate(snapshot, 1000);
    assert.equal(result.permittedToAnalyse, false);
    assert.equal(result.permittedToPrepareOrder, false);
    assert.equal(result.permittedToSubmitOrder, false);
    assert.ok(result.reasons.length > 0);
  }
});

test("missing sections and invalid control types fail closed without throwing", () => {
  const missing = evaluateOperationalGate({...healthy, broker:undefined} as unknown as OperationalSnapshot, 1000);
  assert.equal(missing.permittedToPrepareOrder, false);
  const malformed = evaluateOperationalGate({...healthy, controls:{...healthy.controls, killSwitchActive:undefined}} as unknown as OperationalSnapshot, 1000);
  assert.equal(malformed.permittedToPrepareOrder, false);
});

test("invalid negative limits and unknown health states fail closed", () => {
  const negative = evaluateOperationalGate({...healthy, marketFeed:{...healthy.marketFeed, maxAgeMs:-1}}, 1000);
  const unknown = evaluateOperationalGate({...healthy, venue:{...healthy.venue, state:"OK" as never}}, 1000);
  assert.equal(negative.permittedToPrepareOrder, false);
  assert.equal(unknown.permittedToPrepareOrder, false);
});
