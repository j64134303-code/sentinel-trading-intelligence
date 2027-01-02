import { type TradeApproval, type TradeProposal, type TradingAuthorityPolicy, type TradeAuthorityResult } from "./trading-authority.ts";
import { evaluateTradeAuthorityWithRisk, type TradeRiskContext } from "./risk-backed-trading-authority.ts";
import { SentinelPaperTradingService, type PaperTradingDecision } from "./paper-trading-service.ts";
import type { AuthenticatedMarketMessage } from "../market/authenticated-feed.ts";
import type { PaperBookSnapshot, PaperIOCOrder } from "./paper-execution.ts";

export interface PersonalPaperTradeRequest {
 proposal:TradeProposal;
 authorityPolicy:TradingAuthorityPolicy;
 riskContext:TradeRiskContext;
 approval?:TradeApproval;
 order:PaperIOCOrder;
 quotes:AuthenticatedMarketMessage[];
 depth:PaperBookSnapshot;
}
export type PersonalPaperTradeResult =
 | {status:"AUTHORITY_BLOCKED"|"AWAITING_APPROVAL"|"ORDER_MISMATCH";authority:TradeAuthorityResult;paper: null;reasons:string[]}
 | {status:"PAPER_EVALUATED";authority:TradeAuthorityResult;paper:PaperTradingDecision;reasons:string[]};

/**
 * Connects the owner's A/B trading authority to the existing authenticated,
 * multi-source paper execution lifecycle. This service has no live-order path.
 */
export class SentinelPersonalPaperTradingService {
 private readonly paper:SentinelPaperTradingService;
 constructor(paper:SentinelPaperTradingService) { this.paper=paper; }
 currentServerTime():number{return this.paper.currentServerTime();}
 async evaluate(request:PersonalPaperTradeRequest):Promise<PersonalPaperTradeResult> {
  const now=this.paper.currentServerTime();
  const authority=evaluateTradeAuthorityWithRisk(request.proposal,request.authorityPolicy,request.riskContext,now,request.approval);
  if(authority.status==="BLOCKED")return {status:"AUTHORITY_BLOCKED",authority,paper:null,reasons:authority.reasons};
  if(authority.status==="AWAITING_APPROVAL")return {status:"AWAITING_APPROVAL",authority,paper:null,reasons:authority.reasons};
  const p=request.proposal,o=request.order;
  const matches=o.orderId===p.proposalId&&o.strategyId===p.strategyId&&
   o.symbol.trim().toUpperCase()===p.symbol.trim().toUpperCase()&&o.side===p.side&&
   o.quantity===p.quantity&&o.limitPrice===p.entryPrice&&o.submittedAt===p.createdAt&&
   o.submittedAt<=o.arrivalAt&&o.arrivalAt<=now;
  if(!matches)return {status:"ORDER_MISMATCH",authority,paper:null,reasons:["Paper order does not exactly match the authorized proposal identity, size, side, limit or chronology"]};
  const paper=await this.paper.evaluate(o,request.quotes,request.depth);
  return {status:"PAPER_EVALUATED",authority,paper,reasons:paper.reasons};
 }
}
