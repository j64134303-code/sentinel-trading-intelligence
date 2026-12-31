export type BrokerEventType = "ORDER_ACKNOWLEDGED" | "PARTIAL_FILL" | "FILL" | "CANCELLED" | "REJECTED" | "FEE_CHARGED" | "POSITION_ADJUSTED" | "CASH_ADJUSTED" | "SPECIALIST_SETTLEMENT" | "MARGIN_REQUIREMENT_UPDATED";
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
  if (!Number.isFinite(e.occurredAt) || !Number.isFinite(e.receivedAt) || e.occurredAt <= 0 || e.receivedAt < e.occurredAt) r.push("Broker event timestamps are invalid");
  const orderTypes:BrokerEventType[]=["ORDER_ACKNOWLEDGED","PARTIAL_FILL","FILL","CANCELLED","REJECTED"];
  if (orderTypes.includes(e.type) && (!e.clientOrderId?.trim() || !e.brokerOrderId?.trim() || !e.instrument?.trim())) r.push("Order event is missing order identity");
  if ((e.type==="PARTIAL_FILL" || e.type==="FILL") && (!Number.isFinite(e.quantity) || (e.quantity??0)<=0 || !Number.isFinite(e.price) || (e.price??0)<=0)) r.push("Fill quantity or price is invalid");
  if (e.type==="PARTIAL_FILL" && (!e.currency?.trim())) r.push("Partial fill currency is missing");
  if (e.type==="FILL" && (!e.currency?.trim())) r.push("Fill currency is missing");
  if (e.type==="FEE_CHARGED" && (!e.clientOrderId?.trim() || !Number.isSafeInteger(e.feeMinor) || (e.feeMinor??0)<0 || !e.currency?.trim())) r.push("Fee event is incomplete or invalid");
  if ((e.type==="POSITION_ADJUSTED" || e.type==="CASH_ADJUSTED") && (!e.adjustmentReference?.trim() || !e.currency?.trim())) r.push("Account adjustment requires a reference and currency");
  if (e.type==="POSITION_ADJUSTED" && (!e.instrument?.trim() || !Number.isFinite(e.quantity) || e.quantity===0)) r.push("Position adjustment is invalid");
  if(e.type==="SPECIALIST_SETTLEMENT"){
    if(!e.settlementKind||!Array.isArray(e.cashFlows)||e.cashFlows.length===0)r.push("Specialist settlement requires a kind and cashflow legs");
    if(e.cashFlows?.some(x=>! /^[A-Z]{3}$/.test(x.currency)||!Number.isSafeInteger(x.amountMinor)))r.push("Specialist settlement cashflow leg is invalid");
    if(e.assetDelta&&(!e.assetDelta.instrument?.trim()||!Number.isFinite(e.assetDelta.quantity)||e.assetDelta.quantity===0))r.push("Specialist settlement asset delta is invalid");
    if(e.settlementKind==="OPTION_PHYSICAL_DELIVERY"&&!e.assetDelta)r.push("Physical option delivery requires explicit asset delivery evidence");
  }
  if(e.type==="MARGIN_REQUIREMENT_UPDATED"&&(!Number.isSafeInteger(e.initialMarginMinor)||!Number.isSafeInteger(e.maintenanceMarginMinor)|| (e.initialMarginMinor??-1)<(e.maintenanceMarginMinor??0)||(e.maintenanceMarginMinor??-1)<0||!e.venue?.trim()||!e.instrument?.trim()||!Number.isFinite(e.observedAt)||!e.currency?.trim()))r.push("Verified margin requirement update is incomplete");
  if (e.type==="CASH_ADJUSTED" && (!Number.isSafeInteger(e.feeMinor) || e.feeMinor===0)) r.push("Cash adjustment amount is invalid");
  if (!["ORDER_ACKNOWLEDGED","PARTIAL_FILL","FILL","CANCELLED","REJECTED","FEE_CHARGED","POSITION_ADJUSTED","CASH_ADJUSTED","SPECIALIST_SETTLEMENT","MARGIN_REQUIREMENT_UPDATED"].includes(e.type)) r.push("Unsupported broker event type");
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
