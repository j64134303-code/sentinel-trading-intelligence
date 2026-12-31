import test from "node:test";
import assert from "node:assert/strict";
import {NodePostgresAccountingDatabase,type PgClientLike,type PgPoolLike} from "../src/execution/node-postgres-database.ts";
class FakeClient implements PgClientLike{
 calls:string[]=[];released=false;failCommit=false;
 async query(sql:string):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>{this.calls.push(sql);if(sql==="COMMIT"&&this.failCommit)throw new Error("commit failed");return {rows:[],rowCount:1};}
 release(){this.released=true;}
}
class FakePool implements PgPoolLike{client=new FakeClient();async connect(){return this.client;}}
test("runs work on one client and commits before release",async()=>{
 const pool=new FakePool(),db=new NodePostgresAccountingDatabase(pool);
 const value=await db.transaction(async tx=>{await tx.query("SELECT 1");return "ok";});
 assert.equal(value,"ok");assert.deepEqual(pool.client.calls,["BEGIN","SELECT 1","COMMIT"]);assert.equal(pool.client.released,true);
});
test("rolls back on callback failure and releases connection",async()=>{
 const pool=new FakePool(),db=new NodePostgresAccountingDatabase(pool);
 await assert.rejects(()=>db.transaction(async()=>{throw new Error("work failed");}),/work failed/);
 assert.deepEqual(pool.client.calls,["BEGIN","ROLLBACK"]);assert.equal(pool.client.released,true);
});
test("rolls back when commit fails",async()=>{
 const pool=new FakePool();pool.client.failCommit=true;const db=new NodePostgresAccountingDatabase(pool);
 await assert.rejects(()=>db.transaction(async()=>1),/commit failed/);
 assert.deepEqual(pool.client.calls,["BEGIN","COMMIT","ROLLBACK"]);assert.equal(pool.client.released,true);
});
