/**
 * Broker-neutral execution boundary, deliberately separate from BrokerAdapter.
 * Read adapters remain read-only. Only a demo-scoped execution adapter may
 * implement this contract until a separately reviewed live-trading design exists.
 */
export const BROKER_EXECUTION_CONTRACT_VERSION="1.0.0" as const;
export type ExecutionEnvironment="DEMO";
export type BrokerOrderStatus="ACCEPTED"|"FILLED"|"PARTIALLY_FILLED"|"REJECTED"|"CANCELLED"|"UNKNOWN";
export interface BrokerExecutionAccount {
 brokerId:string;accountId:string;environment:ExecutionEnvironment;currency:string;
}
export interface AuthorizedExecutionIntent {
 environment:ExecutionEnvironment;
 brokerId:string;accountId:string;
 systemId:string;strategyId:string;proposalId:string;
 instrument:string;side:"BUY"|"SELL";quantity:number;
 orderType:"MARKET"|"LIMIT";
 limitPrice?:number;
 stopLossPrice:number;
 takeProfitPrice?:number;
 clientOrderId:string;
 authorizationReference:string;
 approvedAt:number;
 expiresAt:number;
}
export interface BrokerExecutionReceipt {
 brokerId:string;accountId:string;environment:ExecutionEnvironment;
 clientOrderId:string;brokerOrderId?:string;
 status:BrokerOrderStatus;instrument:string;side:"BUY"|"SELL";
 requestedQuantity:number;filledQuantity:number;averageFillPrice?:number;
 brokerTransactionId?:string;occurredAt:number;
 reason?:string;
}
export interface BrokerExecutionCapabilities {
 demoOrderSubmission:boolean;
 demoOrderCancellation:boolean;
 demoTradeClose:boolean;
 brokerConfirmedFills:boolean;
 idempotentClientOrderIds:boolean;
}
export interface BrokerExecutionAdapter {
 readonly contractVersion:typeof BROKER_EXECUTION_CONTRACT_VERSION;
 readonly brokerId:string;
 readonly environment:ExecutionEnvironment;
 readonly capabilities:BrokerExecutionCapabilities;
 verifyAccount(account:BrokerExecutionAccount):Promise<{authenticated:boolean;accountMatched:boolean;environment:ExecutionEnvironment;currency:string;observedAt:number}>;
 submit(intent:AuthorizedExecutionIntent):Promise<BrokerExecutionReceipt>;
 readOrder(account:BrokerExecutionAccount,clientOrderId:string):Promise<BrokerExecutionReceipt|null>;
 closeTrade(account:BrokerExecutionAccount,brokerTradeId:string,authorizationReference:string):Promise<{confirmed:boolean;brokerTransactionId?:string;occurredAt:number}>;
}
export type ExecutionAdapterValidation={valid:true}|{valid:false;reasons:string[]};
export function validateExecutionAdapter(adapter:BrokerExecutionAdapter):ExecutionAdapterValidation {
 const reasons:string[]=[];
 if(!adapter||typeof adapter!=="object")return {valid:false,reasons:["Execution adapter is missing"]};
 if(adapter.contractVersion!==BROKER_EXECUTION_CONTRACT_VERSION)reasons.push("Unsupported execution contract version");
 if(typeof adapter.brokerId!=="string"||!adapter.brokerId.trim())reasons.push("Broker identity is missing");
 if(adapter.environment!=="DEMO")reasons.push("Only demo execution adapters are accepted");
 const c=adapter.capabilities;
 if(!c||c.demoOrderSubmission!==true||c.brokerConfirmedFills!==true||c.idempotentClientOrderIds!==true)reasons.push("Adapter lacks mandatory demo order, confirmed fill or idempotency capability");
 if(!c||typeof c.demoOrderCancellation!=="boolean"||typeof c.demoTradeClose!=="boolean")reasons.push("Optional execution capabilities must be explicit booleans");
 for(const method of ["verifyAccount","submit","readOrder","closeTrade"] as const)if(typeof adapter[method]!=="function")reasons.push("Execution method missing: "+method);
 return reasons.length?{valid:false,reasons:[...new Set(reasons)]}:{valid:true};
}
export function validateAuthorizedExecutionIntent(intent:AuthorizedExecutionIntent,account:BrokerExecutionAccount,now:number):string[] {
 const reasons:string[]=[];
 if(!intent||typeof intent!=="object")return ["Execution intent is missing"];
 if(intent.environment!=="DEMO"||account?.environment!=="DEMO")reasons.push("Live or unspecified account environment is forbidden");
 if(intent.brokerId!==account?.brokerId||intent.accountId!==account?.accountId)reasons.push("Broker/account identity mismatch");
 if(!intent.systemId?.trim()||!intent.strategyId?.trim()||!intent.proposalId?.trim())reasons.push("System, strategy and proposal identities are mandatory");
 if(!/^[A-Z0-9_]{3,32}$/.test(intent.instrument))reasons.push("Instrument identifier is invalid");
 if(!Number.isFinite(intent.quantity)||intent.quantity<=0)reasons.push("Order quantity must be finite and positive");
 if(intent.orderType==="LIMIT"&&(!Number.isFinite(intent.limitPrice)||intent.limitPrice!<=0))reasons.push("Limit orders require a positive limit price");
 if(intent.orderType!=="LIMIT"&&intent.orderType!=="MARKET")reasons.push("Unsupported order type");
 if(!Number.isFinite(intent.stopLossPrice)||intent.stopLossPrice<=0)reasons.push("A valid protective stop-loss is mandatory");
 if(intent.takeProfitPrice!==undefined&&(!Number.isFinite(intent.takeProfitPrice)||intent.takeProfitPrice<=0))reasons.push("Take-profit price is invalid");
 if(!/^[A-Za-z0-9_-]{8,64}$/.test(intent.clientOrderId))reasons.push("Client order ID is invalid");
 if(!intent.authorizationReference?.trim())reasons.push("Server-issued authorization reference is mandatory");
 if(!Number.isSafeInteger(intent.approvedAt)||!Number.isSafeInteger(intent.expiresAt)||!Number.isSafeInteger(now)||intent.approvedAt>now||intent.expiresAt<=now||intent.expiresAt<=intent.approvedAt)reasons.push("Execution authorization is expired or has invalid chronology");
 return [...new Set(reasons)];
}
