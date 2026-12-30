# Pre-submission safety gate

The order safety gate is a fail-closed precondition check for a future broker gateway. It checks global kill-switch state, strategy quarantine, broker reconciliation, market-data integrity, account drawdown, freshness of the safety snapshot, order lifecycle state and explicit approval.

The gate never submits, cancels, amends or closes an order. It returns `allowed: false` even when all checks pass because this repository remains execution-disabled. A future broker adapter must call the guard immediately before every submission and amendment, load authoritative state atomically, and treat unavailable state or guard errors as a block.

A production implementation still requires durable shared kill-switch/quarantine state, atomic transactions or equivalent concurrency control, broker-specific reconciliation, signed/audited operator actions, race-condition tests and an independently reviewed order gateway. A local in-memory flag is not sufficient across workers or processes.
