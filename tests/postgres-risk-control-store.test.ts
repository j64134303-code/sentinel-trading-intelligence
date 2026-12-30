import test from "node:test";
import assert from "node:assert/strict";
import {PostgresRiskControlStore,type RiskControlSqlDatabase,type RiskControlSqlTransaction} from "../src/platform/postgres-risk-control-store.ts";

test("Postgres adapter requires transactional database adapter",()=>{
 const store=new PostgresRiskControlStore({transaction:async<T>(_work:(tx:RiskControlSqlTransaction)=>Promise<T>)=>{throw new Error("not connected");}} as RiskControlSqlDatabase);
 assert.ok(store);
});
test("Postgres adapter fails closed when database is unavailable",async()=>{
 const store=new PostgresRiskControlStore({transaction:async()=>{throw new Error("database unavailable");}} as RiskControlSqlDatabase);
 await assert.rejects(()=>store.load(),/database unavailable/);
 await assert.rejects(()=>store.appendIfVersion(0,{type:"GLOBAL_HALT",reason:"test",at:1,actor:"test"}),/database unavailable/);
});
