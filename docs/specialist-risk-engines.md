# Specialist risk engines and persistent control state

Sentinel has distinct system-specific risk assessments. All systems share the central account-loss and drawdown veto, but each requires its own evidence and thresholds. Policies are explicit inputs and must be stored in protected configuration; no strategy may relax them.

| System | Dedicated safety evidence |
|---|---|
| Forex | Trading session, macro blackout, weekend gaps, rollover costs, margin level, spread/slippage |
| Binary options | Authorised provider and jurisdiction, maximum loss, payout ratio, expiry, independent price feed |
| Sports betting | Authorised operator and jurisdiction, verified event/odds, suspended-market state, event integrity, stake cap |
| Crypto | Exchange health, withdrawals, funding, liquidation buffer, custody/counterparty and token-contract risk; Bitcoin additionally requires issuance/halving freshness, network health/hash-rate, miner-flow risk, spot/perpetual basis and exchange concentration |
| Shares/stocks | Exchange session, trading halts, corporate actions, earnings blackout, borrow availability |
| ETFs | Venue/halts, NAV premium/discount, tracking difference, current holdings, creation/redemption health and underlying liquidity |
| Indexes | Venue/volatility halts, advance-decline ratio, constituent breadth/concentration and cash/futures basis |
| Precious metals | Session, current real-yield data, central-bank demand, spot/futures basis and verified contract/delivery |
| Energy | Current inventory/weather, supply disruption, expiry and delivery constraints |
| Agriculture | Current crop/weather/inventory reports, seasonal history, expiry and delivery constraints |
| Bonds | Issuer credit, duration stress and settlement |
| Futures | Contract, expiry, first-notice date, settlement, delivery eligibility, open interest, roll schedule and variation-margin stress |
| Options | Contract, expiry, settlement, exercise style, assignment risk, implied volatility, liquidity, maximum loss and margin stress |

Every assessment fails closed on missing, malformed, stale or out-of-range evidence and reports missing specialist evidence explicitly. Bitcoin is treated as a crypto instrument with additional Bitcoin-only checks; it is not reduced to a generic crypto profile. A local system failure pauses that system; account loss/drawdown or unreliable global state halts all new exposure. These modules do not place bets or trades.

## Shared risk-control state

The control-state service uses versioned append events and an atomic compare-and-append store contract. It supports global halt, per-system pause, strategy quarantine and independently approved resume/clear operations. A stale concurrent writer must fail closed. Every production adapter must implement `appendIfVersion` as a durable, transactional, cross-worker atomic operation with immutable audit history.

The included in-memory adapter exists only for unit tests and process-local demonstrations. It is NOT durable and must never be used in production. Production database schema, transaction isolation, authenticated operator identity, tamper-evident audit, alert delivery, multi-region recovery and end-to-end broker-gateway enforcement remain unimplemented. Execution stays disabled.
