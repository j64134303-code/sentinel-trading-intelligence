import {CTRADER_DEMO_JSON_ENDPOINT,CTRADER_OPEN_API_PAYLOAD,createCTraderJsonEnvelope,parseCTraderJsonEnvelope,type CTraderJsonEnvelope,validateCTraderDemoAccountId} from "./ctrader-openapi-json.ts";

export interface CTraderSocketEvent {data?:unknown;error?:unknown;reason?:unknown;code?:number;}
export interface CTraderSocket {
 readonly readyState:number;
 send(data:string):void;
 close(code?:number,reason?:string):void;
 addEventListener(type:"open"|"message"|"error"|"close",listener:(event:CTraderSocketEvent)=>void):void;
 removeEventListener?(type:"open"|"message"|"error"|"close",listener:(event:CTraderSocketEvent)=>void):void;
}
export type CTraderSocketFactory=(url:string)=>CTraderSocket;
export interface CTraderOAuthTokens {accessToken:string;refreshToken:string;expiresIn:number;}
export interface CTraderGrantedAccount {ctidTraderAccountId:string;isLive?:boolean;traderLogin?:string;brokerTitle?:string;accountType?:string;}
export interface CTraderMarketSymbol {symbolId:number;symbolName:string;enabled:boolean;description?:string;categoryId?:number;}
export interface CTraderSpotQuote {accountId:string;symbolId:number;bid?:number;ask?:number;timestamp:number;receivedAt:number;}
export interface CTraderReadOnlySnapshot {
 brokerId:"ctrader";
 accountId:string;
 environment:"DEMO";
 authenticated:true;
 permissionScope:"SCOPE_VIEW"|"SCOPE_TRADE"|"UNKNOWN";
 trader:Record<string,unknown>;
 positions:Record<string,unknown>[];
 pendingOrders:Record<string,unknown>[];
 observedAt:number;
}
export class CTraderOpenApiError extends Error {
 readonly category:"CONFIGURATION"|"AUTHENTICATION"|"ACCOUNT_MISMATCH"|"TIMEOUT"|"TRANSPORT"|"PROVIDER"|"INVALID_RESPONSE";
 constructor(category:CTraderOpenApiError["category"],message:string){super(message);this.name="CTraderOpenApiError";this.category=category;}
}
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const nonEmpty=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>0;
const accountId=(v:unknown):string|null=>{if(typeof v==="string"&&validateCTraderDemoAccountId(v))return v;if(typeof v==="number"&&Number.isSafeInteger(v)&&v>0)return String(v);return null;};

/** Exchanges an OAuth authorization/refresh code server-side. Never return or log secrets. */
export async function exchangeCTraderOAuthToken(input:{clientId:string;clientSecret:string;grantType:"authorization_code"|"refresh_token";code?:string;refreshToken?:string;redirectUri?:string;fetchImpl?:typeof fetch}):Promise<CTraderOAuthTokens>{
 if(!nonEmpty(input.clientId)||!nonEmpty(input.clientSecret))throw new CTraderOpenApiError("CONFIGURATION","cTrader application credentials are missing");
 if(input.grantType==="authorization_code"&&(!nonEmpty(input.code)||!nonEmpty(input.redirectUri)))throw new CTraderOpenApiError("CONFIGURATION","Authorization code and registered redirect URI are required");
 if(input.grantType==="refresh_token"&&!nonEmpty(input.refreshToken))throw new CTraderOpenApiError("CONFIGURATION","Refresh token is required");
 const url=new URL("https://openapi.ctrader.com/apps/token");
 url.searchParams.set("grant_type",input.grantType);url.searchParams.set("client_id",input.clientId);url.searchParams.set("client_secret",input.clientSecret);
 if(input.grantType==="authorization_code"){url.searchParams.set("code",input.code!);url.searchParams.set("redirect_uri",input.redirectUri!);}
 else url.searchParams.set("refresh_token",input.refreshToken!);
 let response:Response;
 try{response=await (input.fetchImpl??fetch)(url,{method:input.grantType==="refresh_token"?"POST":"GET",headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});}
 catch{throw new CTraderOpenApiError("TRANSPORT","cTrader OAuth token service could not be reached");}
 if(!response.ok)throw new CTraderOpenApiError(response.status===401||response.status===403?"AUTHENTICATION":"PROVIDER","cTrader OAuth token exchange was rejected");
 let body:unknown;try{body=await response.json();}catch{throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader OAuth response was not valid JSON");}
 if(!isRecord(body)||!nonEmpty(body.accessToken)||!nonEmpty(body.refreshToken)||!Number.isSafeInteger(body.expiresIn)||Number(body.expiresIn)<=0)
  throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader OAuth response is missing valid token fields");
 return {accessToken:body.accessToken,refreshToken:body.refreshToken,expiresIn:Number(body.expiresIn)};
}

/**
 * Demo-only authenticated cTrader read connector. No order-submission methods exist.
 * Use an approved Spotware app, an account token with accounts scope, and server-side secrets.
 */
export class CTraderDemoReadOnlyClient {
 readonly #clientId:string;readonly #clientSecret:string;readonly #accessToken:string;readonly #accountId:string|null;
 readonly #socketFactory:CTraderSocketFactory;readonly #timeoutMs:number;readonly #now:()=>number;
 #socket:CTraderSocket|null=null;#messageListener:((e:CTraderSocketEvent)=>void)|null=null;#errorListener:((e:CTraderSocketEvent)=>void)|null=null;#closeListener:((e:CTraderSocketEvent)=>void)|null=null;
 #pending=new Map<string,{resolve:(v:CTraderJsonEnvelope)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
 #accountAuthenticated=false;#spotHandler:((quote:CTraderSpotQuote)=>void)|null=null;#subscribedSymbolIds=new Set<number>();
 constructor(options:{clientId:string;clientSecret:string;accessToken:string;accountId?:string;socketFactory?:CTraderSocketFactory;timeoutMs?:number;now?:()=>number}){
  if(!nonEmpty(options.clientId)||!nonEmpty(options.clientSecret)||!nonEmpty(options.accessToken))throw new CTraderOpenApiError("CONFIGURATION","cTrader application and account credentials are required");
  if(options.accountId!==undefined&&!validateCTraderDemoAccountId(options.accountId))throw new CTraderOpenApiError("CONFIGURATION","cTrader demo account ID is invalid or exceeds safe integer precision");
  this.#clientId=options.clientId;this.#clientSecret=options.clientSecret;this.#accessToken=options.accessToken;this.#accountId=options.accountId??null;
  this.#socketFactory=options.socketFactory??((url)=>new WebSocket(url) as unknown as CTraderSocket);
  this.#timeoutMs=options.timeoutMs??10000;this.#now=options.now??Date.now;
  if(!Number.isSafeInteger(this.#timeoutMs)||this.#timeoutMs<500||this.#timeoutMs>30000)throw new TypeError("cTrader request timeout must be 500–30000ms");
 }
 async discoverGrantedAccounts():Promise<CTraderGrantedAccount[]>{
  if(this.#socket)throw new CTraderOpenApiError("TRANSPORT","cTrader client is already connected");
  const socket=this.#socketFactory(CTRADER_DEMO_JSON_ENDPOINT);this.#socket=socket;
  try{
   await this.#waitOpen(socket);
   const app=await this.#request(CTRADER_OPEN_API_PAYLOAD.APPLICATION_AUTH_REQ,CTRADER_OPEN_API_PAYLOAD.APPLICATION_AUTH_RES,{clientId:this.#clientId,clientSecret:this.#clientSecret});
   this.#assertNoProviderError(app,"cTrader application authentication failed");
   const list=await this.#request(CTRADER_OPEN_API_PAYLOAD.GET_ACCOUNT_LIST_BY_ACCESS_TOKEN_REQ,CTRADER_OPEN_API_PAYLOAD.GET_ACCOUNT_LIST_BY_ACCESS_TOKEN_RES,{accessToken:this.#accessToken});
   this.#assertNoProviderError(list,"cTrader account discovery failed");
   if(list.payload.permissionScope!=="SCOPE_VIEW")throw new CTraderOpenApiError("AUTHENTICATION","Sentinel requires accounts-only cTrader OAuth permission");
   const granted=list.payload.ctidTraderAccount;
   if(!Array.isArray(granted))throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader granted-account list is malformed");
   const accounts:CTraderGrantedAccount[]=[];
   for(const item of granted){
    if(!isRecord(item))throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader returned a malformed account entry");
    const id=accountId(item.ctidTraderAccountId);
    if(!id||typeof item.isLive!=="boolean")throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader account identity or environment is missing");
    accounts.push({ctidTraderAccountId:id,isLive:item.isLive,...(Number.isSafeInteger(item.traderLogin)?{traderLogin:String(item.traderLogin)}:{}),...(nonEmpty(item.brokerTitle)?{brokerTitle:item.brokerTitle}:{}),...(nonEmpty(item.accountType)?{accountType:item.accountType}:{})});
   }
   return accounts;
  }catch(error){this.close();if(error instanceof CTraderOpenApiError)throw error;throw new CTraderOpenApiError("TRANSPORT","cTrader account discovery failed");}
  finally{this.close();}
 }
 async connectAndReconcile():Promise<CTraderReadOnlySnapshot>{
  if(!this.#accountId)throw new CTraderOpenApiError("CONFIGURATION","An explicitly selected cTrader demo account is required");
  if(this.#socket)throw new CTraderOpenApiError("TRANSPORT","cTrader client is already connected");
  const socket=this.#socketFactory(CTRADER_DEMO_JSON_ENDPOINT);this.#socket=socket;
  try{
   await this.#waitOpen(socket);
   const app=await this.#request(CTRADER_OPEN_API_PAYLOAD.APPLICATION_AUTH_REQ,CTRADER_OPEN_API_PAYLOAD.APPLICATION_AUTH_RES,{clientId:this.#clientId,clientSecret:this.#clientSecret});
   this.#assertNoProviderError(app,"cTrader application authentication failed");
   const list=await this.#request(CTRADER_OPEN_API_PAYLOAD.GET_ACCOUNT_LIST_BY_ACCESS_TOKEN_REQ,CTRADER_OPEN_API_PAYLOAD.GET_ACCOUNT_LIST_BY_ACCESS_TOKEN_RES,{accessToken:this.#accessToken});
   this.#assertNoProviderError(list,"cTrader account discovery failed");
   if(list.payload.permissionScope!=="SCOPE_VIEW")throw new CTraderOpenApiError("AUTHENTICATION","Sentinel requires accounts-only cTrader OAuth permission");
   const granted=list.payload.ctidTraderAccount;
   if(!Array.isArray(granted))throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader granted-account list is malformed");
   const matched=granted.find(x=>isRecord(x)&&accountId(x.ctidTraderAccountId)===this.#accountId);
   if(!matched)throw new CTraderOpenApiError("ACCOUNT_MISMATCH","Configured cTrader account is not in the OAuth-granted account list");
   if(!isRecord(matched)||matched.isLive!==false)throw new CTraderOpenApiError("ACCOUNT_MISMATCH","Only explicitly identified cTrader demo accounts are permitted");
   const auth=await this.#request(CTRADER_OPEN_API_PAYLOAD.ACCOUNT_AUTH_REQ,CTRADER_OPEN_API_PAYLOAD.ACCOUNT_AUTH_RES,{ctidTraderAccountId:Number(this.#accountId),accessToken:this.#accessToken});
   this.#assertNoProviderError(auth,"cTrader account authentication failed");
   if(accountId(auth.payload.ctidTraderAccountId)!==this.#accountId)throw new CTraderOpenApiError("ACCOUNT_MISMATCH","cTrader authenticated a different account");
   this.#accountAuthenticated=true;
   const traderRes=await this.#request(CTRADER_OPEN_API_PAYLOAD.TRADER_REQ,CTRADER_OPEN_API_PAYLOAD.TRADER_RES,{ctidTraderAccountId:Number(this.#accountId)});
   this.#assertNoProviderError(traderRes,"cTrader trader snapshot failed");
   if(accountId(traderRes.payload.ctidTraderAccountId)!==this.#accountId||!isRecord(traderRes.payload.trader))throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader trader snapshot identity or body is invalid");
   const reconciliation=await this.#request(CTRADER_OPEN_API_PAYLOAD.RECONCILE_REQ,CTRADER_OPEN_API_PAYLOAD.RECONCILE_RES,{ctidTraderAccountId:Number(this.#accountId),returnProtectionOrders:true});
   this.#assertNoProviderError(reconciliation,"cTrader account reconciliation failed");
   if(accountId(reconciliation.payload.ctidTraderAccountId)!==this.#accountId)throw new CTraderOpenApiError("ACCOUNT_MISMATCH","cTrader reconciliation returned a different account");
   const positions=reconciliation.payload.position??[],orders=reconciliation.payload.order??[];
   if(!Array.isArray(positions)||!positions.every(isRecord)||!Array.isArray(orders)||!orders.every(isRecord))throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader reconciliation contains malformed positions or orders");
   const scope=list.payload.permissionScope;
   if(scope!=="SCOPE_VIEW")throw new CTraderOpenApiError("AUTHENTICATION","Sentinel read-only connector requires cTrader accounts-only permission scope");
   return {brokerId:"ctrader",accountId:this.#accountId,environment:"DEMO",authenticated:true,permissionScope:scope==="SCOPE_VIEW"||scope==="SCOPE_TRADE"?scope:"UNKNOWN",trader:traderRes.payload.trader,positions, pendingOrders:orders,observedAt:this.#now()};
  }catch(error){this.close();if(error instanceof CTraderOpenApiError)throw error;throw new CTraderOpenApiError("TRANSPORT","cTrader connection or reconciliation failed");}
 }
 /** Opens a bounded one-symbol read session and resolves only on a fresh broker spot event. */
 async readFreshSpotQuote(symbolId:number,maxAgeMs=5000):Promise<CTraderSpotQuote>{
  if(!this.#accountAuthenticated)throw new CTraderOpenApiError("AUTHENTICATION","Authenticate and reconcile the demo account before reading a quote");
  if(!Number.isSafeInteger(symbolId)||symbolId<=0||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<250||maxAgeMs>5000)
   throw new CTraderOpenApiError("CONFIGURATION","A valid symbol ID and 250–5000ms freshness limit are required");
  const symbols=await this.listSymbols();
  const symbol=symbols.find(x=>x.symbolId===symbolId&&x.enabled);
  if(!symbol)throw new CTraderOpenApiError("CONFIGURATION","Requested cTrader symbol is unavailable or disabled");
  let timer:ReturnType<typeof setTimeout>|undefined;
  let quoteResolve:(quote:CTraderSpotQuote)=>void=()=>{};
  let quoteReject:(error:Error)=>void=()=>{};
  const quotePromise=new Promise<CTraderSpotQuote>((resolve,reject)=>{quoteResolve=resolve;quoteReject=reject;});
  timer=setTimeout(()=>quoteReject(new CTraderOpenApiError("TIMEOUT","No fresh cTrader quote arrived within the bounded read window")),this.#timeoutMs);
  try{
   await this.subscribeToSpots([symbolId],quote=>{
    const age=this.#now()-quote.timestamp;
    if(age< -500||age>maxAgeMs)return;
    quoteResolve(quote);
   });
   return await quotePromise;
  }catch(error){
   if(error instanceof CTraderOpenApiError)throw error;
   throw new CTraderOpenApiError("TRANSPORT","cTrader fresh quote read failed");
  }finally{if(timer)clearTimeout(timer);}
 }
 close():void{
  const socket=this.#socket;this.#socket=null;
  if(socket&&this.#messageListener)socket.removeEventListener?.("message",this.#messageListener);
  if(socket&&this.#errorListener)socket.removeEventListener?.("error",this.#errorListener);
  if(socket&&this.#closeListener)socket.removeEventListener?.("close",this.#closeListener);
  for(const p of this.#pending.values()){clearTimeout(p.timer);p.reject(new CTraderOpenApiError("TRANSPORT","cTrader connection closed"));}
  this.#pending.clear();this.#accountAuthenticated=false;this.#spotHandler=null;this.#subscribedSymbolIds.clear();
  try{socket?.close(1000,"Sentinel read-only session complete");}catch{}
 }
 #waitOpen(socket:CTraderSocket):Promise<void>{
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new CTraderOpenApiError("TIMEOUT","cTrader WebSocket connection timed out")),this.#timeoutMs);
   const onOpen=()=>{clearTimeout(timer);socket.removeEventListener?.("open",onOpen);this.#installListeners(socket);resolve();};
   const onError=()=>{clearTimeout(timer);socket.removeEventListener?.("open",onOpen);reject(new CTraderOpenApiError("TRANSPORT","cTrader WebSocket connection failed"));};
   socket.addEventListener("open",onOpen);socket.addEventListener("error",onError);
  });
 }
 #installListeners(socket:CTraderSocket):void{
  this.#messageListener=(event)=>{const raw=event.data;if(typeof raw!=="string")return;let decoded:unknown;try{decoded=JSON.parse(raw);}catch{return;}if(isRecord(decoded)&&decoded.payloadType===CTRADER_OPEN_API_PAYLOAD.SPOT_EVENT&&isRecord(decoded.payload)){this.#dispatchSpot(decoded.payload);return;}const message=parseCTraderJsonEnvelope(decoded);if(!message)return;const pending=this.#pending.get(message.clientMsgId);if(!pending)return;clearTimeout(pending.timer);this.#pending.delete(message.clientMsgId);pending.resolve(message);};
  this.#errorListener=()=>this.#failPending(new CTraderOpenApiError("TRANSPORT","cTrader WebSocket reported a transport error"));
  this.#closeListener=()=>this.#failPending(new CTraderOpenApiError("TRANSPORT","cTrader WebSocket closed unexpectedly"));
  socket.addEventListener("message",this.#messageListener);socket.addEventListener("error",this.#errorListener);socket.addEventListener("close",this.#closeListener);
 }
 #failPending(error:Error):void{for(const p of this.#pending.values()){clearTimeout(p.timer);p.reject(error);}this.#pending.clear();}

 /** Fetches the broker's current symbol catalogue; archived symbols are excluded. */
 async listSymbols():Promise<CTraderMarketSymbol[]>{
  if(!this.#accountAuthenticated)throw new CTraderOpenApiError("AUTHENTICATION","Authenticate and reconcile the demo account before requesting symbols");
  const res=await this.#request(CTRADER_OPEN_API_PAYLOAD.SYMBOLS_LIST_REQ,CTRADER_OPEN_API_PAYLOAD.SYMBOLS_LIST_RES,{ctidTraderAccountId:Number(this.#accountId),includeArchivedSymbols:false});
  this.#assertNoProviderError(res,"cTrader symbol catalogue failed");
  if(accountId(res.payload.ctidTraderAccountId)!==this.#accountId||!Array.isArray(res.payload.symbol))throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader symbol catalogue identity or list is invalid");
  return res.payload.symbol.map((v:unknown)=>{
   if(!isRecord(v)||!Number.isSafeInteger(v.symbolId)||Number(v.symbolId)<=0||!nonEmpty(v.symbolName))throw new CTraderOpenApiError("INVALID_RESPONSE","cTrader returned a malformed market symbol");
   return {symbolId:Number(v.symbolId),symbolName:v.symbolName,enabled:v.enabled===true,...(nonEmpty(v.description)?{description:v.description}:{}),...(Number.isSafeInteger(v.symbolCategoryId)?{categoryId:Number(v.symbolCategoryId)}:{})};
  });
 }
 /** Subscribes to live bid/ask events. It is read-only and never places orders. */
 async subscribeToSpots(symbolIds:number[],onQuote:(quote:CTraderSpotQuote)=>void):Promise<void>{
  if(!this.#accountAuthenticated)throw new CTraderOpenApiError("AUTHENTICATION","Authenticate and reconcile the demo account before subscribing to prices");
  if(!Array.isArray(symbolIds)||symbolIds.length<1||symbolIds.length>20||!symbolIds.every(x=>Number.isSafeInteger(x)&&x>0)||new Set(symbolIds).size!==symbolIds.length)throw new CTraderOpenApiError("CONFIGURATION","Provide 1–20 unique valid cTrader symbol IDs");
  if(typeof onQuote!=="function")throw new TypeError("A quote callback is required");
  this.#spotHandler=onQuote;
  const previousSymbols=new Set(this.#subscribedSymbolIds);
  for(const id of symbolIds)this.#subscribedSymbolIds.add(id);
  try{
   const res=await this.#request(CTRADER_OPEN_API_PAYLOAD.SUBSCRIBE_SPOTS_REQ,CTRADER_OPEN_API_PAYLOAD.SUBSCRIBE_SPOTS_RES,{ctidTraderAccountId:Number(this.#accountId),symbolId:symbolIds,subscribeToSpotTimestamp:true});
   this.#assertNoProviderError(res,"cTrader spot subscription failed");
   if(accountId(res.payload.ctidTraderAccountId)!==this.#accountId)throw new CTraderOpenApiError("ACCOUNT_MISMATCH","cTrader spot subscription acknowledged a different account");
  }catch(error){
   for(const id of this.#subscribedSymbolIds)if(!previousSymbols.has(id))this.#subscribedSymbolIds.delete(id);
   if(this.#subscribedSymbolIds.size===0)this.#spotHandler=null;
   throw error;
  }
 }
 #dispatchSpot(payload:Record<string,unknown>):void{
  if(!this.#accountId||!this.#accountAuthenticated||!this.#spotHandler||accountId(payload.ctidTraderAccountId)!==this.#accountId)return;
  if(!Number.isSafeInteger(payload.symbolId)||Number(payload.symbolId)<=0||!this.#subscribedSymbolIds.has(Number(payload.symbolId)))return;
  const bid=payload.bid===undefined?undefined:Number(payload.bid)/100000;
  const ask=payload.ask===undefined?undefined:Number(payload.ask)/100000;
  if((bid!==undefined&&(!Number.isFinite(bid)||bid<=0))||(ask!==undefined&&(!Number.isFinite(ask)||ask<=0))||(bid===undefined&&ask===undefined))return;
  if(bid!==undefined&&ask!==undefined&&ask<bid)return;
  const receivedAt=this.#now();
  if(!Number.isSafeInteger(payload.timestamp))return;
  const timestamp=Number(payload.timestamp);
  if(timestamp<=0||timestamp>receivedAt+2000||receivedAt-timestamp>30000)return;
  try{this.#spotHandler({accountId:this.#accountId,symbolId:Number(payload.symbolId),...(bid!==undefined?{bid}:{}),...(ask!==undefined?{ask}:{}),timestamp,receivedAt});}catch{}
 }
 #request(payloadType:number,expectedType:number,payload:Record<string,unknown>):Promise<CTraderJsonEnvelope>{
  const socket=this.#socket;if(!socket||socket.readyState!==1)return Promise.reject(new CTraderOpenApiError("TRANSPORT","cTrader WebSocket is not open"));
  const id=crypto.randomUUID().replace(/-/g,"");
  const envelope=createCTraderJsonEnvelope(payloadType,payload,id);
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{this.#pending.delete(id);reject(new CTraderOpenApiError("TIMEOUT","cTrader request timed out"));},this.#timeoutMs);
   this.#pending.set(id,{resolve:(message)=>{if(message.payloadType===CTRADER_OPEN_API_PAYLOAD.ERROR_RES){reject(new CTraderOpenApiError("PROVIDER","cTrader returned a provider error"));return;}if(message.payloadType!==expectedType){reject(new CTraderOpenApiError("INVALID_RESPONSE","cTrader returned an unexpected response type"));return;}resolve(message);},reject,timer});
   try{socket.send(JSON.stringify(envelope));}catch{clearTimeout(timer);this.#pending.delete(id);reject(new CTraderOpenApiError("TRANSPORT","Could not send cTrader request"));}
  });
 }
 #assertNoProviderError(message:CTraderJsonEnvelope,_label:string):void{if(message.payloadType===CTRADER_OPEN_API_PAYLOAD.ERROR_RES)throw new CTraderOpenApiError("PROVIDER","cTrader rejected an authenticated read request");}
}
