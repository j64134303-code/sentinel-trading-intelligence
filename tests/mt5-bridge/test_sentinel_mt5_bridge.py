import json
import pathlib
import sys
import threading
import unittest
from types import SimpleNamespace
from urllib.request import Request, urlopen
from urllib.error import HTTPError

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "bridge" / "mt5"))
from sentinel_mt5_bridge import build_server

TOKEN = "unit-test-token-with-at-least-thirty-two-characters"


class FakeMT5:
    TIMEFRAME_M1 = 1

    def copy_rates_from_pos(self, symbol, timeframe, start, count):
        return [{"time": 1700000000 + i * 60, "open": 1.1, "high": 1.101,
                 "low": 1.099, "close": 1.1005, "tick_volume": 10}
                for i in range(30)]

    def terminal_info(self):
        return SimpleNamespace(connected=True)

    def account_info(self):
        return SimpleNamespace(login=123456, server="Demo-Server", trade_mode=0,
            currency="USD", balance=10000.0, equity=10000.0, margin=0.0,
            margin_free=10000.0, trade_allowed=True)

    def symbol_info_tick(self, symbol):
        return SimpleNamespace(time=1700000000, bid=1.1, ask=1.1001, last=1.10005)


class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.server = build_server(FakeMT5(), TOKEN, port=0)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = "http://127.0.0.1:%d" % self.server.server_address[1]

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    def request(self, path, method="GET", token=TOKEN):
        headers = {"Authorization": "Bearer " + token} if token else {}
        req = Request(self.base + path, headers=headers, method=method)
        try:
            with urlopen(req, timeout=2) as response:
                return response.status, json.loads(response.read())
        except HTTPError as error:
            return error.code, json.loads(error.read())

    def test_health_requires_auth_and_reports_terminal(self):
        self.assertEqual(self.request("/health", token="")[0], 401)
        status, body = self.request("/health")
        self.assertEqual(status, 200)
        self.assertEqual(body, {"connected": True, "terminal": "MetaTrader 5"})

    def test_account_exposes_demo_mode_and_snapshot(self):
        status, body = self.request("/account")
        self.assertEqual(status, 200)
        self.assertEqual(body["mode"], "DEMO")
        self.assertEqual(body["login"], 123456)

    def test_tick_returns_requested_symbol(self):
        status, body = self.request("/tick?symbol=EURUSD")
        self.assertEqual(status, 200)
        self.assertEqual(body["symbol"], "EURUSD")
        self.assertGreater(body["ask"], body["bid"])


    def test_candles_are_read_only_and_chronological(self):
        status, body = self.request("/candles?symbol=EURUSD&timeframe=M1&count=30")
        self.assertEqual(status, 200)
        self.assertEqual(len(body["candles"]), 30)
        self.assertLess(body["candles"][0]["time"], body["candles"][-1]["time"])
        self.assertEqual(body["timeframe"], "M1")

    def test_invalid_candle_requests_fail_closed(self):
        self.assertEqual(self.request("/candles")[0], 400)
        self.assertEqual(self.request("/candles?symbol=EURUSD&timeframe=M1&count=5001")[0], 400)
        self.assertEqual(self.request("/candles?symbol=../x&timeframe=M1&count=30")[0], 400)

    def test_invalid_symbol_and_unknown_route_are_rejected(self):
        self.assertEqual(self.request("/tick?symbol=../account")[0], 400)
        self.assertEqual(self.request("/tick")[0], 400)
        self.assertEqual(self.request("/orders")[0], 404)

    def test_mutating_http_method_is_rejected(self):
        self.assertEqual(self.request("/account", method="POST")[0], 405)

    def test_non_loopback_bind_is_rejected(self):
        with self.assertRaises(ValueError):
            build_server(FakeMT5(), TOKEN, host="0.0.0.0", port=8765)


if __name__ == "__main__":
    unittest.main()
