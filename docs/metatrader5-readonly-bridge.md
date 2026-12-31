# MetaTrader 5 read-only bridge

MetaTrader 5's official Python integration communicates with a running desktop terminal through its local inter-process interface. It is not a hosted REST API. See the official MQL5 Python integration guide: https://www.mql5.com/en/docs/python_metatrader5

Sentinel's TypeScript client talks to a companion bridge that must run on the same machine as the logged-in MT5 terminal. The bridge must:
- bind only to 127.0.0.1 / localhost;
- require a long random bearer token from an environment variable;
- expose GET-only /health, /account and /tick?symbol=... endpoints;
- call only MT5 read functions such as terminal_info, account_info and symbol_info_tick;
- never expose order_send, order_check, order modification, withdrawal or transfer routes;
- return only sanitized JSON and never log credentials;
- use a dedicated demo account for initial verification.

The Sentinel client rejects non-loopback bridge hosts and exposes read-only methods only. A remote Sentinel deployment cannot reach a user's localhost directly; a secure, explicitly configured private tunnel or same-host deployment would be needed. Do not expose the bridge directly to the public internet.

## Verification boundary

The TypeScript client tests use mocked HTTP responses. They do not prove that a terminal is installed, logged in, connected to a broker, or returning live quotes. A real demo-account test requires a Windows machine with MT5 terminal running and an eligible broker demo account. Live monitoring must use a separately configured account and remain read-only.
