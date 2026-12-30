export type VenueMarketModel = "CENTRAL_LIMIT_ORDER_BOOK" | "OTC_QUOTE_STREAM" | "AUCTION_MARKET" | "DEALER_MARKET";
export type AggressorSide = "BUY" | "SELL" | "UNKNOWN";
export type BookEventAction = "ADD" | "CANCEL" | "EXECUTE";

export interface BookLevel { price:number; size:number }
export interface MarketTrade { id:string; price:number; size:number; aggressor:AggressorSide; at:number }
export interface BookEvent { id:string; action:BookEventAction; at:number; orderId?:string }
export interface MicrostructureSnapshot {
  venue:string;
  symbol:string;
  model:VenueMarketModel;
  observedAt:number;
  receivedAt:number;
  now:number;
  sequenceStart?:number;
  sequenceEnd?:number;
  previousSequenceEnd?:number;
  bid:number;
  ask:number;
  bids?:BookLevel[];
  asks?:BookLevel[];
  trades?:MarketTrade[];
  events?:BookEvent[];
  referenceMid?:number;
  referenceObservedAt?:number;
  referenceSourceGroup?:string;
  venueSourceGroup?:string;
  intendedOrderNotionalUsd?:number;
  quoteCurrencyToUsdRate?:number;
}
export interface MicrostructurePolicy {
  maxAgeMs:number;
  maxReceiveLagMs:number;
  maxSpreadBps:number;
  minimumDepthUsd:number;
  maxDepthParticipationPct:number;
  maxCrossVenueDivergenceBps:number;
  maxCancelToAddRatio:number;
  levelsToMeasure:number;
  minimumTradesForFlow:number;
}
export interface MicrostructureFinding { severity:"BLOCK"|"CAUTION"; code:string; message:string }
export interface MicrostructureAssessment {
  status:"READY"|"CAUTION"|"WAIT"|"BLOCK";
  marketModel:VenueMarketModel|null;
  spreadBps:number|null;
  topDepthUsd:number|null;
  depthParticipationPct:number|null;
  depthImbalance:number|null;
  microprice:number|null;
  tradeFlowImbalance:number|null;
  referenceDivergenceBps:number|null;
  cancelToAddRatio:number|null;
  centralizedBookAvailable:boolean;
  findings:MicrostructureFinding[];
  readyForOpportunityReview:boolean;
  orderAuthorised:false;
}
const finite=(v:number)=>Number.isFinite(v);
const validSide=(levels:BookLevel[]|undefined,side:"BID"|"ASK"):boolean=>{
 if(!Array.isArray(levels)||levels.length===0||levels.length>500)return false;
 for(let i=0;i<levels.length;i++){
  const x=levels[i];
  if(!x||!finite(x.price)||!finite(x.size)||x.price<=0||x.size<=0)return false;
  if(i>0&&(side==="BID"?levels[i-1].price<x.price:levels[i-1].price>x.price))return false;
 }
 return true;
};
function blocked(model:VenueMarketModel|null,findings:MicrostructureFinding[],book=false):MicrostructureAssessment{
 return {status:"BLOCK",marketModel:model,spreadBps:null,topDepthUsd:null,depthParticipationPct:null,depthImbalance:null,microprice:null,tradeFlowImbalance:null,referenceDivergenceBps:null,cancelToAddRatio:null,centralizedBookAvailable:book,findings,readyForOpportunityReview:false,orderAuthorised:false};
}
export function assessMicrostructure(s:MicrostructureSnapshot,p:MicrostructurePolicy):MicrostructureAssessment{
 const findings:MicrostructureFinding[]=[];
 if(!s||!p)return blocked(null,[{severity:"BLOCK",code:"MISSING_INPUT",message:"Microstructure snapshot and policy are required"}]);
 const models:VenueMarketModel[]=["CENTRAL_LIMIT_ORDER_BOOK","OTC_QUOTE_STREAM","AUCTION_MARKET","DEALER_MARKET"];
 if(!models.includes(s.model)||typeof s.venue!=="string"||!s.venue.trim()||typeof s.symbol!=="string"||!s.symbol.trim())return blocked(null,[{severity:"BLOCK",code:"IDENTITY_INVALID",message:"Venue, symbol and a supported market model are required"}]);
 if(!finite(s.now)||!finite(s.observedAt)||!finite(s.receivedAt)||s.observedAt>s.receivedAt||s.receivedAt>s.now)return blocked(s.model,[{severity:"BLOCK",code:"TIMESTAMP_INVALID",message:"Event, receive and assessment timestamps are inconsistent"}]);
 if(!finite(p.maxAgeMs)||p.maxAgeMs<=0||!finite(p.maxReceiveLagMs)||p.maxReceiveLagMs<0||!finite(p.maxSpreadBps)||p.maxSpreadBps<=0||!finite(p.minimumDepthUsd)||p.minimumDepthUsd<0||!finite(p.maxDepthParticipationPct)||p.maxDepthParticipationPct<=0||p.maxDepthParticipationPct>100||!finite(p.maxCrossVenueDivergenceBps)||p.maxCrossVenueDivergenceBps<0||!finite(p.maxCancelToAddRatio)||p.maxCancelToAddRatio<0||!Number.isInteger(p.levelsToMeasure)||p.levelsToMeasure<1||p.levelsToMeasure>100||!Number.isInteger(p.minimumTradesForFlow)||p.minimumTradesForFlow<1)return blocked(s.model,[{severity:"BLOCK",code:"POLICY_INVALID",message:"Microstructure policy contains invalid thresholds"}]);
 if(s.now-s.observedAt>p.maxAgeMs)return blocked(s.model,[{severity:"BLOCK",code:"STALE_SNAPSHOT",message:"Market observation is stale"}]);
 if(s.now-s.receivedAt>p.maxReceiveLagMs)return blocked(s.model,[{severity:"BLOCK",code:"RECEIVE_LAG",message:"Market data arrived outside the permitted latency budget"}]);
 if(!finite(s.bid)||!finite(s.ask)||s.bid<=0||s.ask<=0||s.bid>s.ask)return blocked(s.model,[{severity:"BLOCK",code:"QUOTE_INVALID",message:"Bid and ask are invalid or crossed"}]);
 const mid=(s.bid+s.ask)/2,spreadBps=(s.ask-s.bid)/mid*10_000;
 if(spreadBps>p.maxSpreadBps)return blocked(s.model,[{severity:"BLOCK",code:"SPREAD_TOO_WIDE",message:"Bid-ask spread exceeds policy"}]);
 let centralizedBookAvailable=false,topDepthUsd:number|null=null,depthParticipationPct:number|null=null,depthImbalance:number|null=null,microprice:number|null=null;
 if(s.model==="CENTRAL_LIMIT_ORDER_BOOK"||s.model==="AUCTION_MARKET"){
  if(!validSide(s.bids,"BID")||!validSide(s.asks,"ASK"))return blocked(s.model,[{severity:"BLOCK",code:"BOOK_INVALID",message:"Required order-book sides are missing, malformed, unsorted or oversized"}]);
  const bids=s.bids!,asks=s.asks!;
  if(bids[0].price>=asks[0].price)return blocked(s.model,[{severity:"BLOCK",code:"BOOK_CROSSED",message:"Best bid is locked or crossed against best ask"}],true);
  if(bids[0].price!==s.bid||asks[0].price!==s.ask)return blocked(s.model,[{severity:"BLOCK",code:"QUOTE_BOOK_MISMATCH",message:"Top quote does not match the order-book best prices"}],true);
  if(s.sequenceStart===undefined||s.sequenceEnd===undefined||s.previousSequenceEnd===undefined)return blocked(s.model,[{severity:"BLOCK",code:"SEQUENCE_MISSING",message:"A sequenced order-book feed requires a complete sequence range and previous sequence"}],true);
  if(s.sequenceStart!==undefined||s.sequenceEnd!==undefined||s.previousSequenceEnd!==undefined){
   if(!finite(s.sequenceStart??NaN)||!finite(s.sequenceEnd??NaN)||!Number.isInteger(s.sequenceStart)||!Number.isInteger(s.sequenceEnd)||s.sequenceStart!>s.sequenceEnd!)return blocked(s.model,[{severity:"BLOCK",code:"SEQUENCE_INVALID",message:"Order-book sequence range is invalid"}],true);
   if(s.previousSequenceEnd!==undefined&&s.sequenceStart!==s.previousSequenceEnd+1)return blocked(s.model,[{severity:"BLOCK",code:"SEQUENCE_GAP",message:"Order-book update sequence is discontinuous; a fresh snapshot is required"}],true);
  }
  const depth=(levels:BookLevel[])=>levels.slice(0,p.levelsToMeasure).reduce((sum,x)=>sum+x.price*x.size,0);
  if(!finite(s.quoteCurrencyToUsdRate??NaN)||(s.quoteCurrencyToUsdRate??0)<=0)return blocked(s.model,[{severity:"BLOCK",code:"DEPTH_FX_CONVERSION_MISSING",message:"Verified quote-currency-to-USD conversion is required to compare depth across instruments"}],true);
  const bidDepth=depth(bids),askDepth=depth(asks);topDepthUsd=(bidDepth+askDepth)*s.quoteCurrencyToUsdRate!;
  if(!finite(topDepthUsd)||topDepthUsd<p.minimumDepthUsd)return blocked(s.model,[{severity:"BLOCK",code:"INSUFFICIENT_DEPTH",message:"Visible order-book depth is below policy"}],true);
  if(s.intendedOrderNotionalUsd!==undefined){if(!finite(s.intendedOrderNotionalUsd)||s.intendedOrderNotionalUsd<=0)return blocked(s.model,[{severity:"BLOCK",code:"ORDER_NOTIONAL_INVALID",message:"Intended order notional must be positive and finite"}],true);depthParticipationPct=s.intendedOrderNotionalUsd/topDepthUsd*100;if(depthParticipationPct>p.maxDepthParticipationPct)return blocked(s.model,[{severity:"BLOCK",code:"DEPTH_PARTICIPATION",message:"Intended order size exceeds the permitted share of visible depth"}],true);}else findings.push({severity:"CAUTION",code:"ORDER_SIZE_NOT_PROVIDED",message:"Depth is measured, but order-size participation cannot be assessed without intended order notional"});
  depthImbalance=(bidDepth-askDepth)/(bidDepth+askDepth);
  const bidSize=bids.slice(0,p.levelsToMeasure).reduce((sum,x)=>sum+x.size,0),askSize=asks.slice(0,p.levelsToMeasure).reduce((sum,x)=>sum+x.size,0);
  microprice=(s.ask*bidSize+s.bid*askSize)/(bidSize+askSize);
  centralizedBookAvailable=true;
 } else if(s.bids!==undefined||s.asks!==undefined){
  return blocked(s.model,[{severity:"BLOCK",code:"MODEL_BOOK_MISMATCH",message:"OTC quote-stream and dealer models must not pretend to expose a consolidated central order book"}]);
 }
 let tradeFlowImbalance:number|null=null;
 if(s.trades!==undefined){
  if(!Array.isArray(s.trades)||s.trades.length>10000)return blocked(s.model,[{severity:"BLOCK",code:"TRADES_INVALID",message:"Trade tape is malformed or exceeds the bounded input size"}],centralizedBookAvailable);
  const ids=new Set<string>();let buy=0,sell=0;
  for(const t of s.trades){
   if(!t||typeof t.id!=="string"||!t.id.trim()||ids.has(t.id)||!finite(t.price)||t.price<=0||!finite(t.size)||t.size<=0||!finite(t.at)||t.at>s.now||t.at<s.observedAt||!["BUY","SELL","UNKNOWN"].includes(t.aggressor))return blocked(s.model,[{severity:"BLOCK",code:"TRADE_TAPE_INVALID",message:"Trade tape contains duplicate IDs, invalid values or out-of-window events"}],centralizedBookAvailable);
   ids.add(t.id);if(t.aggressor==="BUY")buy+=t.price*t.size;else if(t.aggressor==="SELL")sell+=t.price*t.size;
  }
  if(buy+sell>0)tradeFlowImbalance=(buy-sell)/(buy+sell);
  if(buy+sell>0&&s.trades.filter(t=>t.aggressor!=="UNKNOWN").length<p.minimumTradesForFlow)findings.push({severity:"CAUTION",code:"THIN_TRADE_FLOW",message:"Too few aggressor-classified trades for reliable trade-flow imbalance"});
 }
 if(s.referenceMid!==undefined){
  if(!finite(s.referenceMid)||s.referenceMid<=0||!finite(s.referenceObservedAt??NaN)||s.referenceObservedAt!>s.now||s.now-s.referenceObservedAt!>p.maxAgeMs||!s.referenceSourceGroup?.trim()||!s.venueSourceGroup?.trim()||s.referenceSourceGroup===s.venueSourceGroup)return blocked(s.model,[{severity:"BLOCK",code:"REFERENCE_INVALID",message:"Reference price requires a fresh timestamp and independently verified source group"}],centralizedBookAvailable);
  const divergence=Math.abs(mid-s.referenceMid)/((mid+s.referenceMid)/2)*10_000;
  if(divergence>p.maxCrossVenueDivergenceBps)return blocked(s.model,[{severity:"BLOCK",code:"REFERENCE_DIVERGENCE",message:"Reference price divergence exceeds policy"}],centralizedBookAvailable);
 }
 const referenceDivergenceBps=s.referenceMid===undefined?null:Math.abs(mid-s.referenceMid)/((mid+s.referenceMid)/2)*10_000;
 let cancelToAddRatio:number|null=null;
 if(s.events!==undefined){
  if(!Array.isArray(s.events)||s.events.length>20000)return blocked(s.model,[{severity:"BLOCK",code:"BOOK_EVENTS_INVALID",message:"Order event stream is malformed or oversized"}],centralizedBookAvailable);
  const ids=new Set<string>();let adds=0,cancels=0;
  for(const e of s.events){if(!e||typeof e.id!=="string"||!e.id.trim()||ids.has(e.id)||!["ADD","CANCEL","EXECUTE"].includes(e.action)||!finite(e.at)||e.at>s.now||e.at<s.observedAt)return blocked(s.model,[{severity:"BLOCK",code:"BOOK_EVENTS_INVALID",message:"Order event stream contains duplicate IDs or invalid events"}],centralizedBookAvailable);ids.add(e.id);if(e.action==="ADD")adds++;if(e.action==="CANCEL")cancels++;}
  cancelToAddRatio=adds===0?(cancels>0?null:0):cancels/adds;
  if((adds===0&&cancels>0)||(cancelToAddRatio!==null&&cancelToAddRatio>p.maxCancelToAddRatio))findings.push({severity:"CAUTION",code:"CANCEL_HEAVY_FLOW",message:"Elevated cancellation activity warrants review; it is not proof of spoofing or manipulative intent"});
 }
 if(s.model==="OTC_QUOTE_STREAM")findings.push({severity:"CAUTION",code:"OTC_NO_GLOBAL_BOOK",message:"OTC quotes are venue-specific; no consolidated global Forex order book or market-wide depth is inferred"});
 if(s.model==="DEALER_MARKET")findings.push({severity:"CAUTION",code:"DEALER_QUOTED_MARKET",message:"Dealer quotes do not establish a central limit order book or executable market-wide depth"});
 if(s.model==="AUCTION_MARKET")findings.push({severity:"CAUTION",code:"AUCTION_PHASE_REQUIRED",message:"Auction imbalance and indicative prices require venue phase-specific feeds; continuous-book metrics alone are insufficient"});
 const status=findings.some(x=>x.severity==="CAUTION")?"CAUTION":"READY";
 return {status,marketModel:s.model,spreadBps,topDepthUsd,depthParticipationPct,depthImbalance,microprice,tradeFlowImbalance,referenceDivergenceBps,cancelToAddRatio,centralizedBookAvailable,findings,readyForOpportunityReview:true,orderAuthorised:false};
}
