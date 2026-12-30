export type ExecutionStyle="PASSIVE_LIMIT"|"AGGRESSIVE_LIMIT"|"MARKETABLE_LIMIT"|"MARKET"|"NO_ORDER";
export interface ExecutionEvidence {
 side:"BUY"|"SELL"; intent:"OPEN"|"REDUCE_ONLY"; bid:number; ask:number; mid:number; observedAt:number; now:number;
 spreadBps:number; topOfBookDepthNotional:number; orderNotional:number;
 estimatedSlippageBps:number; maxSlippageBps:number; urgency:"LOW"|"NORMAL"|"HIGH";
 venueSupportsLimit:boolean; venueSupportsIOC:boolean; marketIsOpen:boolean;
 priceTick:number; quantityStep:number; quantity:number;
}
export interface ExecutionPolicy {
 maxAgeMs:number; maxSpreadBps:number; minDepthCoverage:number;
 maxDepthParticipationPct:number; maxSlippageBps:number;
 passiveSpreadThresholdBps:number; maxRestingMs:number;
}
export interface ExecutionPlan {
 style:ExecutionStyle; limitPrice:number|null; timeInForce:"GTC"|"IOC"|"FOK"|"NONE";
 reduceOnly:boolean; cancelAfterMs:number|null; reasons:string[]; allowedToSubmit:false;
}
export function planExecution(e:ExecutionEvidence,p:ExecutionPolicy):ExecutionPlan{
 const reasons:string[]=[];
 const out=(style:ExecutionStyle,price:number|null=null,tif:ExecutionPlan["timeInForce"]="NONE"):ExecutionPlan=>({
  style,limitPrice:price,timeInForce:tif,reduceOnly:e?.intent==="REDUCE_ONLY",
  cancelAfterMs:tif==="GTC"&&Number.isFinite(p?.maxRestingMs)?p.maxRestingMs:null,
  reasons,allowedToSubmit:false
 });
 if(!e||!p){reasons.push("Execution evidence or policy is missing");return out("NO_ORDER");}
 const nums=[e.bid,e.ask,e.mid,e.observedAt,e.now,e.spreadBps,e.topOfBookDepthNotional,e.orderNotional,e.estimatedSlippageBps,e.maxSlippageBps,e.priceTick,e.quantityStep,e.quantity,p.maxAgeMs,p.maxSpreadBps,p.minDepthCoverage,p.maxSlippageBps,p.passiveSpreadThresholdBps,p.maxDepthParticipationPct,p.maxRestingMs];
 if(!nums.every(Number.isFinite)||!["BUY","SELL"].includes(e.side)||!["OPEN","REDUCE_ONLY"].includes(e.intent)||!["LOW","NORMAL","HIGH"].includes(e.urgency)||typeof e.marketIsOpen!=="boolean"||typeof e.venueSupportsLimit!=="boolean"||typeof e.venueSupportsIOC!=="boolean"||e.bid<=0||e.ask<e.bid||e.mid<=0||e.observedAt>e.now||e.now-e.observedAt>p.maxAgeMs||e.spreadBps<0||e.topOfBookDepthNotional<=0||e.orderNotional<=0||e.estimatedSlippageBps<0||e.maxSlippageBps<0||e.priceTick<=0||e.quantityStep<=0||e.quantity<=0||p.maxAgeMs<=0||p.maxSpreadBps<0||p.minDepthCoverage<=0||p.maxSlippageBps<0||p.maxDepthParticipationPct<=0||p.maxDepthParticipationPct>100||p.maxRestingMs<=0||p.passiveSpreadThresholdBps<0||p.passiveSpreadThresholdBps>p.maxSpreadBps){
  reasons.push("Execution evidence or policy invalid/stale");return out("NO_ORDER");
 }
 const calculatedMid=(e.bid+e.ask)/2;
 const calculatedSpread=(e.ask-e.bid)/calculatedMid*10000;
 if(Math.abs(e.mid-calculatedMid)/calculatedMid>0.0001||Math.abs(e.spreadBps-calculatedSpread)>0.1){
  reasons.push("Quote mid/spread fields do not reconcile with bid and ask");return out("NO_ORDER");
 }
 if(Math.abs(e.quantity/e.quantityStep-Math.round(e.quantity/e.quantityStep))>1e-8){
  reasons.push("Quantity is not aligned to venue lot step");return out("NO_ORDER");
 }
 if(!e.marketIsOpen){reasons.push("Venue is closed");return out("NO_ORDER");}
 if(e.spreadBps>p.maxSpreadBps){reasons.push("Spread exceeds execution limit");return out("NO_ORDER");}
 if(e.estimatedSlippageBps>Math.min(e.maxSlippageBps,p.maxSlippageBps)){reasons.push("Estimated slippage exceeds hard execution limit");return out("NO_ORDER");}
 if(e.orderNotional/e.topOfBookDepthNotional*100>p.maxDepthParticipationPct||e.topOfBookDepthNotional/e.orderNotional<p.minDepthCoverage){
  reasons.push("Visible depth cannot safely support requested order size");return out("NO_ORDER");
 }
 const tick=(value:number,side:"BUY"|"SELL")=>(side==="BUY"?Math.floor(value/e.priceTick+1e-10):Math.ceil(value/e.priceTick-1e-10))*e.priceTick;
 if(!e.venueSupportsLimit){reasons.push("Venue has no supported bounded-price order type; unbounded market order is refused");return out("NO_ORDER");}
 if(e.urgency==="LOW"){
  if(e.spreadBps>p.passiveSpreadThresholdBps){reasons.push("Spread is too wide for passive entry under this policy");return out("NO_ORDER");}
  return out("PASSIVE_LIMIT",tick(e.side==="BUY"?e.bid:e.ask,e.side),"GTC");
 }
 if(e.urgency==="HIGH"){
  if(!e.venueSupportsIOC){reasons.push("High-urgency execution requires supported IOC limit semantics");return out("NO_ORDER");}
  return out("MARKETABLE_LIMIT",tick(e.side==="BUY"?e.ask:e.bid,e.side),"IOC");
 }
 return out("AGGRESSIVE_LIMIT",tick(e.mid,e.side),e.venueSupportsIOC?"IOC":"GTC");
}
