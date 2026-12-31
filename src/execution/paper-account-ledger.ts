import type { PaperExecutionResult, PaperIOCOrder } from "./paper-execution.ts";

export interface PaperCashBalance { currency:string; amountMinor:number; }
export interface PaperPosition {
 symbol:string; quoteCurrency:string; signedUnits:number; averageEntryPrice:number;
 marginUsedMinor:number;
}
export interface PaperAccountState {
 accountId:string; accountCurrency:string; sequence:number;
 cash:readonly PaperCashBalance[]; positions:readonly PaperPosition[];
 realisedPnlEvents:readonly {orderId:string;symbol:string;currency:string;amountMinor:number}[];
 feeEvents:readonly {orderId:string;symbol:string;currency:string;amountMinor:number}[];
 appliedOrders:Readonly<Record<string,string>>; halted:boolean; haltReasons:readonly string[];
}
export interface PaperInstrumentSpec {
 symbol:string; baseCurrency:string; quoteCurrency:string;
 unitsPerOrderUnit:number; initialMarginRate:number;
}
export interface PaperAccountPolicy { currencyMinorUnits:Readonly<Record<string,number>>; }
export interface PaperAccountDecision {
 accepted:boolean; duplicate:boolean; state:PaperAccountState;
 realisedPnlMinor:number; feesMinor:number; marginUsedMinor:number;
 availableMarginMinor:number; reasons:string[];
}
const finite=(n:number)=>Number.isFinite(n);
const stable=(v:unknown):string=>{
 if(v===null||typeof v!=="object")return JSON.stringify(v);
 if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";
 const o=v as Record<string,unknown>;
 return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
};
function minor(amount:number,currency:string,policy:PaperAccountPolicy):number {
 const decimals=policy.currencyMinorUnits[currency];
 if(!Number.isInteger(decimals)||decimals<0||decimals>6)throw new Error("Currency minor-unit scale is missing or invalid: "+currency);
 const value=Math.round(amount*10**decimals);
 if(!Number.isSafeInteger(value))throw new Error("Paper account amount overflow");
 return value;
}
function cashAmount(cash:readonly PaperCashBalance[],currency:string):number {
 return cash.find(x=>x.currency===currency)?.amountMinor??0;
}
function withCash(cash:readonly PaperCashBalance[],currency:string,delta:number):PaperCashBalance[] {
 const next=cashAmount(cash,currency)+delta;
 if(!Number.isSafeInteger(next))throw new Error("Paper cash balance overflow");
 return [...cash.filter(x=>x.currency!==currency),{currency,amountMinor:next}];
}
function halt(state:PaperAccountState,reasons:string[]):PaperAccountDecision {
 return {accepted:false,duplicate:false,state:{...state,halted:true,haltReasons:[...new Set([...state.haltReasons,...reasons])]},
  realisedPnlMinor:0,feesMinor:0,marginUsedMinor:0,availableMarginMinor:0,reasons};
}
function marginFor(positions:readonly PaperPosition[],currency:string):number {
 return positions.filter(p=>p.quoteCurrency===currency).reduce((n,p)=>n+p.marginUsedMinor,0);
}
export function createPaperAccountState(accountId:string,accountCurrency:string,openingCash:readonly PaperCashBalance[]):PaperAccountState {
 if(!accountId.trim()||! /^[A-Z]{3}$/.test(accountCurrency)||!Array.isArray(openingCash)||openingCash.length===0||
  openingCash.some(x=>!x||! /^[A-Z]{3}$/.test(x.currency)||!Number.isSafeInteger(x.amountMinor)||x.amountMinor<0)||
  new Set(openingCash.map(x=>x.currency)).size!==openingCash.length)throw new Error("Invalid paper account opening balances");
 return {accountId,accountCurrency,sequence:0,cash:openingCash.map(x=>({...x})),positions:[],realisedPnlEvents:[],feeEvents:[],appliedOrders:{},halted:false,haltReasons:[]};
}

/**
 * Applies a paper-only margin-instrument execution to an isolated paper account.
 * Cash is changed by realised P&L and fees; notional is not mistaken for a cash
 * debit/credit. Multi-currency balances remain separate until independently
 * verified FX marks are supplied to the account valuation layer.
 */
export function applyPaperExecutionToAccount(
 state:PaperAccountState,order:PaperIOCOrder,result:PaperExecutionResult,
 instrument:PaperInstrumentSpec,policy:PaperAccountPolicy,now:number
):PaperAccountDecision {
 const rejected=(reasons:string[])=>halt(state,reasons);
 if(state.halted)return rejected(["Paper account ledger is halted"]);
 if(!order||!result||!instrument||!policy||!finite(now)||!order.orderId?.trim()||
  result.orderId!==order.orderId||result.isPaperOnly!==true||result.canSubmitLiveOrder!==false||
  result.status==="REJECTED"||!["BUY","SELL"].includes(order.side)||
  order.symbol.trim().toUpperCase()!==instrument.symbol.trim().toUpperCase()||
  !/^[A-Z]{3}$/.test(instrument.baseCurrency)||!/^[A-Z]{3}$/.test(instrument.quoteCurrency)||
  !finite(instrument.unitsPerOrderUnit)||instrument.unitsPerOrderUnit<=0||
  !finite(instrument.initialMarginRate)||instrument.initialMarginRate<=0||instrument.initialMarginRate>1||
  !finite(order.quantity)||order.quantity<=0||!finite(order.limitPrice)||order.limitPrice<=0||
  !finite(order.submittedAt)||!finite(order.arrivalAt)||order.submittedAt>order.arrivalAt||order.arrivalAt>now||
  !finite(result.totalCostOrProceeds)||!finite(result.filledQuantity)||!finite(result.remainingQuantity)||!finite(result.grossNotional)||
  !finite(result.commission)||result.filledQuantity<0||result.remainingQuantity<0||result.grossNotional<0||result.commission<0||
  !Array.isArray(result.fills)||!Number.isSafeInteger(state.sequence)||state.sequence<0)
  return rejected(["Paper execution, account, instrument contract or clock is invalid"]);
 const fingerprint=stable({order,result,instrument});
 const prior=state.appliedOrders[order.orderId];
 if(prior!==undefined){
  if(prior===fingerprint)return {accepted:true,duplicate:true,state,realisedPnlMinor:0,feesMinor:0,marginUsedMinor:marginFor(state.positions,instrument.quoteCurrency),availableMarginMinor:cashAmount(state.cash,instrument.quoteCurrency)-marginFor(state.positions,instrument.quoteCurrency),reasons:[]};
  return rejected(["Conflicting paper execution replay for an existing order ID"]);
 }
 const fillQty=result.fills.reduce((n,f)=>n+f.quantity,0);
 const fillNotional=result.fills.reduce((n,f)=>n+f.notional,0);
 if(![fillQty,fillNotional].every(finite)||Math.abs(fillQty-result.filledQuantity)>1e-9||
  Math.abs(fillNotional-result.grossNotional)>Math.max(1e-8,result.grossNotional*1e-10)||
  Math.abs(result.filledQuantity+result.remainingQuantity-order.quantity)>1e-9||
  (result.status==="NO_FILL"&&(result.filledQuantity!==0||result.fills.length!==0))||
  (result.status==="FILLED"&&(result.filledQuantity<=0||result.remainingQuantity!==0))||
  (result.status==="PARTIAL_FILL"&&!(result.filledQuantity>0&&result.remainingQuantity>0))||
  Math.abs(result.totalCostOrProceeds-(order.side==="BUY"?result.grossNotional+result.commission:result.grossNotional-result.commission))>Math.max(1e-8,result.grossNotional*1e-10))
  return rejected(["Paper execution fill totals are internally inconsistent"]);
 let positions=[...state.positions],cash=[...state.cash],realised=0;
 const sign=order.side==="BUY"?1:-1;
 try{
  for(const fill of result.fills){
   if(!Number.isSafeInteger(fill.levelIndex)||fill.levelIndex<0||!finite(fill.displayedPrice)||fill.displayedPrice<=0||
    !finite(fill.quantity)||fill.quantity<=0||!finite(fill.simulatedFillPrice)||fill.simulatedFillPrice<=0||
    !finite(fill.notional)||Math.abs(fill.notional-fill.quantity*fill.simulatedFillPrice)>Math.max(1e-8,fill.notional*1e-10))
    return rejected(["Paper fill contains invalid price, quantity or notional"]);
   const index=positions.findIndex(p=>p.symbol===instrument.symbol);
   const old=index>=0?positions[index]:undefined;
   if(old&&old.quoteCurrency!==instrument.quoteCurrency)return rejected(["Existing paper position quote currency changed; reconciliation required"]);
   const delta=sign*fill.quantity*instrument.unitsPerOrderUnit;
   const oldUnits=old?.signedUnits??0,newUnits=oldUnits+delta;
   let average=fill.simulatedFillPrice,realisedThis=0;
   if(old&&oldUnits*delta>0)average=(Math.abs(oldUnits)*old.averageEntryPrice+Math.abs(delta)*fill.simulatedFillPrice)/Math.abs(newUnits);
   else if(old&&oldUnits*delta<0){
    const closed=Math.min(Math.abs(oldUnits),Math.abs(delta));
    realisedThis=(fill.simulatedFillPrice-old.averageEntryPrice)*closed*Math.sign(oldUnits);
    if(Math.abs(newUnits)>1e-10&&oldUnits*newUnits<0)average=fill.simulatedFillPrice;
    else if(Math.abs(newUnits)>1e-10)average=old.averageEntryPrice;
   }
   if(!finite(newUnits)||!finite(average)||!finite(realisedThis))return rejected(["Paper position arithmetic overflow"]);
   realised+=realisedThis;
   const margin=minor(Math.abs(newUnits)*average*instrument.initialMarginRate,instrument.quoteCurrency,policy);
   const next:PaperPosition={symbol:instrument.symbol,quoteCurrency:instrument.quoteCurrency,signedUnits:newUnits,averageEntryPrice:average,
    marginUsedMinor:margin};
   if(Math.abs(newUnits)<1e-10){if(index>=0)positions.splice(index,1);}
   else if(index>=0)positions[index]=next;else positions.push(next);
  }
  const realisedMinor=minor(realised,instrument.quoteCurrency,policy);
  const feesMinor=minor(result.commission*instrument.unitsPerOrderUnit,instrument.quoteCurrency,policy);
  cash=withCash(cash,instrument.quoteCurrency,realisedMinor-feesMinor);
  const used=positions.filter(p=>p.quoteCurrency===instrument.quoteCurrency).reduce((n,p)=>n+p.marginUsedMinor,0);
  const available=cashAmount(cash,instrument.quoteCurrency)-used;
  if(available<0)return rejected(["Paper account would breach initial margin; execution not applied"]);
  const realisedEvents=realisedMinor!==0?[...state.realisedPnlEvents,{orderId:order.orderId,symbol:instrument.symbol,currency:instrument.quoteCurrency,amountMinor:realisedMinor}]:[...state.realisedPnlEvents];
  const feeEvents=feesMinor!==0?[...state.feeEvents,{orderId:order.orderId,symbol:instrument.symbol,currency:instrument.quoteCurrency,amountMinor:feesMinor}]:[...state.feeEvents];
  const nextState:PaperAccountState={...state,sequence:state.sequence+1,cash,positions,realisedPnlEvents:realisedEvents,feeEvents,
   appliedOrders:{...state.appliedOrders,[order.orderId]:fingerprint}};
  return {accepted:true,duplicate:false,state:nextState,realisedPnlMinor:realisedMinor,feesMinor,
   marginUsedMinor:marginFor(positions,instrument.quoteCurrency),availableMarginMinor:available,reasons:[]};
 }catch(error){return rejected([error instanceof Error?error.message:"Paper account calculation failed"]);}
}
