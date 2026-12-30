export type SafetySeverity = "INFO" | "WARNING" | "HIGH" | "CRITICAL";
export type SafetyAction =
  | "LOG_TRADE_OUTCOME"
  | "REVIEW_MODEL_AND_SIGNAL"
  | "QUARANTINE_STRATEGY"
  | "BLOCK_NEW_ORDERS_FOR_STRATEGY"
  | "ACTIVATE_GLOBAL_KILL_SWITCH"
  | "RECONCILE_BROKER_POSITIONS"
  | "CANCEL_UNFILLED_ORDERS_AFTER_BROKER_CONFIRMATION"
  | "REQUIRE_HUMAN_REVIEW"
  | "PRESERVE_EVIDENCE";
export interface TradeOutcomeSafetyInput {
  strategyId: string;
  symbol: string;
  predictedSide: "LONG" | "SHORT";
  /** Actual signed price return over the forecast horizon, before fees. */
  realizedReturnPct: number;
  /** Actual closed trade P&L after all recorded costs, in account currency. */
  netPnlAccount: number;
  plannedRiskAccount: number;
  /** Actual peak-to-trough account drawdown, percentage. */
  accountDrawdownPct: number;
  consecutiveStrategyLosses: number;
  brokerState: "RECONCILED" | "UNKNOWN" | "DISCONNECTED";
  marketDataIntegrity: "VALID" | "SUSPECT" | "INVALID";
  outcomeObservedAt: number;
  now: number;
}
export interface TradeOutcomeSafetyPolicy {
  maxLossMultipleOfPlannedRisk: number;
  maxAccountDrawdownPct: number;
  consecutiveLossesBeforeQuarantine: number;
  wrongPredictionBeforeQuarantine: number;
}
export interface TradeOutcomeSafetyOutput {
  status: "SAFE" | "REVIEW" | "STRATEGY_QUARANTINED" | "SYSTEM_HALTED";
  severity: SafetySeverity;
  predictionWasWrong: boolean;
  tradeWasLoss: boolean;
  actions: SafetyAction[];
  reasons: string[];
  operatorMessage: string;
  permitsNewOrders: false;
  automaticReversal: false;
}
const finite=(n:number)=>Number.isFinite(n);
export function assessTradeOutcomeSafety(
 input: TradeOutcomeSafetyInput,
 policy: TradeOutcomeSafetyPolicy
): TradeOutcomeSafetyOutput {
 const reasons:string[]=[];
 const actions:SafetyAction[]=["LOG_TRADE_OUTCOME","PRESERVE_EVIDENCE"];
 const output=(status:TradeOutcomeSafetyOutput["status"],severity:SafetySeverity,wrong=false,loss=false):TradeOutcomeSafetyOutput=>({
  status,severity,predictionWasWrong:wrong,tradeWasLoss:loss,actions:[...new Set(actions)],
  reasons:[...new Set(reasons)],operatorMessage:reasons.length?reasons.join("; "):"Trade outcome recorded. Continue monitoring; this check does not authorize another order.",
  permitsNewOrders:false,automaticReversal:false
 });
 if(!input||typeof input!=="object"||!policy||typeof policy!=="object"||
  typeof input.strategyId!=="string"||!input.strategyId.trim()||
  typeof input.symbol!=="string"||!input.symbol.trim()||
  (input.predictedSide!=="LONG"&&input.predictedSide!=="SHORT")||
  ![input.realizedReturnPct,input.netPnlAccount,input.plannedRiskAccount,input.accountDrawdownPct,input.outcomeObservedAt,input.now].every(finite)||
  input.plannedRiskAccount<=0||input.accountDrawdownPct<0||input.accountDrawdownPct>100||
  !Number.isInteger(input.consecutiveStrategyLosses)||input.consecutiveStrategyLosses<0||
  input.outcomeObservedAt>input.now||input.now-input.outcomeObservedAt>300_000||
  !finite(policy.maxLossMultipleOfPlannedRisk)||policy.maxLossMultipleOfPlannedRisk<=0||
  !finite(policy.maxAccountDrawdownPct)||policy.maxAccountDrawdownPct<=0||policy.maxAccountDrawdownPct>100||
  !Number.isInteger(policy.consecutiveLossesBeforeQuarantine)||policy.consecutiveLossesBeforeQuarantine<1||
  !Number.isInteger(policy.wrongPredictionBeforeQuarantine)||policy.wrongPredictionBeforeQuarantine<1||
  !["RECONCILED","UNKNOWN","DISCONNECTED"].includes(input.brokerState)||
  !["VALID","SUSPECT","INVALID"].includes(input.marketDataIntegrity)){
   reasons.push("Trade outcome or safety policy is invalid, stale or incomplete");
   actions.push("REQUIRE_HUMAN_REVIEW","BLOCK_NEW_ORDERS_FOR_STRATEGY");
   return output("SYSTEM_HALTED","CRITICAL");
 }
 const wrong=input.realizedReturnPct!==0&&(input.predictedSide==="LONG"?input.realizedReturnPct<0:input.realizedReturnPct>0);
 const loss=input.netPnlAccount<0;
 if(wrong){reasons.push("Realized market direction contradicted the strategy prediction");actions.push("REVIEW_MODEL_AND_SIGNAL");}
 if(loss)reasons.push("Closed trade produced a net loss after recorded costs");
 const lossMultiple=Math.max(0,-input.netPnlAccount)/input.plannedRiskAccount;
 const severeLoss=lossMultiple>policy.maxLossMultipleOfPlannedRisk;
 const drawdownBreach=input.accountDrawdownPct>=policy.maxAccountDrawdownPct;
 const dataUnsafe=input.marketDataIntegrity!=="VALID";
 const brokerUnsafe=input.brokerState!=="RECONCILED";
 if(severeLoss){reasons.push("Realized loss exceeded the configured multiple of planned risk");actions.push("QUARANTINE_STRATEGY","BLOCK_NEW_ORDERS_FOR_STRATEGY","REQUIRE_HUMAN_REVIEW");}
 if(wrong&&input.consecutiveStrategyLosses>=policy.consecutiveLossesBeforeQuarantine){reasons.push("Consecutive strategy losses reached the quarantine threshold");actions.push("QUARANTINE_STRATEGY","BLOCK_NEW_ORDERS_FOR_STRATEGY","REQUIRE_HUMAN_REVIEW");}
 if(wrong&&input.consecutiveStrategyLosses>=policy.wrongPredictionBeforeQuarantine){reasons.push("Repeated direction errors reached the quarantine threshold");actions.push("QUARANTINE_STRATEGY","BLOCK_NEW_ORDERS_FOR_STRATEGY","REQUIRE_HUMAN_REVIEW");}
 if(dataUnsafe){reasons.push("Market data integrity is suspect or invalid");actions.push("ACTIVATE_GLOBAL_KILL_SWITCH","RECONCILE_BROKER_POSITIONS","REQUIRE_HUMAN_REVIEW");}
 if(brokerUnsafe){reasons.push("Broker state is disconnected or unreconciled; exposure may be unknown");actions.push("ACTIVATE_GLOBAL_KILL_SWITCH","RECONCILE_BROKER_POSITIONS","REQUIRE_HUMAN_REVIEW");}
 if(drawdownBreach){reasons.push("Account drawdown reached the hard safety threshold");actions.push("ACTIVATE_GLOBAL_KILL_SWITCH","RECONCILE_BROKER_POSITIONS","REQUIRE_HUMAN_REVIEW");}
 if(actions.includes("QUARANTINE_STRATEGY")||actions.includes("ACTIVATE_GLOBAL_KILL_SWITCH")) actions.push("CANCEL_UNFILLED_ORDERS_AFTER_BROKER_CONFIRMATION");
 if(actions.includes("ACTIVATE_GLOBAL_KILL_SWITCH")) return output("SYSTEM_HALTED","CRITICAL",wrong,loss);
 if(actions.includes("QUARANTINE_STRATEGY")) return output("STRATEGY_QUARANTINED","HIGH",wrong,loss);
 if(wrong||loss) {actions.push("REVIEW_MODEL_AND_SIGNAL","REQUIRE_HUMAN_REVIEW");return output("REVIEW","WARNING",wrong,loss);}
 return output("SAFE","INFO",false,false);
}
