import type { Candle } from "../contracts/trading.ts";
import { runChronologicalBacktest, type BacktestConfig, type BacktestResult, type HistoricalStrategy } from "./chronological-engine.ts";

export interface WalkForwardConfig {
  trainingBars: number;
  testBars: number;
  stepBars: number;
  minimumTradesPerFold: number;
  minimumFolds: number;
  minimumProfitableFoldPct: number;
  maximumMedianDrawdownPct: number;
}

export interface WalkForwardFold {
  index: number;
  trainStart: number;
  trainEnd: number;
  testStart: number;
  testEnd: number;
  result: BacktestResult;
  sufficientTrades: boolean;
}

export interface WalkForwardReport {
  status: "PASS" | "FAIL" | "INCONCLUSIVE";
  folds: WalkForwardFold[];
  profitableFoldPct: number;
  medianDrawdownPct: number;
  totalTrades: number;
  reasons: string[];
}

/**
 * Runs a fixed strategy over sequential, non-overlapping test windows.
 * The trainer receives only each fold's past training data; the returned strategy is evaluated on the following held-out window.
 * This runner deliberately does not optimize parameters on test folds.
 */
export function runWalkForwardValidation(
  bars: readonly Candle[],
  trainStrategy: (trainingBars: readonly Candle[], foldIndex: number) => HistoricalStrategy,
  backtest: BacktestConfig,
  config: WalkForwardConfig
): WalkForwardReport {
  const values = [
    config.trainingBars, config.testBars, config.stepBars,
    config.minimumTradesPerFold, config.minimumFolds,
    config.minimumProfitableFoldPct, config.maximumMedianDrawdownPct
  ];
  if (!values.every(Number.isFinite) ||
      !Number.isInteger(config.trainingBars) || config.trainingBars < 3 ||
      !Number.isInteger(config.testBars) || config.testBars < 3 ||
      !Number.isInteger(config.stepBars) || config.stepBars < config.testBars ||
      !Number.isInteger(config.minimumTradesPerFold) || config.minimumTradesPerFold < 0 ||
      !Number.isInteger(config.minimumFolds) || config.minimumFolds < 1 ||
      config.minimumProfitableFoldPct < 0 || config.minimumProfitableFoldPct > 100 ||
      config.maximumMedianDrawdownPct < 0) {
    throw new Error("Walk-forward configuration is invalid; stepBars must be at least testBars so held-out windows do not overlap");
  }

  const folds: WalkForwardFold[] = [];
  let testStart = config.trainingBars;
  while (testStart + config.testBars <= bars.length) {
    const testEnd = testStart + config.testBars;
    const trainingWindow = bars.slice(0, testStart);
    // Keep the complete past available for indicator warm-up, but gate the
    // strategy until the first held-out bar so no training-period trade counts.
    const testWindowWithWarmup = bars.slice(0, testEnd);
    const trainedStrategy = trainStrategy(trainingWindow, folds.length + 1);
    const foldStrategy: HistoricalStrategy = visibleBars =>
      visibleBars.length < testStart ? null : trainedStrategy(visibleBars);
    const result = runChronologicalBacktest(testWindowWithWarmup, foldStrategy, backtest);
    folds.push({
      index: folds.length + 1,
      trainStart: 0,
      trainEnd: testStart - 1,
      testStart,
      testEnd: testEnd - 1,
      result,
      sufficientTrades: result.tradeCount >= config.minimumTradesPerFold
    });
    testStart += config.stepBars;
  }

  const reasons: string[] = [];
  if (folds.length < config.minimumFolds) {
    reasons.push("Insufficient walk-forward folds for a meaningful assessment");
  }
  const sufficient = folds.filter(fold => fold.sufficientTrades);
  if (sufficient.length !== folds.length) {
    reasons.push("One or more folds have too few trades");
  }
  const profitableFoldPct = sufficient.length
    ? sufficient.filter(fold => fold.result.netPnl > 0).length / sufficient.length * 100
    : 0;
  const drawdowns = sufficient.map(fold => fold.result.maxDrawdownPct).sort((a, b) => a - b);
  const medianDrawdownPct = drawdowns.length
    ? drawdowns.length % 2
      ? drawdowns[Math.floor(drawdowns.length / 2)]
      : (drawdowns[drawdowns.length / 2 - 1] + drawdowns[drawdowns.length / 2]) / 2
    : 0;
  const totalTrades = folds.reduce((sum, fold) => sum + fold.result.tradeCount, 0);

  if (sufficient.length && profitableFoldPct < config.minimumProfitableFoldPct) {
    reasons.push("Profitable-fold rate is below the configured research threshold");
  }
  if (sufficient.length && medianDrawdownPct > config.maximumMedianDrawdownPct) {
    reasons.push("Median fold drawdown exceeds the configured research threshold");
  }

  let status: WalkForwardReport["status"] = "PASS";
  if (folds.length < config.minimumFolds || sufficient.length !== folds.length) status = "INCONCLUSIVE";
  else if (reasons.length) status = "FAIL";
  return { status, folds, profitableFoldPct, medianDrawdownPct, totalTrades, reasons };
}

export interface SensitivityCase<T> {
  id: string;
  parameters: T;
}

export interface SensitivityResult<T> {
  id: string;
  parameters: T;
  result: BacktestResult;
}

/**
 * Evaluates caller-supplied neighbouring parameter sets on the same fixed
 * window. This measures fragility; it does not select a winning parameter.
 */
export function evaluateParameterSensitivity<T>(
  bars: readonly Candle[],
  cases: readonly SensitivityCase<T>[],
  strategyFactory: (parameters: T) => HistoricalStrategy,
  backtest: BacktestConfig
): SensitivityResult<T>[] {
  if (!cases.length) throw new Error("At least one sensitivity case is required");
  const ids = new Set<string>();
  return cases.map(item => {
    if (!item.id.trim() || ids.has(item.id)) throw new Error("Sensitivity case IDs must be unique and non-empty");
    ids.add(item.id);
    return {
      id: item.id,
      parameters: item.parameters,
      result: runChronologicalBacktest(bars, strategyFactory(item.parameters), backtest)
    };
  });
}
