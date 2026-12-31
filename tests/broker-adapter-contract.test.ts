import test from "node:test";
import assert from "node:assert/strict";
import {
  BROKER_ADAPTER_CONTRACT_VERSION,
  requireBrokerCapability,
  validateBrokerAdapterDescriptor,
  validateBrokerReadRequest,
  type BrokerAdapterDescriptor
} from "../src/execution/broker-adapter-contract.ts";

const descriptor:BrokerAdapterDescriptor={
  contractVersion:BROKER_ADAPTER_CONTRACT_VERSION,
  brokerId:"provider-rest",
  displayName:"REST and OAuth demo provider",
  transports:["REST","WEBSOCKET"],
  authentication:["OAUTH2"],
  supportedAssetClasses:["FOREX","BITCOIN","INDIVIDUAL_STOCK"],
  capabilities:{
    accountSnapshots:true,orderEvents:true,fills:true,fees:true,cashMovements:true,
    specialistPositions:false,openOrders:true,independentValuation:false,
    sequenceMode:"WATERMARK",orderSubmission:false
  }
};
const context={requestedAt:1_700_000_000_000,timeoutMs:5000,correlationId:"corr-1",credentialRef:"vault://sentinel/demo/provider-rest"};

test("REST/OAuth adapter is valid without pretending to support webhooks or FIX",()=>{
  const result=validateBrokerAdapterDescriptor(descriptor);
  assert.equal(result.valid,true);
});

test("capability gaps are explicit and cannot be silently assumed",()=>{
  assert.deepEqual(requireBrokerCapability(descriptor,"specialistPositions"),{
    supported:false,reason:"Broker does not support required capability: specialistPositions"
  });
  assert.deepEqual(requireBrokerCapability(descriptor,"accountSnapshots"),{supported:true});
});

test("invalid sequence and dependent capability declarations fail closed",()=>{
  const invalid=validateBrokerAdapterDescriptor({...descriptor,capabilities:{...descriptor.capabilities,sequenceMode:"NONE",orderEvents:true}});
  assert.equal(invalid.valid,false);
  if(!invalid.valid)assert.ok(invalid.reasons.some(x=>x.includes("sequence or durable watermark")));
  const noFills=validateBrokerAdapterDescriptor({...descriptor,capabilities:{...descriptor.capabilities,orderEvents:false,fills:true}});
  assert.equal(noFills.valid,false);
});

test("HMAC webhook and FIX session declarations require matching transports",()=>{
  const webhook=validateBrokerAdapterDescriptor({...descriptor,authentication:["HMAC_WEBHOOK"]});
  assert.equal(webhook.valid,false);
  const fix=validateBrokerAdapterDescriptor({...descriptor,authentication:["FIX_SESSION"]});
  assert.equal(fix.valid,false);
});

test("adapter may never claim order submission authority",()=>{
  const unsafe=validateBrokerAdapterDescriptor({...descriptor,capabilities:{...descriptor.capabilities,orderSubmission:true as unknown as false}});
  assert.equal(unsafe.valid,false);
  if(!unsafe.valid)assert.ok(unsafe.reasons.some(x=>x.includes("order-submission authority")));
});

test("account isolation, protected credential reference and bounded timeout are enforced",()=>{
  assert.deepEqual(validateBrokerReadRequest(descriptor,{brokerId:"provider-rest",accountId:"acct-1"},context,context.requestedAt),[]);
  assert.ok(validateBrokerReadRequest(descriptor,{brokerId:"other-provider",accountId:"acct-1"},context,context.requestedAt).some(x=>x.includes("scope")));
  assert.ok(validateBrokerReadRequest(descriptor,{brokerId:"provider-rest",accountId:"acct-1"},{...context,credentialRef:""},context.requestedAt).some(x=>x.includes("credential")));
  assert.ok(validateBrokerReadRequest(descriptor,{brokerId:"provider-rest",accountId:"acct-1"},{...context,timeoutMs:1},context.requestedAt).some(x=>x.includes("timeout")));
  assert.ok(validateBrokerReadRequest(descriptor,{brokerId:"provider-rest",accountId:"acct-1"},{...context,requestedAt:context.requestedAt+1},context.requestedAt).some(x=>x.includes("future")));
});

test("unknown asset classes and non-HTTPS documentation links are rejected",()=>{
  assert.equal(validateBrokerAdapterDescriptor({...descriptor,supportedAssetClasses:["MAGIC"]}).valid,false);
  assert.equal(validateBrokerAdapterDescriptor({...descriptor,documentationUrl:"http://unsafe.example"}).valid,false);
});
