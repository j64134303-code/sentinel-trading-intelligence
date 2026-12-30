# Global event intelligence

Sentinel's event-intelligence layer adds point-in-time release interpretation on top of the existing deterministic event blackout gate.

## Coverage
Central-bank decisions, inflation, employment, GDP, PMI, inventories, supply disruptions, geopolitical developments, auctions, corporate earnings, token unlocks, network events and regulatory events. Each event carries instrument/asset-class/currency/sector/region targeting, scheduled time, publication/availability time, source groups and a versioned data vintage.

## Surprise and revisions
Where consensus, actual and a historical surprise standard deviation exist, the engine computes a standardised surprise: (actual - consensus) / historical standard deviation. Prior-period revisions are separately measured. Surprise magnitude is contextual risk information, never a directional trade instruction. Out-of-range surprises fail closed; material but plausible surprises require review.

## Point-in-time protections
An actual cannot be used before its scheduled release; an observation or revision cannot be used before its availability timestamp. Feed staleness, duplicate IDs, invalid chronology, weak source independence, malformed targeting and invalid values block assessment. Preserve each provider's original vintage and availability timestamp; never rewrite prior decisions using revised data.

## Horizon-aware event controls
Pre-release blackout and post-release stabilisation windows are independently configured for LOW, MEDIUM, HIGH and CRITICAL events, then adjusted by a separately configured holding-horizon multiplier for very short (up to 10 minutes), intraday, swing (up to 30 days) and longer trades. This prevents a one-minute strategy from inheriting the same event window as a multi-month position. The same event can affect multiple asset classes, but target matching is explicit. A provider must populate symbol, asset class, currency, sector and region mappings from verified metadata. Broad region/sector matching is intentionally conservative and should be narrowed by a production impact map.

## Limits and production requirements
This module consumes supplied evidence; it does not fetch a calendar, predict geopolitical events, infer causal market reactions or place orders. Source-group labels are not proof of independence. Production needs licensed calendars/news, authenticated provenance, release-time corrections, instrument-specific impact maps, event deduplication across vendors, durable immutable vintages, time-zone/calendar validation, post-release volatility/liquidity monitoring and independently validated horizon-specific reaction models. No event surprise is a probability of profit or trade signal.
