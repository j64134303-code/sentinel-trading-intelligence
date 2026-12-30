import test from "node:test";
import assert from "node:assert/strict";
import { createMoneyIntent, confirmProviderPayment, reconcileMoneyMovement, isMoneyAvailableToTrading } from "../src/payments/money-movements.ts";
const base={id:"intent-1",userId:"user-1",direction:"DEPOSIT" as const,rail:"MPESA" as const,currency:"KES",amountMinor:500_00,idempotencyKey:"idem-1",beneficiaryReference:"broker-account-1",beneficiaryVerified:true,now:1_800_000_000_000};
test("creates a KES M-Pesa deposit intent without crediting trading balance",()=>{
 const intent=createMoneyIntent(base);
 assert.equal(intent.status,"CREATED"); assert.equal(isMoneyAvailableToTrading(intent),false);
});
test("supports bank withdrawal intent to a verified beneficiary",()=>{
 const intent=createMoneyIntent({...base,id:"intent-2",direction:"WITHDRAWAL",rail:"BANK",beneficiaryReference:"verified-bank-token"});
 assert.equal(intent.rail,"BANK"); assert.equal(intent.direction,"WITHDRAWAL");
});
test("rejects unverified beneficiaries, non-KES and out-of-range amounts",()=>{
 assert.throws(()=>createMoneyIntent({...base,beneficiaryVerified:false}));
 assert.throws(()=>createMoneyIntent({...base,currency:"USD"}));
 assert.throws(()=>createMoneyIntent({...base,amountMinor:1}));
});
test("rejects unauthenticated or mismatched provider callbacks",()=>{
 const intent=createMoneyIntent(base);
 assert.throws(()=>confirmProviderPayment(intent,{authenticated:false,intentId:intent.id,amountMinor:intent.amountMinor,currency:"KES",providerReference:"receipt",now:base.now+1}));
 assert.throws(()=>confirmProviderPayment(intent,{authenticated:true,intentId:intent.id,amountMinor:1,currency:"KES",providerReference:"receipt",now:base.now+1}));
});
test("provider confirmation alone never makes money available; reconciliation is required",()=>{
 const intent=createMoneyIntent(base);
 const confirmed=confirmProviderPayment(intent,{authenticated:true,intentId:intent.id,amountMinor:intent.amountMinor,currency:"KES",providerReference:"receipt-1",now:base.now+1});
 assert.equal(confirmed.status,"PROVIDER_CONFIRMED"); assert.equal(isMoneyAvailableToTrading(confirmed),false);
 const reconciled=reconcileMoneyMovement(confirmed,{reconciled:true,intentId:intent.id,providerReference:"receipt-1",amountMinor:intent.amountMinor,now:base.now+2});
 assert.equal(reconciled.status,"RECONCILED"); assert.equal(isMoneyAvailableToTrading(reconciled),true);
});
test("rejects replay or mismatched settlement reconciliation",()=>{
 const intent=createMoneyIntent(base);
 const confirmed=confirmProviderPayment(intent,{authenticated:true,intentId:intent.id,amountMinor:intent.amountMinor,currency:"KES",providerReference:"receipt-1",now:base.now+1});
 assert.throws(()=>reconcileMoneyMovement(confirmed,{reconciled:true,intentId:intent.id,providerReference:"other",amountMinor:intent.amountMinor,now:base.now+2}));
 assert.throws(()=>confirmProviderPayment(confirmed,{authenticated:true,intentId:intent.id,amountMinor:intent.amountMinor,currency:"KES",providerReference:"receipt-2",now:base.now+2}));
});
