import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { NodePostgresPaperDatabase } from "../src/execution/node-postgres-paper-database.ts";
import { PostgresPaperAccountStore } from "../src/execution/postgres-paper-account-store.ts";
import { verifyPaperAccountHistory } from "../src/execution/paper-account-recovery.ts";
import { simulatePaperIOC, type PaperIOCOrder, type PaperBookSnapshot } from "../src/execution/paper-execution.ts";

const connectionString = process.env.SENTINEL_TEST_DATABASE_URL;
const disposable = process.env.SENTINEL_TEST_DATABASE_DISPOSABLE === "YES";

test("real PostgreSQL paper account transaction, concurrency and recovery", {
  skip: !connectionString || !disposable
}, async () => {
  const pool = new Pool({ connectionString, max: 4, ssl: { rejectUnauthorized: true } });
  try {
    await pool.query("SELECT 1");
    await pool.query("SELECT 1 FROM sentinel_private.paper_accounts LIMIT 0");
    await pool.query("SELECT 1 FROM sentinel_private.paper_account_events LIMIT 0");

    const database = new NodePostgresPaperDatabase(pool);
    const store = new PostgresPaperAccountStore(database);
    const accountId = "sentinel-integration-" + randomUUID();
    const opening = await store.create(accountId, "USD", [{ currency: "USD", amountMinor: 1_000_000 }]);
    const now = 10_000;
    const book: PaperBookSnapshot = {
      snapshotId: "integration-book", providerId: "test-feed", providerGroup: "test-group",
      symbol: "EURUSD", eventAt: 9_000, receivedAt: 9_500, sequence: 1,
      authenticationProof: "integration-test", bids: [{ price: 1.19, quantity: 20 }],
      asks: [{ price: 1.2, quantity: 20 }]
    };
    const instrument = {
      symbol: "EURUSD", baseCurrency: "EUR", quoteCurrency: "USD",
      unitsPerOrderUnit: 1_000, initialMarginRate: 0.1
    };
    const policy = { currencyMinorUnits: { USD: 2 } };
    const makeOrder = (orderId: string): PaperIOCOrder => ({
      orderId, strategyId: "integration-test", symbol: "EURUSD", side: "BUY",
      quantity: 1, limitPrice: 1.2, submittedAt: 9_600, arrivalAt: 9_700
    });
    const makeResult = (order: PaperIOCOrder) => simulatePaperIOC(order, book, {
      maxBookAgeMs: 2_000, maxFutureSkewMs: 100, maximumLevels: 3,
      adverseSlippageBps: 0, commissionBps: 1
    }, now);

    const first = makeOrder("integration-order-1");
    const second = makeOrder("integration-order-2");
    const [a, b] = await Promise.all([
      store.apply(accountId, first, makeResult(first), instrument, policy, now),
      store.apply(accountId, second, makeResult(second), instrument, policy, now)
    ]);
    assert.equal(a.accepted, true);
    assert.equal(b.accepted, true);

    const current = await store.get(accountId);
    const events = await store.history(accountId);
    assert.equal(current.sequence, 2);
    assert.deepEqual(events.map(event => event.account_sequence), [1, 2]);
    const recovery = verifyPaperAccountHistory(opening, current, events);
    assert.equal(recovery.valid, true, recovery.reasons.join("; "));
    assert.equal(recovery.verifiedEvents, 2);
  } finally {
    await pool.end();
  }
});
