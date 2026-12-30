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

export function evaluateOperationalGate(snapshot: OperationalSnapshot, now: number): OperationalGate {
  const reasons: string[] = [];
  if (!Number.isFinite(now) || !Number.isFinite(snapshot.observedAt) || snapshot.observedAt > now) {
    reasons.push("Operational snapshot timestamp is invalid");
  } else if (now - snapshot.observedAt > 30_000) {
    reasons.push("Operational snapshot is stale");
  }

  if (snapshot.marketFeed.state !== "HEALTHY" || snapshot.marketFeed.ageMs < 0 ||
      snapshot.marketFeed.ageMs > snapshot.marketFeed.maxAgeMs ||
      snapshot.marketFeed.sourceCount < snapshot.marketFeed.minimumSources) {
    reasons.push("Market data health, freshness or source redundancy is insufficient");
  }
  if (snapshot.broker.state !== "HEALTHY" || !snapshot.broker.authenticated ||
      !snapshot.broker.accountReconciled || snapshot.broker.lastHeartbeatAgeMs < 0 ||
      snapshot.broker.lastHeartbeatAgeMs > snapshot.broker.maxHeartbeatAgeMs) {
    reasons.push("Broker connectivity, authentication or account reconciliation is not healthy");
  }
  if (snapshot.venue.state !== "HEALTHY" || !snapshot.venue.sessionOpen || !snapshot.venue.instrumentTradable) {
    reasons.push("Trading venue or instrument is not confirmed tradable");
  }
  if (snapshot.clock.state !== "HEALTHY" || snapshot.clock.absoluteSkewMs < 0 ||
      snapshot.clock.absoluteSkewMs > snapshot.clock.maximumSkewMs) {
    reasons.push("Clock synchronisation is outside safe limits");
  }
  if (snapshot.security.state !== "HEALTHY" || !snapshot.security.secretsEncrypted ||
      !snapshot.security.leastPrivilege || snapshot.security.credentialRotationOverdue) {
    reasons.push("Security controls are unhealthy or credentials require rotation");
  }
  if (snapshot.controls.killSwitchActive) reasons.push("Emergency kill switch is active");
  if (!snapshot.controls.manualApprovalRequired) reasons.push("Explicit manual approval control is not enabled");
  if (!snapshot.controls.auditTrailWritable) reasons.push("Audit trail is unavailable");
  if (!Number.isFinite(snapshot.recovery.backupAgeMs) || snapshot.recovery.backupAgeMs < 0 ||
      snapshot.recovery.backupAgeMs > snapshot.recovery.maximumBackupAgeMs ||
      !snapshot.recovery.recoveryTestPassed) {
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
