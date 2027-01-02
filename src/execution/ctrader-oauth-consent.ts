import {randomBytes,timingSafeEqual} from "node:crypto";
import {CTraderOpenApiError} from "./ctrader-demo-readonly-client.ts";
const nonEmpty=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>0;
/** Build the least-privilege mobile-friendly cTrader consent URL. Persist state server-side. */
export function createCTraderAccountsConsent(input:{clientId:string;redirectUri:string;state?:string}):{authorizationUrl:string;state:string}{
 if(!nonEmpty(input.clientId))throw new CTraderOpenApiError("CONFIGURATION","cTrader application client ID is required");
 let redirect:URL;try{redirect=new URL(input.redirectUri);}catch{throw new CTraderOpenApiError("CONFIGURATION","cTrader redirect URI is invalid");}
 if(redirect.protocol!=="https:"||redirect.username||redirect.password)throw new CTraderOpenApiError("CONFIGURATION","cTrader redirect URI must be HTTPS without embedded credentials");
 const state=input.state??randomBytes(32).toString("base64url");
 if(!/^[A-Za-z0-9_-]{32,128}$/.test(state))throw new CTraderOpenApiError("CONFIGURATION","OAuth state must be a high-entropy URL-safe value");
 const url=new URL("https://id.ctrader.com/my/settings/openapi/grantingaccess/");
 url.searchParams.set("client_id",input.clientId);url.searchParams.set("redirect_uri",redirect.toString());url.searchParams.set("scope","accounts");url.searchParams.set("product","web");
 return {authorizationUrl:url.toString(),state};
}
/** Constant-time comparison for the OAuth state value stored in the user's server-side session. */
export function verifyCTraderOAuthState(received:string,expected:string):boolean{
 if(!/^[A-Za-z0-9_-]{32,128}$/.test(received)||!/^[A-Za-z0-9_-]{32,128}$/.test(expected))return false;
 const a=Buffer.from(received);const b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b);
}
