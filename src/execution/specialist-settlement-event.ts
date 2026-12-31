import type {BrokerEvent} from "./broker-event-stream.ts";
import {cashSettlementForFill,type SpecialistInstrument} from "../portfolio/specialist-instrument-accounting.ts";
import {convertMajorCashFlowsToMinorExact,majorToMinorExact,type CurrencyPrecision,type MajorCashAmount} from "../portfolio/currency-precision.ts";
import {validateVerifiedMarginRequirement,type VerifiedMarginRequirement} from "../portfolio/specialist-settlement.ts";
export interface VerifiedBrokerEventContext {brokerId:string;accountId:string;eventId:string;sequence:number;occurredAt:number;receivedAt:number;provenanceId:string;authenticationVerified:true;}
export type SpecialistSettlementKind=NonNullable<BrokerEvent["settlementKind"]>;
function validContext(c:VerifiedBrokerEventContext):boolean{return !!c&&!!c.brokerId?.trim()&&!!c.accountId?.trim()&&!!c.eventId?.trim()&&!!c.provenanceId?.trim()&&c.authenticationVerified===true&&Number.isSafeInteger(c.sequence)&&c.sequence>0&&Number.isFinite(c.occurredAt)&&Number.isFinite(c.receivedAt)&&c.occurredAt>0&&c.receivedAt>=c.occurredAt;}
/** Bridges any specialist calculator's major-unit cashflows into exact minor-unit durable ledger events. */
export function buildSpecialistSettlementEvent(context:VerifiedBrokerEventContext,kind:SpecialistSettlementKind,cashAmounts:readonly MajorCashAmount[],precisions:readonly CurrencyPrecision[],assetDelta?:{instrument:string;quantity:number}):BrokerEvent|null {
 if(!validContext(context)||!kind||!Array.isArray(cashAmounts)||cashAmounts.length===0)return null;
 if(assetDelta&&(!assetDelta.instrument?.trim()||!Number.isFinite(assetDelta.quantity)||assetDelta.quantity===0))return null;
 if(kind==="OPTION_PHYSICAL_DELIVERY"&&!assetDelta)return null;
 const cashFlows=convertMajorCashFlowsToMinorExact(cashAmounts,precisions);
 if(!cashFlows||cashFlows.length===0)return null;
 return {brokerId:context.brokerId,accountId:context.accountId,eventId:context.eventId,sequence:context.sequence,type:"SPECIALIST_SETTLEMENT",occurredAt:context.occurredAt,receivedAt:context.receivedAt,provenanceId:context.provenanceId,authenticationVerified:true,settlementKind:kind,cashFlows,...(assetDelta?{assetDelta}:{})};
}
/**
 * Bridges Forex/spot fill calculations into the shared settlement ledger.
 * Authentication must already have been verified by the trusted broker adapter.
 */
export function buildFillSettlementEvent(context:VerifiedBrokerEventContext,instrument:SpecialistInstrument,quantity:number,price:number,precisions:readonly CurrencyPrecision[]):BrokerEvent|null {
 if(!validContext(context)||(instrument.kind!=="FOREX"&&instrument.kind!=="SPOT"))return null;
 const settlement=cashSettlementForFill(instrument,quantity,price);
 if(!settlement)return null;
 const assetDelta=settlement.assetUnits?{instrument:instrument.kind==="FOREX"?instrument.baseCurrency:instrument.symbol,quantity:settlement.assetUnits.amount}:undefined;
 return buildSpecialistSettlementEvent(context,instrument.kind==="FOREX"?"FOREX_TRADE":"SPOT_TRADE",settlement.cashFlows,precisions,assetDelta);
}

/** Bridges independently authenticated venue margin requirements into a non-cash ledger event. */
export function buildMarginRequirementEvent(context:VerifiedBrokerEventContext,requirement:VerifiedMarginRequirement,asOf:number,maxAgeMs:number,precision:CurrencyPrecision):BrokerEvent|null {
 if(!validContext(context)||!requirement||!validateVerifiedMarginRequirement(requirement,asOf,maxAgeMs)||requirement.observedAt>context.occurredAt||precision.currency!==requirement.currency)return null;
 const initial=majorToMinorExact({currency:requirement.currency,amount:requirement.initialMargin},precision);
 const maintenance=majorToMinorExact({currency:requirement.currency,amount:requirement.maintenanceMargin},precision);
 if(!initial||!maintenance)return null;
 return {brokerId:context.brokerId,accountId:context.accountId,eventId:context.eventId,sequence:context.sequence,type:"MARGIN_REQUIREMENT_UPDATED",occurredAt:context.occurredAt,receivedAt:context.receivedAt,provenanceId:context.provenanceId,authenticationVerified:true,instrument:requirement.instrument,venue:requirement.venue,currency:requirement.currency,observedAt:requirement.observedAt,initialMarginMinor:initial.amountMinor,maintenanceMarginMinor:maintenance.amountMinor};
}
