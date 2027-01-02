# Kenya broker execution route assessment

Assessment date: 2027-01-02

## Decision

**First technical candidate: IC Markets (KE) through cTrader Open API, conditional on written broker approval for Sentinel's external AI-driven automated application.**

This is a candidate, not an approved or connected broker. Do not request account credentials or enable trading until the broker confirms the intended use in writing and the demo integration passes end-to-end tests.

## Evidence

### IC Markets (KE) + cTrader

- IC Markets (KE) advertises cTrader accounts and a free demo account: https://www.icmarkets.co.ke/en/forex-trading-platform-ctrader/ctrader-web
- Its help centre says it supports cTrader FIX connectivity (not FIX into MT4/MT5): https://www.icmarkets.co.ke/en/help-resources/help-centre
- cTrader Open API supports account data, real-time market data, and trading operations, and is available to accounts at cTrader-affiliated brokers: https://help.ctrader.com/open-api/
- cTrader requires a registered application, Spotware review/approval, redirect URI, and OAuth account authorization. Trading scope grants order permissions; account scope is read-only: https://help.ctrader.com/open-api/api-application/ and https://help.ctrader.com/open-api/account-authentication/
- IC Markets (KE) terms state automated high-speed or mass data entry requires prior written consent. Sentinel must obtain written confirmation that its external AI-driven application and its intended API use are permitted before order submission: https://cdn.icmarkets.co.ke/uploads/CMA/Terms_and_Conditions.pdf

### FXPesa

- FXPesa offers free MT5 demo accounts with virtual funds and advertises EAs/automated trading: https://www.fxpesa.com/ke-en/accounts/ and https://www.fxpesa.com/ke-en/platforms/metatrader-5/
- Its client agreement states automated algorithms, AI and other techniques beyond those made available on its Electronic Trading Service require prior written consent: https://eq-cdn.equiti-me.com/website/documents/b2c-client-agreement-fxpesa_2024.pdf
- Public evidence reviewed does not establish a supported direct REST/FIX/cTrader API for FXPesa. MT5 EA support alone is not a cloud API.
- Do not deploy an external Sentinel AI execution path on FXPesa without written permission and a supported, broker-approved transport.

### FP Markets (Kenya)

- Its Kenya client agreement says robots or automated data-entry systems are prohibited unless express written consent is received in advance: https://www.fpmarkets.co.ke/git-assets/pdfs/ke/Kenya-Client-Agreement-22102026.pdf
- Therefore it is not a default route without explicit written consent.

## Proposed integration sequence

1. Obtain written permission from IC Markets (KE) for an external, cloud-hosted Sentinel application using cTrader Open API with AI-generated decisions and demo order execution.
2. Register and obtain Spotware approval for a cTrader Open API application. Keep OAuth client secret and refresh/access tokens server-side only.
3. Start with read-only account scope. Verify account identity, instruments, quote freshness, positions, pending orders, deals, fees and event sequencing.
4. Implement the cTrader protocol adapter with strict demo environment/account binding, idempotent client order IDs, durable order/fill events, and broker reconciliation.
5. Run read-only conformance tests first; then enable a separately approved demo-only order path with explicit, expiring Sentinel authorization and hard risk limits.
6. Test accepted, rejected, partial/full fill, cancel, close, disconnect, timeout, duplicate/replay, token refresh, stale state, and reconciliation recovery cases.
7. Keep all live-account capabilities absent from the demo adapter. No live orders are enabled by this assessment.

## Cloud runtime

cTrader Open API supports WebSocket and TCP connectivity. Cloudflare Workers documentation describes WebSocket client use and outbound TCP sockets; actual cTrader transport compatibility, connection lifetime, reconnect behaviour, and durable event handling must be proven in a deployed integration test before relying on it:
- https://help.ctrader.com/open-api/
- https://developers.cloudflare.com/workers/examples/websockets/
- https://developers.cloudflare.com/workers/reference/protocols/

## Current limitations

- No cTrader account, demo account, OAuth application, approval, credentials, or broker permission is configured in Sentinel.
- No broker has been connected for execution.
- The OANDA Practice adapter is provider-specific code only and is not the selected Kenya route.
- The broker-neutral execution contract is not a connected execution gateway.
- CI success proves repository checks only; it does not prove broker connectivity or an executed demo trade.
