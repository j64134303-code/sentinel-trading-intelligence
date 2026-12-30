# Portfolio Intelligence and Risk Aggregation

## Purpose

The portfolio intelligence layer is an independent veto between specialist strategies and any future order-authorisation workflow. Individual strategies can propose an opportunity, but they cannot see or override the full portfolio risk picture. This module returns only `CLEAR` or `BLOCK`; it never creates an order or recommends a trade.

## What is aggregated

- **Stop risk:** sum of each open position, pending order and unreconciled/unknown broker outcome's conservative stop loss in account currency, including estimated costs. Unknown order states remain fully counted until broker reconciliation.
- **Gross exposure:** absolute market value across all positions, divided by current account equity.
- **Single-symbol concentration:** combines multiple legs in the same instrument before applying the limit.
- **Asset-class concentration:** Forex, crypto, stocks, commodities, derivatives and other instrument classes remain separately visible.
- **Sector and venue concentration:** identifies exposure clustered in the same economic sector or broker/exchange.
- **Currency and macro factors:** both net and gross currency exposure plus signed cross-asset factor exposures (e.g. rates, equity beta, duration and volatility) are measured. Netting cannot hide large offsetting gross positions.
- **Correlation clusters:** timestamped, sample-qualified pair estimates are required when configured. The guard treats large absolute correlations conservatively and does not grant a diversification credit for negative correlation.
- **Stress scenarios:** named adverse losses are summed without assuming offsets or diversification.
- **Liquidity exit horizon:** the slowest estimated exit time can block a portfolio that cannot be reduced within its risk policy.
- **Portfolio drawdown:** a peak-to-trough drawdown limit is independently enforced.

## Correlation estimation\n\nA separate estimator computes pairwise Pearson correlation only on exact shared timestamps. It refuses interpolation, forward-fill, future observations, stale series, duplicate/out-of-order timestamps, zero-variance series, non-finite values, insufficient aligned samples and oversized histories. The portfolio gate then checks the estimate age and sample count again. Correlation remains a diagnostic: Pearson estimates can miss nonlinear dependence, tail co-movement and regime changes.\n\n## Fail-closed controls

The module counts OPEN, PENDING and UNKNOWN broker exposure legs together; unconfirmed order outcomes are never assumed cancelled. It blocks on malformed positions, duplicate position IDs, invalid numbers, missing currency/stress evidence, stale or future-dated correlation estimates, insufficient correlation samples, duplicate or out-of-portfolio correlation pairs, missing required pairs, invalid limits, excessive input counts, and arithmetic overflow. An incomplete correlation matrix cannot be treated as zero correlation when complete coverage is required.

The policy is explicit input and must be owned by a separately protected configuration layer. Strategies must not be able to relax it. Production integration must authenticate the source of equity, positions, exposures, stress estimates and correlation evidence; validate timestamps and account-currency conversions; and persist an immutable audit record for every assessment.

## Important limitations and next engineering requirements

This module **does not estimate correlations**. A separate data/research service must calculate them from synchronised, clean return observations with documented sampling frequency, window, outlier policy, missing-data policy and regime. A raw sample count is not proof that the estimate is statistically reliable. Production should also use stress correlations, tail dependence and factor models, not Pearson correlation alone.

The current stress engine consumes externally supplied per-position scenario losses and adds them conservatively. It does not generate shocks or reprice instruments. Before any production decision, specialist repricers must model FX gaps and basis, crypto venue/liquidation/custody events, equity earnings gaps and halts, futures limit moves/expiry/variation margin, options volatility-surface and Greek shocks, rates/curve shifts, spread widening, slippage, partial fills and market closures.

Factor exposures are supplied by verified specialist risk models and must use consistent definitions, units, sign conventions and account-currency conversion. Risk amount at stop is not guaranteed maximum loss. Stops can gap, slip, fail to execute or be rejected. Portfolio policy must separately define gap/stress buffers, margin/liquidation risk and emergency reduction rules. Correlation and exposure snapshots must be time-aligned to the same portfolio valuation instant.

## Release posture

- Unit and adversarial regression tests are necessary, not sufficient.
- No live execution is enabled by this module.
- No strategy can promote itself because this assessment returns CLEAR.
- Production requires independent security review, authenticated broker reconciliation, transactional state, operational monitoring, disaster recovery, and explicit human approval.
- No claim of vulnerability-free software, guaranteed capital protection or profitable trading is made.
