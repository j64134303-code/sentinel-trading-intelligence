export type ExecutionStyle="PASSIVE_LIMIT"|"AGGRESSIVE_LIMIT"|"MARKETABLE_LIMIT"|"MARKET"|"NO_ORDER";
export interface ExecutionEvidence {
 side:"BUY"|"SELL"; intent:"OPEN"|"REDUCE_ONLY"; bid:number; ask:number; mid:number; observedAt:number; now:number;
 spreadBps:number; topOfBookDepthNotional:number; orderNotional:number;
 estimatedSlippageBps:number; maxSlippageBps:number; urgency:"LOW"|"NORMAL"|"HIGH";
 venueSupportsLimit:boolean; venueSupportsIOC:boolean; marketIsOpen:boolean;
 priceTick:number; quantityStep:number; quantity:number;
}
export interface ExecutionPolicy {maxAgeMs:number;maxSpreadBps:number;minDepthCoverage:number;maxDepthParticipationPct:number;maxSlippageBps:number;passiveSpreadThresholdBps:number;maxRestingMs:number;}
export interface ExecutionPlan {style:ExecutionStyle;limitPrice:number|null;timeInForce:"GTC"|"IOC"|"FOK"|"NONE";reduceOnly:boolean;cancelAfterMs:number|null;reasons:string[];allowedToSubmit:false;}
export function planExecution(e:ExecutionEvidence,p:ExecutionPolicy):ExecutionPlan{
 const reasons:string[]=[];const out=(style:ExecutionStyle,price:number|null=null,tif:ExecutionPlan["timeInForce"]="NONE"):ExecutionPlan=>({style,limitPrice:price,timeInForce:tif,reduceOnly:e.intent==="REDUCE_ONLY",cancelAfterMs:tif==="GTC"?p.maxRestingMs:null,reasons,allowedToSubmit:false});
 const nums=[e.bid,e.ask,e.mid,e.observedAt,e.now,e.spreadBps,e.topOfBookDepthNotional,e.orderNotional,e.estimatedSlippageBps,e.maxSlippageBps,e.priceTick,e.quantityStep,e.quantity,p.maxAgeMs,p.maxSpreadBps,p.minDepthCoverage,p.maxSlippageBps,p.passiveSpreadThresholdBps,p.maxDepthParticipationPct,p.maxRestingMs];
 if(!nums.every(Number.isFinite)||e.bid<=0||e.ask<e.bid||e.mid<=0||e.observedAt>e.now||e.now-e.observedAt>p.maxAgeMs||e.spreadBps<0||e.topOfBookDepthNotional<0||e.orderNotional<=0||e.estimatedSlippageBps<0||e.maxSlippageBps<0||e.priceTick<=0||e.quantityStep<=0||e.quantity<=0||p.maxAgeMs<=0||p.minDepthCoverage<=0||p.maxSlippageBps<0||p.maxDepthParticipationPct<=0||p.maxDepthParticipationPct>100||p.maxRestingMs<=0||p.passiveSpreadThresholdBps<0||p.passiveSpreadThresholdBps>p.maxSpreadBps){reasons.push("Execution evidence or policy invalid/stale");return out("NO_ORDER");}
 const calculatedMid=(e.bid+e.ask)/2;const calculatedSpread=(e.ask-e.bid)/calculatedMid*10000;\n if(Math.abs(e.mid-calculatedMid)/calculatedMid>0.0001||Math.abs(e.spreadBps-calculatedSpread)>0.1){reasons.push("Quote mid/spread fields do not reconcile with bid and ask");return out("NO_ORDER");}\n if(Math.abs(e.quantity/e.quantityStep-Math.round(e.quantity/e.quantityStep))>1e-8){reasons.push("Quantity is not aligned to venue lot step");return out("NO_ORDER");}\n if(!e.marketIsOpen){reasons.push("Venue is closed");return out("NO_ORDER");}
 if(e.spreadBps>p.maxSpreadBps){reasons.push("Spread exceeds execution limit");return out("NO_ORDER");}
 if(e.estimatedSlippageBps>Math.min(e.maxSlippageBps,p.maxSlippageBps)){reasons.push("Estimated slippage exceeds hard execution limit");return out("NO_ORDER");}
 if(e.orderNotional/e.topOfBookDepthNotional*100>p.maxDepthParticipationPct){reasons.push("Order would consume too much visible top-of-book depth");return out("NO_ORDER");}\n if(e.topOfBookDepthNotional/e.orderNotional<p.minDepthCoverage){reasons.push("Visible depth cannot safely support requested order size");return out("NO_ORDER");}
 const tick=(v:number)=>Math.round(v/e.priceTick)*e.priceTick;
 if(e.urgency==="LOW"&&e.venueSupportsLimit){const price=tick(e.side==="BUY"?e.bid:e.ask);return out("PASSIVE_LIMIT",price,"GTC");}
 if(e.urgency==="HIGH"&&e.venueSupportsLimit&&e.venueSupportsIOC){const price=tick(e.side==="BUY"?e.ask:e.bid);return out("MARKETABLE_LIMIT",price,"IOC");}
 if(e.venueSupportsLimit){const price=tick(e.mid);return out("AGGRESSIVE_LIMIT",price,e.venueSupportsIOC?"IOC":"GTC");}
 reasons.push("Venue has no supported bounded-price order type; unbounded market order is refused");return out("NO_ORDER");
}
