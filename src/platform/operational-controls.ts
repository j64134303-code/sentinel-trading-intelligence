export type HealthState = "HEALTHY" | "DEGRADED" | "DOWN" | "UNKNOWN";

export interface OperationalSnapshot {
  observedAt: number;
  marketFeed: { state: HealthState; ageMs: number; maxAgeMs: number; sourceCount: number; minimumSources: number };
  broker: { state: HealthState; authenticated: boolean; accountReconciled: boolean; lastHeartbeatAgeMs: number; maxHeartbeatAgeMs: number };
  venue: { state: HealthState; sessionOpen: boolean; instrumentTradable: boolean };
  clock: { state: HealthState; absoluteSkewMs: number; maximumSkewMs: number };
  security: { state: HealthState; secretsEncrypted: boolean; leastPrivilege: boolean; credentialRotationOverdue: boolean };
  controls: { killSwitchActive: boolean; manualApprovalRequired: boolean; auditTrailWritable: boolean };
  recovery: { backupAgeMs: number; maximumBackupAgeMs: number; recoveryTestPassed: boolean };
}

export interface OperationalGate {
  permittedToAnalyse: boolean;
  permittedToPrepareOrder: boolean;
  permittedToSubmitOrder: false;
  reasons: string[];
}

const HEALTH_STATES = new Set<HealthState>(["HEALTHY", "DEGRADED", "DOWN", "UNKNOWN"]);
const blocked = (reason: string): OperationalGate => ({
  permittedToAnalyse: false,
  permittedToPrepareOrder: false,
  permittedToSubmitOrder: false,
  reasons: [reason]
});

/**
 * A fail-closed operational gate. Runtime validation is intentional: snapshots
 * can arrive from JSON, databases or remote services and TypeScript types do
 * not validate those boundaries. Malformed or non-finite values must never
 * accidentally pass comparisons (for example, NaN > maxAge is always false).
 */
export function evaluateOperationalGate(snapshot: OperationalSnapshot, now: number): OperationalGate {
  if (!snapshot || typeof snapshot !== "object" || !Number.isFinite(now)) {
    return blocked("Operational snapshot or evaluation time is missing or invalid");
  }

  const s = snapshot as OperationalSnapshot;
  const sections = [s.marketFeed, s.broker, s.venue, s.clock, s.security, s.controls, s.recovery];
  if (sections.some(section => !section || typeof section !== "object")) {
    return blocked("Operational snapshot is incomplete");
  }

  const numericValues = [
    s.observedAt,
    s.marketFeed.ageMs, s.marketFeed.maxAgeMs, s.marketFeed.sourceCount, s.marketFeed.minimumSources,
    s.broker.lastHeartbeatAgeMs, s.broker.maxHeartbeatAgeMs,
    s.clock.absoluteSkewMs, s.clock.maximumSkewMs,
    s.recovery.backupAgeMs, s.recovery.maximumBackupAgeMs
  ];
  if (!numericValues.every(Number.isFinite)) {
    return blocked("Operational snapshot contains missing or non-finite numeric evidence");
  }

  const nonNegativeValues = numericValues;
  if (nonNegativeValues.some(value => value < 0) ||
      !Number.isInteger(s.marketFeed.sourceCount) || !Number.isInteger(s.marketFeed.minimumSources) ||
      s.marketFeed.minimumSources < 1 ||
      s.marketFeed.maxAgeMs <= 0 || s.broker.maxHeartbeatAgeMs <= 0 ||
      s.clock.maximumSkewMs <= 0 || s.recovery.maximumBackupAgeMs <= 0) {
    return blocked("Operational snapshot contains invalid numeric limits or counts");
  }

  const healthStates = [s.marketFeed.state, s.broker.state, s.venue.state, s.clock.state, s.security.state];
  if (healthStates.some(state => !HEALTH_STATES.has(state))) {
    return blocked("Operational snapshot contains an unknown health state");
  }

  const booleanValues = [
    s.broker.authenticated, s.broker.accountReconciled,
    s.venue.sessionOpen, s.venue.instrumentTradable,
    s.security.secretsEncrypted, s.security.leastPrivilege, s.security.credentialRotationOverdue,
    s.controls.killSwitchActive, s.controls.manualApprovalRequired, s.controls.auditTrailWritable,
    s.recovery.recoveryTestPassed
  ];
  if (booleanValues.some(value => typeof value !== "boolean")) {
    return blocked("Operational snapshot contains missing or invalid control evidence");
  }

  const reasons: string[] = [];
  if (s.observedAt > now) {
    reasons.push("Operational snapshot timestamp is invalid");
  } else if (now - s.observedAt > 30_000) {
    reasons.push("Operational snapshot is stale");
  }

  if (s.marketFeed.state !== "HEALTHY" || s.marketFeed.ageMs > s.marketFeed.maxAgeMs ||
      s.marketFeed.sourceCount < s.marketFeed.minimumSources) {
    reasons.push("Market data health, freshness or source redundancy is insufficient");
  }
  if (s.broker.state !== "HEALTHY" || !s.broker.authenticated ||
      !s.broker.accountReconciled || s.broker.lastHeartbeatAgeMs > s.broker.maxHeartbeatAgeMs) {
    reasons.push("Broker connectivity, authentication or account reconciliation is not healthy");
  }
  if (s.venue.state !== "HEALTHY" || !s.venue.sessionOpen || !s.venue.instrumentTradable) {
    reasons.push("Trading venue or instrument is not confirmed tradable");
  }
  if (s.clock.state !== "HEALTHY" || s.clock.absoluteSkewMs > s.clock.maximumSkewMs) {
    reasons.push("Clock synchronisation is outside safe limits");
  }
  if (s.security.state !== "HEALTHY" || !s.security.secretsEncrypted ||
      !s.security.leastPrivilege || s.security.credentialRotationOverdue) {
    reasons.push("Security controls are unhealthy or credentials require rotation");
  }
  if (s.controls.killSwitchActive) reasons.push("Emergency kill switch is active");
  if (!s.controls.manualApprovalRequired) reasons.push("Explicit manual approval control is not enabled");
  if (!s.controls.auditTrailWritable) reasons.push("Audit trail is unavailable");
  if (s.recovery.backupAgeMs > s.recovery.maximumBackupAgeMs || !s.recovery.recoveryTestPassed) {
    reasons.push("Backup freshness or recovery test is insufficient");
  }

  const unique = [...new Set(reasons)];
  return {
    permittedToAnalyse: unique.length === 0,
    permittedToPrepareOrder: unique.length === 0,
    permittedToSubmitOrder: false,
    reasons: unique
  };
}
