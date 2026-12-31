# Sentinel-owned live trading platform and venue

## Non-negotiable product direction

Sentinel is intended to become its own trading platform, not a strategy bot that must operate inside another broker's or trading platform's product, rules, interface, account model or execution workflow.

The long-term target is a Sentinel-owned venue and execution environment with:
- Sentinel-defined product and instrument specifications, subject to applicable law.
- Its own account, order, trade, position, cash and margin models.
- Its own order-entry protocol, order lifecycle, matching engine and market-data publication.
- Its own risk controls, limits, kill switches, surveillance, audit trail and dispute/reconciliation procedures.
- Its own user experience, operator controls, APIs and versioned rules.
- Independently governed settlement, custody and client-asset arrangements where those activities are legally permitted.

No third-party broker or trading platform may become a mandatory execution dependency or dictate Sentinel's core architecture. Do not quietly turn the project into a wrapper around an existing platform.

## Important distinction: platform, venue, liquidity and settlement

A trading platform is the software and user experience. A venue is where orders from participants interact. A matching engine can match compatible orders, but it cannot create willing counterparties, external liquidity, an underlying asset, custody, payment rails or legally effective settlement.

A Sentinel-internal simulated match is not a real market trade. A Sentinel-owned live venue becomes meaningful only when real participants can submit orders, valid products are admitted, the venue has sufficient liquidity, and trades can be cleared/settled through lawful, operationally sound arrangements.

Operating an exchange, brokerage, multilateral trading facility, custody service, payment service or other regulated activity may require authorisation, governance, capital, controls and reporting in each relevant jurisdiction. Before accepting real customers or funds, obtain jurisdiction-specific legal and regulatory review. Never imply that software completion itself grants permission to operate.

## Permitted independence boundaries

1. **Execution independence:** no mandatory connection to an existing broker's or trading platform's order-submission API. Sentinel owns its order protocol and execution control plane.
2. **Data independence:** Sentinel may use free, public, official, open or independently licensed read-only data sources for reference prices, disclosures, macroeconomic information and research. Data ingestion must not grant those sources order authority. Verify source ownership, terms, provenance, delays, coverage and reliability.
3. **Optional interoperability:** future adapters may be considered only as explicitly optional, separately governed bridges. They must never become hidden core dependencies or silently impose another venue's rules.
4. **No fabricated market access:** if Sentinel has no external counterparties, valid settlement route or authorised venue operation, it must label activity as simulation or internal test—not live trading.

## Target architecture

- **Sentinel Platform Core:** identity, permissions, account model, product catalogue, user interface, operator console and versioned platform rules.
- **Sentinel Market/Venue Engine:** order book, matching policy, price-time or other explicitly documented priority rules, order validation, trade generation, market states, halts and deterministic replay.
- **Sentinel Execution Gateway:** accepts Sentinel-native orders, applies pre-trade risk and permission checks, enforces idempotency and rate limits, and routes only to Sentinel-controlled execution components.
- **Sentinel Risk Guardian:** independent account, instrument, participant and venue-level limits; exposure/margin checks; kill switches; circuit breakers; abuse and manipulation controls.
- **Sentinel Ledger and Settlement:** append-only orders, executions, fees, cash and positions; double-entry accounting; reconciliation; settlement finality and exception handling. No customer funds or assets are held until lawful safeguarding/custody arrangements exist.
- **Sentinel Market Intelligence:** specialist research, forecasts, market-state detection and risk analysis. Intelligence can propose; it cannot bypass venue rules or risk controls.
- **Read-only Data Plane:** multiple source adapters for public/official/licensed data, with provenance and source-independence tracking. External data providers never control Sentinel's matching engine.
- **Security and Operations:** threat modelling, key management, access separation, immutable audit, monitoring, incident response, backup, disaster recovery and independent penetration/security review.

## Build and release sequence

1. Specify Sentinel's own product, participant, order, matching, fee, market-state and settlement rules.
2. Build a deterministic matching engine and replayable order book using synthetic test participants and clearly labelled simulated funds.
3. Verify order priority, partial fills, cancellations, self-trade prevention, price bands, market halts, duplicate/replayed requests, concurrency, fairness and recovery.
4. Build append-only double-entry accounting and independently reconcile every generated execution.
5. Add read-only public/official data sources for reference and surveillance without connecting an external platform's order execution.
6. Conduct adversarial, load, latency, failure-recovery, security and independent code reviews.
7. Complete jurisdiction-specific legal review, required authorisation, governance, capital and participant-protection arrangements.
8. Only after all prerequisites pass, invite eligible participants and activate a controlled live venue. Until then, all matching remains simulation and must be labelled accordingly.

## Zero-budget engineering policy

Start with free/open-source software, local tests, GitHub Actions free allowances where available, PostgreSQL-compatible open-source storage and free public datasets. Keep the core deployable without a paid AI provider or proprietary trading framework. Free tiers, public feeds and open-source licences have limits; verify quotas, commercial terms, data redistribution rights and operational suitability. Do not make paid services a hidden requirement.

A KSh 0 engineering start is a valid goal. A KSh 0 guarantee of legally operating a real exchange is not. Legal authorisation, security, connectivity, participant onboarding, settlement, support and resilience may eventually require resources. Do not accept customer deposits, custody assets or represent simulated balances as withdrawable money to bypass those requirements.

## Current implementation status

This document records the target architecture and product requirement; it does not claim that a matching engine, live venue, legal authorisation, participant liquidity, custody or settlement operation has been built. The current Sentinel repository remains analysis/paper-trading foundation code with live order submission disabled. Each future component must be implemented, tested and independently evidenced before its status is upgraded.
