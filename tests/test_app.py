"""stock-screener 後端測試（不需要網路、不需要 yfinance 真實套件）。

執行：
    python -m unittest discover -s tests -v
"""

import sys
import types
import unittest
from unittest import mock

# 在 import app 之前先塞入假的 yfinance，讓測試完全離線。
if "yfinance" not in sys.modules:
    fake_yf = types.ModuleType("yfinance")

    class _Ticker:  # pragma: no cover - 只為滿足 import
        def __init__(self, symbol):
            self.symbol = symbol

        @property
        def info(self):
            return {}

    fake_yf.Ticker = _Ticker
    sys.modules["yfinance"] = fake_yf

import app as app_module  # noqa: E402


def _fake_row(symbol):
    return {
        "symbol": symbol,
        "name": f"{symbol} Inc.",
        "currency": "USD",
        "price": 100.0,
        "change_pct": 1.5,
        "market Cap": 1e9,
        "pe": 20.0,
        "forward_pe": 18.0,
        "volume": 1000,
        "avg_volume": 900,
        "fifty_two_week_high": 120.0,
        "fifty_two_week_low": 80.0,
        "dividend_yield": 0.01,
        "exchange": "NMS",
    }


class ApiStocksTest(unittest.TestCase):
    def setUp(self):
        app_module._stock_cache.update(
            {"data": None, "timestamp": 0, "symbols": ["AAPL", "MSFT", "NFLX"]}
        )
        self.client = app_module.app.test_client()
        self.fetch = mock.Mock(
            side_effect=lambda symbols: [_fake_row(s) for s in symbols]
        )
        patcher = mock.patch.object(app_module, "_fetch_all", self.fetch)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_index_served(self):
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        self.assertIn(b"Stock Screener", res.data)

    def test_returns_results(self):
        res = self.client.get("/api/stocks")
        self.assertEqual(res.status_code, 200)
        body = res.get_json()
        self.assertEqual(body["count"], 3)
        self.assertEqual(body["symbols"], ["AAPL", "MSFT", "NFLX"])
        self.assertEqual(len(body["results"]), 3)
        self.assertIn("updated", body)

    def test_cache_hit_does_not_refetch(self):
        self.client.get("/api/stocks")
        self.client.get("/api/stocks")
        self.assertEqual(self.fetch.call_count, 1)

    def test_refresh_param_bypasses_cache(self):
        first = self.client.get("/api/stocks").get_json()
        second = self.client.get("/api/stocks").get_json()
        self.assertEqual(self.fetch.call_count, 1)
        self.assertEqual(first["updated"], second["updated"])

        refreshed = self.client.get("/api/stocks?refresh=1").get_json()
        self.assertEqual(self.fetch.call_count, 2)
        self.assertGreaterEqual(refreshed["updated"], second["updated"])

    def test_search_and_sort(self):
        body = self.client.get("/api/stocks?q=msft").get_json()
        self.assertEqual([r["symbol"] for r in body["results"]], ["MSFT"])

        body = self.client.get(
            "/api/stocks?sort_by=price&sort_order=asc"
        ).get_json()
        prices = [r["price"] for r in body["results"]]
        self.assertEqual(prices, sorted(prices))

    def test_rows_without_price_are_dropped(self):
        self.fetch.side_effect = lambda symbols: [
            _fake_row("AAPL"),
            {"symbol": "ATG", "name": "ATG", "price": None, "error": "no_data"},
        ]
        body = self.client.get("/api/stocks").get_json()
        self.assertEqual([r["symbol"] for r in body["results"]], ["AAPL"])


class SymbolsTest(unittest.TestCase):
    def test_no_duplicate_symbols(self):
        symbols = app_module.DEFAULT_SYMBOLS
        duplicates = {s for s in symbols if symbols.count(s) > 1}
        self.assertEqual(duplicates, set())


if __name__ == "__main__":
    unittest.main()
