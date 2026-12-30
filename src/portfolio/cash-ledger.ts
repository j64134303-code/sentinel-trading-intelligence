export type LedgerEntryType =
  | "DEPOSIT_PENDING"
  | "DEPOSIT_SETTLED"
  | "WITHDRAWAL_RESERVED"
  | "WITHDRAWAL_SETTLED"
  | "WITHDRAWAL_RELEASED"
  | "BROKER_BALANCE_REPORTED";

export interface LedgerEntry {
  id: string;
  idempotencyKey: string;
  movementId: string;
  type: LedgerEntryType;
  amountMinor: number;
  currency: "KES";
  createdAt: number;
  externalReference?: string;
}

export interface LedgerBalances {
  currency: "KES";
  settledCashMinor: number;
  reservedWithdrawalMinor: number;
  availableCashMinor: number;
  pendingDepositMinor: number;
  brokerReportedCashMinor?: number;
  brokerDiscrepancyMinor?: number;
  entryCount: number;
}

function validateEntry(entry: LedgerEntry): void {
  if (!entry.id.trim() || !entry.idempotencyKey.trim() || !entry.movementId.trim()) {
    throw new Error("Ledger identifiers are required");
  }
  if (entry.currency !== "KES" || !Number.isSafeInteger(entry.amountMinor) ||
      entry.amountMinor <= 0 || !Number.isFinite(entry.createdAt) || entry.createdAt <= 0) {
    throw new Error("Ledger amount, currency or timestamp is invalid");
  }
  if (entry.type === "BROKER_BALANCE_REPORTED" && !Number.isSafeInteger(entry.amountMinor)) {
    throw new Error("Broker balance report must be a safe integer");
  }
  if ((entry.type === "DEPOSIT_SETTLED" || entry.type === "WITHDRAWAL_SETTLED" ||
      entry.type === "BROKER_BALANCE_REPORTED") && !entry.externalReference?.trim()) {
    throw new Error("Settlements and broker reports require an external reference");
  }
}

/**
 * Append-only, deterministic KES ledger projection. Callers must only append
 * settlement events after independently authenticated provider/broker reconciliation.
 * Replaying an identical idempotency key is harmless; conflicting replays fail closed.
 */
export function appendLedgerEntry(entries: readonly LedgerEntry[], candidate: LedgerEntry): LedgerEntry[] {
  validateEntry(candidate);
  const existing = entries.find(entry => entry.idempotencyKey === candidate.idempotencyKey);
  if (existing) {
    if (JSON.stringify(existing) === JSON.stringify(candidate)) return entries.map(entry => ({ ...entry }));
    throw new Error("Conflicting ledger idempotency replay");
  }
  if (entries.some(entry => entry.id === candidate.id)) throw new Error("Duplicate ledger entry identifier");
  if (entries.length > 0 && candidate.createdAt < entries[entries.length - 1]!.createdAt) {
    throw new Error("Ledger entries must be appended chronologically");
  }
  const next = [...entries, { ...candidate }];
  // Validate the full projection before accepting the append.
  projectLedger(next);
  return next;
}

export function projectLedger(entries: readonly LedgerEntry[]): LedgerBalances {
  let settledCashMinor = 0;
  let reservedWithdrawalMinor = 0;
  let pendingDepositMinor = 0;
  let brokerReportedCashMinor: number | undefined;
  const deposits = new Map<string, "PENDING" | "SETTLED">();
  const withdrawals = new Map<string, "RESERVED" | "SETTLED" | "RELEASED">();

  for (const entry of entries) {
    validateEntry(entry);
    if (entry.type === "DEPOSIT_PENDING") {
      if (deposits.has(entry.movementId)) throw new Error("Duplicate deposit movement");
      deposits.set(entry.movementId, "PENDING");
      pendingDepositMinor += entry.amountMinor;
    } else if (entry.type === "DEPOSIT_SETTLED") {
      if (deposits.get(entry.movementId) !== "PENDING") throw new Error("Deposit must be pending before settlement");
      const pending = entries.find(e => e.movementId === entry.movementId && e.type === "DEPOSIT_PENDING");
      if (!pending || pending.amountMinor !== entry.amountMinor) throw new Error("Deposit settlement amount mismatch");
      deposits.set(entry.movementId, "SETTLED");
      pendingDepositMinor -= entry.amountMinor;
      settledCashMinor += entry.amountMinor;
    } else if (entry.type === "WITHDRAWAL_RESERVED") {
      if (withdrawals.has(entry.movementId)) throw new Error("Duplicate withdrawal movement");
      if (entry.amountMinor > settledCashMinor - reservedWithdrawalMinor) throw new Error("Insufficient available settled cash");
      withdrawals.set(entry.movementId, "RESERVED");
      reservedWithdrawalMinor += entry.amountMinor;
    } else if (entry.type === "WITHDRAWAL_SETTLED") {
      if (withdrawals.get(entry.movementId) !== "RESERVED") throw new Error("Withdrawal must be reserved before settlement");
      const reserved = entries.find(e => e.movementId === entry.movementId && e.type === "WITHDRAWAL_RESERVED");
      if (!reserved || reserved.amountMinor !== entry.amountMinor) throw new Error("Withdrawal settlement amount mismatch");
      withdrawals.set(entry.movementId, "SETTLED");
      reservedWithdrawalMinor -= entry.amountMinor;
      settledCashMinor -= entry.amountMinor;
    } else if (entry.type === "WITHDRAWAL_RELEASED") {
      if (withdrawals.get(entry.movementId) !== "RESERVED") throw new Error("Only a reserved withdrawal can be released");
      const reserved = entries.find(e => e.movementId === entry.movementId && e.type === "WITHDRAWAL_RESERVED");
      if (!reserved || reserved.amountMinor !== entry.amountMinor) throw new Error("Withdrawal release amount mismatch");
      withdrawals.set(entry.movementId, "RELEASED");
      reservedWithdrawalMinor -= entry.amountMinor;
    } else if (entry.type === "BROKER_BALANCE_REPORTED") {
      brokerReportedCashMinor = entry.amountMinor;
    }
  }
  const availableCashMinor = settledCashMinor - reservedWithdrawalMinor;
  return {
    currency: "KES",
    settledCashMinor,
    reservedWithdrawalMinor,
    availableCashMinor,
    pendingDepositMinor,
    ...(brokerReportedCashMinor === undefined ? {} : {
      brokerReportedCashMinor,
      brokerDiscrepancyMinor: brokerReportedCashMinor - settledCashMinor
    }),
    entryCount: entries.length
  };
}
