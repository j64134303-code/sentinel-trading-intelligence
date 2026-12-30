import test from "node:test";
import assert from "node:assert/strict";
import {enforceSystemRiskAssessment} from "../src/platform/risk-control-orchestrator.ts";
import {InMemoryRiskControlStore,mayOpenNewExposure} from "../src/platform/risk-control-state.ts";
const now=1_800_000_000_000;
test("system assessment automatically records a system-specific pause",async()=>{const store=new InMemoryRiskControlStore();await enforceSystemRiskAssessment(store,{system:"FOREX",status:"PAUSE_SYSTEM",reasons:["macro blackout"],requiredEvidence:[],permittedToPrepare:false,permittedToExecute:false},now);const s=await store.load();assert.ok(s.pausedSystems.includes("FOREX"));assert.equal(mayOpenNewExposure(s,"CRYPTO","btc"),true);});
test("account halt propagates to every system",async()=>{const store=new InMemoryRiskControlStore();await enforceSystemRiskAssessment(store,{system:"CRYPTO",status:"HALT_ACCOUNT",reasons:["unknown exposure"],requiredEvidence:[],permittedToPrepare:false,permittedToExecute:false},now);const s=await store.load();assert.equal(s.globalHalt,true);assert.equal(mayOpenNewExposure(s,"FOREX","fx"),false);});
test("a clear assessment never silently resumes a previously paused system",async()=>{const store=new InMemoryRiskControlStore();await store.appendIfVersion(0,{type:"PAUSE_SYSTEM",system:"FOREX",reason:"manual pause",at:now,actor:"operator"});await enforceSystemRiskAssessment(store,{system:"FOREX",status:"CLEAR",reasons:[],requiredEvidence:[],permittedToPrepare:false,permittedToExecute:false},now);assert.equal(mayOpenNewExposure(await store.load(),"FOREX","fx"),false);});


const systems=["FOREX","BINARY_OPTIONS","SPORTS_BETTING","CRYPTO","SHARES_STOCKS","ETF","INDEX","PRECIOUS_METALS","ENERGY","AGRICULTURE","BONDS","FUTURES","OPTIONS"] as const;
test("every specialist system pause is persisted independently in the shared guardian",async()=>{
 const store=new InMemoryRiskControlStore();
 for(const system of systems){
  await enforceSystemRiskAssessment(store,{system,status:"PAUSE_SYSTEM",reasons:["system-specific test veto"],requiredEvidence:[],permittedToPrepare:false,permittedToExecute:false},now);
  assert.ok((await store.load()).pausedSystems.includes(system),system);
 }
 const state=await store.load();assert.equal(state.globalHalt,false);assert.equal(state.pausedSystems.length,systems.length);
});
test("contradictory clear or malformed assessments trigger a global fail-closed halt",async()=>{
 const store=new InMemoryRiskControlStore();
 await enforceSystemRiskAssessment(store,{system:"FOREX",status:"CLEAR",reasons:[],requiredEvidence:["missing feed"],permittedToPrepare:false,permittedToExecute:false},now);
 assert.ok((await store.load()).pausedSystems.includes("FOREX"));
 const other=new InMemoryRiskControlStore();
 await enforceSystemRiskAssessment(other,{system:"FOREX",status:"CLEAR",reasons:[],requiredEvidence:[],permittedToPrepare:true,permittedToExecute:false} as never,now);
 assert.equal((await other.load()).globalHalt,true);
});
