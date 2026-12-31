import type {BrokerEvent} from "./broker-event-stream.ts";
import {cashSettlementForFill,type SpecialistInstrument} from "../portfolio/specialist-instrument-accounting.ts";
import {convertMajorCashFlowsToMinorExact,type CurrencyPrecision} from "../portfolio/currency-precision.ts";
export interface VerifiedBrokerEventContext {brokerId:string;accountId:string;eventId:string;sequence:number;occurredAt:number;receivedAt:number;provenanceId:string;authenticationVerified:true;}
/**
 * Bridges the specialist Forex/spot fill calculator into the same ordered cash ledger.
 * Authentication must already have been verified by the trusted broker adapter.
 * This function does not submit orders or assert that an event came from a broker.
 */
export function buildFillSettlementEvent(context:VerifiedBrokerEventContext,instrument:SpecialistInstrument,quantity:number,price:number,precisions:readonly CurrencyPrecision[]):BrokerEvent|null {
 if(!context||!context.brokerId?.trim()||!context.accountId?.trim()||!context.eventId?.trim()||!context.provenanceId?.trim()||context.authenticationVerified!==true||!Number.isSafeInteger(context.sequence)||context.sequence<1||!Number.isFinite(context.occurredAt)||!Number.isFinite(context.receivedAt)||context.occurredAt<=0||context.receivedAt<context.occurredAt)return null;
 if(instrument.kind!=="FOREX"&&instrument.kind!=="SPOT")return null;
 const settlement=cashSettlementForFill(instrument,quantity,price);
 if(!settlement)return null;
 const cashFlows=convertMajorCashFlowsToMinorExact(settlement.cashFlows,precisions);
 if(!cashFlows||cashFlows.length===0)return null;
 const assetDelta=settlement.assetUnits?{instrument:instrument.kind==="FOREX"?instrument.baseCurrency:instrument.symbol,quantity:settlement.assetUnits.amount}:undefined;
 return {brokerId:context.brokerId,accountId:context.accountId,eventId:context.eventId,sequence:context.sequence,type:"SPECIALIST_SETTLEMENT",occurredAt:context.occurredAt,receivedAt:context.receivedAt,provenanceId:context.provenanceId,authenticationVerified:true,settlementKind:instrument.kind==="FOREX"?"FOREX_TRADE":"SPOT_TRADE",cashFlows,...(assetDelta?{assetDelta}:{})};
}
