# Specialist settlement and valuation primitives

These deterministic primitives add limited, explicit calculations; they do not replace venue/broker contract masters or independent accounting reconciliation.

- **Bonds:** accrued coupon is calculated from face value, annual coupon rate, previous/next coupon dates, as-of date and explicit ACT/360, ACT/365 or 30E/360 convention. Dirty price per 100 is clean price plus accrued interest per 100. This does not price credit risk, embedded options, inflation linkage, amortisation, ex-coupon periods, stubs, business-day adjustments or complex coupon schedules. Those must block the general adapter until modelled.
- **Options:** expiry settlement calculates intrinsic value only after expiry and with explicit right, exercise and cash/physical settlement. Cash-settled contracts return cash intrinsic; physically settled contracts return the underlying delivery quantity and explicitly require delivery handling. This is not pre-expiry fair value, volatility modelling, Greeks, early exercise optimisation or margin calculation.
- **Futures:** variation cash is contracts × multiplier × (new settlement − prior settlement), requiring authenticated fresh settlement evidence. It does not infer initial/maintenance margin, delivery or roll.
- **Margin:** a provider/venue requirement is accepted only with authenticated fresh evidence, matching venue/instrument identity, nonnegative maintenance margin and initial margin not below maintenance. It does not calculate margin independently.

All results must be carried as signed, idempotent ledger events through the durable accounting store. Do not post settlement twice. Currency conversion, fees, tax, corporate actions and broker statement reconciliation remain separate controls. No live execution is enabled.
