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
