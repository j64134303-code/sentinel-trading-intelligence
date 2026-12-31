import {createHmac,timingSafeEqual} from "node:crypto";
import type {BrokerWebhookCredential,BrokerWebhookHeaders} from "./broker-webhook-auth.ts";
import type {BrokerAccountSnapshot} from "./broker-reconciliation.ts";
export type BrokerSnapshotAuthResult=
 | {authenticated:true;snapshot:BrokerAccountSnapshot;keyId:string}
 | {authenticated:false;reason:"CREDENTIAL_DISABLED"|"INVALID_HEADERS"|"UNKNOWN_KEY"|"INVALID_SECRET_CONFIGURATION"|"BODY_TOO_LARGE"|"TIMESTAMP_OUTSIDE_WINDOW"|"BAD_SIGNATURE"|"INVALID_SNAPSHOT"|"ACCOUNT_IDENTITY_MISMATCH"};
const fail=(reason:BrokerSnapshotAuthResult extends infer R?R extends {authenticated:false;reason:infer X}?X:never:never):BrokerSnapshotAuthResult=>({authenticated:false,reason});
const HEX=/^[0-9a-f]{64}$/i;
/** Verify the exact raw snapshot bytes; never trust authenticated/provenance fields from the payload. */
export function authenticateBrokerSnapshot(rawBody:string|Uint8Array,headers:BrokerWebhookHeaders,credential:BrokerWebhookCredential,now:number):BrokerSnapshotAuthResult{
 if(!credential||credential.enabled!==true)return fail("CREDENTIAL_DISABLED");
 if(!headers||!headers.keyId?.trim()||!/^[0-9]{13}$/.test(headers.timestamp)||!headers.signature?.startsWith("sha256="))return fail("INVALID_HEADERS");
 const key=credential.keys?.find(x=>x.keyId===headers.keyId);
 if(!key)return fail("UNKNOWN_KEY");
 if(!credential.brokerId?.trim()||!credential.accountId?.trim()||!credential.credentialId?.trim()||typeof key.secret!=="string"||Buffer.byteLength(key.secret,"utf8")<32||!Number.isSafeInteger(credential.maxClockSkewMs)||credential.maxClockSkewMs<1000||!Number.isSafeInteger(now))return fail("INVALID_SECRET_CONFIGURATION");
 const bytes=typeof rawBody==="string"?Buffer.from(rawBody,"utf8"):Buffer.from(rawBody);
 const max=credential.maxBodyBytes??1_048_576;
 if(!Number.isSafeInteger(max)||max<1||bytes.byteLength>max)return fail("BODY_TOO_LARGE");
 if(Math.abs(now-Number(headers.timestamp))>credential.maxClockSkewMs)return fail("TIMESTAMP_OUTSIDE_WINDOW");
 const supplied=headers.signature.slice(7);
 if(!HEX.test(supplied))return fail("INVALID_HEADERS");
 const expected=createHmac("sha256",key.secret).update(headers.timestamp+".","utf8").update(bytes).digest();
 const received=Buffer.from(supplied,"hex");
 if(received.length!==expected.length||!timingSafeEqual(received,expected))return fail("BAD_SIGNATURE");
 let value:unknown;
 try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return fail("INVALID_SNAPSHOT");}
 if(!value||typeof value!=="object"||Array.isArray(value))return fail("INVALID_SNAPSHOT");
 const s=value as Record<string,unknown>;
 if(s.brokerId!==credential.brokerId||s.accountId!==credential.accountId)return fail("ACCOUNT_IDENTITY_MISMATCH");
 if(typeof s.snapshotId!=="string"||!s.snapshotId.trim()||!Number.isSafeInteger(s.sequence)||!Number.isSafeInteger(s.observedAt)||
    typeof s.currency!=="string"||!Array.isArray(s.positions)||!Array.isArray(s.orders)||!Number.isSafeInteger(s.cashMinor)||
    !Number.isSafeInteger(s.equityMinor)||!Number.isSafeInteger(s.marginUsedMinor))return fail("INVALID_SNAPSHOT");
 const snapshot={...s,brokerId:credential.brokerId,accountId:credential.accountId,receivedAt:now,authenticated:true,
   provenanceId:"hmac-sha256:"+credential.credentialId+":"+headers.keyId} as unknown as BrokerAccountSnapshot;
 return {authenticated:true,snapshot,keyId:headers.keyId};
}
