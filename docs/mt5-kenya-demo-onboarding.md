# Kenya MT5 demo onboarding for Sentinel

## Candidate route: FXTM Kenya

FXTM's Kenya site advertises a free demo account and lists MetaTrader 5 among its supported platforms:

- Demo account: https://www.fxtm.com/en-KE/trading/accounts/demo-trading/
- MT5/platform information: https://www.fxtm.com/en-KE/trading/accounts/demo-trading/

The page identifies Exinity Capital East Africa Ltd as a CMA-regulated non-dealing online forex broker, licence 135. This is a candidate route, not a guarantee of account acceptance, server/API compatibility, or suitability. Confirm the current legal entity, terms, fees, and demo availability directly with the broker before opening anything.

The CMA's current licensee information should be checked at https://licensees.cma.or.ke/ before any future real-money account is considered.

## Important distinction

A MetaTrader 5 login is not an API token. The broker supplies a demo login, password, and server name. Sentinel's current MT5 connector does not accept those credentials directly: it talks to a local companion bridge beside a running, logged-in MT5 desktop terminal.

## Current Sentinel boundary

- `src/execution/mt5-readonly-client.ts` is a read-only TypeScript HTTP client.
- The local companion bridge is not implemented yet.
- No MT5 broker account is connected or verified.
- No demo order execution exists.
- Live-money execution remains disabled.
- Never send MT5 passwords, investor passwords, API keys, or tokens in chat or commit them to the repository.

## Device constraint

The official MetaTrader5 Python integration requires a running desktop terminal and its local terminal interface. The user's Android phone cannot host this bridge. A Windows computer that can run MT5 is required for the current bridge design. Do not ask the user to buy a VPS or paid hosting just to proceed.

## Safe next steps

1. Confirm the user wants to use FXTM Kenya as the candidate demo provider; do not create an account or submit personal documents on the user's behalf.
2. If the user independently opens a demo account, obtain the broker's exact MT5 server name and confirm the terminal platform is MT5.
3. Implement and test the companion bridge with read-only methods only, including authentication, loopback binding, symbol validation, freshness checks, and sanitized responses.
4. First run health/account/tick read-only checks on a desktop MT5 terminal. Validate account mode is demo and preserve broker/account identity.
5. Only after read-only verification and separate safety review consider a demo-only execution phase. Live-money execution is out of scope.

## References

- FXTM Kenya demo account and platform information: https://www.fxtm.com/en-KE/trading/accounts/demo-trading/
- CMA licensee portal: https://licensees.cma.or.ke/
- MetaTrader 5 Python integration: https://www.mql5.com/en/docs/python_metatrader5
