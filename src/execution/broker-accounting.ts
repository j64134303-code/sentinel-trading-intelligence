import type { BrokerEvent } from "./broker-event-stream.ts";

export type AccountingSide = "BUY" | "SELL";
export type AccountingOrderStatus = "ACKNOWLEDGED" | "PARTIALLY_FILLED" | "FILLED" | "CANCELLED" | "REJECTED";
export interface AccountingOrder {
  clientOrderId: string;
  brokerOrderId: string;
  instrument: string;
  side: AccountingSide;
  requestedQuantity: number;
  filledQuantity: number;
  status: AccountingOrderStatus;
  currency: string;
}
export interface AccountingFill {
  eventId: string;
  clientOrderId: string;
  instrument: string;
  side: AccountingSide;
  quantity: number;
  price: number;
  currency: string;
  occurredAt: number;
}
export interface AccountingPosition {
  instrument: string;
  quantity: number;
  side: "LONG" | "SHORT";
  averagePrice: number;
  currency: string;
  realisedPnl: number;
}
export interface AccountingCash {
  currency: string;
  amountMinor: number;
}
export interface AccountingState {
  brokerId: string;
  accountId: string;
  lastSequence: number;
  orders: Readonly<Record<string, AccountingOrder>>;
  fills: readonly AccountingFill[];
  positions: readonly AccountingPosition[];
  cash: readonly AccountingCash[];
  fees: readonly {eventId:string;clientOrderId:string;amountMinor:number;currency:string}[];
  realisedPnl: readonly {eventId:string;instrument:string;amount:number;currency:string}[];
  appliedEventIds: Readonly<Record<string,string>>;
  halted: boolean;
  haltReasons: readonly string[];
  specialistSettlements?:readonly {eventId:string;kind:string;cashFlows:readonly {currency:string;amountMinor:number}[];assetDelta?:{instrument:string;quantity:number};occurredAt:number}[];
  marginRequirements?:readonly {instrument:string;venue:string;currency:string;initialMarginMinor:number;maintenanceMarginMinor:number;observedAt:number;sourceEventId:string}[];
  specialistPositions?:readonly {kind:string;instrument:string;quantity:number;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number;contract:Readonly<Record<string,string|number>>;sourceEventId:string}[];
}
export interface AccountingDecision {
  accepted: boolean;
  duplicate: boolean;
  state: AccountingState;
  reasons: string[];
}
function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "["+value.map(stable).join(",")+"]";
  const object=value as Record<string,unknown>;
  return "{"+Object.keys(object).sort().map(k=>JSON.stringify(k)+":"+stable(object[k])).join(",")+"}";
}
function halt(state:AccountingState,reasons:string[]):AccountingDecision {
  return {accepted:false,duplicate:false,state:{...state,halted:true,haltReasons:[...new Set([...state.haltReasons,...reasons])]},reasons};
}
function validNumber(n:number):boolean { return Number.isFinite(n) && Math.abs(n)<Number.MAX_SAFE_INTEGER; }
function setCash(rows:readonly AccountingCash[],currency:string,delta:number):AccountingCash[] {
  const map=new Map(rows.map(x=>[x.currency,x.amountMinor]));
  const next=(map.get(currency)??0)+delta;
  if (!Number.isSafeInteger(next)) throw new Error("Cash projection overflow");
  map.set(currency,next);
  return [...map].map(([c,amountMinor])=>({currency:c,amountMinor}));
}
/**
 * Deterministic accounting projection. Only call after the broker event has
 * passed acceptBrokerEvent and the raw event + cursor have committed atomically.
 * This projection supports linear, same-currency instruments only.
 */
export function applyAcceptedBrokerEvent(state:AccountingState,event:BrokerEvent):AccountingDecision {
  if (state.halted) return {accepted:false,duplicate:false,state,reasons:["Accounting projection is halted"]};
  if (event.brokerId!==state.brokerId || event.accountId!==state.accountId) return halt(state,["Broker/account identity mismatch"]);
  const fingerprint=stable(event);
  const prior=state.appliedEventIds[event.eventId];
  if (prior!==undefined) return prior===fingerprint
    ? {accepted:true,duplicate:true,state,reasons:[]}
    : halt(state,["Accounting event ID replayed with conflicting content"]);
  if (event.sequence!==state.lastSequence+1) return halt(state,["Accounting event sequence is not contiguous"]);
  if (!event.eventId?.trim() || !event.authenticationVerified || !event.provenanceId?.trim()) return halt(state,["Event identity or authenticated provenance is missing"]);
  let orders={...state.orders};
  let fills=[...state.fills];
  let positions=[...state.positions];
  let cash=[...state.cash];
  let fees=[...state.fees];
  let realisedPnl=[...state.realisedPnl];
  let specialistSettlements=[...(state.specialistSettlements??[])];
  let marginRequirements=[...(state.marginRequirements??[])];
  let specialistPositions=[...(state.specialistPositions??[])];
  try {
    if (event.type==="ORDER_ACKNOWLEDGED" || event.type==="PARTIAL_FILL" || event.type==="FILL" || event.type==="CANCELLED" || event.type==="REJECTED" || event.type==="FEE_CHARGED") {
      const id=event.clientOrderId??"";
      const order=orders[id];
      if (!order || order.brokerOrderId!==event.brokerOrderId) return halt(state,["Broker event references an unknown or mismatched order"]);
      if (event.type==="ORDER_ACKNOWLEDGED") {
        if (order.status==="CANCELLED" || order.status==="REJECTED" || order.status==="FILLED") return halt(state,["Acknowledgement conflicts with terminal order state"]);
        if (order.status!=="PARTIALLY_FILLED") orders[id]={...order,status:"ACKNOWLEDGED"};
      } else if (event.type==="PARTIAL_FILL" || event.type==="FILL") {
        if (order.status==="CANCELLED" || order.status==="REJECTED" || order.status==="FILLED") return halt(state,["Fill received after terminal order state"]);
        if (event.instrument!==order.instrument || event.currency!==order.currency || !validNumber(event.quantity??NaN) || !validNumber(event.price??NaN)) return halt(state,["Fill instrument, currency or numeric values mismatch"]);
        const quantity=event.quantity!,price=event.price!;
        if (quantity<=0 || price<=0 || order.filledQuantity+quantity>order.requestedQuantity+1e-10) return halt(state,["Fill is invalid or exceeds requested order quantity"]);
        const total=order.filledQuantity+quantity;
        const status:AccountingOrderStatus=event.type==="FILL" || Math.abs(total-order.requestedQuantity)<1e-10 ? "FILLED":"PARTIALLY_FILLED";
        if (event.type==="FILL" && status!=="FILLED") return halt(state,["Full-fill event does not complete requested quantity"]);
        orders[id]={...order,filledQuantity:total,status};
        fills.push({eventId:event.eventId,clientOrderId:id,instrument:order.instrument,side:order.side,quantity,price,currency:order.currency,occurredAt:event.occurredAt});
        const index=positions.findIndex(p=>p.instrument===order.instrument);
        const old=index>=0?positions[index]:undefined;
        const signed=(order.side==="BUY"?1:-1)*quantity;
        if (!old) positions.push({instrument:order.instrument,quantity,side:order.side==="BUY"?"LONG":"SHORT",averagePrice:price,currency:order.currency,realisedPnl:0});
        else {
          if (old.currency!==order.currency) return halt(state,["Position currency mismatch requires reconciliation"]);
          const oldSigned=old.side==="LONG"?old.quantity:-old.quantity;
          if (oldSigned*signed>0) {
            const newQty=old.quantity+quantity;
            positions[index]={...old,quantity:newQty,averagePrice:(old.averagePrice*old.quantity+price*quantity)/newQty};
          } else {
            const closed=Math.min(old.quantity,quantity);
            const pnl=(price-old.averagePrice)*closed*(old.side==="LONG"?1:-1);
            if (!validNumber(pnl)) return halt(state,["Realised P&L overflow"]);
            realisedPnl.push({eventId:event.eventId,instrument:order.instrument,amount:pnl,currency:order.currency});
            const remaining=old.quantity-closed, incoming=quantity-closed;
            if (remaining>1e-10 && incoming>1e-10) return halt(state,["Position flip in one fill requires explicit close/open accounting"]);
            if (remaining>1e-10) positions[index]={...old,quantity:remaining,realisedPnl:old.realisedPnl+pnl};
            else if (incoming>1e-10) positions[index]={instrument:order.instrument,quantity:incoming,side:order.side==="BUY"?"LONG":"SHORT",averagePrice:price,currency:order.currency,realisedPnl:old.realisedPnl+pnl};
            else positions.splice(index,1);
          }
        }
      } else if (event.type==="CANCELLED" || event.type==="REJECTED") {
        if (order.status==="FILLED" || order.status==="CANCELLED" || order.status==="REJECTED") return halt(state,["Conflicting terminal order transition"]);
        orders[id]={...order,status:event.type};
      } else {
        if (!Number.isSafeInteger(event.feeMinor) || event.feeMinor!<0 || event.currency!==order.currency) return halt(state,["Fee amount or currency is invalid"]);
        fees.push({eventId:event.eventId,clientOrderId:id,amountMinor:event.feeMinor!,currency:event.currency!});
        cash=setCash(cash,event.currency!,-event.feeMinor!);
      }
    } else if (event.type==="CASH_ADJUSTED") {
      if (!event.adjustmentReference?.trim() || !Number.isSafeInteger(event.feeMinor) || !event.currency?.trim()) return halt(state,["Cash adjustment is incomplete"]);
      cash=setCash(cash,event.currency!,event.feeMinor!);
    } else if(event.type==="SPECIALIST_SETTLEMENT"){
      const legs=event.cashFlows??[];
      if(!["FOREX_TRADE","SPOT_TRADE","CFD_CASH","FUTURES_VARIATION","PERPETUAL_FUNDING","OPTION_EXPIRY_CASH","OPTION_PHYSICAL_DELIVERY","BOND_COUPON","BOND_MATURITY","BORROW","FINANCING","TAX","CORPORATE_ACTION"].includes(event.settlementKind??"")||legs.length===0||legs.some(x=>! /^[A-Z]{3}$/.test(x.currency)||!Number.isSafeInteger(x.amountMinor)))return halt(state,["Specialist settlement legs are invalid"]);
      if(event.assetDelta&&(!event.assetDelta.instrument?.trim()||!validNumber(event.assetDelta.quantity)||event.assetDelta.quantity===0))return halt(state,["Specialist settlement asset delivery is invalid"]);
      if(event.settlementKind==="OPTION_PHYSICAL_DELIVERY"&&!event.assetDelta)return halt(state,["Physical option delivery lacks explicit asset delivery evidence"]);
      for(const leg of legs)cash=setCash(cash,leg.currency,leg.amountMinor);
      specialistSettlements.push({eventId:event.eventId,kind:event.settlementKind!,cashFlows:legs.map(x=>({...x})),...(event.assetDelta?{assetDelta:{...event.assetDelta}}:{}),occurredAt:event.occurredAt});
    } else if(event.type==="SPECIALIST_POSITION_RECONCILED"){
      const p=event.specialistPosition;
      if(!p||!["FOREX","SPOT","CFD","FUTURE","PERPETUAL","OPTION","BOND"].includes(p.kind)||!p.instrument?.trim()||!p.venue?.trim()||!validNumber(p.quantity)||p.quantity===0||!validNumber(p.averagePrice)||p.averagePrice<=0||!/^[A-Z]{3}$/.test(p.quoteCurrency)||!Number.isFinite(p.observedAt)||p.observedAt>event.occurredAt)return halt(state,["Specialist position evidence is invalid"]);
      if(p.kind==="FOREX"&&(!/^[A-Z]{3}$/.test(p.baseCurrency)||p.baseCurrency===p.quoteCurrency||!validNumber(p.unitsPerLot)||p.unitsPerLot<=0))return halt(state,["Forex position contract specification is invalid"]);
      if(p.kind==="SPOT"&&(!validNumber(p.unitsPerContract)||p.unitsPerContract<=0))return halt(state,["Spot position contract specification is invalid"]);
      if(p.kind==="CFD"&&(!validNumber(p.unitsPerContract)||p.unitsPerContract<=0||!validNumber(p.contractMultiplier)||p.contractMultiplier<=0))return halt(state,["CFD position contract specification is invalid"]);
      if(p.kind==="FUTURE"&&(!validNumber(p.contractMultiplier)||p.contractMultiplier<=0||!Number.isFinite(p.expiryAt)||p.expiryAt<=event.occurredAt))return halt(state,["Future position contract specification is invalid"]);
      if(p.kind==="PERPETUAL"&&(!validNumber(p.contractMultiplier)||p.contractMultiplier<=0||!Number.isSafeInteger(p.fundingIntervalMs)||p.fundingIntervalMs<=0))return halt(state,["Perpetual position contract specification is invalid"]);
      if(p.kind==="OPTION"&&(!["CALL","PUT"].includes(p.right)||!["EUROPEAN","AMERICAN"].includes(p.exercise)||!["CASH","PHYSICAL"].includes(p.settlement)||!validNumber(p.contractMultiplier)||p.contractMultiplier<=0||!validNumber(p.strike)||p.strike<=0||!Number.isFinite(p.expiryAt)||p.expiryAt<=event.occurredAt))return halt(state,["Option position contract specification is invalid"]);
      if(p.kind==="BOND"&&(!["ACT/360","ACT/365","30E/360"].includes(p.dayCount)||!validNumber(p.faceValuePerUnit)||p.faceValuePerUnit<=0||!validNumber(p.annualCouponRate)||p.annualCouponRate<0||!Number.isFinite(p.maturityAt)||p.maturityAt<=event.occurredAt))return halt(state,["Bond position contract specification is invalid"]);
      const {kind,instrument,quantity,quoteCurrency,averagePrice,venue,observedAt,...contract}=p;
      specialistPositions=specialistPositions.filter(x=>!(x.instrument===instrument&&x.venue===venue));
      specialistPositions.push({kind,instrument,quantity,quoteCurrency,averagePrice,venue,observedAt,contract,sourceEventId:event.eventId});
    } else if(event.type==="MARGIN_REQUIREMENT_UPDATED"){
      if(!event.instrument?.trim()||!event.venue?.trim()||!/^[A-Z]{3}$/.test(event.currency??"")||!Number.isSafeInteger(event.initialMarginMinor)||!Number.isSafeInteger(event.maintenanceMarginMinor)||event.initialMarginMinor!<event.maintenanceMarginMinor!||event.maintenanceMarginMinor!<0||!Number.isFinite(event.observedAt)||event.observedAt!>event.occurredAt)return halt(state,["Margin requirement update is invalid"]);
      marginRequirements=marginRequirements.filter(x=>!(x.instrument===event.instrument&&x.venue===event.venue));
      marginRequirements.push({instrument:event.instrument,venue:event.venue!,currency:event.currency!,initialMarginMinor:event.initialMarginMinor!,maintenanceMarginMinor:event.maintenanceMarginMinor!,observedAt:event.observedAt!,sourceEventId:event.eventId});
    } else if (event.type==="POSITION_ADJUSTED") {
      return halt(state,["Position adjustments require a corporate-action or venue-specific adapter"]);
    } else return halt(state,["Unsupported broker event type"]);
  } catch (error) {
    return halt(state,[error instanceof Error?error.message:"Accounting projection failed"]);
  }
  return {accepted:true,duplicate:false,state:{...state,lastSequence:event.sequence,orders,fills,positions,cash,fees,realisedPnl,specialistSettlements,marginRequirements,specialistPositions,appliedEventIds:{...state.appliedEventIds,[event.eventId]:fingerprint}},reasons:[]};
}
