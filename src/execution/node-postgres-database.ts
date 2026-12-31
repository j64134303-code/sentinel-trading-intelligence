import type {BrokerAccountingSqlDatabase,BrokerAccountingSqlResult,BrokerAccountingSqlTransaction} from "./postgres-broker-accounting-store.ts";
export interface PgClientLike {
 query(sql:string,params?:unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;
 release():void;
}
export interface PgPoolLike {connect():Promise<PgClientLike>;}
/**
 * Concrete transaction wrapper for a node-postgres Pool.
 * The caller supplies a TLS-verified, least-privilege Pool from its runtime.
 */
export class NodePostgresAccountingDatabase implements BrokerAccountingSqlDatabase {
 private readonly pool:PgPoolLike;\n constructor(pool:PgPoolLike){this.pool=pool;}
 async transaction<T>(work:(tx:BrokerAccountingSqlTransaction)=>Promise<T>):Promise<T>{
  const client=await this.pool.connect();
  let began=false;
  try{
   await client.query("BEGIN");began=true;
   const tx:BrokerAccountingSqlTransaction={query:async <Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,params:readonly unknown[]=[]):Promise<BrokerAccountingSqlResult<Row>>=>{
    const result=await client.query(sql,[...params]);
    return {rows:result.rows as Row[],rowCount:result.rowCount??0};
   }};
   const value=await work(tx);
   await client.query("COMMIT");began=false;
   return value;
  }catch(error){
   if(began){try{await client.query("ROLLBACK");}catch{/* Preserve the original transaction failure. */}}
   throw error;
  }finally{client.release();}
 }
}
