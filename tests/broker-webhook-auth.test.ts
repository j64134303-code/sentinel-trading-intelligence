import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {authenticateBrokerWebhook,type BrokerWebhookCredential} from "../src/execution/broker-webhook-auth.ts";
const secret="test-only-secret-with-at-least-32-bytes";
const credential:BrokerWebhookCredential={brokerId:"broker-a",accountId:"acct-1",credentialId:"cred-1",enabled:true,keys:[{keyId:"key-current",secret}],maxClockSkewMs:30000};
const payload={brokerId:"broker-a",accountId:"acct-1",eventId:"evt-1",sequence:1,type:"CASH_ADJUSTED",occurredAt:1000,receivedAt:1,authenticationVerified:false,provenanceId:"attacker"};
function signed(body:unknown,now=1700000000000,keyId="key-current",key=secret){const raw=JSON.stringify(body);const timestamp=String(now);const signature=createHmac("sha256",key).update(timestamp+"."+raw).digest("hex");return {raw,headers:{keyId,timestamp,signature:"sha256="+signature}};}
test("valid HMAC binds exact raw body and overrides untrusted auth metadata",()=>{
 const x=signed(payload);const r=authenticateBrokerWebhook(x.raw,x.headers,credential,1700000000000);
 assert.equal(r.authenticated,true);
 if(r.authenticated){assert.equal(r.event.authenticationVerified,true);assert.equal(r.event.receivedAt,1700000000000);assert.equal(r.event.provenanceId,"hmac-sha256:cred-1:key-current");}
});
test("modified payload, wrong key and wrong account are rejected",()=>{
 const x=signed(payload);
 assert.equal(authenticateBrokerWebhook(x.raw+" ",x.headers,credential,1700000000000).authenticated,false);
 assert.equal(authenticateBrokerWebhook(x.raw,{...x.headers,signature:"sha256="+"0".repeat(64)},credential,1700000000000).authenticated,false);
 const y=signed({...payload,accountId:"other"});
 assert.equal(authenticateBrokerWebhook(y.raw,y.headers,credential,1700000000000).authenticated,false);
});
test("stale timestamps, unknown keys, disabled credentials and short secrets fail closed",()=>{
 const x=signed(payload,1699990000000);
 assert.equal(authenticateBrokerWebhook(x.raw,x.headers,credential,1700000000000).authenticated,false);
 const y=signed(payload,1700000000000,"old-key");
 assert.equal(authenticateBrokerWebhook(y.raw,y.headers,credential,1700000000000).authenticated,false);
 assert.equal(authenticateBrokerWebhook(y.raw,y.headers,{...credential,enabled:false},1700000000000).authenticated,false);
 assert.equal(authenticateBrokerWebhook(y.raw,y.headers,{...credential,keys:[{keyId:"old-key",secret:"short"}]},1700000000000).authenticated,false);
});
test("malformed JSON and oversized bodies are rejected",()=>{
 const raw="{";
 const timestamp="1700000000000";
 const signature="sha256="+createHmac("sha256",secret).update(timestamp+"."+raw).digest("hex");
 assert.equal(authenticateBrokerWebhook(raw,{keyId:"key-current",timestamp,signature},credential,1700000000000).authenticated,false);
 const x=signed(payload);
 assert.equal(authenticateBrokerWebhook(x.raw,x.headers,{...credential,maxBodyBytes:5},1700000000000).authenticated,false);
});

test("byte-array request bodies are verified without text normalization",()=>{
 const x=signed(payload);const bytes=new TextEncoder().encode(x.raw);
 const r=authenticateBrokerWebhook(bytes,x.headers,credential,1700000000000);
 assert.equal(r.authenticated,true);
});
test("invalid UTF-8 is rejected even when the byte signature is valid",()=>{
 const bytes=new Uint8Array([0xff,0xfe,0xfd]),timestamp="1700000000000";
 const signature="sha256="+createHmac("sha256",secret).update(timestamp+".").update(bytes).digest("hex");
 const r=authenticateBrokerWebhook(bytes,{keyId:"key-current",timestamp,signature},credential,1700000000000);
 assert.deepEqual(r,{authenticated:false,reason:"INVALID_EVENT"});
});
