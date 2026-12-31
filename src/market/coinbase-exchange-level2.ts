/**
 * Coinbase Exchange public Level 2 protocol adapter.
 *
 * This is deliberately separate from AuthenticatedMarketFeedIntake:
 * public Coinbase market-data messages are delivered over a public TLS
 * WebSocket and are not signed per message. Never label them SIGNED_MESSAGE.
 */
export type CoinbaseBookStatus = "WAITING_FOR_SNAPSHOT" | "READY" | "HALTED";
export interface CoinbaseBookLevel { price: number; quantity: number; }
export interface CoinbasePublicBook {
  source: "COINBASE_EXCHANGE_PUBLIC_TLS";
  productId: string;
  eventAt: number;
  receivedAt: number;
  heartbeatSequence: number | null;
  bids: CoinbaseBookLevel[];
  asks: CoinbaseBookLevel[];
  isPublicUnauthenticated: true;
  canSubmitLiveOrder: false;
}
export interface CoinbaseFeedResult {
  status: "APPLIED" | "IGNORED" | "HALTED";
  reason?: string;
  book?: CoinbasePublicBook;
}
type JsonObject = Record<string, unknown>;
const finite = (n: number) => Number.isFinite(n);
function record(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function timestamp(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function levels(value: unknown): Map<number, number> | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 10_000) return null;
  const result = new Map<number, number>();
  for (const tuple of value) {
    if (!Array.isArray(tuple) || tuple.length !== 2 ||
        typeof tuple[0] !== "string" || typeof tuple[1] !== "string") return null;
    const price = Number(tuple[0]), quantity = Number(tuple[1]);
    if (!finite(price) || !finite(quantity) || price <= 0 || quantity <= 0 || result.has(price)) return null;
    result.set(price, quantity);
  }
  return result;
}
function sortedLevels(book: Map<number, number>, descending: boolean, maximum: number): CoinbaseBookLevel[] {
  return [...book.entries()].sort((a, b) => descending ? b[0] - a[0] : a[0] - b[0])
    .slice(0, maximum).map(([price, quantity]) => ({ price, quantity }));
}
function validBook(bids: Map<number, number>, asks: Map<number, number>): boolean {
  if (bids.size === 0 || asks.size === 0) return false;
  const bestBid = Math.max(...bids.keys()), bestAsk = Math.min(...asks.keys());
  return finite(bestBid) && finite(bestAsk) && bestBid < bestAsk;
}

/**
 * Stateful L2 reconstruction. Coinbase documents L2 snapshots as complete
 * books and l2update sizes as absolute replacement quantities (zero deletes).
 * A fresh snapshot is mandatory after disconnect, malformed input or heartbeat
 * sequence gap. This class does not open sockets or claim message signatures.
 */
export class CoinbaseExchangeLevel2Book {
  readonly productId: string;
  private readonly maximumLevels: number;
  private readonly maximumBookAgeMs: number;
  private bids = new Map<number, number>();
  private asks = new Map<number, number>();
  private state: CoinbaseBookStatus = "WAITING_FOR_SNAPSHOT";
  private lastEventAt = 0;
  private lastReceivedAt = 0;
  private lastHeartbeatAt = 0;
  private heartbeatSequence: number | null = null;
  private haltReason: string | null = null;

  constructor(productId: string, options: { maximumLevels?: number; maximumBookAgeMs?: number } = {}) {
    if (!/^[A-Z0-9]+-[A-Z0-9]+$/.test(productId)) throw new Error("Invalid Coinbase product ID");
    const maximumLevels = options.maximumLevels ?? 50;
    const maximumBookAgeMs = options.maximumBookAgeMs ?? 5_000;
    if (!Number.isInteger(maximumLevels) || maximumLevels < 1 || maximumLevels > 500 ||
        !Number.isFinite(maximumBookAgeMs) || maximumBookAgeMs <= 0) throw new Error("Invalid Coinbase book policy");
    this.productId = productId;
    this.maximumLevels = maximumLevels;
    this.maximumBookAgeMs = maximumBookAgeMs;
  }

  subscription(): object {
    return {
      type: "subscribe",
      product_ids: [this.productId],
      channels: ["level2", "heartbeat"]
    };
  }

  getStatus(): { status: CoinbaseBookStatus; haltReason: string | null; heartbeatSequence: number | null } {
    return { status: this.state, haltReason: this.haltReason, heartbeatSequence: this.heartbeatSequence };
  }

  /** A socket close/error invalidates the local book until a new snapshot arrives. */
  onDisconnect(reason = "WebSocket disconnected; new snapshot required"): void {
    this.halt(reason);
  }

  apply(raw: string, receivedAt: number): CoinbaseFeedResult {
    if (!finite(receivedAt) || receivedAt < 0 || typeof raw !== "string" || raw.length > 1_000_000) {
      return this.haltResult("Invalid receive timestamp or oversized/non-text message");
    }
    let message: unknown;
    try { message = JSON.parse(raw); } catch { return this.haltResult("Malformed JSON message"); }
    if (!record(message) || typeof message.type !== "string") return this.haltResult("Malformed Coinbase message envelope");
    if (message.type === "subscriptions" || message.type === "status" || message.type === "ticker" ||
        message.type === "ticker_batch" || message.type === "received" || message.type === "open" ||
        message.type === "match" || message.type === "done" || message.type === "change") {
      return { status: "IGNORED" };
    }
    if (message.type === "error") return this.haltResult("Coinbase reported a feed error");
    if (message.product_id !== this.productId) return { status: "IGNORED" };

    if (message.type === "heartbeat") {
      const sequence = typeof message.sequence === "number" ? message.sequence : Number.NaN;
      const eventAt = timestamp(message.time);
      if (!Number.isSafeInteger(sequence) || sequence < 0 || eventAt === null || eventAt > receivedAt + 1_000) {
        return this.haltResult("Invalid Coinbase heartbeat sequence or timestamp");
      }
      if (this.heartbeatSequence !== null && sequence !== this.heartbeatSequence + 1) {
        return this.haltResult("Coinbase heartbeat sequence gap or replay; new snapshot required");
      }
      this.heartbeatSequence = sequence;
      this.lastHeartbeatAt = receivedAt;
      return { status: "APPLIED", ...(this.state === "READY" ? { book: this.snapshot() } : {}) };
    }

    if (message.type === "snapshot") {
      const bids = levels(message.bids), asks = levels(message.asks);
      if (!bids || !asks || !validBook(bids, asks)) return this.haltResult("Invalid, empty or crossed Coinbase L2 snapshot");
      this.bids = bids;
      this.asks = asks;
      this.lastEventAt = 0; // L2 snapshot has no exchange event timestamp.
      this.lastReceivedAt = receivedAt;
      this.state = "READY";
      this.haltReason = null;
      return { status: "APPLIED", book: this.snapshot() };
    }

    if (message.type === "l2update") {
      if (this.state !== "READY") return this.haltResult("L2 update arrived without a trusted snapshot");
      const eventAt = timestamp(message.time);
      if (eventAt === null || eventAt > receivedAt + 1_000 || (this.lastEventAt > 0 && eventAt < this.lastEventAt)) {
        return this.haltResult("L2 update timestamp is invalid or moved backwards");
      }
      if (!Array.isArray(message.changes) || message.changes.length === 0 || message.changes.length > 10_000) {
        return this.haltResult("L2 update changes are missing or exceed safety bounds");
      }
      const nextBids = new Map(this.bids), nextAsks = new Map(this.asks);
      for (const change of message.changes) {
        if (!Array.isArray(change) || change.length !== 3 ||
            !["buy", "sell"].includes(String(change[0])) ||
            typeof change[1] !== "string" || typeof change[2] !== "string") {
          return this.haltResult("Malformed L2 price-level change");
        }
        const price = Number(change[1]), quantity = Number(change[2]);
        if (!finite(price) || !finite(quantity) || price <= 0 || quantity < 0) {
          return this.haltResult("Invalid L2 price or absolute size");
        }
        const side = change[0] === "buy" ? nextBids : nextAsks;
        if (quantity === 0) side.delete(price);
        else side.set(price, quantity);
      }
      if (nextBids.size > 10_000 || nextAsks.size > 10_000) return this.haltResult("L2 update exceeded the maximum tracked depth");
      if (!validBook(nextBids, nextAsks)) return this.haltResult("L2 update produced an empty or crossed order book");
      this.bids = nextBids;
      this.asks = nextAsks;
      this.lastEventAt = eventAt;
      this.lastReceivedAt = receivedAt;
      return { status: "APPLIED", book: this.snapshot() };
    }
    // Forward compatibility: unknown Coinbase message types are ignored, not interpreted.
    return { status: "IGNORED" };
  }

  checkHealth(now: number): CoinbaseFeedResult {
    if (!finite(now) || now < 0) return this.haltResult("Invalid health-check time");
    if (this.state !== "READY") return { status: "HALTED", reason: this.haltReason ?? "Awaiting a fresh snapshot" };
    if (now - this.lastReceivedAt > this.maximumBookAgeMs) return this.haltResult("Order book is stale");
    if (this.lastHeartbeatAt === 0 || now - this.lastHeartbeatAt > this.maximumBookAgeMs) {
      return this.haltResult("Coinbase heartbeat is missing or stale");
    }
    return { status: "APPLIED", book: this.snapshot() };
  }

  private snapshot(): CoinbasePublicBook {
    return {
      source: "COINBASE_EXCHANGE_PUBLIC_TLS", productId: this.productId,
      eventAt: this.lastEventAt || this.lastReceivedAt, receivedAt: this.lastReceivedAt,
      heartbeatSequence: this.heartbeatSequence,
      bids: sortedLevels(this.bids, true, this.maximumLevels),
      asks: sortedLevels(this.asks, false, this.maximumLevels),
      isPublicUnauthenticated: true, canSubmitLiveOrder: false
    };
  }
  private halt(reason: string): void {
    this.state = "HALTED";
    this.haltReason = reason;
    this.bids.clear();
    this.asks.clear();
    this.lastReceivedAt = 0;
    this.lastEventAt = 0;
    this.lastHeartbeatAt = 0;
    this.heartbeatSequence = null;
  }
  private haltResult(reason: string): CoinbaseFeedResult {
    this.halt(reason);
    return { status: "HALTED", reason };
  }
}
