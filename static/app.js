// ── 狀態 ───────────────────────────────────────────────────────────────
let data = { results: [], symbols: [] };
let sortState = { by: "change_pct", order: "desc" };

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ── API ────────────────────────────────────────────────────────────────
async function fetchStocks(refresh = false) {
  const params = new URLSearchParams();
  if (refresh) params.set("refresh", "1");
  try {
    const res = await fetch(`/api/stocks?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
    render();
    return data;
  } catch (err) {
    showError(err.message);
    return null;
  }
}

function fmt(n, decimals = 2) {
  if (n === null || n === undefined || isNaN(n)) return "—";
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function fmtMarket(n) {
  if (n === null || n === undefined) return "—";
  if (n >= 1e12) return (n / 1e12).toFixed(2) + " T";
  if (n >= 1e9) return (n / 1e9).toFixed(2) + " B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + " M";
  return fmt(n);
}

function fmtVol(n) {
  if (n === null || n === undefined) return "—";
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(2) + "K";
  return fmt(n);
}

// ── 渲染 ──────────────────────────────────────────────────────────────
function render() {
  const tbody = $("#tbody");
  const empty = $("#empty");
  const status = $("#status");
  const error = $("#error");

  error.textContent = "";
  tbody.innerHTML = "";

  if (!data || !data.results) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">無資料</td></tr>`;
    return;
  }

  if (data.results.length === 0) {
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  status.textContent = `共 ${data.results.length} 支股票 · 最後更新: ${new Date(data.updated * 1000).toLocaleString()}`;

  const rows = data.results.map(row => {
    const change = row.change_pct;
    const changeClass = change == null ? "" : (change >= 0 ? "up" : "down");
    const price = row.price;
    const priceClass = price == null ? "" : (price >= 0 ? "up" : "down");

    return `
      <tr>
        <td class="symbol"><strong>${escapeHtml(row.symbol)}</strong></td>
        <td class="name">${escapeHtml(row.name || "")}</td>
        <td class="price ${priceClass}">${price == null ? "—" : fmt(price, 2)}</td>
        <td class="change ${changeClass}">${change == null ? "—" : (change >= 0 ? "+" : "")}${fmt(change, 2)}%</td>
        <td class="market">${fmtMarket(row["market Cap"])}</td>
        <td class="pe ${changeClass}">${row.pe == null ? "—" : fmt(row.pe, 2)}</td>
        <td class="volume">${fmtVol(row.volume)}</td>
        <td class="week-high">${row["fifty_two_week_high"] == null ? "—" : fmt(row["fifty_two_week_high"], 2)}</td>
        <td class="week-low">${row["fifty_two_week_low"] == null ? "—" : fmt(row["fifty_two_week_low"], 2)}</td>
      </tr>
    `;
  }).join("");

  tbody.innerHTML = rows;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function showError(msg) {
  const error = $("#error");
  error.textContent = "錯誤: " + msg;
}

// ── 排序 ───────────────────────────────────────────────────────────────
function setupSorting() {
  $$("th[data-sort]").forEach(th => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (sortState.by === key) {
        sortState.order = sortState.order === "asc" ? "desc" : "asc";
      } else {
        sortState.by = key;
        sortState.order = "desc";
      }
      updateSortIcon(th);
      applySort();
    });
  });
}

function updateSortIcon(th) {
  $$("th[data-sort]").forEach(t => {
    const arr = t.querySelector(".arrow");
    t.querySelector(".arrow").textContent = "";
    if (t.dataset.sort === sortState.by) {
      const arrow = sortState.order === "asc" ? "▲" : "▼";
      const span = document.createElement("span");
      span.className = "arrow";
      span.textContent = arrow;
      t.appendChild(span);
    }
  });
}

function applySort() {
  const { by, order } = sortState;
  if (!data.results.length) return;
  data.results.sort((a, b) => {
    let va = a[by] ?? 0;
    let vb = b[by] ?? 0;
    if (by === "pe") {
      if (va == null) va = Infinity;
      if (vb == null) vb = Infinity;
    }
    if (va < vb) return order === "asc" ? -1 : 1;
    if (va > vb) return order === "asc" ? 1 : -1;
    return 0;
  });
  render();
}

// ── 搜尋 ──────────────────────────────────────────────────────────────
function setupSearch() {
  const input = $("#search");
  input.addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (!q) {
      applySort();
      return;
    }
    const filtered = data.results.filter(r =>
      (r.name || "").toLowerCase().includes(q) ||
      r.symbol.toLowerCase().includes(q)
    );
    renderFiltered(filtered);
  });
}

function renderFiltered(filtered) {
  const tbody = $("#tbody");
  const empty = $("#empty");
  const status = $("#status");
  tbody.innerHTML = "";
  empty.style.display = "none";
  status.textContent = `搜尋 "${$("#search").value.trim()}" · 共 ${filtered.length} 支`;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">沒有符合的股票</td></tr>`;
    return;
  }

  const rows = filtered.map(row => {
    const change = row.change_pct;
    const changeClass = change == null ? "" : (change >= 0 ? "up" : "down");
    const price = row.price;
    const priceClass = price == null ? "" : (price >= 0 ? "up" : "down");
    return `
      <tr>
        <td class="symbol"><strong>${escapeHtml(row.symbol)}</strong></td>
        <td class="name">${escapeHtml(row.name || "")}</td>
        <td class="price ${priceClass}">${price == null ? "—" : fmt(price, 2)}</td>
        <td class="change ${changeClass}">${change == null ? "—" : (change >= 0 ? "+" : "")}${fmt(change, 2)}%</td>
        <td class="market">${fmtMarket(row["market Cap"])}</td>
        <td class="pe ${changeClass}">${row.pe == null ? "—" : fmt(row.pe, 2)}</td>
        <td class="volume">${fmtVol(row.volume)}</td>
        <td class="week-high">${row["fifty_two_week_high"] == null ? "—" : fmt(row["fifty_two_week_high"], 2)}</td>
        <td class="week-low">${row["fifty_two_week_low"] == null ? "—" : fmt(row["fifty_two_week_low"], 2)}</td>
      </tr>
    `;
  }).join();
  tbody.innerHTML = rows;
}

// ── 重新整理 ───────────────────────────────────────────────────────────
$("#refresh").addEventListener("click", async () => {
  const btn = $("#refresh");
  btn.textContent = "重新整理中…";
  btn.disabled = true;
  await fetchStocks(true);
  btn.textContent = "重新整理";
  btn.disabled = false;
});

// ── 初始化 ─────────────────────────────────────────────────────────────
setupSorting();
applySort();
setupSearch();
fetchStocks();
