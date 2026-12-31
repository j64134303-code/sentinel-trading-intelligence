import { createHash } from "node:crypto";
import type { PaperAccountState, PaperInstrumentSpec } from "./paper-account-ledger.ts";
import type { PaperExecutionResult, PaperIOCOrder } from "./paper-execution.ts";

export interface PaperAccountHistoryEvent {
  account_id: string;
  account_sequence: number;
  order_id: string;
  result_fingerprint: string;
  state_fingerprint: string;
  order_payload: PaperIOCOrder;
  execution_result: PaperExecutionResult;
  instrument_payload: PaperInstrumentSpec;
  state_after: PaperAccountState;
}

export interface PaperAccountRecoveryReport {
  valid: boolean;
  verifiedEvents: number;
  expectedSequence: number;
  reasons: string[];
}

function canonical(value: unknown): string {
  if (value === undefined || value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const object = value as Record<string, unknown>;
  return "{" + Object.keys(object).sort().map(key => JSON.stringify(key) + ":" + canonical(object[key])).join(",") + "}";
}

function fingerprint(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

/**
 * Verifies the append-only account event sequence against its opening and
 * current snapshots. It detects missing, reordered, duplicated, altered or
 * cross-account events. It does not silently repair or rewrite account state.
 */
export function verifyPaperAccountHistory(
  openingState: PaperAccountState,
  currentState: PaperAccountState,
  events: readonly PaperAccountHistoryEvent[]
): PaperAccountRecoveryReport {
  const reasons: string[] = [];
  if (!openingState || !currentState || !Array.isArray(events) ||
      openingState.accountId !== currentState.accountId || openingState.sequence !== 0) {
    return { valid: false, verifiedEvents: 0, expectedSequence: 0, reasons: ["Opening/current account snapshot is invalid"] };
  }
  let expectedSequence = 0;
  let verifiedEvents = 0;
  let previousState = openingState;
  const seenOrders = new Set<string>();
  for (const event of events) {
    expectedSequence += 1;
    if (!event || event.account_id !== openingState.accountId ||
        event.account_sequence !== expectedSequence ||
        event.state_after?.accountId !== openingState.accountId ||
        event.state_after?.sequence !== expectedSequence) {
      reasons.push("Account event sequence has a gap, duplicate, reorder or account mismatch");
      break;
    }
    if (!event.order_id || seenOrders.has(event.order_id) ||
        event.order_payload?.orderId !== event.order_id ||
        event.execution_result?.orderId !== event.order_id ||
        event.execution_result?.isPaperOnly !== true ||
        event.execution_result?.canSubmitLiveOrder !== false) {
      reasons.push("Account event identity or paper-only execution marker is invalid");
      break;
    }
    seenOrders.add(event.order_id);
    const expectedFingerprint = fingerprint({
      order: event.order_payload,
      result: event.execution_result,
      instrument: event.instrument_payload
    });
    if (event.result_fingerprint !== expectedFingerprint) {
      reasons.push("Account event evidence fingerprint does not match its immutable payloads");
      break;
    }
    if (event.state_fingerprint !== fingerprint(event.state_after)) {
      reasons.push("Account state snapshot fingerprint does not match the persisted state");
      break;
    }
    const applied = event.state_after.appliedOrders?.[event.order_id];
    if (typeof applied !== "string" || applied !== canonical({ order: event.order_payload, result: event.execution_result, instrument: event.instrument_payload })) {
      reasons.push("Account event state does not record its applied order");
      break;
    }
    if (event.state_after.sequence !== previousState.sequence + 1) {
      reasons.push("Account state sequence did not advance exactly once");
      break;
    }
    previousState = event.state_after;
    verifiedEvents += 1;
  }
  if (reasons.length === 0 && expectedSequence !== currentState.sequence) {
    reasons.push("Persisted account sequence does not match the complete event history");
  }
  if (reasons.length === 0 && canonical(previousState) !== canonical(currentState)) {
    reasons.push("Current account snapshot differs from the final verified event state");
  }
  return {
    valid: reasons.length === 0,
    verifiedEvents,
    expectedSequence,
    reasons
  };
}
