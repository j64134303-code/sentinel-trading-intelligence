export interface StoredMarketObservation {
 providerId:string; independenceGroup:string; instrument:string; midpoint:number;
 eventAt:number; receivedAt:number; priceType:"AGGREGATED_MIDPOINT";
}
interface ObservationStorage {
 put<T>(key:string,value:T):Promise<void>;
 list<T>(options?:{prefix?:string;limit?:number;reverse?:boolean}):Promise<Map<string,T>>;
 delete(key:string):Promise<boolean>;
}
interface ObservationState { storage:ObservationStorage; }

/** Durable, research-only market observation history. No order or account methods exist. */
export class MarketObservationStore {
 readonly #storage:ObservationStorage;
 constructor(state:ObservationState,_env:unknown){this.#storage=state.storage;}
 async fetch(request:Request):Promise<Response>{
  const url=new URL(request.url);
  if(request.method==="POST"&&url.pathname==="/observations"){
   let value:unknown;try{value=await request.json();}catch{return Response.json({error:"invalid_observation"}, {status:400});}
   if(!value||typeof value!=="object")return Response.json({error:"invalid_observation"},{status:400});
   const o=value as Partial<StoredMarketObservation>;
   if(typeof o.instrument!=="string"||!/^[A-Z]{3}\/[A-Z]{3}$/.test(o.instrument)||
    typeof o.providerId!=="string"||typeof o.independenceGroup!=="string"||
    typeof o.midpoint!=="number"||!Number.isFinite(o.midpoint)||o.midpoint<=0||
    typeof o.eventAt!=="number"||!Number.isFinite(o.eventAt)||
    typeof o.receivedAt!=="number"||!Number.isFinite(o.receivedAt)||
    o.priceType!=="AGGREGATED_MIDPOINT")return Response.json({error:"invalid_observation"},{status:400});
   const key="obs:"+o.instrument+":"+String(o.eventAt).padStart(16,"0");
   await this.#storage.put(key,o);
   const all=await this.#storage.list<StoredMarketObservation>({prefix:"obs:"+o.instrument+":",reverse:true});
   for(const oldKey of Array.from(all.keys()).slice(500))await this.#storage.delete(oldKey);
   return Response.json({stored:true,key});
  }
  if(request.method==="GET"&&url.pathname==="/observations"){
   const symbol=(url.searchParams.get("symbol")??"").toUpperCase();
   if(!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol))return Response.json({error:"invalid_forex_symbol"},{status:400});
   const all=await this.#storage.list<StoredMarketObservation>({prefix:"obs:"+symbol+":",limit:500,reverse:true});
   const observations=Array.from(all.values()).sort((a,b)=>a.eventAt-b.eventAt);
   return Response.json({status:"RESEARCH_ONLY",symbol,count:observations.length,observations,executionEligible:false});
  }
  return Response.json({error:"not_found"},{status:404});
 }
}
