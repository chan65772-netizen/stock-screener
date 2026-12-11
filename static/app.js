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
  updateLastUpdated();

  if (!data || !data.results) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">無資料</td></tr>`;
    return;
  }

  if (data.results.length === 0) {
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  status.textContent = `共 ${data.results.length} 支股票`;

  const rows = data.results.map(row => {
    const change = row.change_pct;
    const changeClass = change == null ? "" : (change >= 0 ? "up" : "down");
    const price = row.price;
    // 色碼跟著「當日漲跌」走，而非股價本身是否大於 0
    const priceClass = changeClass;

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
      const order = sortState.by === key
        ? (sortState.order === "asc" ? "desc" : "asc")
        : "desc";
      setSort(key, order);
    });
  });
}

function updateSortIcon() {
  $$("th[data-sort]").forEach(t => {
    // 先清掉舊箭頭；尚未有 .arrow 時也不會出錯
    t.querySelectorAll(".arrow").forEach(el => el.remove());
    if (t.dataset.sort === sortState.by) {
      const span = document.createElement("span");
      span.className = "arrow";
      span.textContent = sortState.order === "asc" ? "▲" : "▼";
      t.appendChild(span);
    }
  });
}

// 讓下拉選單 / 升降序鈕 / 表頭箭頭都反映目前的排序狀態
function syncSortUi() {
  const sortBy = $("#sort_by");
  const sortOrder = $("#sort_order");
  if (sortBy && Array.from(sortBy.options).some(o => o.value === sortState.by)) {
    sortBy.value = sortState.by;
  }
  if (sortOrder) {
    sortOrder.textContent = sortState.order === "asc" ? "升序" : "降序";
    sortOrder.dataset.order = sortState.order;
    sortOrder.setAttribute("aria-label", sortState.order === "asc" ? "目前升序，點擊改為降序" : "目前降序，點擊改為升序");
  }
  updateSortIcon();
}

function setSort(by, order) {
  sortState.by = by;
  sortState.order = order;
  syncSortUi();
  applySort();
}

function setupSortControls() {
  const sortBy = $("#sort_by");
  const sortOrder = $("#sort_order");
  if (sortBy) {
    sortBy.addEventListener("change", () => {
      setSort(sortBy.value, sortState.order);
    });
  }
  if (sortOrder) {
    sortOrder.addEventListener("click", () => {
      setSort(sortState.by, sortState.order === "asc" ? "desc" : "asc");
    });
  }
}

function updateLastUpdated() {
  const el = $("#last_updated");
  if (!el) return;
  el.textContent = data && data.updated
    ? `最後更新: ${new Date(data.updated * 1000).toLocaleString()}`
    : "";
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
  updateLastUpdated();

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">沒有符合的股票</td></tr>`;
    return;
  }

  const rows = filtered.map(row => {
    const change = row.change_pct;
    const changeClass = change == null ? "" : (change >= 0 ? "up" : "down");
    const price = row.price;
    const priceClass = changeClass;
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
setupSortControls();
syncSortUi();
applySort();
setupSearch();
fetchStocks();
