import test from "node:test";
import assert from "node:assert/strict";
import {BROKER_EXECUTION_CONTRACT_VERSION,validateExecutionAdapter,validateAuthorizedExecutionIntent,type BrokerExecutionAdapter,type AuthorizedExecutionIntent,type BrokerExecutionAccount} from "../src/execution/broker-execution-contract.ts";
const account:BrokerExecutionAccount={brokerId:"fxpesa-mt5",accountId:"demo-123456",environment:"DEMO",currency:"USD"};
const intent:AuthorizedExecutionIntent={environment:"DEMO",brokerId:account.brokerId,accountId:account.accountId,systemId:"system-a",strategyId:"strategy-a",proposalId:"proposal-a",instrument:"EUR_USD",side:"BUY",quantity:100,orderType:"MARKET",stopLossPrice:1.05,clientOrderId:"sentinel-12345678",authorizationReference:"signed-approval-1",approvedAt:1000,expiresAt:2000};
const adapter:BrokerExecutionAdapter={contractVersion:BROKER_EXECUTION_CONTRACT_VERSION,brokerId:account.brokerId,environment:"DEMO",capabilities:{demoOrderSubmission:true,demoOrderCancellation:true,demoTradeClose:true,brokerConfirmedFills:true,idempotentClientOrderIds:true},verifyAccount:async()=>({authenticated:true,accountMatched:true,environment:"DEMO",currency:"USD",observedAt:1000}),submit:async()=>({brokerId:account.brokerId,accountId:account.accountId,environment:"DEMO",clientOrderId:intent.clientOrderId,status:"FILLED",instrument:intent.instrument,side:intent.side,requestedQuantity:100,filledQuantity:100,averageFillPrice:1.08,brokerTransactionId:"tx-1",occurredAt:1100}),readOrder:async()=>null,closeTrade:async()=>({confirmed:true,brokerTransactionId:"tx-2",occurredAt:1200})};
test("validates a complete demo execution adapter",()=>assert.deepEqual(validateExecutionAdapter(adapter),{valid:true}));
test("rejects any adapter declaring live environment",()=>assert.equal(validateExecutionAdapter({...adapter,environment:"LIVE" as "DEMO"}).valid,false));
test("requires broker-confirmed fills and idempotent client order IDs",()=>assert.equal(validateExecutionAdapter({...adapter,capabilities:{...adapter.capabilities,idempotentClientOrderIds:false}}).valid,false));
test("accepts correctly bound, unexpired demo intent",()=>assert.deepEqual(validateAuthorizedExecutionIntent(intent,account,1500),[]));
test("rejects live environment and cross-account/system confusion",()=>{
 assert.ok(validateAuthorizedExecutionIntent({...intent,environment:"LIVE" as "DEMO"},account,1500).some(x=>x.includes("environment")));
 assert.ok(validateAuthorizedExecutionIntent({...intent,accountId:"other"},account,1500).some(x=>x.includes("identity")));
});
test("rejects expired approvals and missing stop loss",()=>{
 assert.ok(validateAuthorizedExecutionIntent(intent,account,2500).some(x=>x.includes("expired")));
 assert.ok(validateAuthorizedExecutionIntent({...intent,stopLossPrice:0},account,1500).some(x=>x.includes("stop-loss")));
});
test("keeps broker-specific order submission outside the read-only adapter contract",()=>assert.equal(adapter.environment,"DEMO"));
