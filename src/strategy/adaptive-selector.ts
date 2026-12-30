import type {TradingSystem} from "../risk/system-risk.ts";
import type {MarketRegime} from "../contracts/trading.ts";
export interface StrategyCandidate {
 id:string;version:string;system:TradingSystem;approved:boolean;enabled:boolean;
 supportedRegimes:MarketRegime[];supportedTimeframes:string[];supportedHoldingPeriodsSeconds:number[];
 outOfSampleTrades:number;outOfSampleExpectancyR:number;profitFactor:number;
 maxDrawdownPct:number;recentForwardExpectancyR:number;calibrationScore:number;
 estimatedNetEdgeBps:number;estimatedCostBps:number;currentSignalAgreement:number;
 correlationToActiveStrategies:number;lastValidatedAt:number;
}
export interface StrategySelectionPolicy {
 now:number;maxValidationAgeMs:number;minOutOfSampleTrades:number;
 minExpectancyR:number;minProfitFactor:number;maxDrawdownPct:number;
 minCalibrationScore:number;minSignalAgreement:number;maxCorrelation:number;
 minNetEdgeBps:number;minEdgeToCostRatio:number;maxCandidates:number;
}
export interface StrategySelection {
 verdict:"SELECT_FOR_REVIEW"|"WAIT"|"BLOCK";
 selected: {id:string;version:string;score:number}|null;
 ranked:Array<{id:string;version:string;score:number;reasons:string[]}>;
 rejected:Array<{id:string;version:string;reasons:string[]}>;
 reasons:string[];orderSubmitted:false;
}
const finite=(x:number)=>Number.isFinite(x);
export function selectAdaptiveStrategy(system:TradingSystem,regime:MarketRegime,timeframe:string,candidates:StrategyCandidate[],p:StrategySelectionPolicy,holdingPeriodSeconds?:number):StrategySelection{
 const reasons:string[]=[];const rejected:StrategySelection["rejected"]=[];
 const done=(verdict:StrategySelection["verdict"],ranked:StrategySelection["ranked"]=[],selected:StrategySelection["selected"]=null):StrategySelection=>({verdict,selected,ranked,rejected,reasons:[...new Set(reasons)],orderSubmitted:false});
 const pv=Object.values(p);
 if(!Array.isArray(candidates)||candidates.length>p.maxCandidates||!Number.isInteger(p.maxCandidates)||p.maxCandidates<1||!pv.every(finite)||p.now<=0||p.maxValidationAgeMs<=0||p.minOutOfSampleTrades<1||p.minProfitFactor<=1||p.maxDrawdownPct<=0||p.minCalibrationScore<0||p.minCalibrationScore>1||p.minSignalAgreement<0||p.minSignalAgreement>1||p.maxCorrelation<0||p.maxCorrelation>1||p.minEdgeToCostRatio<=0||!timeframe||!system||!regime){
  reasons.push("Strategy selection inputs or protected policy are invalid");return done("BLOCK");
 }
 const eligible:{id:string;version:string;score:number;reasons:string[]}[]=[];
 const seen=new Set<string>();
 const identityCounts=new Map<string,number>();
 for(const item of candidates){const k=item.id+"@"+item.version;identityCounts.set(k,(identityCounts.get(k)??0)+1);}
 for(const c of candidates){
  const why:string[]=[];const key=c.id+"@"+c.version;
  if(!c.id?.trim()||!c.version?.trim()||seen.has(key)||(identityCounts.get(key)??0)>1){why.push("Missing or duplicate strategy identity");}
  seen.add(key);
  const vals=[c.outOfSampleTrades,c.outOfSampleExpectancyR,c.profitFactor,c.maxDrawdownPct,c.recentForwardExpectancyR,c.calibrationScore,c.estimatedNetEdgeBps,c.estimatedCostBps,c.currentSignalAgreement,c.correlationToActiveStrategies,c.lastValidatedAt];
  if(!vals.every(finite)||c.lastValidatedAt>p.now||p.now-c.lastValidatedAt>p.maxValidationAgeMs||c.outOfSampleTrades<0||c.profitFactor<0||c.maxDrawdownPct<0||c.calibrationScore<0||c.calibrationScore>1||c.currentSignalAgreement<0||c.currentSignalAgreement>1||Math.abs(c.correlationToActiveStrategies)>1||c.estimatedCostBps<0){why.push("Malformed, stale or out-of-range validation evidence");}
  if(c.system!==system)why.push("Strategy belongs to a different trading system");
  if(!c.enabled||!c.approved)why.push("Strategy is not approved and enabled");
  if(!Array.isArray(c.supportedHoldingPeriodsSeconds)||c.supportedHoldingPeriodsSeconds.some(v=>!Number.isInteger(v)||v<60)|| (holdingPeriodSeconds!==undefined&&(!Number.isInteger(holdingPeriodSeconds)||holdingPeriodSeconds<60||!c.supportedHoldingPeriodsSeconds.includes(holdingPeriodSeconds))))why.push("Strategy is not validated for the exact requested holding period");\n  if(!c.supportedRegimes.includes(regime)||!c.supportedTimeframes.includes(timeframe))why.push("Current regime or timeframe is outside the strategy's tested scope");
  if(c.outOfSampleTrades<p.minOutOfSampleTrades||c.outOfSampleExpectancyR<=p.minExpectancyR)why.push("Insufficient or non-positive out-of-sample expectancy");
  if(c.profitFactor<p.minProfitFactor)why.push("Profit factor below policy");
  if(c.maxDrawdownPct>p.maxDrawdownPct)why.push("Historical drawdown exceeds policy");
  if(c.recentForwardExpectancyR<0)why.push("Recent forward performance has deteriorated");
  if(c.calibrationScore<p.minCalibrationScore)why.push("Forecast calibration below policy");
  if(c.currentSignalAgreement<p.minSignalAgreement)why.push("Current independent signal agreement below policy");
  if(Math.abs(c.correlationToActiveStrategies)>p.maxCorrelation)why.push("Too correlated with active strategies; diversification benefit not assumed");
  const ratio=c.estimatedCostBps>0?c.estimatedNetEdgeBps/c.estimatedCostBps:(c.estimatedNetEdgeBps>0?Infinity:0);
  if(c.estimatedNetEdgeBps<p.minNetEdgeBps||ratio<p.minEdgeToCostRatio)why.push("Net edge does not sufficiently exceed estimated costs");
  if(why.length)rejected.push({id:c.id,version:c.version,reasons:why});
  else {
   const score= c.outOfSampleExpectancyR*20+Math.min(c.profitFactor,3)*8-Math.min(c.maxDrawdownPct,100)*0.8+c.calibrationScore*10+c.currentSignalAgreement*10+Math.min(c.estimatedNetEdgeBps,100)*0.1-Math.abs(c.correlationToActiveStrategies)*5;
   eligible.push({id:c.id,version:c.version,score,reasons:["Passed system, regime, timeframe, validation, calibration, correlation and net-edge gates"]});
  }
 }
 if(!eligible.length){reasons.push("No strategy passed all system-specific evidence gates; stay out");return done("WAIT");}
 eligible.sort((a,b)=>b.score-a.score);
 if(eligible.length>1&&Math.abs(eligible[0].score-eligible[1].score)<0.000001){reasons.push("Top strategies are tied; do not force a selection");return done("WAIT",eligible);}
 return done("SELECT_FOR_REVIEW",eligible,{id:eligible[0].id,version:eligible[0].version,score:eligible[0].score});
}
