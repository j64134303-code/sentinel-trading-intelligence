import { exchangeCTraderOAuthToken, type CTraderOAuthTokens } from "./ctrader-demo-readonly-client.ts";

interface VaultStorage {
  get<T>(key:string):Promise<T|undefined>;
  put<T>(key:string,value:T):Promise<void>;
}
interface VaultState { storage:VaultStorage; }
interface StoredTokenBundle { accessToken:string; refreshToken:string; expiresAt:number; updatedAt:number; }

/**
 * One SQLite-backed Durable Object per cTrader demo account.
 * Refresh-token rotation is persisted before a caller receives the new bundle.
 * The in-instance promise coalesces concurrent refreshes for the same account.
 */
export class CTraderTokenVault {
  readonly #storage:VaultStorage;
  #refreshInFlight:Promise<StoredTokenBundle>|null=null;

  constructor(state:VaultState,_env:unknown){this.#storage=state.storage;}

  async getValidTokens(clientId:string,clientSecret:string,bootstrapRefreshToken:string,now=Date.now()):Promise<{accessToken:string;expiresAt:number}>{
    if(!clientId.trim()||!clientSecret.trim()||!bootstrapRefreshToken.trim())throw new Error("cTrader OAuth configuration is incomplete");
    const current=await this.#storage.get<StoredTokenBundle>("token_bundle");
    if(current&&current.accessToken&&current.refreshToken&&Number.isSafeInteger(current.expiresAt)&&current.expiresAt>now+300_000){
      return {accessToken:current.accessToken,expiresAt:current.expiresAt};
    }
    if(this.#refreshInFlight){
      const shared=await this.#refreshInFlight;
      return {accessToken:shared.accessToken,expiresAt:shared.expiresAt};
    }
    const refreshToken=current?.refreshToken??bootstrapRefreshToken;
    this.#refreshInFlight=(async()=>{
      const renewed:CTraderOAuthTokens=await exchangeCTraderOAuthToken({clientId,clientSecret,grantType:"refresh_token",refreshToken});
      const saved:StoredTokenBundle={accessToken:renewed.accessToken,refreshToken:renewed.refreshToken,expiresAt:now+renewed.expiresIn*1000,updatedAt:now};
      // Store the replacement refresh token before releasing it to any caller.
      await this.#storage.put("token_bundle",saved);
      return saved;
    })();
    try{
      const saved=await this.#refreshInFlight;
      return {accessToken:saved.accessToken,expiresAt:saved.expiresAt};
    }finally{this.#refreshInFlight=null;}
  }

  /** Exposes only non-secret health metadata; token material is never returned. */
  async getStatus(now=Date.now()):Promise<{configured:boolean;expiresAt:number|null;refreshRequired:boolean}>{
    const current=await this.#storage.get<StoredTokenBundle>("token_bundle");
    if(!current)return {configured:false,expiresAt:null,refreshRequired:true};
    return {configured:true,expiresAt:current.expiresAt,refreshRequired:current.expiresAt<=now+300_000};
  }
}
