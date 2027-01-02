/**
 * Read-only OANDA v20 connector.
 *
 * Supports account discovery, account summary and pricing reads only.
 * There are intentionally no order, trade mutation, transfer or withdrawal methods.
 * Credentials must be injected at runtime from a secret manager; never commit tokens.
 */
export type OandaEnvironment = "PRACTICE" | "LIVE_READ_ONLY";
export type OandaFetch = typeof fetch;

export interface OandaAccount {
  id: string;
  tags?: string[];
}

export interface OandaAccountSummary {
  id: string;
  currency: string;
  balance: string;
  NAV: string;
  marginAvailable: string;
  marginUsed: string;
  openTradeCount: number;
  openPositionCount: number;
  pendingOrderCount: number;
}

export interface OandaOpenTrade {
  id: string; instrument: string; currentUnits: string; price: string; openTime: string; unrealizedPL: string; state: string;
}
export interface OandaOpenPositionSide { units: string; averagePrice?: string; unrealizedPL?: string; }
export interface OandaOpenPosition { instrument: string; long: OandaOpenPositionSide; short: OandaOpenPositionSide; }
export interface OandaPendingOrder {
  id: string; type: string; instrument: string; units: string; price?: string; createTime: string; state: string;
}
export interface OandaAccountExposure {
  accountId: string; observedAt: number; openTrades: OandaOpenTrade[];
  openPositions: OandaOpenPosition[]; pendingOrders: OandaPendingOrder[];
}
export interface OandaPrice {
  instrument: string;
  status: "tradeable" | "non-tradeable" | "invalid";
  time: string;
  bids: Array<{ price: string; liquidity: number }>;
  asks: Array<{ price: string; liquidity: number }>;
}

export interface OandaPricingSnapshot {
  prices: OandaPrice[];
  time: string;
}

export class OandaApiError extends Error {
  readonly category: "UNAUTHENTICATED" | "NOT_FOUND" | "RATE_LIMITED" | "UNAVAILABLE" | "INVALID_RESPONSE";
  readonly retryAfterMs?: number;
  constructor(
    category: "UNAUTHENTICATED" | "NOT_FOUND" | "RATE_LIMITED" | "UNAVAILABLE" | "INVALID_RESPONSE",
    message: string,
    retryAfterMs?: number
  ) {
    super(message);
    this.category = category;
    this.retryAfterMs = retryAfterMs;
    this.name = "OandaApiError";
  }
}

const BASE_URLS: Record<OandaEnvironment, string> = {
  PRACTICE: "https://api-fxpractice.oanda.com",
  LIVE_READ_ONLY: "https://api-fxtrade.oanda.com"
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function finiteNumericString(value: unknown): value is string {
  return nonEmpty(value) && Number.isFinite(Number(value));
}
function safePathId(value: string): string {
  if (!/^[A-Za-z0-9_-]{3,128}$/.test(value)) throw new TypeError("Invalid OANDA account identifier");
  return encodeURIComponent(value);
}
function parseAccounts(body: unknown): OandaAccount[] {
  if (!isRecord(body) || !Array.isArray(body.accounts)) throw new OandaApiError("INVALID_RESPONSE", "OANDA account list response is malformed");
  return body.accounts.map((item) => {
    if (!isRecord(item) || !nonEmpty(item.id)) throw new OandaApiError("INVALID_RESPONSE", "OANDA account identity is missing");
    return { id: item.id, ...(Array.isArray(item.tags) ? { tags: item.tags.filter(nonEmpty) } : {}) };
  });
}
function parseSummary(body: unknown, expectedAccountId: string): OandaAccountSummary {
  if (!isRecord(body) || !isRecord(body.account)) throw new OandaApiError("INVALID_RESPONSE", "OANDA account summary is malformed");
  const a = body.account;
  if (a.id !== expectedAccountId || !nonEmpty(a.currency) ||
      !finiteNumericString(a.balance) || !finiteNumericString(a.NAV) ||
      !finiteNumericString(a.marginAvailable) || !finiteNumericString(a.marginUsed) ||
      !Number.isSafeInteger(a.openTradeCount) || !Number.isSafeInteger(a.openPositionCount) ||
      !Number.isSafeInteger(a.pendingOrderCount)) {
    throw new OandaApiError("INVALID_RESPONSE", "OANDA account summary failed identity or numeric validation");
  }
  return {
    id: a.id, currency: a.currency, balance: a.balance, NAV: a.NAV,
    marginAvailable: a.marginAvailable, marginUsed: a.marginUsed,
    openTradeCount: a.openTradeCount as number,
    openPositionCount: a.openPositionCount as number,
    pendingOrderCount: a.pendingOrderCount as number
  };
}
function parseOpenTrades(body: unknown): OandaOpenTrade[] {
  if (!isRecord(body) || !Array.isArray(body.trades)) throw new OandaApiError("INVALID_RESPONSE", "OANDA open-trades response is malformed");
  return body.trades.map((item) => {
    if (!isRecord(item) || !nonEmpty(item.id) || !/^[A-Z0-9_]{3,32}$/.test(String(item.instrument)) ||
        !finiteNumericString(item.currentUnits) || !finiteNumericString(item.price) ||
        !nonEmpty(item.openTime) || !Number.isFinite(Date.parse(item.openTime)) ||
        !finiteNumericString(item.unrealizedPL) || !nonEmpty(item.state)) {
      throw new OandaApiError("INVALID_RESPONSE", "OANDA open-trade record failed validation");
    }
    return { id:item.id, instrument:item.instrument as string, currentUnits:item.currentUnits as string,
      price:item.price as string, openTime:item.openTime as string, unrealizedPL:item.unrealizedPL as string, state:item.state as string };
  });
}
function parseOpenPositions(body: unknown): OandaOpenPosition[] {
  if (!isRecord(body) || !Array.isArray(body.positions)) throw new OandaApiError("INVALID_RESPONSE", "OANDA open-positions response is malformed");
  const side=(v:unknown):OandaOpenPositionSide=>{
    if(!isRecord(v)||!finiteNumericString(v.units))throw new OandaApiError("INVALID_RESPONSE","OANDA position side failed validation");
    if(v.averagePrice!==undefined&&!finiteNumericString(v.averagePrice))throw new OandaApiError("INVALID_RESPONSE","OANDA position average price is invalid");
    if(v.unrealizedPL!==undefined&&!finiteNumericString(v.unrealizedPL)&&!(typeof v.unrealizedPL==="string"&&Number(v.unrealizedPL)===0))throw new OandaApiError("INVALID_RESPONSE","OANDA position P/L is invalid");
    return {units:v.units as string,...(typeof v.averagePrice==="string"?{averagePrice:v.averagePrice}:{}),...(typeof v.unrealizedPL==="string"?{unrealizedPL:v.unrealizedPL}:{})};
  };
  return body.positions.map(item=>{
    if(!isRecord(item)||!nonEmpty(item.instrument)||!/^[A-Z0-9_]{3,32}$/.test(item.instrument)||!isRecord(item.long)||!isRecord(item.short))
      throw new OandaApiError("INVALID_RESPONSE","OANDA open-position identity or sides are malformed");
    return {instrument:item.instrument,long:side(item.long),short:side(item.short)};
  });
}
function parsePendingOrders(body: unknown): OandaPendingOrder[] {
  if(!isRecord(body)||!Array.isArray(body.orders))throw new OandaApiError("INVALID_RESPONSE","OANDA pending-orders response is malformed");
  return body.orders.map(item=>{
    if(!isRecord(item)||!nonEmpty(item.id)||!nonEmpty(item.type)||!nonEmpty(item.instrument)||
      !/^[A-Z0-9_]{3,32}$/.test(item.instrument)||!finiteNumericString(item.units)||!nonEmpty(item.createTime)||
      !Number.isFinite(Date.parse(item.createTime))||!nonEmpty(item.state)||
      (item.price!==undefined&&!finiteNumericString(item.price)))
      throw new OandaApiError("INVALID_RESPONSE","OANDA pending-order record failed validation");
    return {id:item.id,type:item.type,instrument:item.instrument,units:item.units as string,
      ...(typeof item.price==="string"?{price:item.price}:{}),createTime:item.createTime,state:item.state};
  });
}
function parsePricing(body: unknown): OandaPricingSnapshot {
  if (!isRecord(body) || !Array.isArray(body.prices) || !nonEmpty(body.time)) {
    throw new OandaApiError("INVALID_RESPONSE", "OANDA pricing response is malformed");
  }
  const prices = body.prices.map((item): OandaPrice => {
    if (!isRecord(item) || !nonEmpty(item.instrument) ||
        !["tradeable", "non-tradeable", "invalid"].includes(String(item.status)) ||
        !nonEmpty(item.time) || !Array.isArray(item.bids) || !Array.isArray(item.asks)) {
      throw new OandaApiError("INVALID_RESPONSE", "OANDA price record is malformed");
    }
    const levels = (input: unknown[]) => input.map((level) => {
      if (!isRecord(level) || !finiteNumericString(level.price) ||
          !Number.isSafeInteger(level.liquidity) || (level.liquidity as number) < 0) {
        throw new OandaApiError("INVALID_RESPONSE", "OANDA bid/ask level is malformed");
      }
      return { price: level.price, liquidity: level.liquidity as number };
    });
    return { instrument: item.instrument, status: item.status as OandaPrice["status"], time: item.time, bids: levels(item.bids), asks: levels(item.asks) };
  });
  return { prices, time: body.time };
}

export class OandaReadOnlyClient {
  readonly environment: OandaEnvironment;
  readonly #token: string;
  readonly #fetch: OandaFetch;
  readonly #timeoutMs: number;

  constructor(options: { environment: OandaEnvironment; token: string; fetchImpl?: OandaFetch; timeoutMs?: number }) {
    if (options.environment !== "PRACTICE" && options.environment !== "LIVE_READ_ONLY") throw new TypeError("OANDA environment must be explicitly selected");
    if (!nonEmpty(options.token) || options.token.length < 16) throw new TypeError("OANDA API token is missing or invalid");
    const timeoutMs = options.timeoutMs ?? 10_000;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000) throw new TypeError("OANDA request timeout is outside the permitted range");
    this.environment = options.environment;
    this.#token = options.token;
    this.#fetch = options.fetchImpl ?? fetch;
    this.#timeoutMs = timeoutMs;
  }

  async #get(path: string): Promise<unknown> {
    const url = new URL(path, BASE_URLS[this.environment]);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    try {
      const response = await this.#fetch(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${this.#token}`, Accept: "application/json" },
        signal: controller.signal
      });
      if (response.status === 401 || response.status === 403) throw new OandaApiError("UNAUTHENTICATED", "OANDA rejected the API credentials or account permissions");
      if (response.status === 404) throw new OandaApiError("NOT_FOUND", "OANDA account or endpoint was not found");
      if (response.status === 429) {
        const seconds = Number(response.headers.get("retry-after"));
        throw new OandaApiError("RATE_LIMITED", "OANDA rate limit reached", Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined);
      }
      if (!response.ok) throw new OandaApiError("UNAVAILABLE", `OANDA API returned HTTP ${response.status}`);
      try { return await response.json(); }
      catch { throw new OandaApiError("INVALID_RESPONSE", "OANDA returned invalid JSON"); }
    } catch (error) {
      if (error instanceof OandaApiError) throw error;
      if (controller.signal.aborted) throw new OandaApiError("UNAVAILABLE", "OANDA request timed out");
      throw new OandaApiError("UNAVAILABLE", "OANDA API could not be reached");
    } finally {
      clearTimeout(timer);
    }
  }

  async listAccounts(): Promise<OandaAccount[]> {
    return parseAccounts(await this.#get("/v3/accounts"));
  }

  async readAccountSummary(accountId: string): Promise<OandaAccountSummary> {
    return parseSummary(await this.#get(`/v3/accounts/${safePathId(accountId)}/summary`), accountId);
  }

  async readOpenTrades(accountId:string):Promise<OandaOpenTrade[]> {
    return parseOpenTrades(await this.#get(`/v3/accounts/${safePathId(accountId)}/openTrades`));
  }
  async readOpenPositions(accountId:string):Promise<OandaOpenPosition[]> {
    return parseOpenPositions(await this.#get(`/v3/accounts/${safePathId(accountId)}/openPositions`));
  }
  async readPendingOrders(accountId:string):Promise<OandaPendingOrder[]> {
    return parsePendingOrders(await this.#get(`/v3/accounts/${safePathId(accountId)}/pendingOrders`));
  }
  async readAccountExposure(accountId:string,observedAt=Date.now()):Promise<OandaAccountExposure> {
    if(!Number.isFinite(observedAt))throw new TypeError("Observation time is invalid");
    const [openTrades,openPositions,pendingOrders]=await Promise.all([
      this.readOpenTrades(accountId),this.readOpenPositions(accountId),this.readPendingOrders(accountId)
    ]);
    return {accountId,observedAt,openTrades,openPositions,pendingOrders};
  }

  async readPricing(accountId: string, instruments: readonly string[]): Promise<OandaPricingSnapshot> {
    if (!Array.isArray(instruments) || instruments.length < 1 || instruments.length > 50 ||
        instruments.some((x) => !/^[A-Z0-9_]{3,32}$/.test(x)) || new Set(instruments).size !== instruments.length) {
      throw new TypeError("Instrument list is invalid");
    }
    const query = new URLSearchParams({ instruments: instruments.join(",") });
    return parsePricing(await this.#get(`/v3/accounts/${safePathId(accountId)}/pricing?${query.toString()}`));
  }
}
