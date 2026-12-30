export type EventImpact = "LOW" | "MEDIUM" | "HIGH";
export interface EconomicEvent {
  id: string;
  name: string;
  currency: string;
  impact: EventImpact;
  scheduledAt: number;
}
export interface EventRiskInput {
  now: number;
  relevantCurrencies: string[];
  events: EconomicEvent[];
  blackoutBeforeMs: number;
  blackoutAfterMs: number;
}
export interface EventRiskResult {
  blocked: boolean;
  activeEvents: EconomicEvent[];
  reasons: string[];
}

/** Deterministic event blackout gate. It does not fetch or predict news. */
export function assessEventRisk(input: EventRiskInput): EventRiskResult {
  const invalid = !Number.isFinite(input.now) ||
    !Number.isFinite(input.blackoutBeforeMs) || input.blackoutBeforeMs < 0 ||
    !Number.isFinite(input.blackoutAfterMs) || input.blackoutAfterMs < 0 ||
    input.events.some(e => !e.id || !e.name || !e.currency ||
      !Number.isFinite(e.scheduledAt) ||
      !["LOW", "MEDIUM", "HIGH"].includes(e.impact));
  if (invalid) return { blocked: true, activeEvents: [], reasons: ["Invalid or incomplete economic-calendar data; fail closed"] };
  const relevant = new Set(input.relevantCurrencies.map(c => c.toUpperCase()));
  const activeEvents = input.events.filter(e => {
    if (e.impact !== "HIGH" || !relevant.has(e.currency.toUpperCase())) return false;
    const delta = e.scheduledAt - input.now;
    return delta >= -input.blackoutAfterMs && delta <= input.blackoutBeforeMs;
  });
  return {
    blocked: activeEvents.length > 0,
    activeEvents,
    reasons: activeEvents.length
      ? activeEvents.map(e => "High-impact event blackout: " + e.currency + " — " + e.name)
      : ["No matching high-impact event inside configured blackout window"]
  };
}
