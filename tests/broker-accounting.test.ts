import test from "node:test";
import assert from "node:assert/strict";
import {applyAcceptedBrokerEvent,type AccountingState} from "../src/execution/broker-accounting.ts";
import type {BrokerEvent} from "../src/execution/broker-event-stream.ts";
const initial:AccountingState={
  brokerId:"broker",accountId:"account",lastSequence:0,
  orders:{"client-1":{clientOrderId:"client-1",brokerOrderId:"broker-1",instrument:"EURUSD",side:"BUY",requestedQuantity:2,filledQuantity:0,status:"ACKNOWLEDGED",currency:"USD"}},
  fills:[],positions:[],cash:[],fees:[],realisedPnl:[],appliedEventIds:{},halted:false,haltReasons:[]
};
function event(overrides:Partial<BrokerEvent>={}):BrokerEvent {
  return {brokerId:"broker",accountId:"account",eventId:"event-1",sequence:1,type:"PARTIAL_FILL",occurredAt:100,receivedAt:101,clientOrderId:"client-1",brokerOrderId:"broker-1",instrument:"EURUSD",quantity:1,price:1.1,currency:"USD",authenticationVerified:true,provenanceId:"verified",...overrides};
}
test("partial fill updates order, fill ledger and long position",()=>{
 const r=applyAcceptedBrokerEvent(initial,event());
 assert.equal(r.accepted,true);assert.equal(r.state.orders["client-1"]?.filledQuantity,1);
 assert.equal(r.state.orders["client-1"]?.status,"PARTIALLY_FILLED");
 assert.equal(r.state.fills.length,1);assert.equal(r.state.positions[0]?.quantity,1);
 assert.equal(r.state.positions[0]?.averagePrice,1.1);
});
test("full fill completes the remaining order quantity",()=>{
 const first=applyAcceptedBrokerEvent(initial,event());
 const second=applyAcceptedBrokerEvent(first.state,event({eventId:"event-2",sequence:2,type:"FILL",quantity:1,price:1.2,occurredAt:102,receivedAt:103}));
 assert.equal(second.accepted,true);assert.equal(second.state.orders["client-1"]?.status,"FILLED");
 assert.equal(second.state.orders["client-1"]?.filledQuantity,2);
 assert.equal(second.state.positions[0]?.averagePrice,1.15);
});
test("exact event replay never double counts a fill",()=>{
 const first=applyAcceptedBrokerEvent(initial,event());
 const replay=applyAcceptedBrokerEvent(first.state,event());
 assert.equal(replay.accepted,true);assert.equal(replay.duplicate,true);
 assert.equal(replay.state.fills.length,1);assert.equal(replay.state.positions[0]?.quantity,1);
});
test("overfill and unknown order halt without changing accounting",()=>{
 const over=applyAcceptedBrokerEvent(initial,event({quantity:3}));
 assert.equal(over.accepted,false);assert.equal(over.state.halted,true);assert.equal(over.state.fills.length,0);
 const unknown=applyAcceptedBrokerEvent(initial,event({clientOrderId:"missing"}));
 assert.equal(unknown.accepted,false);assert.equal(unknown.state.halted,true);
});
test("fill currency mismatch and invalid terminal transition halt",()=>{
 assert.equal(applyAcceptedBrokerEvent(initial,event({currency:"EUR"})).state.halted,true);
 const filled=applyAcceptedBrokerEvent(initial,event({type:"FILL",quantity:2}));
 assert.equal(filled.accepted,true);
 assert.equal(applyAcceptedBrokerEvent(filled.state,event({eventId:"later",sequence:2,quantity:0.1})).state.halted,true);
});
test("fees debit currency cash once and cash adjustments are signed",()=>{
 const fee=applyAcceptedBrokerEvent(initial,event({type:"FEE_CHARGED",feeMinor:125,quantity:undefined,price:undefined}));
 assert.equal(fee.accepted,true);assert.equal(fee.state.cash[0]?.amountMinor,-125);
 const replay=applyAcceptedBrokerEvent(fee.state,event({type:"FEE_CHARGED",feeMinor:125,quantity:undefined,price:undefined}));
 assert.equal(replay.duplicate,true);assert.equal(replay.state.cash[0]?.amountMinor,-125);
 const adj=applyAcceptedBrokerEvent(fee.state,event({eventId:"cash-2",sequence:2,type:"CASH_ADJUSTED",feeMinor:500,adjustmentReference:"adj-1",clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined}));
 assert.equal(adj.accepted,true);assert.equal(adj.state.cash[0]?.amountMinor,375);
});
test("cancelled order cannot later fill and position adjustments fail closed",()=>{
 const cancelled=applyAcceptedBrokerEvent(initial,event({type:"CANCELLED",quantity:undefined,price:undefined}));
 assert.equal(cancelled.accepted,true);
 assert.equal(applyAcceptedBrokerEvent(cancelled.state,event({eventId:"later",sequence:2})).state.halted,true);
 assert.equal(applyAcceptedBrokerEvent(initial,event({type:"POSITION_ADJUSTED",adjustmentReference:"corporate-action"})).state.halted,true);
});
test("position reduction realises linear same-currency PnL",()=>{
 const first=applyAcceptedBrokerEvent(initial,event());
 const sellState:AccountingState={...first.state,orders:{"client-1":{...first.state.orders["client-1"]!,side:"SELL",brokerOrderId:"broker-1",requestedQuantity:0.5,filledQuantity:0,status:"ACKNOWLEDGED"}}};
 const second=applyAcceptedBrokerEvent(sellState,event({eventId:"event-2",sequence:2,type:"FILL",quantity:0.5,price:1.2}));
 assert.equal(second.accepted,true);assert.equal(second.state.positions[0]?.quantity,0.5);
 assert.ok(Math.abs((second.state.realisedPnl[0]?.amount??0)-0.05)<1e-10);
});

test("specialist settlement books multi-currency cash legs once",()=>{
 const e=event({type:"SPECIALIST_SETTLEMENT",cashFlows:[{currency:"EUR",amountMinor:100000},{currency:"USD",amountMinor:-110000}],settlementKind:"FOREX_TRADE",clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined,currency:undefined});
 const first=applyAcceptedBrokerEvent(initial,e);
 assert.equal(first.accepted,true);
 assert.deepEqual(first.state.cash,[{currency:"EUR",amountMinor:100000},{currency:"USD",amountMinor:-110000}]);
 const replay=applyAcceptedBrokerEvent(first.state,e);
 assert.equal(replay.duplicate,true);
 assert.equal(replay.state.specialistSettlements?.length,1);
 assert.equal(replay.state.cash[0]?.amountMinor,100000);
});
test("specialist physical option delivery requires an explicit asset delta",()=>{
 const bad=applyAcceptedBrokerEvent(initial,event({type:"SPECIALIST_SETTLEMENT",settlementKind:"OPTION_PHYSICAL_DELIVERY",cashFlows:[{currency:"USD",amountMinor:0}],clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined,currency:undefined}));
 assert.equal(bad.accepted,false);assert.equal(bad.state.halted,true);
 const good=applyAcceptedBrokerEvent(initial,event({type:"SPECIALIST_SETTLEMENT",settlementKind:"OPTION_PHYSICAL_DELIVERY",cashFlows:[{currency:"USD",amountMinor:0}],assetDelta:{instrument:"AAPL",quantity:100},clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined,currency:undefined}));
 assert.equal(good.accepted,true);assert.equal(good.state.specialistSettlements?.[0]?.assetDelta?.quantity,100);
});
test("margin requirement updates are recorded separately and never debit cash",()=>{
 const r=applyAcceptedBrokerEvent(initial,event({type:"MARGIN_REQUIREMENT_UPDATED",instrument:"ES",venue:"CME",currency:"USD",initialMarginMinor:120000,maintenanceMarginMinor:90000,observedAt:100,clientOrderId:undefined,brokerOrderId:undefined,quantity:undefined,price:undefined}));
 assert.equal(r.accepted,true);assert.equal(r.state.marginRequirements?.[0]?.initialMarginMinor,120000);assert.equal(r.state.cash.length,0);
});
test("invalid margin requirement ordering halts without booking cash",()=>{
 const r=applyAcceptedBrokerEvent(initial,event({type:"MARGIN_REQUIREMENT_UPDATED",instrument:"ES",venue:"CME",currency:"USD",initialMarginMinor:800,maintenanceMarginMinor:900,observedAt:100,clientOrderId:undefined,brokerOrderId:undefined,quantity:undefined,price:undefined}));
 assert.equal(r.accepted,false);assert.equal(r.state.halted,true);assert.equal(r.state.cash.length,0);
});

test("specialist position reconciliation updates only the specialist position projection",()=>{
 const position={kind:"FOREX" as const,instrument:"EURUSD",quantity:2,unitsPerLot:100000,baseCurrency:"EUR",quoteCurrency:"USD",averagePrice:1.08,venue:"FX-VENUE",observedAt:100};
 const r=applyAcceptedBrokerEvent(initial,event({type:"SPECIALIST_POSITION_RECONCILED",specialistPosition:position,clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined,currency:undefined}));
 assert.equal(r.accepted,true);
 assert.equal(r.state.specialistPositions?.length,1);
 assert.equal(r.state.specialistPositions?.[0]?.kind,"FOREX");
 assert.equal(r.state.specialistPositions?.[0]?.quantity,2);
 assert.equal(r.state.positions.length,0);
 assert.equal(r.state.cash.length,0);
});
test("specialist position replacement is idempotent and scoped by instrument and venue",()=>{
 const p={kind:"SPOT" as const,instrument:"BTCUSD",quantity:1,unitsPerContract:1,quoteCurrency:"USD",averagePrice:60000,venue:"EXCHANGE",observedAt:100};
 const a=applyAcceptedBrokerEvent(initial,event({type:"SPECIALIST_POSITION_RECONCILED",specialistPosition:p,clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined,currency:undefined}));
 const b=applyAcceptedBrokerEvent(a.state,event({eventId:"evt-2",sequence:2,type:"SPECIALIST_POSITION_RECONCILED",specialistPosition:{...p,quantity:1.5,averagePrice:61000,observedAt:102},occurredAt:103,receivedAt:104,clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined,currency:undefined}));
 assert.equal(b.accepted,true);assert.equal(b.state.specialistPositions?.length,1);assert.equal(b.state.specialistPositions?.[0]?.quantity,1.5);
});
test("invalid specialist contract evidence halts without altering positions",()=>{
 const p={kind:"FOREX" as const,instrument:"EURUSD",quantity:1,unitsPerLot:0,baseCurrency:"EUR",quoteCurrency:"USD",averagePrice:1.08,venue:"FX-VENUE",observedAt:100};
 const r=applyAcceptedBrokerEvent(initial,event({type:"SPECIALIST_POSITION_RECONCILED",specialistPosition:p,clientOrderId:undefined,brokerOrderId:undefined,instrument:undefined,quantity:undefined,price:undefined,currency:undefined}));
 assert.equal(r.accepted,false);assert.equal(r.state.halted,true);assert.equal(r.state.specialistPositions,undefined);
});
