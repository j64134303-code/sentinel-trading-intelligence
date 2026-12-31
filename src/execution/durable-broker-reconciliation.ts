import {reconcileBrokerSnapshot,type BrokerAccountSnapshot,type ExpectedBrokerState,type ReconciliationResult} from "./broker-reconciliation.ts";
import type {AccountingState} from "./broker-accounting.ts";

export interface VerifiedAccountValuation {
  currency:string;
  cashMinor:number;
  equityMinor:number;
  marginUsedMinor:number;
  asOf:number;
  provenanceId:string;
  independentlyVerified:boolean;
}
export interface DurableReconciliationContext {
  lastSnapshotSequence:number;
  knownSnapshotIds:readonly string[];
  maxSnapshotAgeMs:number;
  unknownOrderExposureMinor:number;
  valuation:VerifiedAccountValuation;
}
/**
 * Builds expected positions and orders from the durable accounting projection.
 * Cash/equity/margin must come from a separately verified valuation ledger:
 * broker-event accounting does not yet book fill principal or full margin.
 */
export function reconcileDurableBrokerProjection(state:AccountingState,snapshot:BrokerAccountSnapshot,context:DurableReconciliationContext,now:number):ReconciliationResult {
  if(!state||state.halted) return reconcileBrokerSnapshot({brokerId:state?.brokerId??"",accountId:state?.accountId??"",asOf:0,maxAgeMs:0,lastSequence:context?.lastSnapshotSequence??0,knownSnapshotIds:context?.knownSnapshotIds??[],currency:"",cashMinor:-1,equityMinor:-1,marginUsedMinor:-1,positions:[],orders:[],unknownOrderExposureMinor:0},snapshot,now);
  const v=context?.valuation;
  const valuationValid=!!v&&v.independentlyVerified&&!!v.provenanceId?.trim()&&Number.isFinite(v.asOf)&&v.asOf<=now&&
    Number.isSafeInteger(v.cashMinor)&&v.cashMinor>=0&&Number.isSafeInteger(v.equityMinor)&&v.equityMinor>=0&&
    Number.isSafeInteger(v.marginUsedMinor)&&v.marginUsedMinor>=0&&!!v.currency?.trim();
  if(!valuationValid) return reconcileBrokerSnapshot({brokerId:state.brokerId,accountId:state.accountId,asOf:0,maxAgeMs:0,lastSequence:context?.lastSnapshotSequence??0,knownSnapshotIds:context?.knownSnapshotIds??[],currency:"",cashMinor:-1,equityMinor:-1,marginUsedMinor:-1,positions:[],orders:[],unknownOrderExposureMinor:0},snapshot,now);
  const orders=Object.values(state.orders).map(o=>({
    clientOrderId:o.clientOrderId,brokerOrderId:o.brokerOrderId,instrument:o.instrument,
    status:o.status==="ACKNOWLEDGED"?"OPEN" as const:o.status,requestedQuantity:o.requestedQuantity,filledQuantity:o.filledQuantity
  }));
  const expected:ExpectedBrokerState={
    brokerId:state.brokerId,accountId:state.accountId,asOf:v.asOf,maxAgeMs:context.maxSnapshotAgeMs,
    lastSequence:context.lastSnapshotSequence,knownSnapshotIds:context.knownSnapshotIds,
    currency:v.currency,cashMinor:v.cashMinor,equityMinor:v.equityMinor,marginUsedMinor:v.marginUsedMinor,
    positions:state.positions.map(p=>({instrument:p.instrument,quantity:p.quantity,side:p.side,averagePrice:p.averagePrice,currency:p.currency})),
    orders,unknownOrderExposureMinor:context.unknownOrderExposureMinor
  };
  return reconcileBrokerSnapshot(expected,snapshot,now);
}
