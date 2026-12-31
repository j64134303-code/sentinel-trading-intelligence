import test from "node:test";
import assert from "node:assert/strict";
import { PostgresPaperJournal, type PaperJournalSqlDatabase, type PaperJournalSqlTransaction } from "../src/execution/postgres-paper-journal.ts";
import type { PaperExecutionResult } from "../src/execution/paper-execution.ts";

type Row = Record<string, unknown>;
class FakeDatabase implements PaperJournalSqlDatabase {
  readonly rows = new Map<string, { result_fingerprint: string; execution_result: string; execution_status: string }>();
  async transaction<T>(work: (tx: PaperJournalSqlTransaction) => Promise<T>): Promise<T> {
    const staged = new Map(this.rows);
    const tx: PaperJournalSqlTransaction = {
      query: async <R extends Row = Row>(sql: string, params: readonly unknown[] = []) => {
        if (sql.includes("INSERT INTO sentinel_paper_execution_journal")) {
          const [orderId, hash, result, status] = params as string[];
          if (staged.has(orderId)) return { rows: [], rowCount: 0 } as { rows: R[]; rowCount: number };
          staged.set(orderId, { result_fingerprint: hash, execution_result: result, execution_status: status });
          return { rows: [{ order_id: orderId } as unknown as R], rowCount: 1 };
        }
        if (sql.includes("SELECT result_fingerprint")) {
          const row = staged.get(params[0] as string);
          return { rows: row ? [{ result_fingerprint: row.result_fingerprint } as unknown as R] : [], rowCount: row ? 1 : 0 };
        }
        throw new Error("Unexpected SQL in test fake");
      }
    };
    const result = await work(tx);
    this.rows.clear();
    for (const [key, value] of staged) this.rows.set(key, value);
    return result;
  }
}
function result(orderId = "paper-1"): PaperExecutionResult {
  return {
    status: "FILLED", orderId, snapshotId: "book-1",
    fills: [{ levelIndex: 0, displayedPrice: 100, simulatedFillPrice: 100.02, quantity: 1, notional: 100.02 }],
    filledQuantity: 1, remainingQuantity: 0, averageFillPrice: 100.02,
    grossNotional: 100.02, commission: 0.01, totalCostOrProceeds: 100.03,
    reasons: [], remainderAction: "NONE", isPaperOnly: true, canSubmitLiveOrder: false
  };
}

test("records a paper result once", async () => {
  const db = new FakeDatabase();
  assert.equal(await new PostgresPaperJournal(db).record("paper-1", result()), "RECORDED");
  assert.equal(db.rows.size, 1);
});

test("exact replay after constructing a new journal instance is idempotent", async () => {
  const db = new FakeDatabase();
  assert.equal(await new PostgresPaperJournal(db).record("paper-1", result()), "RECORDED");
  // A new instance represents a process restart; the database state remains.
  assert.equal(await new PostgresPaperJournal(db).record("paper-1", result()), "DUPLICATE");
  assert.equal(db.rows.size, 1);
});

test("conflicting reuse of an order ID fails closed", async () => {
  const db = new FakeDatabase();
  await new PostgresPaperJournal(db).record("paper-1", result());
  await assert.rejects(
    new PostgresPaperJournal(db).record("paper-1", { ...result(), commission: 2 }),
    /Conflicting paper execution replay/
  );
  assert.equal(db.rows.size, 1);
});

test("rejects results that claim live order capability", async () => {
  const db = new FakeDatabase();
  await assert.rejects(
    new PostgresPaperJournal(db).record("paper-1", { ...result(), canSubmitLiveOrder: true } as unknown as PaperExecutionResult),
    /paper-only/
  );
  assert.equal(db.rows.size, 0);
});
