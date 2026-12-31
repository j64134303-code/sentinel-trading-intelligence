import {createHmac,timingSafeEqual} from "node:crypto";
import type {BrokerEvent} from "./broker-event-stream.ts";

export interface BrokerWebhookKey {keyId:string;secret:string;}
export interface BrokerWebhookCredential {
  brokerId:string;
  accountId:string;
  credentialId:string;
  enabled:boolean;
  keys:readonly BrokerWebhookKey[];
  maxClockSkewMs:number;
  maxBodyBytes?:number;
}
export interface BrokerWebhookHeaders {keyId:string;timestamp:string;signature:string;}
export type BrokerWebhookAuthResult =
 | {authenticated:true;event:BrokerEvent;keyId:string}
 | {authenticated:false;reason:"CREDENTIAL_DISABLED"|"INVALID_HEADERS"|"UNKNOWN_KEY"|"INVALID_SECRET_CONFIGURATION"|"BODY_TOO_LARGE"|"TIMESTAMP_OUTSIDE_WINDOW"|"BAD_SIGNATURE"|"INVALID_EVENT"|"ACCOUNT_IDENTITY_MISMATCH"};
const fail=(reason:BrokerWebhookAuthResult extends infer R?R extends {authenticated:false;reason:infer X}?X:never:never):BrokerWebhookAuthResult=>({authenticated:false,reason});
const HEX=/^[0-9a-f]{64}$/i;
/**
 * Verify a raw-body HMAC before trusting any event fields.
 * Signature format: hex HMAC-SHA256(key, UTF8(timestamp + "." + rawBody)).
 * The secret must come from a secret manager/environment binding, never the repository.
 */
export function authenticateBrokerWebhook(rawBody:string|Uint8Array,headers:BrokerWebhookHeaders,credential:BrokerWebhookCredential,now:number):BrokerWebhookAuthResult {
 if(!credential||credential.enabled!==true)return fail("CREDENTIAL_DISABLED");
 if(!headers||!headers.keyId?.trim()||!/^\d{13}$/.test(headers.timestamp)||!headers.signature?.startsWith("sha256="))return fail("INVALID_HEADERS");
 const key=credential.keys?.find(x=>x.keyId===headers.keyId);
 if(!key)return fail("UNKNOWN_KEY");
 if(!credential.brokerId?.trim()||!credential.accountId?.trim()||!credential.credentialId?.trim()||typeof key.secret!=="string"||Buffer.byteLength(key.secret,"utf8")<32||!Number.isSafeInteger(credential.maxClockSkewMs)||credential.maxClockSkewMs<1000||!Number.isFinite(now))return fail("INVALID_SECRET_CONFIGURATION");
 const bodyBytes=typeof rawBody==="string"?Buffer.from(rawBody,"utf8"):Buffer.from(rawBody);
 const maxBytes=credential.maxBodyBytes??1_048_576;
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||bodyBytes.byteLength>maxBytes)return fail("BODY_TOO_LARGE");
 const timestamp=Number(headers.timestamp);
 if(!Number.isSafeInteger(timestamp)||Math.abs(now-timestamp)>credential.maxClockSkewMs)return fail("TIMESTAMP_OUTSIDE_WINDOW");
 const supplied=headers.signature.slice(7);
 if(!HEX.test(supplied))return fail("INVALID_HEADERS");
 const expected=createHmac("sha256",key.secret).update(headers.timestamp+".","utf8").update(bodyBytes).digest();
 const received=Buffer.from(supplied,"hex");
 if(received.length!==expected.length||!timingSafeEqual(received,expected))return fail("BAD_SIGNATURE");
 let parsed:unknown;
 try{parsed=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bodyBytes));}catch{return fail("INVALID_EVENT");}
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return fail("INVALID_EVENT");
 const candidate=parsed as Record<string,unknown>;
 if(candidate.brokerId!==credential.brokerId||candidate.accountId!==credential.accountId)return fail("ACCOUNT_IDENTITY_MISMATCH");
 if(typeof candidate.eventId!=="string"||typeof candidate.type!=="string"||typeof candidate.sequence!=="number"||typeof candidate.occurredAt!=="number")return fail("INVALID_EVENT");
 const event={...candidate,brokerId:credential.brokerId,accountId:credential.accountId,receivedAt:now,
   authenticationVerified:true,provenanceId:"hmac-sha256:"+credential.credentialId+":"+headers.keyId} as unknown as BrokerEvent;
 return {authenticated:true,event,keyId:headers.keyId};
}
