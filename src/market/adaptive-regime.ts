import type {Candle,MarketRegime} from "../contracts/trading.ts";
import type {TradingSystem} from "../risk/system-risk.ts";
export interface RegimePolicy {
 system:TradingSystem;timeframe:string;fastEma:number;slowEma:number;atrPeriod:number;
 efficiencyLookback:number;volatilityLookback:number;minimumBars:number;
 volatilePercentile:number;maximumAtrToPrice:number;
 minimumTrendStrengthAtr:number;minimumEfficiencyRatio:number;
 maximumRangeEfficiencyRatio:number;maximumRangeTrendStrengthAtr:number;
}
export interface RegimeAssessment {
 regime:MarketRegime;direction:"UP"|"DOWN"|"NEUTRAL";
 system:TradingSystem;timeframe:string;barsUsed:number;
 trendStrengthAtr:number|null;efficiencyRatio:number|null;
 atrToPrice:number|null;volatilityPercentile:number|null;
 reasons:string[];ready:boolean;
}
function validBars(bars:readonly Candle[]):boolean{
 if(!Array.isArray(bars)||bars.length<2)return false;
 let prior=-Infinity;
 for(const b of bars){
  if(!b||![b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)||b.time<=prior||b.open<=0||b.high<=0||b.low<=0||b.close<=0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close,b.high)||(b.volume!==undefined&&(!Number.isFinite(b.volume)||b.volume<0)))return false;
  prior=b.time;
 }
 return true;
}
function ema(values:readonly number[],period:number):number{
 const a=2/(period+1);let v=values.slice(0,period).reduce((x,y)=>x+y,0)/period;
 for(const x of values.slice(period))v+=(x-v)*a;return v;
}
function atrAt(bars:readonly Candle[],end:number,period:number):number|null{
 if(end<period)return null;let sum=0;
 for(let i=end-period+1;i<=end;i++){const b=bars[i],prev=bars[i-1];sum+=Math.max(b.high-b.low,Math.abs(b.high-prev.close),Math.abs(b.low-prev.close));}
 return sum/period;
}
function validPolicy(p:RegimePolicy):boolean{
 const ints=[p.fastEma,p.slowEma,p.atrPeriod,p.efficiencyLookback,p.volatilityLookback,p.minimumBars];
 const nums=[p.volatilePercentile,p.maximumAtrToPrice,p.minimumTrendStrengthAtr,p.minimumEfficiencyRatio,p.maximumRangeEfficiencyRatio,p.maximumRangeTrendStrengthAtr];
 return Boolean(p.system&&p.timeframe?.trim())&&ints.every(Number.isInteger)&&p.fastEma>=2&&p.slowEma>p.fastEma&&p.atrPeriod>=2&&p.efficiencyLookback>=2&&p.volatilityLookback>=5&&p.minimumBars>=p.slowEma+p.atrPeriod+2&&nums.every(Number.isFinite)&&p.volatilePercentile>0&&p.volatilePercentile<=1&&p.maximumAtrToPrice>0&&p.minimumTrendStrengthAtr>0&&p.minimumEfficiencyRatio>0&&p.minimumEfficiencyRatio<=1&&p.maximumRangeEfficiencyRatio>=0&&p.maximumRangeEfficiencyRatio<1&&p.maximumRangeTrendStrengthAtr>=0&&p.maximumRangeTrendStrengthAtr<p.minimumTrendStrengthAtr;
}
export function assessAdaptiveRegime(bars:readonly Candle[],p:RegimePolicy):RegimeAssessment{
 const fail=(reason:string):RegimeAssessment=>({regime:"UNKNOWN",direction:"NEUTRAL",system:p?.system??"FOREX",timeframe:p?.timeframe??"",barsUsed:bars?.length??0,trendStrengthAtr:null,efficiencyRatio:null,atrToPrice:null,volatilityPercentile:null,reasons:[reason],ready:false});
 if(!validPolicy(p))return fail("Missing or invalid system/timeframe-specific regime policy");
 if(!validBars(bars))return fail("Bars are malformed, duplicated, out of order or contain invalid OHLCV");
 if(bars.length<p.minimumBars)return fail("Insufficient chronological history for regime assessment");
 const closes=bars.map(b=>b.close),last=closes.at(-1)!;
 const fast=ema(closes.slice(-p.slowEma),p.fastEma),slow=ema(closes.slice(-p.slowEma),p.slowEma);
 const currentAtr=atrAt(bars,bars.length-1,p.atrPeriod);
 if(currentAtr===null||currentAtr<=0||!Number.isFinite(fast)||!Number.isFinite(slow))return fail("Trend or volatility features unavailable");
 const change=Math.abs(last-closes[closes.length-1-p.efficiencyLookback]);
 let path=0;for(let i=closes.length-p.efficiencyLookback;i<closes.length;i++)path+=Math.abs(closes[i]-closes[i-1]);
 const efficiency=path>0?change/path:0;
 const strength=Math.abs(fast-slow)/currentAtr;
 const atrToPrice=currentAtr/last;
 const ratios:number[]=[];
 const start=Math.max(p.atrPeriod+1,bars.length-p.volatilityLookback);
 for(let end=start;end<bars.length;end++){const a=atrAt(bars,end,p.atrPeriod);if(a!==null&&bars[end].close>0)ratios.push(a/bars[end].close);}
 if(ratios.length<5)return fail("Insufficient volatility reference observations");
 const percentile=ratios.filter(v=>v<=atrToPrice).length/ratios.length;
 const direction=fast>slow?"UP":fast<slow?"DOWN":"NEUTRAL";
 let regime:MarketRegime="TRANSITIONAL";const reasons:string[]=[];
 if(percentile>=p.volatilePercentile||atrToPrice>=p.maximumAtrToPrice){regime="VOLATILE";reasons.push("Volatility is elevated relative to this instrument and timeframe policy");}
 else if(strength>=p.minimumTrendStrengthAtr&&efficiency>=p.minimumEfficiencyRatio){regime="TRENDING";reasons.push("Directional separation and path efficiency support a trend regime");}
 else if(efficiency<=p.maximumRangeEfficiencyRatio&&strength<=p.maximumRangeTrendStrengthAtr){regime="RANGING";reasons.push("Low directional efficiency and weak trend separation support a range regime");}
 else reasons.push("Evidence is mixed; classify as transitional and avoid forcing a trend/range label");
 return {regime,direction,system:p.system,timeframe:p.timeframe,barsUsed:bars.length,trendStrengthAtr:strength,efficiencyRatio:efficiency,atrToPrice,volatilityPercentile:percentile,reasons,ready:true};
}
