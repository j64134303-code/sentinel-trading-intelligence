export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";
export interface CircuitPolicy {
  failureThreshold: number;
  resetAfterMs: number;
  halfOpenSuccessesToClose: number;
}
export interface CircuitSnapshot {
  state: CircuitState;
  consecutiveFailures: number;
  halfOpenSuccesses: number;
  openedAt?: number;
  lastFailure?: string;
}
export const DEFAULT_CIRCUIT_POLICY: CircuitPolicy = {
  failureThreshold: 3,
  resetAfterMs: 30_000,
  halfOpenSuccessesToClose: 2
};

/** Deterministic circuit breaker for unreliable external dependencies. */
export class CircuitBreaker {
  private snapshot: CircuitSnapshot = { state: "CLOSED", consecutiveFailures: 0, halfOpenSuccesses: 0 };
  private readonly policy: CircuitPolicy;
  constructor(policy: CircuitPolicy = DEFAULT_CIRCUIT_POLICY) {
    this.policy = { ...policy };
    if (!Number.isInteger(policy.failureThreshold) || policy.failureThreshold < 1 ||
        !Number.isFinite(policy.resetAfterMs) || policy.resetAfterMs < 1 ||
        !Number.isInteger(policy.halfOpenSuccessesToClose) || policy.halfOpenSuccessesToClose < 1) {
      throw new Error("Invalid circuit-breaker policy");
    }
  }
  inspect(now: number): CircuitSnapshot {
    if (!Number.isFinite(now)) throw new Error("Clock value must be finite");
    if (this.snapshot.state === "OPEN" && this.snapshot.openedAt !== undefined &&
        now >= this.snapshot.openedAt && now - this.snapshot.openedAt >= this.policy.resetAfterMs) {
      this.snapshot = { ...this.snapshot, state: "HALF_OPEN", halfOpenSuccesses: 0 };
    }
    return { ...this.snapshot };
  }
  canAttempt(now: number): boolean {
    return this.inspect(now).state !== "OPEN";
  }
  recordSuccess(now: number): CircuitSnapshot {
    const current = this.inspect(now);
    if (current.state === "HALF_OPEN") {
      const halfOpenSuccesses = current.halfOpenSuccesses + 1;
      this.snapshot = halfOpenSuccesses >= this.policy.halfOpenSuccessesToClose
        ? { state: "CLOSED", consecutiveFailures: 0, halfOpenSuccesses: 0 }
        : { ...current, halfOpenSuccesses };
    } else if (current.state === "CLOSED") {
      this.snapshot = { state: "CLOSED", consecutiveFailures: 0, halfOpenSuccesses: 0 };
    }
    return this.inspect(now);
  }
  recordFailure(now: number, reason: string): CircuitSnapshot {
    if (!Number.isFinite(now) || !reason.trim()) throw new Error("Failure time and reason are required");
    const current = this.inspect(now);
    const failures = current.state === "HALF_OPEN"
      ? this.policy.failureThreshold
      : current.consecutiveFailures + 1;
    this.snapshot = failures >= this.policy.failureThreshold
      ? { state: "OPEN", consecutiveFailures: failures, halfOpenSuccesses: 0, openedAt: now, lastFailure: reason.trim() }
      : { ...current, consecutiveFailures: failures, lastFailure: reason.trim() };
    return this.inspect(now);
  }
  resetAfterOperatorVerification(): CircuitSnapshot {
    this.snapshot = { state: "CLOSED", consecutiveFailures: 0, halfOpenSuccesses: 0 };
    return this.inspect(0);
  }
}

export type DependencyResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; retryable: boolean };

/** Converts dependency exceptions into explicit failures; never fabricates fallback data. */
export async function callDependency<T>(operation: () => Promise<T>): Promise<DependencyResult<T>> {
  try {
    const value = await operation();
    if (value === null || value === undefined) return { ok: false, error: "Dependency returned no value", retryable: true };
    return { ok: true, value };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown dependency failure";
    return { ok: false, error: message.slice(0, 500), retryable: true };
  }
}

/** Retries are permitted only for explicitly idempotent reads/operations. */
export function retryAllowed(idempotent: boolean, attempt: number, maxRetries: number): boolean {
  return idempotent && Number.isInteger(attempt) && Number.isInteger(maxRetries) &&
    attempt >= 0 && maxRetries >= 0 && attempt < maxRetries;
}
