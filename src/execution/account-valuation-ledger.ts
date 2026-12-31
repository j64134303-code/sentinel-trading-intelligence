export type CashMovementKind = "TRADE_PRINCIPAL" | "FEE" | "FINANCING" | "DIVIDEND" | "SETTLEMENT" | "TAX" | "DEPOSIT" | "WITHDRAWAL" | "CORPORATE_ACTION" | "OTHER";
export interface AccountCashMovement {
  eventId:string; sequence:number; currency:string; amountMinor:number;
  kind:CashMovementKind; reference:string; occurredAt:number;
  authenticated:boolean; provenanceId:string;
}
export interface PositionValuationMark {
  markId:string; instrument:string; quantity:number; side:"LONG"|"SHORT";
  averagePrice:number; markPrice:number; quoteCurrency:string;
  equityContributionMinor:number; unrealisedPnlMinor:number;
  marginRequiredMinor:number; accountCurrency:string;
  observedAt:number; sourceId:string; independentlyVerified:boolean;
}
export interface AccountFxMark {
  markId:string; fromCurrency:string; toCurrency:string; rate:number;
  observedAt:number; sourceId:string; independentlyVerified:boolean;
}
export interface AccountValuationState {
  accountId:string; accountCurrency:string; lastSequence:number;
  cash:readonly {currency:string;amountMinor:number}[];
  cashMovements:readonly AccountCashMovement[];
  positionMarks:readonly PositionValuationMark[];
  fxMarks:readonly AccountFxMark[];
  appliedEventIds:Readonly<Record<string,string>>;
  halted:boolean; haltReasons:readonly string[];
}
export type AccountValuationEvent =
 | {type:"CASH_MOVEMENT";movement:AccountCashMovement}
 | {type:"POSITION_MARK";mark:PositionValuationMark}
 | {type:"FX_MARK";mark:AccountFxMark};
export interface AccountValuationPolicy {maxMarkAgeMs:number;requiredInstruments:readonly string[];requiredCashCurrencies:readonly string[]}
export interface AccountValuationReport {
 status:"COMPLETE"|"INCOMPLETE"|"HALT";
 accountId:string;accountCurrency:string;cashAccountCurrencyMinor?:number;
 positionEquityContributionMinor?:number;equityMinor?:number;
 unrealisedPnlMinor?:number;marginRequiredMinor?:number;
 reasons:string[];asOf:number;
}
const finite=(n:number)=>Number.isFinite(n);
const stable=(v:unknown):string=>{if(v===null||typeof v!=="object")return JSON.stringify(v);if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";const o=v as Record<string,unknown>;return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";};
function fail(state:AccountValuationState,reasons:string[]){return {accepted:false as const,duplicate:false as const,state:{...state,halted:true,haltReasons:[...new Set([...state.haltReasons,...reasons])]},reasons};}
export function applyAccountValuationEvent(state:AccountValuationState,event:AccountValuationEvent){
 if(state.halted)return {accepted:false as const,duplicate:false as const,state,reasons:["Valuation ledger is halted"]};
 const id=event.type==="CASH_MOVEMENT"?event.movement.eventId:event.type==="POSITION_MARK"?event.mark.markId:event.mark.markId;
 const seq=event.type==="CASH_MOVEMENT"?event.movement.sequence:state.lastSequence+1;
 if(!id?.trim()||!Number.isSafeInteger(seq))return fail(state,["Valuation event identity or sequence is invalid"]);
 const fp=stable(event),prior=state.appliedEventIds[id];
 if(prior!==undefined)return prior===fp?{accepted:true as const,duplicate:true as const,state,reasons:[]} : fail(state,["Conflicting valuation event replay"]);
 if(seq!==state.lastSequence+1)return fail(state,["Valuation event sequence is invalid"]);
 let cash=[...state.cash],movements=[...state.cashMovements],positionMarks=[...state.positionMarks],fxMarks=[...state.fxMarks];
 if(event.type==="CASH_MOVEMENT"){
  const m=event.movement;
  if(!m.authenticated||!m.provenanceId?.trim()||!m.reference?.trim()||!/^([A-Z]{3})$/.test(m.currency)||!Number.isSafeInteger(m.amountMinor)||m.amountMinor===0||!finite(m.occurredAt)||m.occurredAt<=0)return fail(state,["Cash movement lacks valid authenticated evidence"]);
  const old=cash.find(x=>x.currency===m.currency)?.amountMinor??0,next=old+m.amountMinor;
  if(!Number.isSafeInteger(next))return fail(state,["Cash ledger overflow"]);
  cash=cash.filter(x=>x.currency!==m.currency);cash.push({currency:m.currency,amountMinor:next});movements.push(m);
 }else if(event.type==="POSITION_MARK"){
  const m=event.mark;
  if(!m.independentlyVerified||!m.sourceId?.trim()||!/^([A-Z]{3})$/.test(m.quoteCurrency)||m.accountCurrency!==state.accountCurrency||!m.instrument?.trim()||!finite(m.quantity)||m.quantity<=0||(m.side!=="LONG"&&m.side!=="SHORT")||!finite(m.averagePrice)||m.averagePrice<=0||!finite(m.markPrice)||m.markPrice<=0||![m.equityContributionMinor,m.unrealisedPnlMinor,m.marginRequiredMinor].every(Number.isSafeInteger)||m.marginRequiredMinor<0||!finite(m.observedAt)||m.observedAt<=0)return fail(state,["Position valuation mark is invalid or unverified"]);
  positionMarks=positionMarks.filter(x=>x.instrument!==m.instrument);positionMarks.push(m);
 }else{
  const m=event.mark;
  if(!m.independentlyVerified||!m.sourceId?.trim()||!/^([A-Z]{3})$/.test(m.fromCurrency)||!/^([A-Z]{3})$/.test(m.toCurrency)||m.fromCurrency===m.toCurrency||!finite(m.rate)||m.rate<=0||!finite(m.observedAt)||m.observedAt<=0)return fail(state,["FX valuation mark is invalid or unverified"]);
  fxMarks=fxMarks.filter(x=>!(x.fromCurrency===m.fromCurrency&&x.toCurrency===m.toCurrency));fxMarks.push(m);
 }
 return {accepted:true as const,duplicate:false as const,state:{...state,lastSequence:seq,cash,cashMovements:movements,positionMarks,fxMarks,appliedEventIds:{...state.appliedEventIds,[id]:fp}},reasons:[]};
}
export function assessAccountValuation(state:AccountValuationState,policy:AccountValuationPolicy,now:number):AccountValuationReport{
 const reasons:string[]=[];if(state.halted)reasons.push("Valuation ledger is halted");
 if(!finite(now)||!Number.isFinite(policy.maxMarkAgeMs)||policy.maxMarkAgeMs<0)reasons.push("Valuation clock or freshness policy is invalid");
 const fresh=(t:number)=>finite(t)&&t<=now&&now-t<=policy.maxMarkAgeMs;
 const marks=new Map(state.positionMarks.map(m=>[m.instrument,m]));
 for(const symbol of policy.requiredInstruments){const m=marks.get(symbol);if(!m)reasons.push("Missing position valuation mark: "+symbol);else if(!fresh(m.observedAt))reasons.push("Stale position valuation mark: "+symbol);}
 for(const currency of policy.requiredCashCurrencies){if(!state.cash.some(x=>x.currency===currency))reasons.push("Missing cash balance: "+currency);}
 const fx=(from:string)=>from===state.accountCurrency?1:state.fxMarks.find(m=>m.fromCurrency===from&&m.toCurrency===state.accountCurrency&&fresh(m.observedAt))?.rate;
 let cashAccount=0;for(const c of state.cash){const rate=fx(c.currency);if(rate===undefined){reasons.push("Missing fresh verified FX conversion: "+c.currency+"/"+state.accountCurrency);continue;}const converted=c.amountMinor*rate;if(!Number.isSafeInteger(Math.round(converted))){reasons.push("Cash conversion overflow: "+c.currency);continue;}cashAccount+=Math.round(converted);}
 const active=policy.requiredInstruments.map(s=>marks.get(s)).filter((m):m is PositionValuationMark=>!!m&&fresh(m.observedAt));
 const positionEquity=active.reduce((n,m)=>n+m.equityContributionMinor,0);
 const unrealised=active.reduce((n,m)=>n+m.unrealisedPnlMinor,0);
 const margin=active.reduce((n,m)=>n+m.marginRequiredMinor,0);
 if(![cashAccount,positionEquity,unrealised,margin,cashAccount+positionEquity].every(Number.isSafeInteger))reasons.push("Account valuation arithmetic overflow");
 const status:AccountValuationReport["status"]=state.halted?"HALT":reasons.length?"INCOMPLETE":"COMPLETE";
 return {status,accountId:state.accountId,accountCurrency:state.accountCurrency,...(status==="COMPLETE"?{cashAccountCurrencyMinor:cashAccount,positionEquityContributionMinor:positionEquity,equityMinor:cashAccount+positionEquity,unrealisedPnlMinor:unrealised,marginRequiredMinor:margin}:{}),reasons:[...new Set(reasons)],asOf:now};
}
