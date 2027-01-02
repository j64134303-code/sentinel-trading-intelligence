import type { Candle, Side } from "../contracts/trading.ts";

export interface BacktestConfig {
  initialCapital: number;
  quantity: number;
  commissionBpsPerSide: number;
  slippageBpsPerSide: number;
  maxBarsInTrade?: number;
}

export interface BacktestSignal {
  side: Side;
  stopPrice: number;
  targetPrice: number;
}

export interface BacktestTrade {
  side: Side;
  signalTime: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  grossPnl: number;
  costs: number;
  netPnl: number;
  exitReason: "STOP" | "TARGET" | "TIME_LIMIT" | "END_OF_DATA";
}

export interface BacktestResult {
  initialCapital: number;
  finalCapital: number;
  netPnl: number;
  returnPct: number;
  maxDrawdownPct: number;
  tradeCount: number;
  winRatePct: number;
  profitFactor: number | null;
  trades: BacktestTrade[];
  warnings: string[];
}

export type HistoricalStrategy = (visibleBars: readonly Candle[]) => BacktestSignal | null;

function validBars(bars: readonly Candle[]): boolean {
  if (bars.length < 3) return false;
  let previous = -Infinity;
  return bars.every(bar => {
    const valid = [bar.time, bar.open, bar.high, bar.low, bar.close].every(Number.isFinite) &&
      bar.time > previous && bar.open > 0 && bar.close > 0 &&
      bar.high >= Math.max(bar.open, bar.close, bar.low) &&
      bar.low <= Math.min(bar.open, bar.close, bar.high);
    previous = bar.time;
    return valid;
  });
}

function costs(notional: number, config: BacktestConfig): number {
  return notional * (config.commissionBpsPerSide + config.slippageBpsPerSide) / 10_000;
}

/**
 * Signals are evaluated using only bars closed before the entry bar. Entry is
 * at the next bar open and that same bar is immediately checked for stop,
 * target, gap and time-limit exits. If stop and target both trade inside one
 * candle, the stop is conservatively assumed first. This remains a simplified
 * OHLC simulation; it cannot reconstruct intrabar tick order or liquidity.
 */
export function runChronologicalBacktest(
  bars: readonly Candle[],
  strategy: HistoricalStrategy,
  config: BacktestConfig
): BacktestResult {
  if (!validBars(bars)) throw new Error("Historical candles are invalid or insufficient");
  if (![config.initialCapital, config.quantity, config.commissionBpsPerSide, config.slippageBpsPerSide].every(Number.isFinite) ||
      config.initialCapital <= 0 || config.quantity <= 0 ||
      config.commissionBpsPerSide < 0 || config.slippageBpsPerSide < 0 ||
      (config.maxBarsInTrade !== undefined && (!Number.isInteger(config.maxBarsInTrade) || config.maxBarsInTrade < 1))) {
    throw new Error("Backtest configuration is invalid");
  }

  let capital = config.initialCapital;
  let peak = capital;
  let maxDrawdownPct = 0;
  let position: { signal: BacktestSignal; signalTime: number; entryTime: number; entryPrice: number; barsHeld: number } | null = null;
  const trades: BacktestTrade[] = [];
  const warnings = ["Simulation only: fills, liquidity, gaps and costs are simplified; floating drawdown uses conservative OHLC adverse extremes and cannot reconstruct intrabar order; results do not predict live performance."];

  const closePosition = (bar: Candle, rawExit: number, reason: BacktestTrade["exitReason"]) => {
    if (!position) return;
    const direction = position.signal.side === "LONG" ? 1 : -1;
    const grossPnl = (rawExit - position.entryPrice) * direction * config.quantity;
    const totalCosts = costs(position.entryPrice * config.quantity, config) + costs(rawExit * config.quantity, config);
    const netPnl = grossPnl - totalCosts;
    capital += netPnl;
    trades.push({
      side: position.signal.side, signalTime: position.signalTime, entryTime: position.entryTime,
      exitTime: bar.time, entryPrice: position.entryPrice, exitPrice: rawExit,
      quantity: config.quantity, grossPnl, costs: totalCosts, netPnl, exitReason: reason
    });
    position = null;
  };

  const recordOpenPositionDrawdown = (bar: Candle, adversePrice: number) => {
    if (!position) return;
    const direction = position.signal.side === "LONG" ? 1 : -1;
    const entryCost = costs(position.entryPrice * config.quantity, config);
    const closeEquity = capital + (bar.close - position.entryPrice) * direction * config.quantity -
      entryCost - costs(bar.close * config.quantity, config);
    const adverseEquity = capital + (adversePrice - position.entryPrice) * direction * config.quantity -
      entryCost - costs(adversePrice * config.quantity, config);
    // Close marks establish the equity high-water mark; the adverse OHLC
    // extreme measures intrabar floating drawdown conservatively.
    peak = Math.max(peak, closeEquity);
    if (peak > 0) maxDrawdownPct = Math.max(maxDrawdownPct, (peak - adverseEquity) / peak * 100);
  };

  const evaluatePositionOnBar = (bar: Candle, incrementHoldingBars: boolean) => {
    if (!position) return;
    if (incrementHoldingBars) position.barsHeld++;
    const long = position.signal.side === "LONG";
    const stopGap = long ? bar.open <= position.signal.stopPrice : bar.open >= position.signal.stopPrice;
    const targetGap = long ? bar.open >= position.signal.targetPrice : bar.open <= position.signal.targetPrice;
    const stopTouched = long ? bar.low <= position.signal.stopPrice : bar.high >= position.signal.stopPrice;
    const targetTouched = long ? bar.high >= position.signal.targetPrice : bar.low <= position.signal.targetPrice;
    const timeLimit = config.maxBarsInTrade !== undefined && position.barsHeld >= config.maxBarsInTrade;

    if (stopGap) {
      recordOpenPositionDrawdown(bar, bar.open);
      closePosition(bar, bar.open, "STOP");
    } else if (targetGap) {
      recordOpenPositionDrawdown(bar, bar.open);
      closePosition(bar, bar.open, "TARGET");
    } else if (stopTouched) {
      recordOpenPositionDrawdown(bar, position.signal.stopPrice);
      closePosition(bar, position.signal.stopPrice, "STOP");
    } else if (targetTouched) {
      recordOpenPositionDrawdown(bar, long ? bar.low : bar.high);
      closePosition(bar, position.signal.targetPrice, "TARGET");
    } else if (timeLimit) {
      recordOpenPositionDrawdown(bar, long ? bar.low : bar.high);
      closePosition(bar, bar.close, "TIME_LIMIT");
    } else {
      recordOpenPositionDrawdown(bar, long ? bar.low : bar.high);
    }
  };

  for (let i = 1; i < bars.length; i++) {
    const bar = bars[i]!;
    const positionWasOpenAtBarStart = position !== null;

    if (position) evaluatePositionOnBar(bar, true);

    // A position that existed at this bar's open cannot be replaced after an
    // intrabar exit: doing so would incorrectly grant a second entry at the
    // already-passed open.
    if (!positionWasOpenAtBarStart && !position) {
      const visible = bars.slice(0, i);
      const signal = strategy(visible);
      if (signal) {
        const signalClose = bars[i - 1]!.close;
        const validSignal = Number.isFinite(signal.stopPrice) && Number.isFinite(signal.targetPrice) &&
          (signal.side === "LONG" ? signal.stopPrice < signalClose && signal.targetPrice > signalClose :
            signal.stopPrice > signalClose && signal.targetPrice < signalClose);
        if (validSignal) {
          const entryPrice = bar.open;
          const validAtEntry = signal.side === "LONG"
            ? signal.stopPrice < entryPrice && signal.targetPrice > entryPrice
            : signal.stopPrice > entryPrice && signal.targetPrice < entryPrice;
          if (validAtEntry) {
            position = { signal, signalTime: bars[i - 1]!.time, entryTime: bar.time, entryPrice, barsHeld: 1 };
            evaluatePositionOnBar(bar, false);
          }
        }
      }
    }

    peak = Math.max(peak, capital);
    if (peak > 0) maxDrawdownPct = Math.max(maxDrawdownPct, (peak - capital) / peak * 100);
  }

  if (position) closePosition(bars[bars.length - 1]!, bars[bars.length - 1]!.close, "END_OF_DATA");
  peak = Math.max(peak, capital);
  if (peak > 0) maxDrawdownPct = Math.max(maxDrawdownPct, (peak - capital) / peak * 100);
  const wins = trades.filter(trade => trade.netPnl > 0).length;
  const grossWins = trades.filter(trade => trade.netPnl > 0).reduce((sum, trade) => sum + trade.netPnl, 0);
  const grossLosses = Math.abs(trades.filter(trade => trade.netPnl < 0).reduce((sum, trade) => sum + trade.netPnl, 0));
  const netPnl = capital - config.initialCapital;
  return {
    initialCapital: config.initialCapital, finalCapital: capital, netPnl,
    returnPct: netPnl / config.initialCapital * 100, maxDrawdownPct,
    tradeCount: trades.length, winRatePct: trades.length ? wins / trades.length * 100 : 0,
    profitFactor: grossLosses > 0 ? grossWins / grossLosses : grossWins > 0 ? null : 0,
    trades, warnings
  };
}
