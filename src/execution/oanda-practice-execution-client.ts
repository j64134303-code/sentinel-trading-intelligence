/**
 * OANDA v20 PRACTICE-only execution adapter.
 * This module has no LIVE host, no environment switch, and no live-account capability.
 * It is a broker transport, not a strategy or risk authority. Callers must obtain
 * Sentinel's independent demo-trade authorization before invoking submitMarketOrder.
 */
export interface OandaPracticeFill {
  orderId:string;
  tradeId?:string;
  instrument:string;
  units:number;
  price:number;
  time:string;
  transactionId:string;
}
export interface OandaPracticeOrderResult {
  status:"FILLED"|"ACCEPTED"|"CANCELLED"|"REJECTED";
  instrument:string;
  clientOrderId:string;
  orderId?:string;
  fill?:OandaPracticeFill;
  reason?:string;
  lastTransactionId:string;
}
export interface OandaDemoAuthorization {
  environment:"PRACTICE";
  demoExecutionEnabled:boolean;
  explicitApproval:boolean;
  systemId:string;
  strategyId:string;
  accountId:string;
  proposalId:string;
  approvalReference:string;
}
export interface OandaDemoExecutionAuthorizer { authorize(input:OandaDemoAuthorization):Promise<boolean>; }
export interface OandaPracticeOrderRequest {
  instrument:string;
  units:number;
  clientOrderId:string;
  stopLossPrice:number;
  takeProfitPrice?:number;
}
type FetchLike=typeof fetch;
const BASE="https://api-fxpractice.oanda.com";
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const nonEmpty=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>0;
const numberString=(v:unknown):number=>typeof v==="string"&&v.trim()!==""?Number(v):NaN;
const safeId=(v:string)=>{if(!/^[A-Za-z0-9_-]{3,128}$/.test(v))throw new TypeError("Invalid OANDA identifier");return encodeURIComponent(v);};
export class OandaPracticeExecutionError extends Error {
 readonly category:"AUTH"|"UNAVAILABLE"|"INVALID_RESPONSE"|"REJECTED";
 constructor(category:"AUTH"|"UNAVAILABLE"|"INVALID_RESPONSE"|"REJECTED",message:string){super(message);this.name="OandaPracticeExecutionError";this.category=category;}
}
export class OandaPracticeExecutionClient {
 readonly #token:string; readonly #fetch:FetchLike; readonly #timeoutMs:number; readonly #authorizer:OandaDemoExecutionAuthorizer;
 constructor(options:{environment:"PRACTICE";token:string;authorizer:OandaDemoExecutionAuthorizer;fetchImpl?:FetchLike;timeoutMs?:number}){
  if(options.environment!=="PRACTICE")throw new TypeError("Only OANDA PRACTICE is supported by this execution adapter");
  if(!nonEmpty(options.token)||options.token.length<16)throw new TypeError("OANDA Practice token is missing or invalid");
  const timeout=options.timeoutMs??10000;if(!Number.isSafeInteger(timeout)||timeout<100||timeout>30000)throw new TypeError("Invalid OANDA timeout");
  if(!options.authorizer||typeof options.authorizer.authorize!=="function")throw new TypeError("A server-side demo execution authorizer is mandatory");
  this.#token=options.token;this.#authorizer=options.authorizer;this.#fetch=options.fetchImpl??fetch;this.#timeoutMs=timeout;
 }
 async #request(method:"GET"|"POST"|"PUT",path:string,body?:unknown):Promise<unknown>{
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),this.#timeoutMs);
  try{
   const response=await this.#fetch(new URL(path,BASE),{method,headers:{Authorization:"Bearer "+this.#token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:controller.signal});
   if(response.status===401||response.status===403)throw new OandaPracticeExecutionError("AUTH","OANDA Practice rejected credentials or permissions");
   let payload:unknown;try{payload=await response.json();}catch{throw new OandaPracticeExecutionError("INVALID_RESPONSE","OANDA Practice returned invalid JSON");}
   if(!response.ok){
    const message=record(payload)&&record(payload.errorMessage)&&nonEmpty(payload.errorMessage)?payload.errorMessage:"OANDA Practice request failed";
    if(response.status>=400&&response.status<500)throw new OandaPracticeExecutionError("REJECTED",typeof message==="string"?message:"OANDA Practice rejected request");
    throw new OandaPracticeExecutionError("UNAVAILABLE","OANDA Practice service unavailable");
   }
   return payload;
  }catch(e){if(e instanceof OandaPracticeExecutionError)throw e;if(controller.signal.aborted)throw new OandaPracticeExecutionError("UNAVAILABLE","OANDA Practice request timed out");throw new OandaPracticeExecutionError("UNAVAILABLE","OANDA Practice API could not be reached");}
  finally{clearTimeout(timer);}
 }
 async #authorize(a:OandaDemoAuthorization,accountId:string):Promise<void>{
  if(!a||a.environment!=="PRACTICE"||a.demoExecutionEnabled!==true||a.explicitApproval!==true||
   !nonEmpty(a.systemId)||!nonEmpty(a.strategyId)||!nonEmpty(a.proposalId)||!nonEmpty(a.approvalReference)||a.accountId!==accountId)
   throw new OandaPracticeExecutionError("AUTH","Explicit Sentinel demo authorization and exact account binding are required");
  let allowed=false;try{allowed=await this.#authorizer.authorize(a)===true;}catch{allowed=false;}
  if(!allowed)throw new OandaPracticeExecutionError("AUTH","Server-side Sentinel demo authorization was not verified");
 }
 async verifyAccount(accountId:string):Promise<{accountId:string;currency:string;balance:number;NAV:number;openTradeCount:number}>{
  const payload=await this.#request("GET","/v3/accounts/"+safeId(accountId)+"/summary");
  if(!record(payload)||!record(payload.account)||payload.account.id!==accountId||!nonEmpty(payload.account.currency))throw new OandaPracticeExecutionError("INVALID_RESPONSE","Practice account identity or summary is invalid");
  const a=payload.account;const balance=numberString(a.balance),NAV=numberString(a.NAV);
  if(!Number.isFinite(balance)||!Number.isFinite(NAV)||NAV<=0||!Number.isSafeInteger(a.openTradeCount))throw new OandaPracticeExecutionError("INVALID_RESPONSE","Practice account numeric state is invalid");
  return {accountId,currency:a.currency as string,balance,NAV,openTradeCount:a.openTradeCount as number};
 }
 async submitMarketOrder(accountId:string,request:OandaPracticeOrderRequest,authorization:OandaDemoAuthorization):Promise<OandaPracticeOrderResult>{
  await this.#authorize(authorization,accountId);
  if(!/^[A-Z0-9_]{3,32}$/.test(request.instrument)||!Number.isFinite(request.units)||request.units===0||Math.abs(request.units)>1000000||
   !/^[A-Za-z0-9_-]{8,64}$/.test(request.clientOrderId)||!Number.isFinite(request.stopLossPrice)||request.stopLossPrice<=0||
   (request.takeProfitPrice!==undefined&&(!Number.isFinite(request.takeProfitPrice)||request.takeProfitPrice<=0)))
   throw new TypeError("Invalid demo market-order specification");
  const order:Record<string,unknown>={type:"MARKET",instrument:request.instrument,units:String(request.units),timeInForce:"FOK",positionFill:"DEFAULT",clientExtensions:{id:request.clientOrderId,tag:"SENTINEL_DEMO",comment:"Sentinel approved Practice trial"},stopLossOnFill:{timeInForce:"GTC",price:request.stopLossPrice.toFixed(10).replace(/\\.?0+$/,"")}};
  if(request.takeProfitPrice!==undefined)order.takeProfitOnFill={timeInForce:"GTC",price:request.takeProfitPrice.toFixed(10).replace(/\\.?0+$/,"")};
  const payload=await this.#request("POST","/v3/accounts/"+safeId(accountId)+"/orders",{order});
  if(!record(payload)||!nonEmpty(payload.lastTransactionID))throw new OandaPracticeExecutionError("INVALID_RESPONSE","OANDA Practice order response lacks transaction identity");
  const fill=payload.orderFillTransaction;
  if(record(fill)){
   const units=numberString(fill.units),price=numberString(fill.price);
   if(!nonEmpty(fill.id)||!nonEmpty(fill.instrument)||fill.instrument!==request.instrument||!Number.isFinite(units)||!Number.isFinite(price)||price<=0||!nonEmpty(fill.time)||!nonEmpty(fill.orderID))
    throw new OandaPracticeExecutionError("INVALID_RESPONSE","OANDA Practice fill failed identity or price validation");
   return {status:"FILLED",instrument:request.instrument,clientOrderId:request.clientOrderId,orderId:fill.orderID as string,
    fill:{orderId:fill.orderID as string,...(nonEmpty(fill.tradeOpened)&&record(fill.tradeOpened)&&nonEmpty(fill.tradeOpened.tradeID)?{tradeId:fill.tradeOpened.tradeID as string}:{}),instrument:request.instrument,units,price,time:fill.time as string,transactionId:fill.id as string},lastTransactionId:payload.lastTransactionID};
  }
  const created=payload.orderCreateTransaction;
  if(record(created)&&nonEmpty(created.id))return {status:"ACCEPTED",instrument:request.instrument,clientOrderId:request.clientOrderId,orderId:created.id,lastTransactionId:payload.lastTransactionID};
  const cancelled=payload.orderCancelTransaction;
  if(record(cancelled))return {status:"CANCELLED",instrument:request.instrument,clientOrderId:request.clientOrderId,reason:nonEmpty(cancelled.reason)?cancelled.reason: "Order cancelled",lastTransactionId:payload.lastTransactionID};
  const rejected=payload.orderRejectTransaction;
  if(record(rejected))return {status:"REJECTED",instrument:request.instrument,clientOrderId:request.clientOrderId,reason:nonEmpty(rejected.rejectReason)?rejected.rejectReason:"Order rejected",lastTransactionId:payload.lastTransactionID};
  throw new OandaPracticeExecutionError("INVALID_RESPONSE","OANDA Practice response contains no recognized order outcome");
 }
 async closeTrade(accountId:string,tradeId:string,authorization:OandaDemoAuthorization):Promise<{tradeId:string;lastTransactionId:string}>{
  this.#authorize(authorization,accountId);
  const payload=await this.#request("PUT","/v3/accounts/"+safeId(accountId)+"/trades/"+safeId(tradeId)+"/close",{});
  if(!record(payload)||!nonEmpty(payload.lastTransactionID)||!record(payload.orderFillTransaction)&&!record(payload.tradeCloseTransaction))
   throw new OandaPracticeExecutionError("INVALID_RESPONSE","OANDA Practice close response is not confirmed");
  return {tradeId,lastTransactionId:payload.lastTransactionID};
 }
}
