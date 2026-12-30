import test from "node:test";
import assert from "node:assert/strict";
import { assessProductAccess, type ProductAccessEvidence } from "../src/instruments/product-eligibility.ts";
const complete: ProductAccessEvidence = {
  jurisdiction:"KE", providerAuthorised:true, productPermitted:true, venueVerified:true,
  customerEligible:true, maxLossKnown:true, payoutAndFeesKnown:true,
  expiryAndSettlementKnown:true, conflictsDisclosed:true
};
test("binary options are research-only until all jurisdiction and payoff checks pass", () => {
  const result = assessProductAccess("BINARY_OPTION", {...complete, productPermitted:false});
  assert.equal(result.allowedForResearch, true);
  assert.equal(result.allowedForDemo, false);
  assert.equal(result.allowedForLiveExecution, false);
  assert.ok(result.blockers.length > 0);
});
test("verified product evidence may permit demo but never live execution", () => {
  const result = assessProductAccess("SPOT_FX", complete);
  assert.equal(result.allowedForDemo, true);
  assert.equal(result.allowedForLiveExecution, false);
});
test("unknown jurisdiction blocks demo access", () => {
  assert.equal(assessProductAccess("BINARY_OPTION", {...complete, jurisdiction:" "}).allowedForDemo, false);
});
