import { exchangeCTraderOAuthToken, type CTraderOAuthTokens } from "./ctrader-demo-readonly-client.ts";

interface VaultStorage {
  get<T>(key:string):Promise<T|undefined>;
  put<T>(key:string,value:T):Promise<void>;
  delete(key:string):Promise<boolean>;
}
interface VaultState { storage:VaultStorage; }
interface StoredTokenBundle { accessToken:string; refreshToken:string; expiresAt:number; updatedAt:number; }
interface StoredAuthorizationState { hash:string; redirectUri:string; expiresAt:number; }
interface StoredGrantedAccount { ctidTraderAccountId:string; isLive:boolean; brokerTitle?:string; traderLogin?:string; accountType?:string; }
const nonEmpty=(value:unknown):value is string=>typeof value==="string"&&value.trim().length>0;
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
async function digest(value:string):Promise<string>{return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))));}
function validRedirectUri(value:string):boolean{
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.hash&&!u.search&&u.pathname.endsWith("/market/ctrader/oauth/callback");}catch{return false;}
}

/**
 * One SQLite-backed Durable Object per configured demo account.
 * OAuth state is one-time and short-lived. Rotated refresh tokens are persisted
 * before a refreshed access token is released to the Worker.
 */
export class CTraderTokenVault {
  readonly #storage:VaultStorage;
  #refreshInFlight:Promise<StoredTokenBundle>|null=null;
  #authorizationCallbackInFlight=false;
  constructor(state:VaultState,_env:unknown){this.#storage=state.storage;}

  async beginAuthorization(redirectUri:string,now=Date.now()):Promise<string>{
    if(!validRedirectUri(redirectUri))throw new Error("A registered HTTPS cTrader callback URI is required");
    const random=crypto.getRandomValues(new Uint8Array(32));
    const state=hex(random);
    const stored:StoredAuthorizationState={hash:await digest(state),redirectUri,expiresAt:now+10*60_000};
    await this.#storage.put("oauth_state",stored);
    return state;
  }

  async completeAuthorization(input:{code:string;state:string;redirectUri:string;clientId:string;clientSecret:string},now=Date.now()):Promise<{connected:true;expiresAt:number}>{
    if(this.#authorizationCallbackInFlight)throw new Error("A cTrader OAuth callback is already being processed");
    this.#authorizationCallbackInFlight=true;
    try{
    if(!nonEmpty(input.code)||!nonEmpty(input.state)||!nonEmpty(input.clientId)||!nonEmpty(input.clientSecret)||!validRedirectUri(input.redirectUri))
      throw new Error("Invalid cTrader OAuth callback");
    const pending=await this.#storage.get<StoredAuthorizationState>("oauth_state");
    const suppliedHash=await digest(input.state);
    if(!pending||pending.expiresAt<=now||pending.redirectUri!==input.redirectUri||pending.hash!==suppliedHash)
      throw new Error("cTrader OAuth state is invalid, expired or already used");
    // Consume state before exchanging the short-lived authorization code.
    await this.#storage.delete("oauth_state");
    const tokens:CTraderOAuthTokens=await exchangeCTraderOAuthToken({
      clientId:input.clientId,clientSecret:input.clientSecret,grantType:"authorization_code",
      code:input.code,redirectUri:input.redirectUri
    });
    const bundle:StoredTokenBundle={accessToken:tokens.accessToken,refreshToken:tokens.refreshToken,expiresAt:now+tokens.expiresIn*1000,updatedAt:now};
    await this.#storage.put("token_bundle",bundle);
    return {connected:true,expiresAt:bundle.expiresAt};
    }finally{this.#authorizationCallbackInFlight=false;}
  }

  async saveGrantedAccounts(accounts:StoredGrantedAccount[]):Promise<void>{
    if(!Array.isArray(accounts)||accounts.length>100||!accounts.every(a=>a&&/^[1-9][0-9]{0,18}$/.test(a.ctidTraderAccountId)&&Number.isSafeInteger(Number(a.ctidTraderAccountId))&&typeof a.isLive==="boolean"))throw new Error("Invalid cTrader granted-account list");
    await this.#storage.put("granted_accounts",accounts);
    const selected=await this.#storage.get<string>("selected_account_id");
    if(selected&&!accounts.some(a=>a.ctidTraderAccountId===selected&&!a.isLive))await this.#storage.delete("selected_account_id");
  }
  async selectDemoAccount(accountId:string):Promise<{selected:true;accountId:string}>{
    if(!/^[1-9][0-9]{0,18}$/.test(accountId)||!Number.isSafeInteger(Number(accountId)))throw new Error("Invalid cTrader account ID");
    const accounts=await this.#storage.get<StoredGrantedAccount[]>("granted_accounts")??[];
    if(!accounts.some(a=>a.ctidTraderAccountId===accountId&&a.isLive===false))throw new Error("Only an OAuth-granted demo account can be selected");
    await this.#storage.put("selected_account_id",accountId);
    return {selected:true,accountId};
  }
  async getSelectedDemoAccount():Promise<string|null>{
    const id=await this.#storage.get<string>("selected_account_id");
    if(!id)return null;
    const accounts=await this.#storage.get<StoredGrantedAccount[]>("granted_accounts")??[];
    return accounts.some(a=>a.ctidTraderAccountId===id&&a.isLive===false)?id:null;
  }

  async getValidTokens(clientId:string,clientSecret:string,now=Date.now()):Promise<{accessToken:string;expiresAt:number}>{
    if(!nonEmpty(clientId)||!nonEmpty(clientSecret))throw new Error("cTrader OAuth application configuration is incomplete");
    const current=await this.#storage.get<StoredTokenBundle>("token_bundle");
    if(!current||!nonEmpty(current.refreshToken))throw new Error("cTrader account has not completed OAuth authorization");
    if(nonEmpty(current.accessToken)&&Number.isSafeInteger(current.expiresAt)&&current.expiresAt>now+300_000)
      return {accessToken:current.accessToken,expiresAt:current.expiresAt};
    if(this.#refreshInFlight){
      const shared=await this.#refreshInFlight;
      return {accessToken:shared.accessToken,expiresAt:shared.expiresAt};
    }
    this.#refreshInFlight=(async()=>{
      const renewed:CTraderOAuthTokens=await exchangeCTraderOAuthToken({clientId,clientSecret,grantType:"refresh_token",refreshToken:current.refreshToken});
      const saved:StoredTokenBundle={accessToken:renewed.accessToken,refreshToken:renewed.refreshToken,expiresAt:now+renewed.expiresIn*1000,updatedAt:now};
      await this.#storage.put("token_bundle",saved);
      return saved;
    })();
    try{const saved=await this.#refreshInFlight;return {accessToken:saved.accessToken,expiresAt:saved.expiresAt};}
    finally{this.#refreshInFlight=null;}
  }

  async fetch(request:Request):Promise<Response>{
    if(request.method!=="POST")return new Response("not_found",{status:404});
    const path=new URL(request.url).pathname;
    let body:unknown;try{body=await request.json();}catch{return new Response("invalid_request",{status:400});}
    if(!body||typeof body!=="object")return new Response("invalid_request",{status:400});
    const input=body as Record<string,unknown>;
    try{
      if(path==="/authorize/start"){
        if(!nonEmpty(input.redirectUri))return new Response("invalid_request",{status:400});
        const state=await this.beginAuthorization(input.redirectUri);
        return new Response(JSON.stringify({state}),{status:200,headers:{"content-type":"application/json","cache-control":"no-store"}});
      }
      if(path==="/authorize/callback"){
        if(!nonEmpty(input.code)||!nonEmpty(input.state)||!nonEmpty(input.redirectUri)||!nonEmpty(input.clientId)||!nonEmpty(input.clientSecret))
          return new Response("invalid_request",{status:400});
        const result=await this.completeAuthorization({code:input.code,state:input.state,redirectUri:input.redirectUri,clientId:input.clientId,clientSecret:input.clientSecret});
        return new Response(JSON.stringify(result),{status:200,headers:{"content-type":"application/json","cache-control":"no-store"}});
      }
      if(path==="/accounts/save"){
        if(!Array.isArray(input.accounts))return new Response("invalid_request",{status:400});
        await this.saveGrantedAccounts(input.accounts as StoredGrantedAccount[]);
        return new Response(JSON.stringify({saved:true,count:input.accounts.length}),{status:200,headers:{"content-type":"application/json","cache-control":"no-store"}});
      }
      if(path==="/accounts/select"){
        if(!nonEmpty(input.accountId))return new Response("invalid_request",{status:400});
        const result=await this.selectDemoAccount(input.accountId);
        return new Response(JSON.stringify(result),{status:200,headers:{"content-type":"application/json","cache-control":"no-store"}});
      }
      if(path==="/accounts/selected"){
        const accountId=await this.getSelectedDemoAccount();
        return new Response(JSON.stringify({accountId}),{status:200,headers:{"content-type":"application/json","cache-control":"no-store"}});
      }
      if(path==="/refresh"){
        if(!nonEmpty(input.clientId)||!nonEmpty(input.clientSecret))return new Response("invalid_request",{status:400});
        const tokens=await this.getValidTokens(input.clientId,input.clientSecret);
        return new Response(JSON.stringify(tokens),{status:200,headers:{"content-type":"application/json","cache-control":"no-store"}});
      }
      return new Response("not_found",{status:404});
    }catch{return new Response("authorization_or_token_operation_failed",{status:503,headers:{"cache-control":"no-store"}});}
  }

  async getStatus(now=Date.now()):Promise<{configured:boolean;expiresAt:number|null;refreshRequired:boolean}>{
    const current=await this.#storage.get<StoredTokenBundle>("token_bundle");
    if(!current)return {configured:false,expiresAt:null,refreshRequired:true};
    return {configured:true,expiresAt:current.expiresAt,refreshRequired:current.expiresAt<=now+300_000};
  }
}
