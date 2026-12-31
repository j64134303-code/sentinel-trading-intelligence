export type BrokerEventType = "ORDER_ACKNOWLEDGED" | "PARTIAL_FILL" | "FILL" | "CANCELLED" | "REJECTED" | "FEE_CHARGED" | "POSITION_ADJUSTED" | "CASH_ADJUSTED" | "SPECIALIST_SETTLEMENT" | "MARGIN_REQUIREMENT_UPDATED" | "SPECIALIST_POSITION_RECONCILED";
export type SpecialistPositionEvidence =
 | {kind:"FOREX";instrument:string;quantity:number;unitsPerLot:number;baseCurrency:string;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number}
 | {kind:"SPOT";instrument:string;quantity:number;unitsPerContract:number;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number}
 | {kind:"CFD";instrument:string;quantity:number;unitsPerContract:number;contractMultiplier:number;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number}
 | {kind:"FUTURE";instrument:string;quantity:number;contractMultiplier:number;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number;expiryAt:number}
 | {kind:"PERPETUAL";instrument:string;quantity:number;contractMultiplier:number;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number;fundingIntervalMs:number}
 | {kind:"OPTION";instrument:string;quantity:number;contractMultiplier:number;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number;right:"CALL"|"PUT";exercise:"EUROPEAN"|"AMERICAN";settlement:"CASH"|"PHYSICAL";strike:number;expiryAt:number}
 | {kind:"BOND";instrument:string;quantity:number;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number;faceValuePerUnit:number;annualCouponRate:number;maturityAt:number;dayCount:"ACT/360"|"ACT/365"|"30E/360"};
export interface BrokerEvent {
  brokerId: string; accountId: string; eventId: string; sequence: number;
  type: BrokerEventType; occurredAt: number; receivedAt: number;
  clientOrderId?: string; brokerOrderId?: string; instrument?: string;
  quantity?: number; price?: number; feeMinor?: number; currency?: string;
  adjustmentReference?: string;
  settlementKind?:"FOREX_TRADE"|"SPOT_TRADE"|"CFD_CASH"|"FUTURES_VARIATION"|"PERPETUAL_FUNDING"|"OPTION_EXPIRY_CASH"|"OPTION_PHYSICAL_DELIVERY"|"BOND_COUPON"|"BOND_MATURITY"|"BORROW"|"FINANCING"|"TAX"|"CORPORATE_ACTION";
  cashFlows?:readonly {currency:string;amountMinor:number}[];
  assetDelta?:{instrument:string;quantity:number};
  initialMarginMinor?:number;maintenanceMarginMinor?:number;venue?:string;observedAt?:number;
  specialistPosition?:SpecialistPositionEvidence;
  authenticationVerified: boolean; provenanceId: string;
}
export interface BrokerEventStreamState {
  brokerId: string; accountId: string; lastSequence: number; lastOccurredAt: number;
  lastReceivedAt: number; processed: Readonly<Record<string,string>>;
}
export interface BrokerEventDecision {
  accepted: boolean; duplicate: boolean; halt: boolean; nextState: BrokerEventStreamState;
  reasons: string[];
}
function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "["+value.map(stable).join(",")+"]";
  const o=value as Record<string,unknown>;
  return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
}
function validEvent(e: BrokerEvent): string[] {
  const r:string[]=[];
  if (!e.brokerId?.trim() || !e.accountId?.trim() || !e.eventId?.trim() || !e.provenanceId?.trim()) r.push("Broker event identity or provenance is missing");
  if (!Number.isSafeInteger(e.sequence) || e.sequence < 1) r.push("Broker event sequence is invalid");
  if (!e.authenticationVerified) r.push("Broker event authentication is not verified");
  if (!Number.isSafeInteger(e.occurredAt) || !Number.isSafeInteger(e.receivedAt) || e.occurredAt <= 0 || e.receivedAt < e.occurredAt) r.push("Broker event timestamps are invalid");
  const orderTypes:BrokerEventType[]=["ORDER_ACKNOWLEDGED","PARTIAL_FILL","FILL","CANCELLED","REJECTED"];
  if (orderTypes.includes(e.type) && (!e.clientOrderId?.trim() || !e.brokerOrderId?.trim() || !e.instrument?.trim())) r.push("Order event is missing order identity");
  if ((e.type==="PARTIAL_FILL" || e.type==="FILL") && (!Number.isFinite(e.quantity) || (e.quantity??0)<=0 || !Number.isFinite(e.price) || (e.price??0)<=0)) r.push("Fill quantity or price is invalid");
  if (e.type==="PARTIAL_FILL" && (!/^[A-Z]{3}$/.test(e.currency??""))) r.push("Partial fill currency is missing");
  if (e.type==="FILL" && (!/^[A-Z]{3}$/.test(e.currency??""))) r.push("Fill currency is missing");
  if (e.type==="FEE_CHARGED" && (!e.clientOrderId?.trim() || !Number.isSafeInteger(e.feeMinor) || (e.feeMinor??0)<0 || !/^[A-Z]{3}$/.test(e.currency??""))) r.push("Fee event is incomplete or invalid");
  if ((e.type==="POSITION_ADJUSTED" || e.type==="CASH_ADJUSTED") && (!e.adjustmentReference?.trim() || !/^[A-Z]{3}$/.test(e.currency??""))) r.push("Account adjustment requires a reference and currency");
  if (e.type==="POSITION_ADJUSTED" && (!e.instrument?.trim() || !Number.isFinite(e.quantity) || e.quantity===0)) r.push("Position adjustment is invalid");
  if(e.type==="SPECIALIST_SETTLEMENT"){
    if(!["FOREX_TRADE","SPOT_TRADE","CFD_CASH","FUTURES_VARIATION","PERPETUAL_FUNDING","OPTION_EXPIRY_CASH","OPTION_PHYSICAL_DELIVERY","BOND_COUPON","BOND_MATURITY","BORROW","FINANCING","TAX","CORPORATE_ACTION"].includes(e.settlementKind??"")||!Array.isArray(e.cashFlows)||e.cashFlows.length===0)r.push("Specialist settlement requires a supported kind and cashflow legs");
    if(e.cashFlows?.some(x=>! /^[A-Z]{3}$/.test(x.currency)||!Number.isSafeInteger(x.amountMinor)))r.push("Specialist settlement cashflow leg is invalid");
    if(e.assetDelta&&(!e.assetDelta.instrument?.trim()||!Number.isFinite(e.assetDelta.quantity)||e.assetDelta.quantity===0))r.push("Specialist settlement asset delta is invalid");
    if(e.settlementKind==="OPTION_PHYSICAL_DELIVERY"&&!e.assetDelta)r.push("Physical option delivery requires explicit asset delivery evidence");
  }
  if(e.type==="SPECIALIST_POSITION_RECONCILED"){
    const p=e.specialistPosition;
    if(!p||!["FOREX","SPOT","CFD","FUTURE","PERPETUAL","OPTION","BOND"].includes(p.kind)||!p.instrument?.trim()||!p.venue?.trim()||!Number.isFinite(p.quantity)||p.quantity===0||!Number.isFinite(p.averagePrice)||p.averagePrice<=0||! /^[A-Z]{3}$/.test(p.quoteCurrency)||!Number.isSafeInteger(p.observedAt)||p.observedAt>e.occurredAt)r.push("Specialist position evidence is incomplete or stale");
    if(p&&p.kind==="FOREX"&&(!/^[A-Z]{3}$/.test(p.baseCurrency)||!/^[A-Z]{3}$/.test(p.quoteCurrency)||!Number.isFinite(p.unitsPerLot)||p.unitsPerLot<=0))r.push("Forex position contract specification is invalid");
    if(p&&p.kind==="SPOT"&&(!Number.isFinite(p.unitsPerContract)||p.unitsPerContract<=0))r.push("Spot position contract specification is invalid");
    if(p&&(p.kind==="CFD"||p.kind==="FUTURE"||p.kind==="PERPETUAL"||p.kind==="OPTION")&&(!Number.isFinite(p.contractMultiplier)||p.contractMultiplier<=0))r.push("Specialist contract multiplier is invalid");
    if(p&&p.kind==="CFD"&&(!Number.isFinite(p.unitsPerContract)||p.unitsPerContract<=0))r.push("CFD contract units are invalid");
    if(p&&p.kind==="FUTURE"&&(!Number.isFinite(p.expiryAt)||p.expiryAt<=e.occurredAt))r.push("Future expiry is invalid");
    if(p&&p.kind==="PERPETUAL"&&(!Number.isSafeInteger(p.fundingIntervalMs)||p.fundingIntervalMs<=0))r.push("Perpetual funding interval is invalid");
    if(p&&p.kind==="OPTION"&&(!["CALL","PUT"].includes(p.right)||!["EUROPEAN","AMERICAN"].includes(p.exercise)||!["CASH","PHYSICAL"].includes(p.settlement)||!Number.isFinite(p.strike)||p.strike<=0||!Number.isFinite(p.expiryAt)||p.expiryAt<=e.occurredAt))r.push("Option contract terms are invalid");
    if(p&&p.kind==="BOND"&&(!["ACT/360","ACT/365","30E/360"].includes(p.dayCount)||!Number.isFinite(p.faceValuePerUnit)||p.faceValuePerUnit<=0||!Number.isFinite(p.annualCouponRate)||p.annualCouponRate<0||!Number.isFinite(p.maturityAt)||p.maturityAt<=e.occurredAt))r.push("Bond contract terms are invalid");
  }
  if(e.type==="MARGIN_REQUIREMENT_UPDATED"&&(!Number.isSafeInteger(e.initialMarginMinor)||!Number.isSafeInteger(e.maintenanceMarginMinor)|| (e.initialMarginMinor??-1)<(e.maintenanceMarginMinor??0)||(e.maintenanceMarginMinor??-1)<0||!e.venue?.trim()||!e.instrument?.trim()||!Number.isSafeInteger(e.observedAt)||e.observedAt!>e.occurredAt||! /^[A-Z]{3}$/.test(e.currency??"")))r.push("Verified margin requirement update is incomplete");
  if (e.type==="CASH_ADJUSTED" && (!Number.isSafeInteger(e.feeMinor) || e.feeMinor===0)) r.push("Cash adjustment amount is invalid");
  if (!["ORDER_ACKNOWLEDGED","PARTIAL_FILL","FILL","CANCELLED","REJECTED","FEE_CHARGED","POSITION_ADJUSTED","CASH_ADJUSTED","SPECIALIST_SETTLEMENT","MARGIN_REQUIREMENT_UPDATED","SPECIALIST_POSITION_RECONCILED"].includes(e.type)) r.push("Unsupported broker event type");
  return r;
}
/** Pure stream-integrity gate. A production store must persist state and raw event atomically. */
export function acceptBrokerEvent(state: BrokerEventStreamState, event: BrokerEvent, now: number, maxEventAgeMs: number): BrokerEventDecision {
  const fail=(reasons:string[]):BrokerEventDecision=>({accepted:false,duplicate:false,halt:true,nextState:state,reasons:[...new Set(reasons)]});
  if (!state || !event || typeof state!=="object" || typeof event!=="object") return fail(["Missing broker event stream state"]);
  const reasons=validEvent(event);
  if (event.brokerId!==state.brokerId || event.accountId!==state.accountId) reasons.push("Broker event account identity mismatch");
  if (!Number.isFinite(now) || !Number.isFinite(maxEventAgeMs) || maxEventAgeMs<0 || event.receivedAt>now || now-event.receivedAt>maxEventAgeMs) reasons.push("Broker event is stale or future-dated");
  if (event.occurredAt < state.lastOccurredAt || event.receivedAt < state.lastReceivedAt) reasons.push("Broker event chronology moved backwards");
  const fingerprint=stable(event);
  const prior=state.processed[event.eventId];
  if (prior!==undefined) {
    if (prior===fingerprint && event.sequence<=state.lastSequence) return {accepted:true,duplicate:true,halt:false,nextState:state,reasons:[]};
    reasons.push("Broker event ID was replayed with conflicting content");
  }
  if (event.sequence!==state.lastSequence+1) reasons.push(event.sequence<=state.lastSequence ? "Broker event sequence replayed" : "Broker event sequence gap detected");
  if (reasons.length) return fail(reasons);
  const processed={...state.processed,[event.eventId]:fingerprint};
  return {accepted:true,duplicate:false,halt:false,nextState:{...state,lastSequence:event.sequence,lastOccurredAt:event.occurredAt,lastReceivedAt:event.receivedAt,processed},reasons:[]};
}
