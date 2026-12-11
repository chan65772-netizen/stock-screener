"""Stock Screener — 美股 簡易版
後端：Flask + yfinance（免 API key）
路由：
  GET  /             -> 前端頁面
  GET  /api/stocks   -> 美股清單 + 數據（含快取）
"""

import os
import time
import json
import logging
from pathlib import Path

import yfinance as yf
from flask import Flask, jsonify, request, send_from_directory

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).parent
app = Flask(__name__, static_folder=str(BASE_DIR / "static"), template_folder=str(BASE_DIR / "templates"))

# ── 配置 ────────────────────────────────────────────────────────────────
# 快取：TTL 秒（避免連太頻 yfinance 被限流）
STOCKS_CACHE_TTL = int(os.getenv("STOCKS_CACHE_TTL", "300"))
REFRESH_TOKEN = os.getenv("REFRESH_TOKEN", "change-me")

# 粗略美股標的表（可後續擴展成 S&P 500 / Nasdaq 清單）
DEFAULT_SYMBOLS = [
    "AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "META", "NFLX", "TSLA",
    "BRK-B", "JPM", "V", "UNH", "HD", "MA", "PG", "DIS", "ADBE",
    "CMCSA", "AMAT", "ASML", "AVGO", "ATG", "BKNG", "BLK", "BMY",
    "CSCO", "COST", "DAL", "DPZ", "DHR", "DELL", "EFH", "FLIR", "FRT",
    "GD", "GE", "GEHC", "GIS", "GLW", "GWW", "HAL", "HAS", "HCA", "HES",
    "HON", "IBM", "INTC", "INTU", "IP", "JNJ", "KMB", "LLY", "LMT",
    "LOW", "MCO", "MDT", "MGM", "MMM", "MO", "MRK", "MS", "NDAQ", "NEE",
    "NKE", "NSC", "NVR", "OKC", "OKE", "ORCL", "PAYX", "PCG",
    "PEP", "PFE", "PH", "PYPL", "QCOM", "RRC", "RTN", "SBUX", "SLB",
    "SNA", "SOLV", "SPGI", "SWK", "SYK", "T", "TDG", "TDY", "TMO", "TRV",
    "UAL", "UPS", "UTX", "VFC", "VLO", "VRSN", "VZ", "WAB", "WBA", "WHR",
    "WY", "XYL", "YUM", "ZBH", "ZTS",
]

# 簡易快取
_stock_cache = {"data": None, "timestamp": 0, "symbols": list(DEFAULT_SYMBOLS)}


# ── 工具 ────────────────────────────────────────────────────────────────
def _fetch_one(symbol: str) -> dict:
    """獲取單個股票數據，缺字段補 None；失敗則返回 error 標記。"""
    try:
        t = yf.Ticker(symbol)
        info = t.info or {}
        # 404/無數據直接標記
        if not info or info.get("error") is not None:
            return {"symbol": symbol, "name": symbol, "price": None, "error": "no_data"}
        return {
            "symbol": symbol,
            "name": info.get("longName") or info.get("shortName") or symbol,
            "currency": info.get("currency", "USD"),
            "price": _to_float(info.get("currentPrice") or info.get("regularMarketPrice")),
            "change_pct": _to_float(info.get("regularMarketChangePercent") or info.get("changePercent")),
            "market Cap": _to_float(info.get("marketCap")),
            "pe": _to_float(info.get("trailingPE")),
            "forward_pe": _to_float(info.get("forwardPE")),
            "volume": _to_int(info.get("volume")),
            "avg_volume": _to_int(info.get("averageVolume")),
            "fifty_two_week_high": _to_float(info.get("fiftyTwoWeekHigh")),
            "fifty_two_week_low": _to_float(info.get("fiftyTwoWeekLow")),
            "dividend_yield": _to_float(info.get("dividendYield")),
            "exchange": info.get("exchange") or "NMS",
        }
    except Exception as e:
        logger.warning("Failed to fetch %s: %s", symbol, e)
        return {"symbol": symbol, "name": symbol, "price": None, "error": str(e)}


def _to_float(v) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _to_int(v) -> int | None:
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


def _fetch_all(symbols: list[str]) -> list[dict]:
    """逐標的獲取數據。"""
    results = []
    for s in symbols:
        results.append(_fetch_one(s))
        # 稍微休息，降低被限流風險
        time.sleep(0.05)
    return results


def _get_cached_data(symbols: list[str], force_refresh: bool = False) -> list[dict]:
    now = time.time()
    if (
        not force_refresh
        and _stock_cache["data"] is not None
        and now - _stock_cache["timestamp"] < STOCKS_CACHE_TTL
    ):
        return _stock_cache["data"]
    data = _fetch_all(symbols)
    _stock_cache["data"] = data
    _stock_cache["timestamp"] = now
    return data


# ── 路由 ────────────────────────────────────────────────────────────────
@app.get("/")
def index():
    return send_from_directory(BASE_DIR / "templates", "index.html")


@app.get("/static/<path:filename>")
def static_files(filename):
    return send_from_directory(BASE_DIR / "static", filename)


@app.get("/api/stocks")
def api_stocks():
    # 按參數過濾
    q = request.args.get("q", "").strip().lower()
    sort_by = request.args.get("sort_by", "change_pct")
    sort_order = request.args.get("sort_order", "desc")
    refresh = request.args.get("refresh") == "1"

    symbols = _stock_cache["symbols"]
    data = _get_cached_data(symbols, force_refresh=refresh)

    # 過濾：篩掉無法取得數據的標的
    data = [d for d in data if d.get("price") is not None]

    # 篩選
    if q:
        data = [d for d in data if q in (d.get("name") or "").lower() or q in d.get("symbol", "").lower()]

    # 排序
    if sort_by in ("price", "change_pct", "market Cap", "pe", "volume", "fifty_two_week_high", "fifty_two_week_low"):
        data.sort(key=lambda d: d.get(sort_by, 0) or 0, reverse=(sort_order == "desc"))

    # 移除圖表資料，減少回傳量
    clean = []
    for d in data:
        d.pop("sparkline", None)
        clean.append(d)

    return jsonify({
        "symbols": symbols,
        # 資料的實際取得時間（快取命中時為快取時間，而非本次請求時間）
        "updated": int(_stock_cache["timestamp"]),
        "count": len(clean),
        "results": clean,
    })


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=False)
