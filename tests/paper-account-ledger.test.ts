import test from "node:test";
import assert from "node:assert/strict";
import {createPaperAccountState,applyPaperExecutionToAccount,type PaperInstrumentSpec,type PaperAccountPolicy} from "../src/execution/paper-account-ledger.ts";
import {reconcilePaperAccountState} from "../src/execution/paper-account-reconciliation.ts";
import {simulatePaperIOC,type PaperBookSnapshot,type PaperIOCOrder,type PaperExecutionPolicy} from "../src/execution/paper-execution.ts";
const now=10000;
const order=(o:Partial<PaperIOCOrder>={}):PaperIOCOrder=>({orderId:"order-1",strategyId:"fx-v1",symbol:"EURUSD",side:"BUY",quantity:2,limitPrice:1.2,submittedAt:9600,arrivalAt:9700,...o});
const book:PaperBookSnapshot={snapshotId:"book-1",providerId:"feed-a",providerGroup:"group-a",symbol:"EURUSD",eventAt:9000,receivedAt:9500,sequence:3,authenticationProof:"signed",bids:[{price:1.19,quantity:20}],asks:[{price:1.2,quantity:20}]};
const executionPolicy:PaperExecutionPolicy={maxBookAgeMs:2000,maxFutureSkewMs:100,maximumLevels:5,adverseSlippageBps:0,commissionBps:10};
const instrument:PaperInstrumentSpec={symbol:"EURUSD",baseCurrency:"EUR",quoteCurrency:"USD",unitsPerOrderUnit:1000,initialMarginRate:0.1};
const accountPolicy:PaperAccountPolicy={currencyMinorUnits:{USD:2,KES:2}};
const initial=()=>createPaperAccountState("paper-acct","USD",[{currency:"USD",amountMinor:1_000_000}]);
function execute(s=initial(),o=order()){const result=simulatePaperIOC(o,book,executionPolicy,now);assert.notEqual(result.status,"REJECTED");return {result,decision:applyPaperExecutionToAccount(s,o,result,instrument,accountPolicy,now)};}
test("opening paper account validates balances and starts empty",()=>{const s=initial();assert.equal(s.sequence,0);assert.equal(s.cash[0].amountMinor,1_000_000);assert.deepEqual(s.positions,[]);assert.throws(()=>createPaperAccountState("","USD",[{currency:"USD",amountMinor:10}]));assert.throws(()=>createPaperAccountState("x","USD",[{currency:"USD",amountMinor:1},{currency:"USD",amountMinor:2}]));});
test("buy fill creates a long position, reserves margin and deducts commission",()=>{const {decision}=execute();assert.equal(decision.accepted,true);assert.equal(decision.state.positions.length,1);assert.equal(decision.state.positions[0].signedUnits,2000);assert.equal(decision.state.positions[0].marginUsedMinor,24000);assert.equal(decision.feesMinor,240);assert.equal(decision.state.cash[0].amountMinor,999760);assert.equal(decision.availableMarginMinor,975760);assert.equal(decision.state.feeEvents.length,1);});
test("sell closes long and records realised P&L and fees",()=>{const first=execute();const sell=order({orderId:"order-2",side:"SELL",limitPrice:1.21,submittedAt:9800,arrivalAt:9850});const sellBook={...book,snapshotId:"book-2",eventAt:9700,receivedAt:9750,asks:[{price:1.22,quantity:20}],bids:[{price:1.21,quantity:20}]};const result=simulatePaperIOC(sell,sellBook,executionPolicy,now);const d=applyPaperExecutionToAccount(first.decision.state,sell,result,instrument,accountPolicy,now);assert.equal(d.accepted,true);assert.equal(d.state.positions.length,0);assert.ok(d.realisedPnlMinor>0);assert.equal(d.state.realisedPnlEvents.length,1);assert.ok(d.state.cash[0].amountMinor>999760);});
test("partial fills update only executed quantity",()=>{const o=order({quantity:5});const b={...book,asks:[{price:1.2,quantity:2}]};const result=simulatePaperIOC(o,b,executionPolicy,now);assert.equal(result.status,"PARTIAL_FILL");const d=applyPaperExecutionToAccount(initial(),o,result,instrument,accountPolicy,now);assert.equal(d.accepted,true);assert.equal(d.state.positions[0].signedUnits,2000);});
test("exact replay is idempotent and conflicting replay halts",()=>{const {result,decision}=execute();const replay=applyPaperExecutionToAccount(decision.state,order(),result,instrument,accountPolicy,now);assert.equal(replay.accepted,true);assert.equal(replay.duplicate,true);const conflict=applyPaperExecutionToAccount(decision.state,order({limitPrice:1.21}),result,instrument,accountPolicy,now);assert.equal(conflict.accepted,false);assert.equal(conflict.state.halted,true);});
test("insufficient margin rejects without applying position or cash changes",()=>{const s=createPaperAccountState("small","USD",[{currency:"USD",amountMinor:100}]);const {result}=execute(s);const d=applyPaperExecutionToAccount(s,order(),result,instrument,accountPolicy,now);assert.equal(d.accepted,false);assert.equal(d.state.halted,true);assert.deepEqual(d.state.positions,[]);assert.equal(d.state.cash[0].amountMinor,100);});
test("paper-only marker, execution identity and malformed fills fail closed",()=>{const {result}=execute();assert.equal(applyPaperExecutionToAccount(initial(),order(),{...result,canSubmitLiveOrder:true} as never,instrument,accountPolicy,now).accepted,false);assert.equal(applyPaperExecutionToAccount(initial(),order({orderId:"different"}),result,instrument,accountPolicy,now).accepted,false);const bad={...result,fills:[{...result.fills[0],quantity:999}]};assert.equal(applyPaperExecutionToAccount(initial(),order(),bad,instrument,accountPolicy,now).accepted,false);});
test("missing currency precision or unsupported instrument scale halts",()=>{const {result}=execute();const d=applyPaperExecutionToAccount(initial(),order(),result,instrument,{currencyMinorUnits:{}},now);assert.equal(d.accepted,false);assert.equal(d.state.halted,true);const bad=applyPaperExecutionToAccount(initial(),order(),result,{...instrument,initialMarginRate:2},accountPolicy,now);assert.equal(bad.accepted,false);});
test("no-fill order is recorded once without opening a position",()=>{const o=order({limitPrice:1.1});const result=simulatePaperIOC(o,book,executionPolicy,now);assert.equal(result.status,"NO_FILL");const d=applyPaperExecutionToAccount(initial(),o,result,instrument,accountPolicy,now);assert.equal(d.accepted,true);assert.equal(d.state.positions.length,0);assert.equal(d.state.sequence,1);});


test("account reconciliation verifies cash, fees, positions and applied-order projection",()=>{
 const opening=initial();const {decision}=execute(opening);
 const report=reconcilePaperAccountState(opening,decision.state);
 assert.equal(report.valid,true);assert.equal(report.checkedOrders,1);
 const badCash={...decision.state,cash:[{currency:"USD",amountMinor:decision.state.cash[0].amountMinor+1}]};
 assert.equal(reconcilePaperAccountState(opening,badCash).valid,false);
 const orphanFee={...decision.state,feeEvents:[...decision.state.feeEvents,{orderId:"missing-order",symbol:"EURUSD",currency:"USD",amountMinor:1}]};
 assert.equal(reconcilePaperAccountState(opening,orphanFee).valid,false);
 const badPosition={...decision.state,positions:[{...decision.state.positions[0],averageEntryPrice:0}]};
 assert.equal(reconcilePaperAccountState(opening,badPosition).valid,false);
 const badSequence={...decision.state,sequence:2};
 assert.equal(reconcilePaperAccountState(opening,badSequence).valid,false);
});

test("account reconciliation permits a halted account without inventing financial ledger entries",()=>{
 const opening=initial();const {decision}=execute(opening);
 const halted={...decision.state,halted:true,haltReasons:["operator stop"]};
 const report=reconcilePaperAccountState(opening,halted);
 assert.equal(report.valid,true);
});
