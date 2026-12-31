import { createHash } from "node:crypto";
import type { PaperExecutionResult } from "./paper-execution.ts";

export interface PaperJournalSqlResult<Row extends Record<string, unknown> = Record<string, unknown>> {
  rows: Row[];
  rowCount: number;
}
export interface PaperJournalSqlTransaction {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[]
  ): Promise<PaperJournalSqlResult<Row>>;
}
export interface PaperJournalSqlDatabase {
  transaction<T>(work: (tx: PaperJournalSqlTransaction) => Promise<T>): Promise<T>;
}

function canonical(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const object = value as Record<string, unknown>;
  return "{" + Object.keys(object).sort().map(key =>
    JSON.stringify(key) + ":" + canonical(object[key])
  ).join(",") + "}";
}
function fingerprint(result: PaperExecutionResult): string {
  return createHash("sha256").update(canonical(result)).digest("hex");
}

/**
 * Durable, append-only paper execution journal.
 * The database transaction and unique primary key make duplicate detection
 * safe across processes and restarts. Conflicting reuse of an order ID fails closed.
 * This store has no broker connection and cannot submit live orders.
 */
export class PostgresPaperJournal {
  private readonly database: PaperJournalSqlDatabase;
  constructor(database: PaperJournalSqlDatabase) {
    this.database = database;
  }

  async record(orderId: string, result: PaperExecutionResult): Promise<"RECORDED" | "DUPLICATE"> {
    if (!orderId.trim() || result.orderId !== orderId ||
        result.isPaperOnly !== true || result.canSubmitLiveOrder !== false ||
        result.status === "REJECTED") {
      throw new Error("Only a valid paper-only execution result matching the order ID can be journalled");
    }
    const hash = fingerprint(result);
    return this.database.transaction(async tx => {
      const inserted = await tx.query<{ order_id: string }>(
        `INSERT INTO sentinel_paper_execution_journal
          (order_id, result_fingerprint, execution_result, execution_status, created_at)
         VALUES ($1, $2, $3::jsonb, $4, now())
         ON CONFLICT (order_id) DO NOTHING
         RETURNING order_id`,
        [orderId, hash, JSON.stringify(result), result.status]
      );
      if (inserted.rowCount === 1 && inserted.rows[0]?.order_id === orderId) return "RECORDED";
      const existing = await tx.query<{ result_fingerprint: string }>(
        "SELECT result_fingerprint FROM sentinel_paper_execution_journal WHERE order_id = $1",
        [orderId]
      );
      if (existing.rows.length !== 1) throw new Error("Paper journal conflict could not be resolved; fail closed");
      if (existing.rows[0].result_fingerprint !== hash) {
        throw new Error("Conflicting paper execution replay for an existing order ID; fail closed");
      }
      return "DUPLICATE";
    });
  }
}
