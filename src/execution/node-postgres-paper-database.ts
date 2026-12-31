import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import type { PaperJournalSqlDatabase, PaperJournalSqlTransaction, PaperJournalSqlResult } from "./postgres-paper-journal.ts";

type PgClient = Pick<PoolClient, "query" | "release">;
type PgPool = Pick<Pool, "connect">;

/** PostgreSQL adapter with one dedicated connection and explicit transaction boundaries. */
export class NodePostgresPaperDatabase implements PaperJournalSqlDatabase {
  private readonly pool: PgPool;
  constructor(pool: PgPool) { this.pool = pool; }

  async transaction<T>(work: (tx: PaperJournalSqlTransaction) => Promise<T>): Promise<T> {
    const client: PgClient = await this.pool.connect();
    let began = false;
    try {
      await client.query("BEGIN");
      began = true;
      const tx: PaperJournalSqlTransaction = {
        query: async <Row extends Record<string, unknown> = Record<string, unknown>>(
          sql: string,
          params: readonly unknown[] = []
        ): Promise<PaperJournalSqlResult<Row>> => {
          const result: QueryResult<QueryResultRow> = await client.query(sql, [...params]);
          return {
            rows: result.rows as Row[],
            rowCount: result.rowCount ?? result.rows.length
          };
        }
      };
      const value = await work(tx);
      await client.query("COMMIT");
      began = false;
      return value;
    } catch (error) {
      if (began) {
        try { await client.query("ROLLBACK"); } catch { /* Preserve the original transaction error. */ }
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
