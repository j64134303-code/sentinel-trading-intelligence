export interface RawQuote {
  providerId: string;
  providerGroup: string;
  symbol: string;
  bid: number;
  ask: number;
  eventAt: number;
  receivedAt: number;
  sequence?: number;
  venue?: string;
}
export interface NormalizedQuote extends RawQuote {
  mid: number;
  spread: number;
  spreadBps: number;
}
export interface QuotePolicy {
  maxAgeMs: number;
  maxFutureSkewMs: number;
  maxCrossSourceSkewMs: number;
  maxDeviationBps: number;
  minimumIndependentGroups: number;
}
export interface QuoteAssessment {
  accepted: NormalizedQuote[];
  rejected: Array<{ providerId: string; reason: string }>;
  independentGroups: number;
  consensusMid?: number;
  maximumDeviationBps?: number;
  safe: boolean;
  reasons: string[];
}
export const DEFAULT_QUOTE_POLICY: QuotePolicy = {
  maxAgeMs: 5_000,
  maxFutureSkewMs: 500,
  maxCrossSourceSkewMs: 1_500,
  maxDeviationBps: 8,
  minimumIndependentGroups: 2
};
export function normalizeQuote(raw: RawQuote, now: number, policy: QuotePolicy = DEFAULT_QUOTE_POLICY): { quote?: NormalizedQuote; errors: string[] } {
  const errors: string[] = [];
  if (!raw.providerId.trim() || !raw.providerGroup.trim() || !raw.symbol.trim()) errors.push("Provider, independence group and symbol are required");
  if (![raw.bid, raw.ask, raw.eventAt, raw.receivedAt].every(Number.isFinite)) errors.push("Quote contains non-finite values");
  if (raw.bid <= 0 || raw.ask < raw.bid) errors.push("Bid/ask is invalid or crossed");
  if (raw.eventAt > now + policy.maxFutureSkewMs || raw.receivedAt > now + policy.maxFutureSkewMs) errors.push("Quote timestamp is too far in the future");
  if (now - raw.eventAt > policy.maxAgeMs || now - raw.receivedAt > policy.maxAgeMs) errors.push("Quote is stale");
  if (raw.receivedAt < raw.eventAt - policy.maxFutureSkewMs) errors.push("Receive time precedes event time beyond clock tolerance");
  if (raw.sequence !== undefined && (!Number.isSafeInteger(raw.sequence) || raw.sequence < 0)) errors.push("Sequence number is invalid");
  if (![policy.maxAgeMs, policy.maxFutureSkewMs, policy.maxCrossSourceSkewMs, policy.maxDeviationBps, policy.minimumIndependentGroups].every(Number.isFinite) ||
      policy.maxAgeMs <= 0 || policy.maxFutureSkewMs < 0 || policy.maxCrossSourceSkewMs < 0 || policy.maxDeviationBps <= 0 ||
      !Number.isInteger(policy.minimumIndependentGroups) || policy.minimumIndependentGroups < 2) errors.push("Quote policy is invalid");
  if (errors.length) return { errors: [...new Set(errors)] };
  const mid = (raw.bid + raw.ask) / 2;
  const spread = raw.ask - raw.bid;
  return { quote: { ...raw, symbol: raw.symbol.trim().toUpperCase(), mid, spread, spreadBps: spread / mid * 10_000 }, errors: [] };
}
export function assessQuoteConsensus(
  quotes: RawQuote[],
  symbol: string,
  now: number,
  policy: QuotePolicy = DEFAULT_QUOTE_POLICY
): QuoteAssessment {
  const accepted: NormalizedQuote[] = [];
  const rejected: Array<{ providerId: string; reason: string }> = [];
  const seen = new Set<string>();
  for (const raw of quotes) {
    const normalized = normalizeQuote(raw, now, policy);
    if (!normalized.quote) {
      rejected.push({ providerId: raw.providerId || "unknown", reason: normalized.errors.join("; ") });
      continue;
    }
    const quote = normalized.quote;
    if (quote.symbol !== symbol.trim().toUpperCase()) {
      rejected.push({ providerId: quote.providerId, reason: "Symbol does not match requested instrument" });
      continue;
    }
    if (seen.has(quote.providerId)) {
      rejected.push({ providerId: quote.providerId, reason: "Duplicate provider observation" });
      continue;
    }
    seen.add(quote.providerId);
    accepted.push(quote);
  }
  const reasons: string[] = [];
  const groups = new Set(accepted.map(q => q.providerGroup));
  if (groups.size < policy.minimumIndependentGroups) reasons.push("Insufficient independent provider groups");
  const eventTimes = accepted.map(q => q.eventAt);
  if (eventTimes.length > 1 && Math.max(...eventTimes) - Math.min(...eventTimes) > policy.maxCrossSourceSkewMs) {
    reasons.push("Provider event timestamps are not sufficiently synchronized");
  }
  const mids = accepted.map(q => q.mid).sort((a, b) => a - b);
  let consensusMid: number | undefined;
  let maximumDeviationBps: number | undefined;
  if (mids.length) {
    const middle = Math.floor(mids.length / 2);
    consensusMid = mids.length % 2 ? mids[middle] : (mids[middle - 1] + mids[middle]) / 2;
    maximumDeviationBps = Math.max(...accepted.map(q => Math.abs(q.mid - consensusMid!) / consensusMid! * 10_000));
    if (maximumDeviationBps > policy.maxDeviationBps) reasons.push("Provider prices diverge beyond policy");
  }
  if (accepted.length !== quotes.length) reasons.push("One or more provider observations were rejected");
  return { accepted, rejected, independentGroups: groups.size, consensusMid, maximumDeviationBps, safe: reasons.length === 0, reasons };
}
