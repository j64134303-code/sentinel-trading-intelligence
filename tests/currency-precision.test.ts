import test from "node:test";
import assert from "node:assert/strict";
import {majorToMinorExact,minorToMajorExact,convertMajorCashFlowsToMinorExact} from "../src/portfolio/currency-precision.ts";
test("exact conversion respects currencies with two and zero minor digits",()=>{
 assert.deepEqual(majorToMinorExact({currency:"KES",amount:12.34},{currency:"KES",minorUnitDigits:2}),{currency:"KES",amountMinor:1234});
 assert.deepEqual(majorToMinorExact({currency:"JPY",amount:120},{currency:"JPY",minorUnitDigits:0}),{currency:"JPY",amountMinor:120});
});
test("conversion rejects silent rounding and currency mismatch",()=>{
 assert.equal(majorToMinorExact({currency:"KES",amount:1.001},{currency:"KES",minorUnitDigits:2}),null);
 assert.equal(majorToMinorExact({currency:"USD",amount:1},{currency:"KES",minorUnitDigits:2}),null);
});
test("cashflow conversion requires explicit precision for every currency",()=>{
 assert.deepEqual(convertMajorCashFlowsToMinorExact([{currency:"EUR",amount:1.25},{currency:"USD",amount:-2.5}],[{currency:"EUR",minorUnitDigits:2},{currency:"USD",minorUnitDigits:2}]),[{currency:"EUR",amountMinor:125},{currency:"USD",amountMinor:-250}]);
 assert.equal(convertMajorCashFlowsToMinorExact([{currency:"EUR",amount:1},{currency:"USD",amount:1}],[{currency:"EUR",minorUnitDigits:2}]),null);
});
test("minor-unit conversion round-trips without changing currency",()=>{
 const minor={currency:"KWD",amountMinor:1234};
 const major=minorToMajorExact(minor,{currency:"KWD",minorUnitDigits:3});
 assert.deepEqual(major,{currency:"KWD",amount:1.234});
});
