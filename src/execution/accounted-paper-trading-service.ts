import type { PaperAccountDecision,PaperAccountPolicy,PaperAccountState,PaperInstrumentSpec } from "./paper-account-ledger.ts";
import type { PaperExecutionResult,PaperIOCOrder } from "./paper-execution.ts";
import type { PersonalPaperTradeRequest,PersonalPaperTradeResult } from "./personal-paper-trading-service.ts";
import { SentinelPersonalPaperTradingService } from "./personal-paper-trading-service.ts";

export interface PaperAccountExecutionStore {
 apply(accountId:string,order:PaperIOCOrder,result:PaperExecutionResult,instrument:PaperInstrumentSpec,policy:PaperAccountPolicy,now:number):Promise<PaperAccountDecision>;
}
export type AccountedPaperTradeResult =
 | {status:"TRADE_NOT_PAPER_EXECUTED";personal:PersonalPaperTradeResult;account:null;reasons:string[]}
 | {status:"ACCOUNT_LEDGER_APPLIED"|"ACCOUNT_LEDGER_DUPLICATE"|"ACCOUNT_LEDGER_REJECTED";personal:PersonalPaperTradeResult;account:PaperAccountDecision;reasons:string[]};

/**
 * Completes the personal paper-trade path by applying the journalled simulation
 * to the durable account store. The store must use a DB transaction/row lock and
 * idempotent order key. It never exposes a broker/live order method.
 */
export class SentinelAccountedPaperTradingService {
 private readonly personal:SentinelPersonalPaperTradingService;
 private readonly accounts:PaperAccountExecutionStore;
 private readonly instrument:PaperInstrumentSpec;
 private readonly accountPolicy:PaperAccountPolicy;
 constructor(personal:SentinelPersonalPaperTradingService,accounts:PaperAccountExecutionStore,instrument:PaperInstrumentSpec,accountPolicy:PaperAccountPolicy){
  this.personal=personal;this.accounts=accounts;this.instrument=instrument;this.accountPolicy=accountPolicy;
 }
 async evaluate(request:PersonalPaperTradeRequest,account:PaperAccountState):Promise<AccountedPaperTradeResult>{
  if(account.accountId!==request.proposal.accountId)return {status:"TRADE_NOT_PAPER_EXECUTED",personal:{status:"ORDER_MISMATCH",authority:{status:"BLOCKED",reasons:["Paper account does not match authorized proposal account"]} as never,paper:null,reasons:["Paper account does not match authorized proposal account"]},account:null,reasons:["Paper account does not match authorized proposal account"]};
  const personal=await this.personal.evaluate(request);
  if(personal.status!=="PAPER_EVALUATED"||!personal.paper.execution||
   !["EXECUTED","NO_FILL","PARTIAL_FILL","DUPLICATE"].includes(personal.paper.status))
   return {status:"TRADE_NOT_PAPER_EXECUTED",personal,account:null,reasons:personal.reasons};
  try{
   const decision=await this.accounts.apply(account.accountId,request.order,personal.paper.execution,this.instrument,this.accountPolicy,request.now);
   return {status:decision.duplicate?"ACCOUNT_LEDGER_DUPLICATE":decision.accepted?"ACCOUNT_LEDGER_APPLIED":"ACCOUNT_LEDGER_REJECTED",
    personal,account:decision,reasons:decision.reasons};
  }catch(error){
   return {status:"ACCOUNT_LEDGER_REJECTED",personal,account:{accepted:false,duplicate:false,state:{...account,halted:true,haltReasons:[...new Set([...account.haltReasons,"Account persistence failed; reconciliation required"])]},realisedPnlMinor:0,feesMinor:0,marginUsedMinor:0,availableMarginMinor:0,reasons:[error instanceof Error?error.message:"Account persistence failed"]},reasons:["Paper execution journal may already contain this order; retry/reconcile by order ID before any further trading"]};
  }
 }
}
