import {authenticateBrokerWebhook,type BrokerWebhookCredential,type BrokerWebhookHeaders} from "./broker-webhook-auth.ts";
import type {AccountingDecision,AccountingState} from "./broker-accounting.ts";
import type {BrokerEvent} from "./broker-event-stream.ts";
export interface BrokerAccountingWriter {apply(event:BrokerEvent,initialState:AccountingState,now:number,maxEventAgeMs:number):Promise<AccountingDecision>;}
export type BrokerIngestionResult=
 | {status:"REJECTED";reason:string}
 | {status:"ACCEPTED"|"DUPLICATE"|"HALTED";decision:AccountingDecision}
 | {status:"PERSISTENCE_UNAVAILABLE";reason:"DATABASE_TRANSACTION_FAILED"};
/** End-to-end ingress: authenticate raw bytes, bind account identity, then use the durable atomic store. */
export async function ingestAuthenticatedBrokerWebhook(rawBody:string|Uint8Array,headers:BrokerWebhookHeaders,credential:BrokerWebhookCredential,writer:BrokerAccountingWriter,initialState:AccountingState,now:number,maxEventAgeMs:number):Promise<BrokerIngestionResult>{
 const auth=authenticateBrokerWebhook(rawBody,headers,credential,now);
 if(!auth.authenticated)return {status:"REJECTED",reason:auth.reason};
 try{
  const decision=await writer.apply(auth.event,initialState,now,maxEventAgeMs);
  if(!decision.accepted)return {status:"HALTED",decision};
  return {status:decision.duplicate?"DUPLICATE":"ACCEPTED",decision};
 }catch{
  // A failed SQL transaction may have rolled back. Never report a committed halt or success.
  return {status:"PERSISTENCE_UNAVAILABLE",reason:"DATABASE_TRANSACTION_FAILED"};
 }
}
