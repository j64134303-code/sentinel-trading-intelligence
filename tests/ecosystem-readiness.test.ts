import test from "node:test";
import assert from "node:assert/strict";
import { assessEcosystemReadiness, SENTINEL_ECOSYSTEM } from "../src/platform/ecosystem-readiness.ts";

test("Sentinel registers every required ecosystem domain", () => {
  const report = assessEcosystemReadiness(SENTINEL_ECOSYSTEM);
  assert.equal(Object.keys(report.domainCoverage).length,12);
  for (const [domain,coverage] of Object.entries(report.domainCoverage)) {
    assert.ok(coverage.total > 0, `missing domain: ${domain}`);
  }
});

test("incomplete live-critical components prevent release readiness", () => {
  const report = assessEcosystemReadiness(SENTINEL_ECOSYSTEM);
  assert.equal(report.liveReady,false);
  assert.ok(report.blockers.some(reason => reason.includes("broker-connectors")));
  assert.ok(report.blockers.some(reason => reason.includes("credential-security")));
  assert.ok(report.blockers.some(reason => reason.includes("trade-monitoring")));
});

test("production verification without evidence is rejected", () => {
  const report = assessEcosystemReadiness([
    {id:"x",domain:"MARKET_DATA",description:"test",status:"PRODUCTION_VERIFIED",criticalForLive:true,evidenceRefs:[]}
  ]);
  assert.ok(report.blockers.some(reason => reason.includes("no evidence reference")));
});

test("duplicate capability identifiers are rejected", () => {
  const item = SENTINEL_ECOSYSTEM[0];
  const report = assessEcosystemReadiness([item,{...item,domain:"FUNDAMENTALS"}]);
  assert.ok(report.blockers.some(reason => reason.includes("unique")));
});

test("a fully tested unit registry can never self-certify live readiness", () => {
  const tested = SENTINEL_ECOSYSTEM.map(item => ({...item,status:"TESTED" as const,criticalForLive:false}));
  const report = assessEcosystemReadiness(tested);
  assert.equal(report.liveReady,false);
});
