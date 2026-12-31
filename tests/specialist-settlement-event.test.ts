import test from "node:test";
import assert from "node:assert/strict";
import {buildFillSettlementEvent} from "../src/execution/specialist-settlement-event.ts";
const context={brokerId:"broker",accountId:"acct",eventId:"settle-1",sequence:1,occurredAt:100,receivedAt:101,provenanceId:"trusted-broker-adapter",authenticationVerified:true as const};
test("Forex fill produces two exact currency ledger legs",()=>{
 const e=buildFillSettlementEvent(context,{kind:"FOREX",symbol:"EURUSD",baseCurrency:"EUR",quoteCurrency:"USD",unitsPerLot:100000},0.01,1.1,[{currency:"EUR",minorUnitDigits:2},{currency:"USD",minorUnitDigits:2}]);
 assert.equal(e?.type,"SPECIALIST_SETTLEMENT");assert.equal(e?.settlementKind,"FOREX_TRADE");
 assert.deepEqual(e?.cashFlows,[{currency:"EUR",amountMinor:100000},{currency:"USD",amountMinor:-110000}]);
});
test("spot fill produces quote cash movement and explicit asset delivery",()=>{
 const e=buildFillSettlementEvent(context,{kind:"SPOT",assetClass:"CRYPTO",symbol:"BTC",quoteCurrency:"USD",unitsPerContract:1},0.001,60000,[{currency:"USD",minorUnitDigits:2}]);
 assert.deepEqual(e?.cashFlows,[{currency:"USD",amountMinor:-6000}]);
 assert.deepEqual(e?.assetDelta,{instrument:"BTC",quantity:0.001});
});
test("unsupported models, missing precision and unverified context fail closed",()=>{
 assert.equal(buildFillSettlementEvent(context,{kind:"CFD",symbol:"XAUUSD",quoteCurrency:"USD",unitsPerContract:1,cashSettled:true},1,2000,[{currency:"USD",minorUnitDigits:2}]),null);
 assert.equal(buildFillSettlementEvent(context,{kind:"SPOT",assetClass:"CRYPTO",symbol:"BTC",quoteCurrency:"USD",unitsPerContract:1},0.001,60000,[]),null);
 assert.equal(buildFillSettlementEvent({...context,authenticationVerified:false as never},{kind:"SPOT",assetClass:"CRYPTO",symbol:"BTC",quoteCurrency:"USD",unitsPerContract:1},1,1,[{currency:"USD",minorUnitDigits:2}]),null);
});
