import test from "node:test";
import assert from "node:assert/strict";
import {SentinelAccountedPaperTradingService,type PaperAccountExecutionStore} from "../src/execution/accounted-paper-trading-service.ts";
import {SentinelPersonalPaperTradingService,type PersonalPaperTradeRequest, type PersonalPaperTradeResult} from "../src/execution/personal-paper-trading-service.ts";
import {simulatePaperIOC,type PaperIOCOrder,type PaperBookSnapshot,type PaperExecutionResult} from "../src/execution/paper-execution.ts";
import type {PaperAccountDecision,PaperAccountPolicy,PaperInstrumentSpec} from "../src/execution/paper-account-ledger.ts";
const order:PaperIOCOrder={orderId:"proposal-1",strategyId:"strategy-1",symbol:"EURUSD",side:"BUY",quantity:2,limitPrice:1.2,submittedAt:9600,arrivalAt:9700};
const book:PaperBookSnapshot={snapshotId:"book-1",providerId:"feed-a",providerGroup:"group-a",symbol:"EURUSD",eventAt:9000,receivedAt:9500,sequence:1,authenticationProof:"signed",bids:[{price:1.19,quantity:10}],asks:[{price:1.2,quantity:10}]};
const execution=simulatePaperIOC(order,book,{maxBookAgeMs:2000,maxFutureSkewMs:100,maximumLevels:5,adverseSlippageBps:0,commissionBps:1},10000) as PaperExecutionResult;
const request={proposal:{proposalId:"proposal-1",accountId:"account-1"},order} as unknown as PersonalPaperTradeRequest;
const instrument:PaperInstrumentSpec={symbol:"EURUSD",baseCurrency:"EUR",quoteCurrency:"USD",unitsPerOrderUnit:1000,initialMarginRate:0.1};
const policy:PaperAccountPolicy={currencyMinorUnits:{USD:2}};
function decision():PaperAccountDecision{return {accepted:true,duplicate:false,state:{accountId:"account-1",accountCurrency:"USD",sequence:1,cash:[],positions:[],realisedPnlEvents:[],feeEvents:[],appliedOrders:{},halted:false,haltReasons:[]},realisedPnlMinor:0,feesMinor:1,marginUsedMinor:10,availableMarginMinor:100,reasons:[]};}
function make(personalResult:PersonalPaperTradeResult,storeOverride?:Partial<PaperAccountExecutionStore>){
 let calls=0,accountId="";
 const personal={currentServerTime:()=>10000,evaluate:async()=>personalResult} as unknown as SentinelPersonalPaperTradingService;
 const store:PaperAccountExecutionStore={apply:async(id,o,r,i,p,n)=>{calls++;accountId=id;return storeOverride?.apply?storeOverride.apply(id,o,r,i,p,n):decision();}};
 const service=new SentinelAccountedPaperTradingService(personal,store,instrument,policy);
 return {service,get calls(){return calls;},get accountId(){return accountId;}};
}
test("accounted service applies a confirmed paper result to the proposal's account",async()=>{
 const personal={status:"PAPER_EVALUATED",authority:{status:"AUTO_AUTHORIZED",reasons:[]},paper:{status:"EXECUTED",execution,reasons:[],journal:"RECORDED"},reasons:[]} as unknown as PersonalPaperTradeResult;
 const x=make(personal);const r=await x.service.evaluate(request);
 assert.equal(r.status,"ACCOUNT_LEDGER_APPLIED");assert.equal(x.calls,1);assert.equal(x.accountId,"account-1");
});
test("approval wait and rejected simulation never mutate account ledger",async()=>{
 for(const personal of [
  {status:"AWAITING_APPROVAL",paper:null,reasons:["approval required"]},
  {status:"PAPER_EVALUATED",paper:{status:"REJECTED",execution:null,reasons:["bad data"],journal:"NOT_WRITTEN"},reasons:["bad data"]}
 ] as unknown as PersonalPaperTradeResult[]){
  const x=make(personal);const r=await x.service.evaluate(request);assert.equal(r.status,"TRADE_NOT_PAPER_EXECUTED");assert.equal(x.calls,0);
 }
});
test("paper-journal duplicate is still reconciled idempotently into account store",async()=>{
 const personal={status:"PAPER_EVALUATED",authority:{status:"AUTO_AUTHORIZED",reasons:[]},paper:{status:"DUPLICATE",execution,reasons:[],journal:"DUPLICATE"},reasons:[]} as unknown as PersonalPaperTradeResult;
 const x=make(personal);const r=await x.service.evaluate(request);assert.equal(r.status,"ACCOUNT_LEDGER_APPLIED");assert.equal(x.calls,1);
});
test("account store failure is explicit and never fabricates a persisted balance",async()=>{
 const personal={status:"PAPER_EVALUATED",authority:{status:"AUTO_AUTHORIZED",reasons:[]},paper:{status:"EXECUTED",execution,reasons:[],journal:"RECORDED"},reasons:[]} as unknown as PersonalPaperTradeResult;
 const x=make(personal,{apply:async()=>{throw new Error("database unavailable");}});
 const r=await x.service.evaluate(request);assert.equal(r.status,"ACCOUNT_LEDGER_UNAVAILABLE");assert.equal(r.account,null);
});
