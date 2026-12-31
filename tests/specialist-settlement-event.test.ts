import test from "node:test";
import assert from "node:assert/strict";
import {buildFillSettlementEvent,buildSpecialistSettlementEvent,buildMarginRequirementEvent} from "../src/execution/specialist-settlement-event.ts";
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

test("futures variation, option expiry and bond coupon cashflows share the same ledger event path",()=>{
 const future=buildSpecialistSettlementEvent({...context,eventId:"future-variation"}, "FUTURES_VARIATION",[{currency:"USD",amount:200}],[{currency:"USD",minorUnitDigits:2}]);
 const option=buildSpecialistSettlementEvent({...context,eventId:"option-expiry"}, "OPTION_EXPIRY_CASH",[{currency:"USD",amount:1250}],[{currency:"USD",minorUnitDigits:2}]);
 const bond=buildSpecialistSettlementEvent({...context,eventId:"bond-coupon"}, "BOND_COUPON",[{currency:"KES",amount:2500}],[{currency:"KES",minorUnitDigits:2}]);
 assert.equal(future?.cashFlows?.[0]?.amountMinor,20000);
 assert.equal(option?.cashFlows?.[0]?.amountMinor,125000);
 assert.equal(bond?.cashFlows?.[0]?.amountMinor,250000);
});
test("physical option settlement cannot be built without delivery evidence",()=>{
 assert.equal(buildSpecialistSettlementEvent(context,"OPTION_PHYSICAL_DELIVERY",[{currency:"USD",amount:0}],[{currency:"USD",minorUnitDigits:2}]),null);
});

test("verified venue margin requirement enters ledger without cash movement",()=>{
 const requirement={initialMargin:1200,maintenanceMargin:900,currency:"USD",venue:"CME",instrument:"ES",observedAt:100,sourceId:"signed-margin-file",authenticated:true};
 const e=buildMarginRequirementEvent({...context,eventId:"margin-1"},requirement,110,1000,{currency:"USD",minorUnitDigits:2});
 assert.equal(e?.type,"MARGIN_REQUIREMENT_UPDATED");assert.equal(e?.initialMarginMinor,120000);assert.equal(e?.maintenanceMarginMinor,90000);
 assert.equal(buildMarginRequirementEvent(context,{...requirement,authenticated:false},110,1000,{currency:"USD",minorUnitDigits:2}),null);
});
