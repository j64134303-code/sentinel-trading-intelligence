export type TradingMode = "AUTOMATIC" | "APPROVAL_REQUIRED";
export type TradeSide = "BUY" | "SELL";
export interface TradeProposal {
 proposalId:string; revision:number; accountId:string; strategyId:string; symbol:string; side:TradeSide;
 quantity:number; entryPrice:number; stopLossPrice:number; takeProfitPrice:number; estimatedMaxLoss:number;
 estimatedNotional:number; riskPctOfEquity:number; createdAt:number; expiresAt:number; evidenceIds:readonly string[];
}
export interface TradingAuthorityPolicy {
 mode:TradingMode; enabled:boolean; killSwitchActive:boolean; riskGuardianPassed:boolean;
 marketDataFresh:boolean; accountReconciled:boolean; maxRiskPctPerTrade:number; maxEstimatedNotional:number;
 maxDailyDrawdownPct:number; currentDailyDrawdownPct:number; allowedSymbols:readonly string[];
}
export interface TradeApproval {
 proposalId:string; proposalRevision:number; proposalFingerprint:string; approvedBy:string;
 approvedAt:number; approvalExpiresAt:number;
}
export type TradeAuthorityResult =
 | {status:"BLOCKED";reasons:string[];maySubmitOrder:false}
 | {status:"AWAITING_APPROVAL";reasons:string[];proposalFingerprint:string;maySubmitOrder:false}
 | {status:"AUTO_AUTHORIZED";reasons:string[];maySubmitOrder:false}
 | {status:"APPROVAL_AUTHORIZED";reasons:string[];maySubmitOrder:false};
const finite=(n:number):boolean=>Number.isFinite(n);
export function fingerprintTradeProposal(p:TradeProposal):string {
 return JSON.stringify({proposalId:p.proposalId,revision:p.revision,accountId:p.accountId,strategyId:p.strategyId,
  symbol:p.symbol,side:p.side,quantity:p.quantity,entryPrice:p.entryPrice,stopLossPrice:p.stopLossPrice,
  takeProfitPrice:p.takeProfitPrice,estimatedMaxLoss:p.estimatedMaxLoss,estimatedNotional:p.estimatedNotional,
  riskPctOfEquity:p.riskPctOfEquity,createdAt:p.createdAt,expiresAt:p.expiresAt,evidenceIds:[...p.evidenceIds].sort()});
}
function validate(p:TradeProposal,policy:TradingAuthorityPolicy,now:number):string[] {
 const reasons:string[]=[];
 if(!p||!policy||typeof p!=="object"||typeof policy!=="object")return ["Proposal or authority policy is missing"];
 const numbers=[p.revision,p.quantity,p.entryPrice,p.stopLossPrice,p.takeProfitPrice,p.estimatedMaxLoss,
  p.estimatedNotional,p.riskPctOfEquity,p.createdAt,p.expiresAt,now,policy.maxRiskPctPerTrade,
  policy.maxEstimatedNotional,policy.maxDailyDrawdownPct,policy.currentDailyDrawdownPct];
 if(![p.proposalId,p.accountId,p.strategyId,p.symbol].every(x=>typeof x==="string"&&x.trim())||
  !["BUY","SELL"].includes(p.side)||!Array.isArray(p.evidenceIds)||p.evidenceIds.length===0||
  !p.evidenceIds.every(x=>typeof x==="string"&&x.trim())||!numbers.every(finite)||
  !Number.isSafeInteger(p.revision)||p.revision<1||p.quantity<=0||p.entryPrice<=0||p.stopLossPrice<=0||
  p.takeProfitPrice<=0||p.estimatedMaxLoss<=0||p.estimatedNotional<=0||p.riskPctOfEquity<=0||
  p.createdAt>now||p.expiresAt<=now||p.expiresAt<=p.createdAt||policy.maxRiskPctPerTrade<=0||
  policy.maxEstimatedNotional<=0||policy.maxDailyDrawdownPct<=0||policy.currentDailyDrawdownPct<0||
  typeof policy.enabled!=="boolean"||typeof policy.killSwitchActive!=="boolean"||
  typeof policy.riskGuardianPassed!=="boolean"||typeof policy.marketDataFresh!=="boolean"||
  typeof policy.accountReconciled!=="boolean"||!["AUTOMATIC","APPROVAL_REQUIRED"].includes(policy.mode)||!Array.isArray(policy.allowedSymbols)||!policy.allowedSymbols.every(x=>typeof x==="string"&&x.trim())) {
  return ["Proposal or authority policy is malformed, non-finite or expired"];
 }
 if(!policy.enabled)reasons.push("Trading authority is disabled");
 if(policy.killSwitchActive)reasons.push("Emergency kill switch is active");
 if(!policy.riskGuardianPassed)reasons.push("Independent risk guardian did not approve this proposal");
 if(!policy.marketDataFresh)reasons.push("Market data is not confirmed fresh");
 if(!policy.accountReconciled)reasons.push("Account state is not reconciled");
 if(!policy.allowedSymbols.includes(p.symbol))reasons.push("Symbol is not on the account's approved allowlist");
 if(p.riskPctOfEquity>policy.maxRiskPctPerTrade)reasons.push("Trade risk exceeds the user's hard per-trade limit");
 if(p.estimatedNotional>policy.maxEstimatedNotional)reasons.push("Estimated notional exceeds the user's hard order limit");
 if(policy.currentDailyDrawdownPct>=policy.maxDailyDrawdownPct)reasons.push("Daily drawdown limit reached; new entries are blocked");
 if(p.side==="BUY"&&!(p.stopLossPrice<p.entryPrice&&p.takeProfitPrice>p.entryPrice))reasons.push("BUY proposal must have a protective stop below entry and target above entry");
 if(p.side==="SELL"&&!(p.stopLossPrice>p.entryPrice&&p.takeProfitPrice<p.entryPrice))reasons.push("SELL proposal must have a protective stop above entry and target below entry");
 return reasons;
}
/** Gates a proposal for a separate adapter; it never submits an order. */
export function evaluateTradeAuthority(p:TradeProposal,policy:TradingAuthorityPolicy,now:number,approval?:TradeApproval):TradeAuthorityResult {
 const reasons=validate(p,policy,now);
 if(reasons.length)return {status:"BLOCKED",reasons,maySubmitOrder:false};
 if(policy.mode==="AUTOMATIC")return {status:"AUTO_AUTHORIZED",reasons:["Within pre-approved automatic-trading limits"],maySubmitOrder:false};
 const proposalFingerprint=fingerprintTradeProposal(p);
 if(!approval)return {status:"AWAITING_APPROVAL",reasons:["User approval is required for this exact proposal"],proposalFingerprint,maySubmitOrder:false};
 const valid=approval.proposalId===p.proposalId&&approval.proposalRevision===p.revision&&
  approval.proposalFingerprint===proposalFingerprint&&typeof approval.approvedBy==="string"&&approval.approvedBy.trim().length>0&&
  finite(approval.approvedAt)&&finite(approval.approvalExpiresAt)&&approval.approvedAt<=now&&
  approval.approvalExpiresAt>now&&approval.approvalExpiresAt<=p.expiresAt;
 if(!valid)return {status:"BLOCKED",reasons:["Approval is missing, expired or does not match the exact current proposal"],maySubmitOrder:false};
 return {status:"APPROVAL_AUTHORIZED",reasons:["Exact proposal approved by the user; all safety gates still pass"],maySubmitOrder:false};
}
