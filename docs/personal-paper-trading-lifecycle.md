# Personal paper-trading lifecycle

This layer connects the personal trading A/B authority decision to Sentinel's existing authenticated multi-source paper execution service.

## Flow

1. Evaluate the proposal against the selected automatic or approval-required mode.
2. Block if any owner limit, kill switch, independent risk, data freshness, account reconciliation, symbol allowlist or expiry check fails.
3. In approval-required mode, wait for approval bound to the exact proposal revision and fingerprint.
4. Verify that the proposed paper order exactly matches proposal ID, strategy, symbol, side, quantity, entry limit and chronology.
5. Pass the order through authenticated independent quotes, signed depth reconciliation, look-ahead checks and conservative IOC paper simulation.
6. Persist the result through the supplied paper journal before reporting it as recorded.

## Safety and limitations

This service is paper-only. It cannot submit broker orders. Automatic authorization is not live-order permission. The authority and order checks run before the paper simulator, and the simulator retains its independent feed and depth checks. A journal failure is surfaced as rejected/not written. This service does not yet provide a complete cash/position ledger, persistent user mode settings, authenticated UI approval workflow, live broker adapter or deployment.

## Verification

Tests cover both modes, exact approval binding, order/proposal mismatch, risk and kill-switch rejection, authenticated quote/depth path, and journal failure.
