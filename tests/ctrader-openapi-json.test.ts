import test from "node:test";
import assert from "node:assert/strict";
import {CTRADER_DEMO_JSON_ENDPOINT,CTRADER_OPEN_API_PAYLOAD,createCTraderJsonEnvelope,serializeCTraderJsonEnvelope,parseCTraderJsonEnvelope,validateCTraderDemoAccountId} from "../src/execution/ctrader-openapi-json.ts";
test("cTrader wire contract is pinned to the demo JSON endpoint",()=>assert.equal(CTRADER_DEMO_JSON_ENDPOINT,"wss://demo.ctraderapi.com:5036"));
test("creates and serializes documented JSON envelopes",()=>{
 const message=createCTraderJsonEnvelope(CTRADER_OPEN_API_PAYLOAD.APPLICATION_AUTH_REQ,{clientId:"app-id",clientSecret:"secret-value"},"message-12345678");
 assert.deepEqual(JSON.parse(serializeCTraderJsonEnvelope(message)),message);
});
test("parses valid server envelopes and rejects malformed messages",()=>{
 assert.deepEqual(parseCTraderJsonEnvelope('{"clientMsgId":"message-12345678","payloadType":2101,"payload":{}}'),{clientMsgId:"message-12345678",payloadType:2101,payload:{}});
 assert.equal(parseCTraderJsonEnvelope("{bad"),null);
 assert.equal(parseCTraderJsonEnvelope({clientMsgId:"x",payloadType:2101,payload:{}}),null);
 assert.equal(parseCTraderJsonEnvelope({clientMsgId:"message-12345678",payloadType:"2101",payload:{}}),null);
});
test("rejects invalid payload types, message IDs and non-object payloads",()=>{
 assert.throws(()=>createCTraderJsonEnvelope(0,{},"message-12345678"),TypeError);
 assert.throws(()=>createCTraderJsonEnvelope(2100,{},"bad"),TypeError);
 assert.throws(()=>createCTraderJsonEnvelope(2100,[] as unknown as Record<string,unknown>,"message-12345678"),TypeError);
});
test("validates cTrader decimal account IDs without accepting unsafe int64 values",()=>{
 assert.equal(validateCTraderDemoAccountId("1234567890123"),true);
 assert.equal(validateCTraderDemoAccountId("9007199254740992"),false);
 assert.equal(validateCTraderDemoAccountId("0"),false);
 assert.equal(validateCTraderDemoAccountId("12x"),false);
});
