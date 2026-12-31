import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {authenticateBrokerSnapshot} from "../src/execution/broker-snapshot-auth.ts";
const secret="snapshot-test-secret-at-least-32-bytes";
const credential={brokerId:"broker",accountId:"acct",credentialId:"cred",enabled:true,keys:[{keyId:"k1",secret}],maxClockSkewMs:30000};
const snapshot={brokerId:"broker",accountId:"acct",snapshotId:"snap-5",sequence:5,observedAt:1700000000000,receivedAt:1,currency:"KES",cashMinor:100000,equityMinor:120000,marginUsedMinor:20000,positions:[],orders:[],authenticated:false,provenanceId:"untrusted"};
function signed(value:unknown){const raw=JSON.stringify(value),timestamp="1700000000000";return {raw,headers:{keyId:"k1",timestamp,signature:"sha256="+createHmac("sha256",secret).update(timestamp+"."+raw).digest("hex")}};}
test("signed snapshot binds identity and replaces untrusted authentication metadata",()=>{
 const x=signed(snapshot),r=authenticateBrokerSnapshot(x.raw,x.headers,credential,1700000000000);
 assert.equal(r.authenticated,true);
 if(r.authenticated){assert.equal(r.snapshot.authenticated,true);assert.equal(r.snapshot.receivedAt,1700000000000);assert.equal(r.snapshot.provenanceId,"hmac-sha256:cred:k1");}
});
test("invalid signature, wrong account, stale timestamp and malformed snapshot are rejected",()=>{
 const x=signed(snapshot);
 assert.equal(authenticateBrokerSnapshot(x.raw,{...x.headers,signature:"sha256="+"0".repeat(64)},credential,1700000000000).authenticated,false);
 const y=signed({...snapshot,accountId:"other"});
 assert.deepEqual(authenticateBrokerSnapshot(y.raw,y.headers,credential,1700000000000),{authenticated:false,reason:"ACCOUNT_IDENTITY_MISMATCH"});
 assert.equal(authenticateBrokerSnapshot(x.raw,x.headers,credential,1700000100000).authenticated,false);
 const z=signed({...snapshot,positions:"bad"});
 assert.equal(authenticateBrokerSnapshot(z.raw,z.headers,credential,1700000000000).authenticated,false);
});
test("exact raw byte signature and invalid UTF-8 handling",()=>{
 const x=signed(snapshot);
 assert.equal(authenticateBrokerSnapshot(new TextEncoder().encode(x.raw),x.headers,credential,1700000000000).authenticated,true);
 const bytes=new Uint8Array([255]),timestamp="1700000000000";
 const signature="sha256="+createHmac("sha256",secret).update(timestamp+".").update(bytes).digest("hex");
 assert.deepEqual(authenticateBrokerSnapshot(bytes,{keyId:"k1",timestamp,signature},credential,1700000000000),{authenticated:false,reason:"INVALID_SNAPSHOT"});
});
