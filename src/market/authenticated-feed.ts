import type {RawQuote,NormalizedQuote,QuotePolicy} from "./market-data.ts";
import {normalizeQuote,DEFAULT_QUOTE_POLICY} from "./market-data.ts";

export type FeedAuthMode="SIGNED_MESSAGE"|"MTLS_AT_EDGE"|"OAUTH2_AT_EDGE";
export interface FeedProviderRegistration {
 providerId:string;
 independenceGroup:string;
 authMode:FeedAuthMode;
 enabled:boolean;
 allowedSymbols:string[];
 maxMessagesPerMinute:number;
 maxReceiveLatencyMs:number;
 requireSequence:boolean;
}
export interface AuthenticatedMarketMessage {
 providerId:string;
 symbol:string;
 bid:number;
 ask:number;
 eventAt:number;
 sequence?:number;
 authenticationProof:string;
}
export interface FeedAuthenticator {
 /** Verify proof over the canonical payload using a server-held key/certificate/token context. */
 verify(input:{providerId:string;authMode:FeedAuthMode;canonicalPayload:string;proof:string}):Promise<boolean>;
}
export interface FeedOperatorResetAuthorizer {
 /** Verify an operator-bound, one-time approval using server-held trust material. */
 verify(input:{providerId:string;operatorId:string;approvalReference:string;proof:string;issuedAt:number}):Promise<boolean>;
}
export type FeedIntakeResult=
 | {status:"ACCEPTED";quote:NormalizedQuote;receiveLatencyMs:number;providerId:string}
 | {status:"QUARANTINED"|"BLOCKED";providerId:string;reason:string;providerHalted:boolean};
export interface FeedIntakePolicy {
 quotePolicy:QuotePolicy;
 maxReceiveLatencyMs:number;
 maxMessagesPerMinute:number;
 maxConsecutiveAuthFailures:number;
}
export const DEFAULT_FEED_INTAKE_POLICY:FeedIntakePolicy={
 quotePolicy:DEFAULT_QUOTE_POLICY,maxClockSkewMs:500,maxReceiveLatencyMs:1000,
 maxMessagesPerMinute:600,maxConsecutiveAuthFailures:3
};
interface ProviderRuntime {minuteStart:number;minuteCount:number;lastSequenceBySymbol:Map<string,number>;authFailures:number;halted:boolean}
export interface TrustedServerClock { now(): number; }
const SYSTEM_SERVER_CLOCK: TrustedServerClock = { now: () => Date.now() };
function canonicalPayload(m:AuthenticatedMarketMessage):string{
 return JSON.stringify({providerId:m.providerId,symbol:m.symbol.trim().toUpperCase(),bid:m.bid,ask:m.ask,eventAt:m.eventAt,sequence:m.sequence??null});
}
function validRegistration(r:FeedProviderRegistration):boolean{
 return Boolean(r.providerId.trim()&&r.independenceGroup.trim()&&r.enabled&&r.allowedSymbols.length>0&&
  new Set(r.allowedSymbols.map(x=>x.trim().toUpperCase())).size===r.allowedSymbols.length&&
  Number.isInteger(r.maxMessagesPerMinute)&&r.maxMessagesPerMinute>0&&
  Number.isFinite(r.maxReceiveLatencyMs)&&r.maxReceiveLatencyMs>0&&
  ["SIGNED_MESSAGE","MTLS_AT_EDGE","OAUTH2_AT_EDGE"].includes(r.authMode));
}
export class AuthenticatedMarketFeedIntake {
 private readonly registrations=new Map<string,FeedProviderRegistration>();
 private readonly runtime=new Map<string,ProviderRuntime>();
 private readonly authenticator:FeedAuthenticator;
 private readonly policy:FeedIntakePolicy;
 private readonly resetAuthorizer?:FeedOperatorResetAuthorizer;
 private readonly clock:TrustedServerClock;
 constructor(authenticator:FeedAuthenticator,policy:FeedIntakePolicy=DEFAULT_FEED_INTAKE_POLICY,registrations:FeedProviderRegistration[]=[],resetAuthorizer?:FeedOperatorResetAuthorizer,clock:TrustedServerClock=SYSTEM_SERVER_CLOCK){
  this.authenticator=authenticator;this.policy=policy;this.resetAuthorizer=resetAuthorizer;this.clock=clock;
  if(!Number.isFinite(policy.maxReceiveLatencyMs)||policy.maxReceiveLatencyMs<=0||
   !Number.isInteger(policy.maxMessagesPerMinute)||policy.maxMessagesPerMinute<1||!Number.isInteger(policy.maxConsecutiveAuthFailures)||policy.maxConsecutiveAuthFailures<1)throw new Error("Invalid feed intake policy");
  for(const registration of registrations){if(!validRegistration(registration)||this.registrations.has(registration.providerId))throw new Error("Invalid or duplicate feed provider registration");this.registrations.set(registration.providerId,{...registration,allowedSymbols:registration.allowedSymbols.map(x=>x.trim().toUpperCase())});this.runtime.set(registration.providerId,{minuteStart:0,minuteCount:0,lastSequenceBySymbol:new Map(),authFailures:0,halted:false});}
 }
 async ingest(message:AuthenticatedMarketMessage):Promise<FeedIntakeResult>{
  const now=this.clock.now();
  const id=typeof message?.providerId==="string"?message.providerId:"";
  const registration=this.registrations.get(id),state=this.runtime.get(id);
  const blocked=(reason:string):FeedIntakeResult=>({status:"BLOCKED",providerId:id||"unknown",reason,providerHalted:state?.halted??false});
  if(!registration||!state||!registration.enabled)return blocked("Provider is not registered and enabled");
  if(state.halted)return blocked("Provider is halted pending operator review");
  if(!Number.isFinite(now)||!Number.isFinite(message.eventAt))return blocked("Trusted server clock or provider event timestamp is invalid");
  if(!registration.allowedSymbols.includes(String(message.symbol).trim().toUpperCase()))return blocked("Symbol is not permitted for this provider");
  const receiveLatencyMs=now-message.eventAt;
  if(receiveLatencyMs<0||receiveLatencyMs>Math.min(registration.maxReceiveLatencyMs,this.policy.maxReceiveLatencyMs))return blocked("Provider-to-receiver latency exceeds policy");
  if(now<state.minuteStart)return blocked("Trusted server clock moved backwards; provider intake is blocked");
  if(now-state.minuteStart>=60_000){state.minuteStart=now;state.minuteCount=0;}
  state.minuteCount++;
  if(state.minuteCount>Math.min(registration.maxMessagesPerMinute,this.policy.maxMessagesPerMinute))return blocked("Provider rate limit exceeded");
  if(registration.requireSequence&&(!Number.isSafeInteger(message.sequence)||message.sequence!<0))return blocked("Required provider sequence is missing or invalid");
  if(message.sequence!==undefined){
   const previous=state.lastSequenceBySymbol.get(message.symbol.trim().toUpperCase());
   if(previous!==undefined&&message.sequence!==previous+1)return blocked(message.sequence<=previous?"Duplicate or replayed provider sequence":"Provider sequence gap detected");
  }
  if(typeof message.authenticationProof!=="string"||!message.authenticationProof.trim())return this.authFailure(state,id,"Authentication proof is missing");
  let verified=false;
  try{verified=(await this.authenticator.verify({providerId:id,authMode:registration.authMode,canonicalPayload:canonicalPayload(message),proof:message.authenticationProof}))===true;}
  catch{return this.authFailure(state,id,"Provider authentication service failed");}
  if(verified!==true)return this.authFailure(state,id,"Provider authentication failed");
  state.authFailures=0;
  const raw:RawQuote={providerId:id,providerGroup:registration.independenceGroup,symbol:message.symbol,bid:message.bid,ask:message.ask,eventAt:message.eventAt,receivedAt:now,sequence:message.sequence};
  const normalized=normalizeQuote(raw,now,this.policy.quotePolicy);
  if(!normalized.quote)return {status:"QUARANTINED",providerId:id,reason:normalized.errors.join("; "),providerHalted:false};
  if(message.sequence!==undefined)state.lastSequenceBySymbol.set(message.symbol.trim().toUpperCase(),message.sequence);
  return {status:"ACCEPTED",quote:normalized.quote,receiveLatencyMs,providerId:id};
 }
 private authFailure(state:ProviderRuntime,providerId:string,reason:string):FeedIntakeResult{
  state.authFailures++;
  if(state.authFailures>=this.policy.maxConsecutiveAuthFailures)state.halted=true;
  return {status:"BLOCKED",providerId,reason,providerHalted:state.halted};
 }
 currentServerTime():number{return this.clock.now();}
 inspectProvider(providerId:string):{registered:boolean;halted:boolean;consecutiveAuthFailures:number;lastSequences:Record<string,number>}{
  const r=this.runtime.get(providerId);
  return {registered:this.registrations.has(providerId),halted:r?.halted??false,consecutiveAuthFailures:r?.authFailures??0,lastSequences:Object.fromEntries(r?.lastSequenceBySymbol??[])};
 }
 /** Reset is denied unless a separate server-trusted operator authorizer verifies the approval. */
 async resetProviderAfterOperatorReview(input:{providerId:string;operatorId:string;approvalReference:string;proof:string;issuedAt:number}):Promise<void>{
  const now=this.clock.now();
  const r=this.runtime.get(input?.providerId);
  if(!r||!r.halted)throw new Error("A registered, halted provider is required");
  if(!this.resetAuthorizer)throw new Error("Operator reset authorizer is not configured; provider remains halted");
  if(!input.operatorId?.trim()||!input.approvalReference?.trim()||!input.proof?.trim()||
    !Number.isFinite(input.issuedAt)||!Number.isFinite(now)||input.issuedAt>now||now-input.issuedAt>60_000)
    throw new Error("A valid, recent operator identity, approval reference and proof are required");
  let approved=false;
  try{approved=(await this.resetAuthorizer.verify({...input}))===true;}catch{approved=false;}
  if(approved!==true)throw new Error("Operator approval verification failed; provider remains halted");
  // Preserve per-symbol sequence watermarks across recovery to prevent replay after operator reset.
  r.halted=false;r.authFailures=0;r.minuteCount=0;r.minuteStart=0;
 }
}
