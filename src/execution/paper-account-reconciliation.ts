import type { PaperAccountState } from "./paper-account-ledger.ts";

export interface PaperAccountReconciliationReport {
  valid: boolean;
  reasons: string[];
  checkedOrders: number;
}

/** Reconciles persisted account balances and projections against the opening snapshot and immutable ledger events. */
export function reconcilePaperAccountState(
  opening: PaperAccountState,
  current: PaperAccountState
): PaperAccountReconciliationReport {
  const reasons: string[] = [];
  const fail = (reason: string) => { reasons.push(reason); };
  if (!opening || !current || opening.accountId !== current.accountId ||
      opening.accountCurrency !== current.accountCurrency || opening.sequence !== 0 ||
      !Number.isSafeInteger(current.sequence) || current.sequence < 0) {
    return { valid: false, reasons: ["Opening/current account identity or sequence is invalid"], checkedOrders: 0 };
  }
  const validCurrency = (value: string) => /^[A-Z]{3}$/.test(value);
  const balances = (state: PaperAccountState, label: string) => {
    const map = new Map<string, number>();
    for (const item of state.cash ?? []) {
      if (!item || !validCurrency(item.currency) || !Number.isSafeInteger(item.amountMinor) ||
          map.has(item.currency)) fail(label + " cash balances contain invalid or duplicate currency entries");
      else map.set(item.currency, item.amountMinor);
    }
    return map;
  };
  const openingCash = balances(opening, "Opening");
  const currentCash = balances(current, "Current");
  if (current.sequence !== Object.keys(current.appliedOrders ?? {}).length) {
    fail("Account sequence does not equal the number of uniquely applied orders");
  }
  if (opening.sequence !== Object.keys(opening.appliedOrders ?? {}).length) {
    fail("Opening account is not an untouched sequence-zero snapshot");
  }
  const orderIds = new Set(Object.keys(current.appliedOrders ?? {}));
  if ([...orderIds].some(id => !id || typeof current.appliedOrders[id] !== "string" || !current.appliedOrders[id])) {
    fail("Applied-order index contains an invalid identity or fingerprint");
  }
  const eventTotals = new Map<string, number>();
  const seenPnl = new Set<string>();
  for (const event of current.realisedPnlEvents ?? []) {
    if (!event || !orderIds.has(event.orderId) || !validCurrency(event.currency) ||
        !Number.isSafeInteger(event.amountMinor) || !event.symbol ||
        seenPnl.has(event.orderId)) {
      fail("Realised P&L events contain an orphan, duplicate or malformed entry");
      continue;
    }
    seenPnl.add(event.orderId);
    eventTotals.set(event.currency, (eventTotals.get(event.currency) ?? 0) + event.amountMinor);
  }
  const seenFees = new Set<string>();
  for (const event of current.feeEvents ?? []) {
    if (!event || !orderIds.has(event.orderId) || !validCurrency(event.currency) ||
        !Number.isSafeInteger(event.amountMinor) || event.amountMinor < 0 || !event.symbol ||
        seenFees.has(event.orderId)) {
      fail("Fee events contain an orphan, duplicate or malformed entry");
      continue;
    }
    seenFees.add(event.orderId);
    eventTotals.set(event.currency, (eventTotals.get(event.currency) ?? 0) - event.amountMinor);
  }
  const currencies = new Set([...openingCash.keys(), ...currentCash.keys(), ...eventTotals.keys()]);
  for (const currency of currencies) {
    const expected = (openingCash.get(currency) ?? 0) + (eventTotals.get(currency) ?? 0);
    if (!Number.isSafeInteger(expected) || currentCash.get(currency) !== expected) {
      fail("Cash balance does not reconcile to opening funds plus realised P&L less fees for " + currency);
    }
  }
  const symbols = new Set<string>();
  for (const position of current.positions ?? []) {
    if (!position || !position.symbol || symbols.has(position.symbol) ||
        !validCurrency(position.quoteCurrency) || !Number.isFinite(position.signedUnits) ||
        position.signedUnits === 0 || !Number.isFinite(position.averageEntryPrice) ||
        position.averageEntryPrice <= 0 || !Number.isSafeInteger(position.marginUsedMinor) ||
        position.marginUsedMinor < 0) {
      fail("Open positions contain duplicate symbols or invalid units, prices, currencies or margin");
      continue;
    }
    symbols.add(position.symbol);
  }
  for (const [currency, amount] of currentCash) {
    const margin = (current.positions ?? []).filter(p => p.quoteCurrency === currency)
      .reduce((sum, p) => sum + p.marginUsedMinor, 0);
    if (!Number.isSafeInteger(margin) || !Number.isSafeInteger(amount - margin)) {
      fail("Position margin total is invalid for " + currency);
    }
  }
  return { valid: reasons.length === 0, reasons, checkedOrders: orderIds.size };
}
