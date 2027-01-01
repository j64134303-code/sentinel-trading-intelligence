export interface EcbStatisticalObservation {
  period:string;
  value:number;
  retrievedAt:number;
  providerId:"ecb-data-portal";
  independenceGroup:"ecb-official-statistics";
  sourceUrl:string;
  vintageMode:"LATEST_REVISED";
  pointInTimeSafe:false;
}
export class EcbDataApiError extends Error {
  readonly category:"INVALID_REQUEST"|"UNAVAILABLE"|"RATE_LIMITED"|"INVALID_RESPONSE";
  constructor(category:EcbDataApiError["category"],message:string){super(message);this.name="EcbDataApiError";this.category=category;}
}
function parseCsvLine(line:string):string[]{
 const out:string[]=[];let field="",quoted=false;
 for(let i=0;i<line.length;i++){const c=line[i]!;if(c==='"'){if(quoted&&line[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(c===","&&!quoted){out.push(field);field="";}else field+=c;}
 if(quoted)throw new EcbDataApiError("INVALID_RESPONSE","ECB CSV contains an unterminated quoted field");
 out.push(field);return out;
}
function csvRows(text:string):string[][]{
 const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(x=>x.trim().length>0);
 if(lines.length<2||lines.length>1002)throw new EcbDataApiError("INVALID_RESPONSE","ECB CSV is empty or exceeds the observation limit");
 return lines.map(parseCsvLine);
}
/**
 * Read-only official ECB SDMX statistical data adapter.
 * It deliberately labels latest-revised observations as NOT point-in-time safe:
 * period dates are not publication timestamps and revised history cannot be
 * silently used as if it were known to the market at that time.
 */
export class EcbStatisticalDataProvider {
 readonly #fetch:typeof fetch;readonly #timeoutMs:number;
 constructor(options:{fetchImpl?:typeof fetch;timeoutMs?:number}={}){
  this.#fetch=options.fetchImpl??fetch;this.#timeoutMs=options.timeoutMs??12_000;
  if(!Number.isInteger(this.#timeoutMs)||this.#timeoutMs<100||this.#timeoutMs>60_000)throw new TypeError("ECB timeout must be between 100 and 60000 ms");
 }
 async observations(flow:string,key:string,lastNObservations:number,now=Date.now()):Promise<EcbStatisticalObservation[]>{
  if(!/^[A-Z0-9_]{1,40}$/.test(flow)||!/^[A-Z0-9._-]{1,240}$/.test(key)||!Number.isInteger(lastNObservations)||lastNObservations<1||lastNObservations>1000||!Number.isFinite(now))throw new EcbDataApiError("INVALID_REQUEST","ECB dataflow, series key, observation count or timestamp is invalid");
  const url=new URL("https://data-api.ecb.europa.eu/service/data/"+encodeURIComponent(flow)+"/"+encodeURIComponent(key));
  url.searchParams.set("format","csvdata");url.searchParams.set("lastNObservations",String(lastNObservations));
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),this.#timeoutMs);
  try{
   const response=await this.#fetch(url,{method:"GET",headers:{accept:"text/csv"},signal:controller.signal});
   if(response.status===429)throw new EcbDataApiError("RATE_LIMITED","ECB data API rate limit reached");
   if(!response.ok)throw new EcbDataApiError("UNAVAILABLE","ECB data API returned HTTP "+response.status);
   const body=await response.text();const rows=csvRows(body);const headers=rows[0]!;
   const periodIndex=headers.indexOf("TIME_PERIOD"),valueIndex=headers.indexOf("OBS_VALUE");
   if(periodIndex<0||valueIndex<0)throw new EcbDataApiError("INVALID_RESPONSE","ECB CSV is missing TIME_PERIOD or OBS_VALUE");
   const seen=new Set<string>();const result:EcbStatisticalObservation[]=[];
   for(const row of rows.slice(1)){
    if(row.length!==headers.length)throw new EcbDataApiError("INVALID_RESPONSE","ECB CSV row has an unexpected number of columns");
    const period=row[periodIndex]!,raw=row[valueIndex]!,value=Number(raw);
    if(!period||!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(period)||!raw||!Number.isFinite(value)||seen.has(period))throw new EcbDataApiError("INVALID_RESPONSE","ECB observation period or value is invalid or duplicated");
    seen.add(period);result.push({period,value,retrievedAt:now,providerId:"ecb-data-portal",independenceGroup:"ecb-official-statistics",sourceUrl:url.toString(),vintageMode:"LATEST_REVISED",pointInTimeSafe:false});
   }
   result.sort((a,b)=>a.period.localeCompare(b.period));
   if(result.length===0||result.length>lastNObservations)throw new EcbDataApiError("INVALID_RESPONSE","ECB returned no observations or exceeded the requested limit");
   return result;
  }catch(error){if(error instanceof EcbDataApiError)throw error;if(controller.signal.aborted)throw new EcbDataApiError("UNAVAILABLE","ECB data request timed out");throw new EcbDataApiError("UNAVAILABLE","ECB data service could not be reached");}
  finally{clearTimeout(timer);}
 }
}
