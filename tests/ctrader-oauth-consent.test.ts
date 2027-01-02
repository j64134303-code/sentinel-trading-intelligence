import test from "node:test";
import assert from "node:assert/strict";
import {createCTraderAccountsConsent,verifyCTraderOAuthState} from "../src/execution/ctrader-oauth-consent.ts";
test("creates HTTPS mobile cTrader consent URL with read-only accounts scope",()=>{
 const state="a".repeat(43);const r=createCTraderAccountsConsent({clientId:"sentinel-app",redirectUri:"https://sentinel.example/oauth/ctrader/callback",state});
 const u=new URL(r.authorizationUrl);assert.equal(u.origin,"https://id.ctrader.com");assert.equal(u.searchParams.get("client_id"),"sentinel-app");assert.equal(u.searchParams.get("scope"),"accounts");assert.equal(u.searchParams.get("product"),"web");assert.equal(r.state,state);
});
test("generates high-entropy state and rejects unsafe redirect URIs",()=>{
 const r=createCTraderAccountsConsent({clientId:"app",redirectUri:"https://sentinel.example/callback"});assert.ok(r.state.length>=32);
 assert.throws(()=>createCTraderAccountsConsent({clientId:"app",redirectUri:"http://sentinel.example/callback"}));
 assert.throws(()=>createCTraderAccountsConsent({clientId:"app",redirectUri:"https://user:pass@sentinel.example/callback"}));
});
test("validates OAuth state using constant-time comparison",()=>{
 const a="b".repeat(43);assert.equal(verifyCTraderOAuthState(a,a),true);assert.equal(verifyCTraderOAuthState("c".repeat(43),a),false);assert.equal(verifyCTraderOAuthState("short",a),false);
});
