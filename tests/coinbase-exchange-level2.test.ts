import test from "node:test";
import assert from "node:assert/strict";
import { CoinbaseExchangeLevel2Book } from "../src/market/coinbase-exchange-level2.ts";

const T0 = Date.parse("2026-12-31T10:00:00.000Z");
const book = () => new CoinbaseExchangeLevel2Book("BTC-USD", { maximumLevels: 10, maximumBookAgeMs: 2_000 });
const snapshot = (bids: unknown = [["100", "2"], ["99", "3"]], asks: unknown = [["101", "4"], ["102", "5"]]) =>
  JSON.stringify({ type: "snapshot", product_id: "BTC-USD", bids, asks });
const heartbeat = (sequence: number, time = "2026-12-31T10:00:00.000Z") =>
  JSON.stringify({ type: "heartbeat", product_id: "BTC-USD", sequence, last_trade_id: 1, time });
const update = (changes: unknown, time = "2026-12-31T10:00:00.150Z") =>
  JSON.stringify({ type: "l2update", product_id: "BTC-USD", time, changes });

test("subscription requests public L2 and heartbeat channels", () => {
  assert.deepEqual(book().subscription(), { type: "subscribe", product_ids: ["BTC-USD"], channels: ["level2", "heartbeat"] });
});

test("requires snapshot before updates and reconstructs absolute level sizes", () => {
  const b = book();
  assert.equal(b.apply(update([["buy", "100", "7"]]), T0).status, "HALTED");
  assert.equal(b.apply(snapshot(), T0 + 100).status, "APPLIED");
  const result = b.apply(update([["buy", "100", "7"], ["sell", "102", "0"]]), T0 + 200);
  assert.equal(result.status, "APPLIED");
  assert.deepEqual(result.book?.bids[0], { price: 100, quantity: 7 });
  assert.equal(result.book?.asks.some(x => x.price === 102), false);
  assert.equal(result.book?.isPublicUnauthenticated, true);
  assert.equal(result.book?.canSubmitLiveOrder, false);
});

test("snapshot receive time is not confused with exchange event time", () => {
  const b = book();
  assert.equal(b.apply(snapshot(), T0 + 500).status, "APPLIED");
  const result = b.apply(update([["buy", "100", "6"]], "2026-12-31T10:00:00.200Z"), T0 + 600);
  assert.equal(result.status, "APPLIED");
  assert.equal(result.book?.bids[0].quantity, 6);
});

test("heartbeat sequence gap halts and clears book", () => {
  const b = book();
  b.apply(snapshot(), T0);
  assert.equal(b.apply(heartbeat(10), T0 + 100).status, "APPLIED");
  const gap = b.apply(heartbeat(12), T0 + 200);
  assert.equal(gap.status, "HALTED");
  assert.match(gap.reason ?? "", /sequence gap/);
  assert.equal(b.getStatus().status, "HALTED");
});

test("invalid or crossed snapshot is rejected", () => {
  const b = book();
  assert.equal(b.apply(snapshot([["102", "1"]], [["101", "1"]]), T0).status, "HALTED");
  assert.equal(b.getStatus().status, "HALTED");
});

test("malformed update cannot partially mutate the book", () => {
  const b = book();
  b.apply(snapshot(), T0);
  const result = b.apply(update([["buy", "100", "8"], ["sideways", "99", "2"]]), T0 + 100);
  assert.equal(result.status, "HALTED");
  assert.equal(b.getStatus().status, "HALTED");
});

test("disconnect invalidates the book and requires a new snapshot", () => {
  const b = book();
  b.apply(snapshot(), T0);
  b.onDisconnect();
  assert.equal(b.getStatus().status, "HALTED");
  assert.equal(b.apply(update([["buy", "100", "3"]]), T0 + 100).status, "HALTED");
  assert.equal(b.apply(snapshot(), T0 + 200).status, "APPLIED");
});

test("stale book or missing heartbeat fails closed", () => {
  const b = book();
  b.apply(snapshot(), T0);
  assert.equal(b.checkHealth(T0 + 100).status, "HALTED");
  const c = book();
  c.apply(snapshot(), T0);
  c.apply(heartbeat(1), T0 + 100);
  assert.equal(c.checkHealth(T0 + 5_000).status, "HALTED");
});

test("ignores unrelated product messages and unknown future message types", () => {
  const b = book();
  assert.equal(b.apply(JSON.stringify({ type: "heartbeat", product_id: "ETH-USD", sequence: 1, time: "2026-12-31T10:00:00.000Z" }), T0).status, "IGNORED");
  assert.equal(b.apply(JSON.stringify({ type: "new_future_type", product_id: "BTC-USD" }), T0).status, "IGNORED");
});
