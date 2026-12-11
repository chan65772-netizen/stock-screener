# US Stock Screener

美股簡易篩選器：Flask + yfinance（免 API key），前端單頁表格，支援搜尋、排序、色碼標記。

## 運行

```bash
python -m venv venv
# Windows
venv\Scripts\python -m pip install -r requirements.txt
# 或直接用系統 python
pip install -r requirements.txt

# 啟動伺服器
python app.py
# 預設 port 5000
```

打開瀏覽器：`http://localhost:5000`

## 測試

```bash
python -m unittest discover -s tests -v
```

測試不需要網路：`tests/test_app.py` 會用假的 `yfinance` 模組取代真實套件。

## API

| 端點 | 說明 |
|---|---|
| `GET /` | 前端頁面 |
| `GET /api/stocks` | 獲取股票清單 |

### 查詢參數

| 參數 | 說明 | 範例 |
|---|---|---|
| `q` | 搜尋（標的/名稱） | `?q=AAPL` |
| `sort_by` | 排序欄位 | `price`, `change_pct`, `market Cap`, `pe`, `volume` |
| `sort_order` | 排序方向 | `asc` / `desc` |
| `refresh=1` | 強制重新整理 | `?refresh=1` |

## 配置

| 環境變數 | 說明 | 預設值 |
|---|---|---|
| `STOCKS_CACHE_TTL` | 快取 TTL（秒） | `300` |
| `PORT` | 伺服器埠 | `5000` |

## 限制

- 為免被 yfinance 限流，快取 TTL 預設 5 分鐘。
- 部分標的可能 transiently 無數據，會被自動忽略。
- 僅為示範版本，正式使用建議加上錯誤重試、依賴後端服務。
