import test from "node:test";
import assert from "node:assert/strict";
import { appendLedgerEntry, projectLedger, type LedgerEntry } from "../src/portfolio/cash-ledger.ts";

const base = (overrides: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: "entry-1", idempotencyKey: "key-1", movementId: "deposit-1",
  type: "DEPOSIT_PENDING", amountMinor: 10_000, currency: "KES",
  createdAt: 1_800_000_000_000, ...overrides
});
function append(entries: LedgerEntry[], entry: LedgerEntry): LedgerEntry[] {
  return appendLedgerEntry(entries, entry);
}

test("pending deposits are visible but never counted as settled or available", () => {
  const entries = append([], base());
  const balances = projectLedger(entries);
  assert.equal(balances.pendingDepositMinor, 10_000);
  assert.equal(balances.settledCashMinor, 0);
  assert.equal(balances.availableCashMinor, 0);
});

test("only an externally reconciled deposit settlement credits settled cash", () => {
  let entries = append([], base());
  entries = append(entries, base({ id: "entry-2", idempotencyKey: "key-2", type: "DEPOSIT_SETTLED", createdAt: 1_800_000_000_001, externalReference: "broker-settlement-1" }));
  const balances = projectLedger(entries);
  assert.equal(balances.pendingDepositMinor, 0);
  assert.equal(balances.settledCashMinor, 10_000);
  assert.equal(balances.availableCashMinor, 10_000);
});

test("withdrawals reserve available cash and settlement consumes the reservation", () => {
  let entries = append([], base());
  entries = append(entries, base({ id: "entry-2", idempotencyKey: "key-2", type: "DEPOSIT_SETTLED", createdAt: 1_800_000_000_001, externalReference: "settlement" }));
  entries = append(entries, base({ id: "entry-3", idempotencyKey: "key-3", movementId: "withdrawal-1", type: "WITHDRAWAL_RESERVED", amountMinor: 4_000, createdAt: 1_800_000_000_002 }));
  assert.equal(projectLedger(entries).availableCashMinor, 6_000);
  entries = append(entries, base({ id: "entry-4", idempotencyKey: "key-4", movementId: "withdrawal-1", type: "WITHDRAWAL_SETTLED", amountMinor: 4_000, createdAt: 1_800_000_000_003, externalReference: "payout-confirmation" }));
  const balances = projectLedger(entries);
  assert.equal(balances.settledCashMinor, 6_000);
  assert.equal(balances.reservedWithdrawalMinor, 0);
  assert.equal(balances.availableCashMinor, 6_000);
});

test("failed withdrawals release reservations without changing settled cash", () => {
  let entries = append([], base());
  entries = append(entries, base({ id: "entry-2", idempotencyKey: "key-2", type: "DEPOSIT_SETTLED", createdAt: 1_800_000_000_001, externalReference: "settlement" }));
  entries = append(entries, base({ id: "entry-3", idempotencyKey: "key-3", movementId: "withdrawal-1", type: "WITHDRAWAL_RESERVED", amountMinor: 4_000, createdAt: 1_800_000_000_002 }));
  entries = append(entries, base({ id: "entry-4", idempotencyKey: "key-4", movementId: "withdrawal-1", type: "WITHDRAWAL_RELEASED", amountMinor: 4_000, createdAt: 1_800_000_000_003 }));
  const balances = projectLedger(entries);
  assert.equal(balances.settledCashMinor, 10_000);
  assert.equal(balances.reservedWithdrawalMinor, 0);
  assert.equal(balances.availableCashMinor, 10_000);
});

test("prevents overspending, duplicate movements and invalid settlement order", () => {
  assert.throws(() => append([], base({ type: "WITHDRAWAL_RESERVED", movementId: "withdrawal-1" })));
  let entries = append([], base());
  assert.throws(() => append(entries, base({ id: "entry-2", idempotencyKey: "key-2", type: "DEPOSIT_SETTLED", createdAt: 1_800_000_000_001, externalReference: "settlement", amountMinor: 9_999 })));
  entries = append(entries, base({ id: "entry-2", idempotencyKey: "key-2", type: "DEPOSIT_SETTLED", createdAt: 1_800_000_000_001, externalReference: "settlement" }));
  assert.throws(() => append(entries, base({ id: "entry-3", idempotencyKey: "key-3", movementId: "withdrawal-1", type: "WITHDRAWAL_RESERVED", amountMinor: 10_001, createdAt: 1_800_000_000_002 })));
});

test("identical idempotency replay is harmless and conflicting replay fails", () => {
  const first = base();
  const entries = append([], first);
  assert.equal(append(entries, first).length, 1);
  assert.throws(() => append(entries, { ...first, amountMinor: 11_000 }));
});

test("broker-reported cash is displayed separately with a discrepancy", () => {
  let entries = append([], base());
  entries = append(entries, base({ id: "entry-2", idempotencyKey: "key-2", type: "DEPOSIT_SETTLED", createdAt: 1_800_000_000_001, externalReference: "settlement" }));
  entries = append(entries, base({ id: "entry-3", idempotencyKey: "key-3", movementId: "broker-snapshot-1", type: "BROKER_BALANCE_REPORTED", amountMinor: 9_500, createdAt: 1_800_000_000_002, externalReference: "broker-statement-1" }));
  const balances = projectLedger(entries);
  assert.equal(balances.brokerReportedCashMinor, 9_500);
  assert.equal(balances.brokerDiscrepancyMinor, -500);
});
