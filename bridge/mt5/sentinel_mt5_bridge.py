"""Local, read-only HTTP bridge for a logged-in MetaTrader 5 desktop terminal.

Security boundary: loopback only, bearer-token authenticated, GET-only, no trading API calls.
"""
from __future__ import annotations

import hmac
import json
import os
import re
import secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

SYMBOL_RE = re.compile(r"^[A-Za-z0-9._-]{1,32}$")
ACCOUNT_MODES = {0: "DEMO", 1: "CONTEST", 2: "REAL"}
TIMEFRAME_NAMES = ("M1", "M2", "M3", "M4", "M5", "M6", "M10", "M12", "M15", "M20", "M30", "H1", "H2", "H3", "H4", "H6", "H8", "H12", "D1", "W1", "MN1")
MAX_CANDLES = 2000


def build_server(mt5, token: str, host: str = "127.0.0.1", port: int = 8765):
    if host not in ("127.0.0.1", "localhost", "::1"):
        raise ValueError("Bridge must bind to loopback only")
    if not isinstance(token, str) or len(token) < 32:
        raise ValueError("SENTINEL_MT5_BRIDGE_TOKEN must contain at least 32 characters")

    class Handler(BaseHTTPRequestHandler):
        server_version = "SentinelMT5ReadOnly/1.0"
        sys_version = ""

        def log_message(self, _format, *_args):
            # Do not log request headers, tokens, account data, or query strings.
            return

        def _send(self, status: int, payload: dict):
            body = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            self._send(405, {"error": "method_not_allowed"})

        def do_PUT(self):
            self._send(405, {"error": "method_not_allowed"})

        def do_PATCH(self):
            self._send(405, {"error": "method_not_allowed"})

        def do_DELETE(self):
            self._send(405, {"error": "method_not_allowed"})

        def do_GET(self):
            supplied = self.headers.get("Authorization", "")
            expected = "Bearer " + token
            if not hmac.compare_digest(supplied, expected):
                self._send(401, {"error": "unauthorized"})
                return

            parsed = urlparse(self.path)
            if parsed.path == "/health":
                terminal = mt5.terminal_info()
                if terminal is None:
                    self._send(503, {"connected": False, "terminal": "MetaTrader 5"})
                    return
                connected = bool(getattr(terminal, "connected", False))
                self._send(200 if connected else 503, {
                    "connected": connected, "terminal": "MetaTrader 5"
                })
                return

            if parsed.path == "/account":
                account = mt5.account_info()
                if account is None:
                    self._send(503, {"error": "account_unavailable"})
                    return
                raw_mode = getattr(account, "trade_mode", None)
                mode = ACCOUNT_MODES.get(raw_mode)
                if mode is None:
                    self._send(503, {"error": "unknown_account_mode"})
                    return
                values = {
                    "login": getattr(account, "login", None),
                    "server": getattr(account, "server", None),
                    "mode": mode,
                    "currency": getattr(account, "currency", None),
                    "balance": getattr(account, "balance", None),
                    "equity": getattr(account, "equity", None),
                    "margin": getattr(account, "margin", None),
                    "marginFree": getattr(account, "margin_free", None),
                    "tradeAllowed": getattr(account, "trade_allowed", None),
                }
                if (not isinstance(values["login"], int)
                    or not isinstance(values["server"], str)
                    or not isinstance(values["currency"], str)
                    or not all(isinstance(values[k], (int, float)) and
                               not isinstance(values[k], bool) for k in
                               ("balance", "equity", "margin", "marginFree"))
                    or not isinstance(values["tradeAllowed"], bool)):
                    self._send(503, {"error": "invalid_account_snapshot"})
                    return
                self._send(200, values)
                return

            if parsed.path == "/candles":
                query = parse_qs(parsed.query, strict_parsing=False)
                symbols = query.get("symbol", [])
                timeframes = query.get("timeframe", [])
                counts = query.get("count", [])
                if (len(symbols) != 1 or not SYMBOL_RE.fullmatch(symbols[0])
                    or len(timeframes) != 1 or timeframes[0] not in TIMEFRAME_NAMES
                    or len(counts) != 1 or not counts[0].isdigit()):
                    self._send(400, {"error": "invalid_candle_request"})
                    return
                count = int(counts[0])
                if count < 30 or count > MAX_CANDLES:
                    self._send(400, {"error": "invalid_candle_count"})
                    return
                symbol, timeframe = symbols[0], timeframes[0]
                constant = getattr(mt5, "TIMEFRAME_" + timeframe, None)
                if constant is None:
                    self._send(503, {"error": "timeframe_unavailable"})
                    return
                rates = mt5.copy_rates_from_pos(symbol, constant, 0, count)
                if rates is None or len(rates) < 30:
                    self._send(503, {"error": "candles_unavailable"})
                    return
                candles = []
                previous_time = 0
                for rate in sorted(rates, key=lambda item: int(item["time"])):
                    stamp = int(rate["time"])
                    values = [float(rate[key]) for key in ("open", "high", "low", "close")]
                    open_price, high, low, close = values
                    volume = int(rate["tick_volume"])
                    if (stamp <= previous_time or stamp <= 0 or not all(map(lambda x: x > 0 and x < float("inf"), values))
                        or high < max(open_price, close, low) or low > min(open_price, close, high)
                        or volume < 0):
                        self._send(503, {"error": "invalid_candle_data"})
                        return
                    previous_time = stamp
                    candles.append({"time": stamp, "open": open_price, "high": high,
                                    "low": low, "close": close, "volume": volume})
                self._send(200, {"symbol": symbol, "timeframe": timeframe, "candles": candles})
                return

            if parsed.path == "/tick":
                query = parse_qs(parsed.query, strict_parsing=False)
                symbols = query.get("symbol", [])
                if len(symbols) != 1 or not SYMBOL_RE.fullmatch(symbols[0]):
                    self._send(400, {"error": "invalid_symbol"})
                    return
                symbol = symbols[0]
                tick = mt5.symbol_info_tick(symbol)
                if tick is None:
                    self._send(503, {"error": "tick_unavailable"})
                    return
                bid, ask, last = (getattr(tick, key, None) for key in ("bid", "ask", "last"))
                timestamp = getattr(tick, "time", None)
                if (not all(isinstance(v, (int, float)) and not isinstance(v, bool)
                            for v in (bid, ask, last))
                    or bid <= 0 or ask < bid
                    or not isinstance(timestamp, int)):
                    self._send(503, {"error": "invalid_tick"})
                    return
                self._send(200, {
                    "symbol": symbol, "time": timestamp,
                    "bid": bid, "ask": ask, "last": last
                })
                return

            self._send(404, {"error": "not_found"})

    return ThreadingHTTPServer((host, port), Handler)


def main():
    import MetaTrader5 as mt5

    token = os.environ.get("SENTINEL_MT5_BRIDGE_TOKEN", "")
    if len(token) < 32:
        raise SystemExit("Set SENTINEL_MT5_BRIDGE_TOKEN to a private random value of at least 32 characters.")
    if not mt5.initialize():
        raise SystemExit("MetaTrader 5 initialize failed. Open the desktop terminal and sign in first.")
    server = build_server(mt5, token, "127.0.0.1", int(os.environ.get("SENTINEL_MT5_BRIDGE_PORT", "8765")))
    print("Sentinel MT5 read-only bridge listening on 127.0.0.1. Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        mt5.shutdown()


if __name__ == "__main__":
    main()
