import { Mt5ReadOnlyClient, type Mt5Timeframe } from "../execution/mt5-readonly-client.ts";
import type { RawQuote } from "./market-data.ts";
import type { MarketDataProvider, OandaGranularity, ProviderCandle } from "./oanda-market-data-provider.ts";

/** MT5 bridge is a read-only source. Only explicitly identified DEMO accounts enter scans. */
export class Mt5MarketDataProvider implements MarketDataProvider {
  readonly providerId: string;
  readonly independenceGroup: string;
  readonly #client: Mt5ReadOnlyClient;
  readonly #accountId: string;
  constructor(options: { baseUrl: string; token: string; accountId: string; providerId?: string; independenceGroup?: string; fetchImpl?: typeof fetch }) {
    if (!/^\d{1,20}$/.test(options.accountId)) throw new TypeError("MT5 account login must be an explicit numeric identity");
    this.#client = new Mt5ReadOnlyClient(options);
    this.#accountId = options.accountId;
    this.providerId = options.providerId ?? "mt5";
    this.independenceGroup = options.independenceGroup ?? "mt5";
  }
  async #assertDemoAccount(): Promise<void> {
    const account = await this.#client.account();
    if (String(account.login) !== this.#accountId) throw new Error("MT5 account identity does not match configured provider account");
    if (account.mode !== "DEMO") throw new Error("MT5 market scanning is restricted to explicitly identified DEMO accounts");
  }
  async quote(accountId: string, instrument: string, now: number): Promise<RawQuote> {
    if (accountId !== this.#accountId || !Number.isFinite(now)) throw new TypeError("MT5 account identity or scan time is invalid");
    await this.#assertDemoAccount();
    const tick = await this.#client.tick(instrument);
    return { providerId: this.providerId, providerGroup: this.independenceGroup, symbol: tick.symbol,
      bid: tick.bid, ask: tick.ask, eventAt: tick.time * 1000, receivedAt: now };
  }
  async candles(instrument: string, granularity: OandaGranularity, count: number): Promise<ProviderCandle[]> {
    if (!Number.isInteger(count) || count < 30 || count > 2000) throw new TypeError("MT5 supports between 30 and 2000 candles per request");
    await this.#assertDemoAccount();
    const timeframe = (granularity === "D" ? "D1" : granularity === "W" ? "W1" : granularity) as Mt5Timeframe;
    const rows = await this.#client.candles(instrument, timeframe, count);
    return rows.map(c => ({ time: c.time * 1000, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume, complete: true }));
  }
}
