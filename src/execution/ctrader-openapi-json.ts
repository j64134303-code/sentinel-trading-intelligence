/**
 * cTrader Open API JSON wire contract.
 * This module only encodes/validates protocol envelopes. It does not authenticate,
 * authorize accounts, or submit trades. Demo endpoint selection is fixed here.
 */
export const CTRADER_DEMO_JSON_ENDPOINT="wss://demo.ctraderapi.com:5036" as const;
export const CTRADER_OPEN_API_PAYLOAD={
 APPLICATION_AUTH_REQ:2100,
 APPLICATION_AUTH_RES:2101,
 ACCOUNT_AUTH_REQ:2102,
 ACCOUNT_AUTH_RES:2103,
 VERSION_REQ:2104,
 VERSION_RES:2105,
 GET_ACCOUNT_LIST_BY_ACCESS_TOKEN_REQ:2149,
 GET_ACCOUNT_LIST_BY_ACCESS_TOKEN_RES:2150,
 TRADER_REQ:2121,
 TRADER_RES:2122,
 RECONCILE_REQ:2124,
 RECONCILE_RES:2125,
 SYMBOLS_LIST_REQ:2114,
 SYMBOLS_LIST_RES:2115,
 SUBSCRIBE_SPOTS_REQ:2127,
 SUBSCRIBE_SPOTS_RES:2128,
 SPOT_EVENT:2131,
 NEW_ORDER_REQ:2106,
 EXECUTION_EVENT:2126,
 ERROR_RES:2142,
 HEARTBEAT_EVENT:51
} as const;
export interface CTraderJsonEnvelope<T extends Record<string,unknown>=Record<string,unknown>> {
 clientMsgId:string;
 payloadType:number;
 payload:T;
}
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function createCTraderJsonEnvelope<T extends Record<string,unknown>>(payloadType:number,payload:T,clientMsgId:string):CTraderJsonEnvelope<T>{
 if(!Number.isSafeInteger(payloadType)||payloadType<=0)throw new TypeError("cTrader payload type must be a positive integer");
 if(!/^[A-Za-z0-9_-]{8,128}$/.test(clientMsgId))throw new TypeError("cTrader client message ID is invalid");
 if(!isRecord(payload))throw new TypeError("cTrader payload must be a JSON object");
 return {clientMsgId,payloadType,payload};
}
export function serializeCTraderJsonEnvelope(envelope:CTraderJsonEnvelope):string {
 const validated=createCTraderJsonEnvelope(envelope.payloadType,envelope.payload,envelope.clientMsgId);
 return JSON.stringify(validated);
}
export function parseCTraderJsonEnvelope(input:unknown):CTraderJsonEnvelope|null {
 let value:unknown=input;
 if(typeof input==="string"){try{value=JSON.parse(input) as unknown;}catch{return null;}}
 if(!isRecord(value)||typeof value.clientMsgId!=="string"||!Number.isSafeInteger(value.payloadType)||!isRecord(value.payload))return null;
 try{return createCTraderJsonEnvelope(value.payloadType as number,value.payload,value.clientMsgId);}catch{return null;}
}
/** The account ID is a decimal string to avoid JavaScript int64 precision loss. */
export function validateCTraderDemoAccountId(value:string):boolean {
 return /^[1-9][0-9]{0,18}$/.test(value)&&Number.isSafeInteger(Number(value));
}
