import type {BrokerEvent} from "./broker-event-stream.ts";
import type {BrokerAccountSnapshot} from "./broker-reconciliation.ts";

/** Versioned provider boundary. Provider SDK objects must never cross this boundary. */
export const BROKER_ADAPTER_CONTRACT_VERSION = "1.0.0" as const;
export type BrokerTransport = "REST" | "WEBSOCKET" | "WEBHOOK" | "FIX";
export type BrokerAuthentication = "HMAC_WEBHOOK" | "OAUTH2" | "API_KEY" | "MTLS" | "FIX_SESSION";
export type BrokerSequenceMode = "CONTIGUOUS" | "WATERMARK" | "NONE";

export interface BrokerAdapterCapabilities {
  accountSnapshots: boolean;
  orderEvents: boolean;
  fills: boolean;
  fees: boolean;
  cashMovements: boolean;
  specialistPositions: boolean;
  openOrders: boolean;
  independentValuation: boolean;
  sequenceMode: BrokerSequenceMode;
  /** Explicitly false: adapters are data/reconciliation boundaries, never execution authorities. */
  orderSubmission: false;
}

export interface BrokerAdapterDescriptor {
  contractVersion: typeof BROKER_ADAPTER_CONTRACT_VERSION;
  brokerId: string;
  displayName: string;
  transports: readonly BrokerTransport[];
  authentication: readonly BrokerAuthentication[];
  capabilities: BrokerAdapterCapabilities;
  supportedAssetClasses: readonly string[];
  documentationUrl?: string;
}

export interface BrokerAccountReference {
  brokerId: string;
  accountId: string;
}

export interface BrokerReadContext {
  requestedAt: number;
  timeoutMs: number;
  correlationId: string;
  /** Opaque server-side credential reference. Never the secret or access token itself. */
  credentialRef: string;
}

export type BrokerAdapterReadResult<T> =
  | {status:"OK";value:T;providerRequestId?:string;receivedAt:number}
  | {status:"UNAVAILABLE"|"RATE_LIMITED"|"UNAUTHENTICATED"|"UNSUPPORTED";retryAfterMs?:number;reason:string};

export interface BrokerAdapter {
  readonly descriptor: BrokerAdapterDescriptor;
  /** Returns a normalized Sentinel snapshot, not a provider-specific SDK response. */
  readAccountSnapshot(account:BrokerAccountReference,context:BrokerReadContext):Promise<BrokerAdapterReadResult<BrokerAccountSnapshot>>;
  /** Reads events strictly after the supplied durable sequence/watermark. */
  readEvents(account:BrokerAccountReference,afterSequence:number,context:BrokerReadContext):Promise<BrokerAdapterReadResult<readonly BrokerEvent[]>>;
  /** Read-only health/permission check; it must not place, amend or cancel orders. */
  checkConnection(account:BrokerAccountReference,context:BrokerReadContext):Promise<BrokerAdapterReadResult<{authenticated:boolean;accountMatched:boolean;observedAt:number}>>;
}

export type BrokerAdapterValidation =
 | {valid:true;descriptor:BrokerAdapterDescriptor}
 | {valid:false;reasons:string[]};

const transports:readonly BrokerTransport[]=["REST","WEBSOCKET","WEBHOOK","FIX"];
const authMethods:readonly BrokerAuthentication[]=["HMAC_WEBHOOK","OAUTH2","API_KEY","MTLS","FIX_SESSION"];
const assetClasses=new Set(["FOREX","BITCOIN","CRYPTO","PRECIOUS_METAL","ENERGY","AGRICULTURE","INDIVIDUAL_STOCK","ETF","INDEX","BOND","FUTURE","OPTION","CFD"]);

export function validateBrokerAdapterDescriptor(value:BrokerAdapterDescriptor):BrokerAdapterValidation {
  const reasons:string[]=[];
  if(!value||typeof value!=="object")return {valid:false,reasons:["Adapter descriptor is missing"]};
  if(value.contractVersion!==BROKER_ADAPTER_CONTRACT_VERSION)reasons.push("Unsupported broker adapter contract version");
  if(typeof value.brokerId!=="string"||!value.brokerId.trim()||value.brokerId.length>128)reasons.push("Broker identity is invalid");
  if(typeof value.displayName!=="string"||!value.displayName.trim()||value.displayName.length>160)reasons.push("Broker display name is invalid");
  if(!Array.isArray(value.transports)||!value.transports.length||value.transports.some(x=>!transports.includes(x))||new Set(value.transports).size!==value.transports.length)reasons.push("Transport declarations are invalid");
  if(!Array.isArray(value.authentication)||!value.authentication.length||value.authentication.some(x=>!authMethods.includes(x))||new Set(value.authentication).size!==value.authentication.length)reasons.push("Authentication declarations are invalid");
  if(!Array.isArray(value.supportedAssetClasses)||!value.supportedAssetClasses.length||value.supportedAssetClasses.some(x=>!assetClasses.has(x))||new Set(value.supportedAssetClasses).size!==value.supportedAssetClasses.length)reasons.push("Supported asset-class declarations are invalid");
  const c=value.capabilities;
  if(!c||typeof c!=="object")reasons.push("Capability declaration is missing");
  else {
    for(const k of ["accountSnapshots","orderEvents","fills","fees","cashMovements","specialistPositions","openOrders","independentValuation"] as const)if(typeof c[k]!=="boolean")reasons.push("Capability flag is invalid: "+k);
    if(c.orderSubmission!==false)reasons.push("Broker adapters must never declare order-submission authority");
    if(!["CONTIGUOUS","WATERMARK","NONE"].includes(c.sequenceMode))reasons.push("Sequence mode is invalid");
    if(c.sequenceMode==="NONE"&&c.orderEvents)reasons.push("Event ingestion requires a provider sequence or durable watermark");
    if(c.fills&&!c.orderEvents)reasons.push("Fill capability requires order-event capability");
    if(c.fees&&!c.orderEvents)reasons.push("Fee capability requires order-event capability");
    if(c.openOrders&&!c.accountSnapshots)reasons.push("Open-order reconciliation requires account snapshots");
    if(c.independentValuation&&!c.accountSnapshots)reasons.push("Independent valuation requires account snapshots");
  }
  if(value.authentication?.includes("HMAC_WEBHOOK")&&!value.transports?.includes("WEBHOOK"))reasons.push("HMAC webhook authentication requires webhook transport");
  if(value.authentication?.includes("FIX_SESSION")&&!value.transports?.includes("FIX"))reasons.push("FIX session authentication requires FIX transport");
  if(value.documentationUrl!==undefined){try{const u=new URL(value.documentationUrl);if(u.protocol!=="https:")reasons.push("Adapter documentation URL must use HTTPS");}catch{reasons.push("Adapter documentation URL is invalid");}}
  return reasons.length?{valid:false,reasons:[...new Set(reasons)]}:{valid:true,descriptor:value};
}

/** Validate account scoping and request bounds before calling a provider adapter. */
export function validateBrokerReadRequest(adapter:BrokerAdapterDescriptor,account:BrokerAccountReference,context:BrokerReadContext,now:number):string[] {
  const reasons:string[]=[];
  if(!validateBrokerAdapterDescriptor(adapter).valid)reasons.push("Broker adapter descriptor is invalid");
  if(!account||account.brokerId!==adapter.brokerId||!account.accountId?.trim())reasons.push("Broker account scope does not match adapter identity");
  if(!context||!context.correlationId?.trim()||!context.credentialRef?.trim())reasons.push("Read context identity or protected credential reference is missing");
  if(!Number.isSafeInteger(context?.requestedAt)||context.requestedAt>now||!Number.isSafeInteger(now))reasons.push("Read request timestamp is invalid or future-dated");
  if(!Number.isSafeInteger(context?.timeoutMs)||context.timeoutMs<100||context.timeoutMs>120_000)reasons.push("Read timeout is outside the permitted 100ms–120s range");
  return [...new Set(reasons)];
}

export function requireBrokerCapability(descriptor:BrokerAdapterDescriptor,capability:keyof Omit<BrokerAdapterCapabilities,"sequenceMode"|"orderSubmission">):{supported:true}|{supported:false;reason:string} {
  const validation=validateBrokerAdapterDescriptor(descriptor);
  if(!validation.valid)return {supported:false,reason:"Broker adapter descriptor is invalid"};
  if(!descriptor.capabilities[capability])return {supported:false,reason:"Broker does not support required capability: "+capability};
  return {supported:true};
}
