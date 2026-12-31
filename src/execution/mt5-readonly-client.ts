/**
 * Client for Sentinel's loopback MetaTrader 5 read-only bridge.
 * The bridge runs beside an already logged-in MT5 desktop terminal.
 * This client exposes reads only; it has no order or account mutation methods.
 */
export type Mt5AccountMode = "DEMO" | "CONTEST" | "REAL";
export interface Mt5AccountSnapshot {
  login: number;
  server: string;
  mode: Mt5AccountMode;
  currency: string;
  balance: number;
  equity: number;
  margin: number;
  marginFree: number;
  tradeAllowed: boolean;
}
export interface Mt5Tick {
  symbol: string;
  time: number;
  bid: number;
  ask: number;
  last: number;
}
export class Mt5BridgeError extends Error {
  readonly category: "AUTH" | "UNAVAILABLE" | "INVALID_RESPONSE";
  constructor(category: "AUTH" | "UNAVAILABLE" | "INVALID_RESPONSE", message: string) {
    super(message); this.category = category; this.name = "Mt5BridgeError";
  }
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export class Mt5ReadOnlyClient {
  readonly #base: URL; readonly #token: string; readonly #fetch: typeof fetch;
  constructor(options: { baseUrl: string; token: string; fetchImpl?: typeof fetch }) {
    const base = new URL(options.baseUrl);
    if (base.protocol !== "http:" && base.protocol !== "https:") throw new TypeError("Invalid MT5 bridge protocol");
    if (base.hostname !== "127.0.0.1" && base.hostname !== "localhost" && base.hostname !== "::1") throw new TypeError("MT5 bridge must be bound to loopback");
    if (!options.token || options.token.length < 24) throw new TypeError("MT5 bridge token must be at least 24 characters");
    this.#base = base; this.#token = options.token; this.#fetch = options.fetchImpl ?? fetch;
  }
  async #get(path: string): Promise<unknown> {
    try {
      const url = new URL(path, this.#base);
      const response = await this.#fetch(url, { method: "GET", headers: { Authorization: `Bearer ${this.#token}`, Accept: "application/json" } });
      if (response.status === 401 || response.status === 403) throw new Mt5BridgeError("AUTH", "MT5 bridge rejected authentication");
      if (!response.ok) throw new Mt5BridgeError("UNAVAILABLE", `MT5 bridge returned HTTP ${response.status}`);
      return await response.json();
    } catch (e) {
      if (e instanceof Mt5BridgeError) throw e;
      throw new Mt5BridgeError("UNAVAILABLE", "MT5 terminal bridge is unavailable or returned invalid JSON");
    }
  }
  async health(): Promise<{ connected: boolean; terminal: string }> {
    const v = await this.#get("/health");
    if (!record(v) || typeof v.connected !== "boolean" || typeof v.terminal !== "string") throw new Mt5BridgeError("INVALID_RESPONSE", "Invalid MT5 health response");
    return { connected: v.connected, terminal: v.terminal };
  }
  async account(): Promise<Mt5AccountSnapshot> {
    const v = await this.#get("/account");
    if (!record(v) || !Number.isSafeInteger(v.login) || typeof v.server !== "string" ||
      (v.mode !== "DEMO" && v.mode !== "CONTEST" && v.mode !== "REAL") || typeof v.currency !== "string" ||
      ![v.balance, v.equity, v.margin, v.marginFree].every(finite) || typeof v.tradeAllowed !== "boolean") {
      throw new Mt5BridgeError("INVALID_RESPONSE", "Invalid MT5 account response; account mode must be explicit");
    }
    return { login: v.login as number, server: v.server, mode: v.mode, currency: v.currency,
      balance: v.balance as number, equity: v.equity as number, margin: v.margin as number,
      marginFree: v.marginFree as number, tradeAllowed: v.tradeAllowed };
  }
  async tick(symbol: string): Promise<Mt5Tick> {
    if (!/^[A-Za-z0-9._-]{1,32}$/.test(symbol)) throw new TypeError("Invalid MT5 symbol");
    const v = await this.#get(`/tick?symbol=${encodeURIComponent(symbol)}`);
    if (!record(v) || v.symbol !== symbol || !Number.isSafeInteger(v.time) || !finite(v.bid) || !finite(v.ask) ||
      !finite(v.last) || v.bid <= 0 || v.ask < v.bid) throw new Mt5BridgeError("INVALID_RESPONSE", "Invalid MT5 tick response");
    return { symbol, time: v.time as number, bid: v.bid as number, ask: v.ask as number, last: v.last as number };
  }
}
