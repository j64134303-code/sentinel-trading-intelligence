import test from "node:test";
import assert from "node:assert/strict";
import { CircuitBreaker, callDependency, retryAllowed } from "../src/platform/resilience.ts";

test("opens after consecutive dependency failures and blocks calls", () => {
  const breaker = new CircuitBreaker({failureThreshold:2,resetAfterMs:100,halfOpenSuccessesToClose:2});
  assert.equal(breaker.canAttempt(1), true);
  breaker.recordFailure(2,"timeout");
  assert.equal(breaker.inspect(2).state,"CLOSED");
  breaker.recordFailure(3,"connection refused");
  assert.equal(breaker.inspect(3).state,"OPEN");
  assert.equal(breaker.canAttempt(50),false);
});
test("half-open requires multiple successful probes before closing", () => {
  const breaker = new CircuitBreaker({failureThreshold:1,resetAfterMs:100,halfOpenSuccessesToClose:2});
  breaker.recordFailure(10,"down");
  assert.equal(breaker.canAttempt(110),true);
  assert.equal(breaker.inspect(110).state,"HALF_OPEN");
  breaker.recordSuccess(111);
  assert.equal(breaker.inspect(111).state,"HALF_OPEN");
  breaker.recordSuccess(112);
  assert.equal(breaker.inspect(112).state,"CLOSED");
});
test("a failed half-open probe immediately reopens the circuit", () => {
  const breaker = new CircuitBreaker({failureThreshold:2,resetAfterMs:10,halfOpenSuccessesToClose:1});
  breaker.recordFailure(1,"one");
  breaker.recordFailure(2,"two");
  breaker.inspect(12);
  assert.equal(breaker.recordFailure(13,"probe failed").state,"OPEN");
});
test("dependency exceptions become explicit failures without fake data", async () => {
  const result = await callDependency(async () => { throw new Error("provider offline"); });
  assert.deepEqual(result,{ok:false,error:"provider offline",retryable:true});
  const empty = await callDependency(async () => undefined);
  assert.equal(empty.ok,false);
});
test("retries are denied for non-idempotent operations", () => {
  assert.equal(retryAllowed(false,0,3),false);
  assert.equal(retryAllowed(true,0,3),true);
  assert.equal(retryAllowed(true,3,3),false);
});
test("invalid breaker policy is rejected", () => {
  assert.throws(() => new CircuitBreaker({failureThreshold:0,resetAfterMs:10,halfOpenSuccessesToClose:1}));
});
