# Specialist instrument accounting

Sentinel uses a common auditable output contract but never a single universal cash/P&L formula. Every position uses an explicit instrument type and verified contract terms.

## Deterministic models and boundaries

- **Forex:** quantity is lots; contract terms supply base units per lot. Mark-to-market is signed lots × units per lot × (mark − accounting reference), in quote currency. Cross-currency conversion requires fresh authenticated independent FX source groups; material disagreement makes the report incomplete.
- **Spot crypto, shares and ETFs:** explicit units per contract; cash principal is booked as signed units × price × units-per-contract in quote currency. Dividends, splits, mergers, withholding tax and delistings require separately referenced corporate-action events.
- **CFDs:** explicit cash-settled multiplier; mark-to-market is separate from principal. Borrow, financing, dividend adjustments, margin and close-out rules require authenticated provider evidence.
- **Futures:** explicit contract multiplier and daily-variation settlement. The reference price is the last accepted settlement basis. Full notional is not booked as cash principal. Initial/maintenance margin, variation cash settlements, expiry, first-notice/delivery and rolls need venue-specific evidence.
- **Linear perpetuals:** explicit linear payoff and funding interval. Funding is an itemised cashflow aligned to the contract interval. Inverse and quanto products are unsupported until settlement currency and payoff are explicitly specified.
- **Options:** a premium mark alone is insufficient. Dedicated volatility surface, Greeks, exercise/assignment, expiry and settlement evidence are required; mark-only valuation returns INCOMPLETE.
- **Bonds:** clean price alone is insufficient. Dirty-price settlement requires accrued interest, coupon schedule, day-count convention, credit terms and settlement evidence.

## Evidence and controls

Marks and cost bundles must be fresh and authenticated. Currency conversion requires multiple independent source groups; disagreement blocks completeness. Costs are separated into commission, exchange fees, taxes, borrow, financing and funding. Unsupported cost categories are rejected. Contract terms must be valid and arithmetic finite.

COMPLETE means only this module's supplied inputs and formulas passed. It is not proof of broker reconciliation, complete account equity, margin sufficiency, tax correctness, regulatory permission or profitability. INCOMPLETE and HALT must block dependent account valuation and new exposure. No automatic position adjustment is made to match broker snapshots.

## Remaining specialist integrations

This module still needs signed cash event schemas, durable event sourcing, venue contract-master ingestion, FX forward/multi-currency settlement, futures variation-margin cash events and rolls, option pricing/Greeks/exercise/assignment and settlement, bond accrued-interest/day-count/coupon engine, corporate actions, perpetual funding settlement, CFD swap/dividend adjustments, margin models, independent provider calibration and broker statement reconciliation. No live broker or pricing provider is connected; live execution remains disabled.
