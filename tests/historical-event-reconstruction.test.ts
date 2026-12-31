import test from "node:test";
import assert from "node:assert/strict";
import {reconstructHistoricalEvent,type HistoricalEventReplay,type HistoricalEventReplayPolicy,type ReconstructionObservation} from "../src/market/historical-event-reconstruction.ts";
const release=1_800_000_000_000,asOf=release+60_000;
const policy:HistoricalEventReplayPolicy={maximumAgeMs:86_400_000,maximumObservations:100,minimumObservationsPerPhase:2,minimumIndependentSourceGroups:2,maximumSpreadBps:100};
function make():Omit<HistoricalEventReplay,"observations">&{observations:ReconstructionObservation[]}{
 const rows=[];
 for(const [phase,offset,mid] of [["PRE_EVENT",-30000,1.1],["PRE_EVENT",-20000,1.101],["RELEASE",1000,1.105],["RELEASE",2000,1.106],["POST_EVENT",30000,1.104],["POST_EVENT",40000,1.103]] as const)
  rows.push({id:phase+offset,symbol:"EURUSD",assetClass:"FOREX" as const,phase,observedAt:release+offset,availableAt:release+offset+10,bid:mid-0.00005,ask:mid+0.00005,sourceGroups:["feed-a","feed-b"],vintageId:"v-"+offset});
 return {eventId:"cpi-1",category:"INFLATION",importance:"HIGH",symbol:"EURUSD",assetClass:"FOREX",releaseAt:release,eventAvailableAt:release+100,asOf,observations:rows};
}
test("reconstructs pre-release, release and post-release movement and spread",()=>{
 const r=reconstructHistoricalEvent(make(),policy);assert.equal(r.status,"RECONSTRUCTED");assert.equal(r.phases.length,3);
 assert.ok((r.priceChangeBps.preToRelease??0)>0);assert.equal(r.orderAuthorised,false);assert.equal(r.isCausalProof,false);
});
test("does not infer a missing phase from neighbouring observations",()=>{
 const e=make();e.observations=e.observations.filter(x=>x.phase!=="POST_EVENT");
 assert.equal(reconstructHistoricalEvent(e,policy).status,"INCONCLUSIVE");
});
test("rejects observations unavailable at the historical as-of time",()=>{
 const e=make();e.observations[0]={...e.observations[0],availableAt:asOf+1};
 assert.equal(reconstructHistoricalEvent(e,policy).status,"REJECTED");
});
test("rejects wrong instruments, duplicated observations and phase timestamp contradictions",()=>{
 const a=make();a.observations[0]={...a.observations[0],symbol:"GBPUSD"};assert.equal(reconstructHistoricalEvent(a,policy).status,"REJECTED");
 const b=make();b.observations[1]={...b.observations[1],id:b.observations[0].id};assert.equal(reconstructHistoricalEvent(b,policy).status,"REJECTED");
 const c=make();c.observations[0]={...c.observations[0],phase:"POST_EVENT"};assert.equal(reconstructHistoricalEvent(c,policy).status,"REJECTED");
});
test("rejects stale prices, malformed quotes and insufficient independent provenance",()=>{
 const a=make();a.observations[0]={...a.observations[0],observedAt:asOf-policy.maximumAgeMs-1,availableAt:asOf-policy.maximumAgeMs-1};assert.equal(reconstructHistoricalEvent(a,policy).status,"REJECTED");
 const b=make();b.observations[0]={...b.observations[0],ask:0};assert.equal(reconstructHistoricalEvent(b,policy).status,"REJECTED");
 const c=make();c.observations[0]={...c.observations[0],sourceGroups:["same"]};assert.equal(reconstructHistoricalEvent(c,policy).status,"REJECTED");
});
test("extreme spread fails closed and no output authorises a trade",()=>{
 const e=make();e.observations[0]={...e.observations[0],bid:1,ask:1.1};
 const r=reconstructHistoricalEvent(e,policy);assert.equal(r.status,"REJECTED");assert.equal(r.isTradeSignal,false);
});
