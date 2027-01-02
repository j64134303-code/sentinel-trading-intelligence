export interface PerformanceTrade {
  id: string;
  entryTime: number;
  exitTime: number;
  grossPnl: number;
  costs: number;
  netPnl: number;
}
export interface PerformanceBenchmark {
  id: string;
  /** Benchmark total return over exactly the same evaluation window, in percent. */
  returnPct: number;
}
export interface PerformancePolicy {
  minimumTrades: number;
  maximumTrades: number;
  minimumEquity: number;
  maxDrawdownPct: number;
}
export interface StrategyPerformanceInput {
  initialEquity: number;
  trades: readonly PerformanceTrade[];
  benchmark?: PerformanceBenchmark;
  policy: PerformancePolicy;
}
export interface StrategyPerformanceReport {
  status: "PASS" | "FAIL" | "INCONCLUSIVE";
  tradeCount: number;
  grossPnl: number;
  totalCosts: number;
  netPnl: number;
  netReturnPct: number;
  maxDrawdownPct: number;
  winRatePct: number;
  winRateWilson95Pct: { lower: number; upper: number } | null;
  averageWin: number;
  averageLoss: number;
  expectancyPerTrade: number;
  profitFactor: number | null;
  payoffRatio: number | null;
  sharpePerTrade: number | null;
  sortinoPerTrade: number | null;
  benchmark: { id: string; returnPct: number; excessReturnPct: number } | null;
  reasons: string[];
  limitations: string[];
  isTradeInstruction: false;
}
function finite(n: number): boolean { return Number.isFinite(n); }
function median(values: number[]): number { const a=[...values].sort((x,y)=>x-y); const m=Math.floor(a.length/2); return a.length%2?a[m]:(a[m-1]+a[m])/2; }
function wilson(wins: number, n: number): {lower:number;upper:number} {
  const z=1.959963984540054, p=wins/n, d=1+z*z/n;
  const center=(p+z*z/(2*n))/d;
  const half=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;
  return {lower:Math.max(0,(center-half)*100),upper:Math.min(100,(center+half)*100)};
}
/**
 * Auditable, trade-level performance summary. Sharpe and Sortino are per-trade
 * diagnostics, not annualized ratios; no annualization is valid without a
 * defined sampling interval and point-in-time equity return series.
 */
export function assessStrategyPerformance(input: StrategyPerformanceInput): StrategyPerformanceReport {
  const reasons:string[]=[];
  const limitations=[
    "Trade-level Sharpe and Sortino are not annualized and are not directly comparable across different holding periods.",
    "Maximum drawdown here is calculated from sequential closed-trade equity only; it does not capture intratrade floating losses. Use the candle-level backtest drawdown or reconciled account-equity series for that.",
    "No confidence interval is provided for expectancy, profit factor or drawdown.",
    "Results inherit the quality of fills, fees, funding, borrow, financing, taxes and market data in the source trades.",
    "A benchmark comparison is valid only when benchmark and strategy use the same evaluation window, currency and cash-flow convention.",
    "This report is descriptive evidence, not proof of future profitability or live execution readiness."
  ];
  const empty=():StrategyPerformanceReport=>({status:"FAIL",tradeCount:0,grossPnl:0,totalCosts:0,netPnl:0,netReturnPct:0,maxDrawdownPct:0,winRatePct:0,winRateWilson95Pct:null,averageWin:0,averageLoss:0,expectancyPerTrade:0,profitFactor:null,payoffRatio:null,sharpePerTrade:null,sortinoPerTrade:null,benchmark:null,reasons:[...new Set(reasons)],limitations,isTradeInstruction:false});
  if(!input||typeof input!=="object"||!input.policy||!finite(input.initialEquity)||input.initialEquity<=0||
    !Number.isInteger(input.policy.minimumTrades)||input.policy.minimumTrades<1||
    !Number.isInteger(input.policy.maximumTrades)||input.policy.maximumTrades<input.policy.minimumTrades||
    !finite(input.policy.minimumEquity)||input.policy.minimumEquity<=0||
    !finite(input.policy.maxDrawdownPct)||input.policy.maxDrawdownPct<=0||input.policy.maxDrawdownPct>100||
    !Array.isArray(input.trades)||input.trades.length>input.policy.maximumTrades){
    reasons.push("Performance input or policy is invalid or exceeds configured limits");return empty();
  }
  if(input.initialEquity<input.policy.minimumEquity){reasons.push("Initial equity is below the reporting policy minimum");return empty();}
  const ids=new Set<string>(); let previousExit=-Infinity;
  for(const t of input.trades){
    if(!t||typeof t!=="object"||typeof t.id!=="string"||!t.id.trim()||ids.has(t.id)||
      !finite(t.entryTime)||!finite(t.exitTime)||t.exitTime<=t.entryTime||t.entryTime<previousExit||
      !finite(t.grossPnl)||!finite(t.costs)||t.costs<0||!finite(t.netPnl)||
      Math.abs((t.grossPnl-t.costs)-t.netPnl)>Math.max(1e-8,Math.abs(t.netPnl)*1e-10)){
      reasons.push("Trade history contains duplicate IDs, invalid chronology or inconsistent P&L");return empty();
    }
    ids.add(t.id);previousExit=t.exitTime;
  }
  let gross=0,costs=0,net=0,peak=input.initialEquity,maxDd=0;
  const wins:number[]=[],losses:number[]=[],returns:number[]=[];
  for(const t of input.trades){
    gross+=t.grossPnl;costs+=t.costs;net+=t.netPnl;
    if(t.netPnl>0)wins.push(t.netPnl); else if(t.netPnl<0)losses.push(Math.abs(t.netPnl));
    returns.push(t.netPnl/input.initialEquity);
    const equity=input.initialEquity+net;
    peak=Math.max(peak,equity);
    if(peak>0)maxDd=Math.max(maxDd,(peak-equity)/peak*100);
    if(![gross,costs,net,equity,maxDd].every(finite)){reasons.push("Performance arithmetic overflowed");return empty();}
  }
  const n=input.trades.length, winRate=n?wins.length/n*100:0;
  const averageWin=wins.length?wins.reduce((a,b)=>a+b,0)/wins.length:0;
  const averageLoss=losses.length?losses.reduce((a,b)=>a+b,0)/losses.length:0;
  const expectancy=n?net/n:0, grossWins=wins.reduce((a,b)=>a+b,0),grossLoss=losses.reduce((a,b)=>a+b,0);
  const profitFactor=grossLoss>0?grossWins/grossLoss:grossWins>0?null:0;
  const payoffRatio=averageLoss>0?averageWin/averageLoss:null;
  const mean=n?returns.reduce((a,b)=>a+b,0)/n:0;
  const variance=n>1?returns.reduce((s,x)=>s+(x-mean)**2,0)/(n-1):0;
  const downside=returns.filter(x=>x<0);
  const downsideDeviation=downside.length?Math.sqrt(downside.reduce((s,x)=>s+x*x,0)/n):0;
  const sharpe=n>1&&variance>0?mean/Math.sqrt(variance):null;
  const sortino=n>1&&downsideDeviation>0?mean/downsideDeviation:null;
  let benchmark:null|{id:string;returnPct:number;excessReturnPct:number}=null;
  if(input.benchmark!==undefined){
    if(!input.benchmark||typeof input.benchmark.id!=="string"||!input.benchmark.id.trim()||!finite(input.benchmark.returnPct)){
      reasons.push("Benchmark evidence is malformed");return empty();
    }
    benchmark={id:input.benchmark.id,returnPct:input.benchmark.returnPct,excessReturnPct:net/input.initialEquity*100-input.benchmark.returnPct};
  }
  if(n<input.policy.minimumTrades)reasons.push("Insufficient trade sample for the configured assessment");
  if(maxDd>input.policy.maxDrawdownPct)reasons.push("Observed drawdown exceeds the configured risk threshold");
  const status=n<input.policy.minimumTrades?"INCONCLUSIVE":reasons.length?"FAIL":"PASS";
  return {status,tradeCount:n,grossPnl:gross,totalCosts:costs,netPnl:net,netReturnPct:net/input.initialEquity*100,maxDrawdownPct:maxDd,winRatePct:winRate,winRateWilson95Pct:n?wilson(wins.length,n):null,averageWin,averageLoss,expectancyPerTrade:expectancy,profitFactor,payoffRatio,sharpePerTrade:sharpe,sortinoPerTrade:sortino,benchmark,reasons,limitations,isTradeInstruction:false};
}
