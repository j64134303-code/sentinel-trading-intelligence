import {authenticateBrokerSnapshot} from "./broker-snapshot-auth.ts";
import type {BrokerWebhookCredential,BrokerWebhookHeaders} from "./broker-webhook-auth.ts";
import {BrokerSnapshotReplayError,type BrokerReconciliationMetrics,type PostgresBrokerReconciliationStore,type DurableReconciliationResult} from "./postgres-broker-reconciliation-store.ts";
export type BrokerSnapshotIngestionResult=
 | {status:"REJECTED";reason:string}
 | {status:"RECONCILED"|"HALTED";result:DurableReconciliationResult}
 | {status:"PERSISTENCE_UNAVAILABLE";reason:"DATABASE_TRANSACTION_FAILED"};
export async function ingestAuthenticatedBrokerSnapshot(rawBody:string|Uint8Array,headers:BrokerWebhookHeaders,credential:BrokerWebhookCredential,store:PostgresBrokerReconciliationStore,metrics:BrokerReconciliationMetrics,now:number):Promise<BrokerSnapshotIngestionResult>{
 const auth=authenticateBrokerSnapshot(rawBody,headers,credential,now);
 if(!auth.authenticated)return {status:"REJECTED",reason:auth.reason};
 try{
  const result=await store.reconcile(auth.snapshot,metrics,now);
  return {status:result.status==="RECONCILED"?"RECONCILED":"HALTED",result};
 }catch(error){
  if(error instanceof BrokerSnapshotReplayError)return {status:"REJECTED",reason:"SNAPSHOT_REPLAY"};
  return {status:"PERSISTENCE_UNAVAILABLE",reason:"DATABASE_TRANSACTION_FAILED"};
 }
}
