# Real PostgreSQL integration setup (paper-only)

Sentinel's PostgreSQL adapter is provider-neutral. Neon is one possible free PostgreSQL host; it is not required by the code.

## Cost and limits

Neon's published Free plan is $0/month and currently lists 1 GB storage per project, 100 compute-hours per month, and 5 GB public network transfer per project. Compute suspends after five minutes of inactivity. Limits can change; check the official [Neon plan documentation](https://neon.com/docs/introduction/plans) before creating anything. A free database is suitable for initial integration testing, not a guarantee of production availability, backups, security certification, or live-trading readiness.

## Create an isolated Sentinel database

1. Open [Neon Console](https://console.neon.tech/).
2. Create a new project named `Sentinel-Paper-Test` on the Free plan, if the free option is still offered.
3. Do not connect it to NYX or reuse a NYX database.
4. Copy the PostgreSQL connection string. Keep it private; never paste it into source files, issues, chat messages, or commits.
5. Open the project's SQL Editor and run the complete contents of `migrations/007_sentinel_paper_account_ledger.sql`.
6. Confirm the migration succeeds before running integration tests.

The migration creates a private schema, revokes PUBLIC access, and makes the account event ledger append-only. The database owner used by the app must retain access. Do not expose this schema through a public REST/Data API.

## Enable real-database CI (optional)

Only use a dedicated disposable test database. The integration test creates a uniquely named paper account and two synthetic paper executions on every run; it intentionally does not delete append-only history.

In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:

- Name: `SENTINEL_TEST_DATABASE_URL`
- Value: the Neon PostgreSQL connection string

The workflow runs the integration test only when this secret exists. It explicitly marks the target as disposable. Never use a production or personal account database for this test.

## What the integration test proves

- The real PostgreSQL driver can connect over TLS.
- The migration created both required tables.
- Two simultaneous synthetic paper executions commit as ordered events.
- Account state and event history can be read back and verified after commit.

It does not test broker execution, live funds, real exchange fills, production availability, or disaster recovery across provider outages. Those remain separate release gates.
