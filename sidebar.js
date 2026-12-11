const CATEGORY_COLORS = ["#e8a33d", "#5b7fde", "#3f8f6b", "#c15b5b", "#8b6fc9"];

let categories = [];
let stats = {};
let activeFilter = "all";
let searchQuery = "";
let sidebarFeedMode = false;
let sidebarMeetingMode = false;
let sidebarFeedData = null;
let sidebarFeedRefreshing = false;
let sidebarFeedProgressMsg = "";
let sidebarSlackWebhook = "";
let feedTabFilter = "all"; // "all" | "saved"

// Meeting state
let meetingActive = false;
let meetingStartTime = null;
let meetingNotes = []; // [{text, elapsed}]
let meetingTimerInterval = null;

const closeBtn = document.getElementById("closeBtn");
const searchInput = document.getElementById("searchInput");
const filtersEl = document.getElementById("filters");
const snippetList = document.getElementById("snippetList");
const feedTabsEl = document.getElementById("feedTabs");
const feedTabAll = document.getElementById("feedTabAll");
const feedTabSaved = document.getElementById("feedTabSaved");
const addSnippetBtn = document.getElementById("addSnippetBtn");
const addForm = document.getElementById("addForm");
const addCategory = document.getElementById("addCategory");
const addLabel = document.getElementById("addLabel");
const addContent = document.getElementById("addContent");
const addSaveBtn = document.getElementById("addSaveBtn");
const addCancelBtn = document.getElementById("addCancelBtn");

const statTotal = document.getElementById("stat-total");
const statToday = document.getElementById("stat-today");
const statTopCat = document.getElementById("stat-top-cat");
const statTopSnip = document.getElementById("stat-top-snip");

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function loadData() {
  const rawCats = localStorage.getItem("categories");
  categories = rawCats ? JSON.parse(rawCats) : [];
  const rawStats = localStorage.getItem("snippetStats");
  stats = rawStats ? JSON.parse(rawStats) : {};
}

function saveCategories() {
  localStorage.setItem("categories", JSON.stringify(categories));
}

function recordCopy(snippetId) {
  const today = new Date().toISOString().slice(0, 10);
  if (!stats[snippetId]) {
    stats[snippetId] = { copies: 0, lastCopied: 0, todayCopies: 0, todayDate: "" };
  }
  const s = stats[snippetId];
  if (s.todayDate !== today) { s.todayCopies = 0; s.todayDate = today; }
  s.copies++;
  s.todayCopies++;
  s.lastCopied = Date.now();
  localStorage.setItem("snippetStats", JSON.stringify(stats));
}

function computeAnalytics() {
  const today = new Date().toISOString().slice(0, 10);
  let total = 0, todayTotal = 0;
  let topSnipLabel = "—", topSnipCount = 0;
  let topCatName = "—", topCatCount = 0;

  categories.forEach(cat => {
    let catTotal = 0;
    cat.snippets.forEach(snip => {
      const s = stats[snip.id] || { copies: 0, todayCopies: 0, todayDate: "" };
      total += s.copies;
      todayTotal += (s.todayDate === today ? s.todayCopies : 0);
      catTotal += s.copies;
      if (s.copies > topSnipCount) {
        topSnipCount = s.copies;
        topSnipLabel = snip.label;
      }
    });
    if (catTotal > topCatCount) {
      topCatCount = catTotal;
      topCatName = cat.name;
    }
  });

  return { total, todayTotal, topCatName, topSnipLabel };
}

function renderAnalytics() {
  if (sidebarFeedMode && sidebarFeedData) {
    const items = sidebarFeedData.items || [];
    const unread = items.filter(i => !i.notedAt).length;
    const high = items.filter(i => (i.signal || "").toUpperCase() === "HIGH").length;
    const saved = items.filter(i => i.savedAt).length;
    const sources = new Set(items.map(i => {
      try { return new URL(i.source.url).hostname; } catch { return i.source.name; }
    })).size;
    statTotal.textContent = unread;
    statToday.textContent = high;
    statTopCat.textContent = saved;
    statTopSnip.textContent = sources;
    document.getElementById("stat-label-total").textContent = "Unread";
    document.getElementById("stat-label-today").textContent = "High priority";
    document.getElementById("stat-label-topcat").textContent = "Saved";
    document.getElementById("stat-label-topsnip").textContent = "Sources";
    document.getElementById("stat-accent-today").style.background = "#e05252";
  } else {
    const { total, todayTotal, topCatName, topSnipLabel } = computeAnalytics();
    statTotal.textContent = total;
    statToday.textContent = todayTotal;
    statTopCat.textContent = topCatName;
    statTopSnip.textContent = topSnipLabel;
    document.getElementById("stat-label-total").textContent = "Total copies";
    document.getElementById("stat-label-today").textContent = "Today";
    document.getElementById("stat-label-topcat").textContent = "Top category";
    document.getElementById("stat-label-topsnip").textContent = "Most copied";
    document.getElementById("stat-accent-today").style.background = "#5b7fde";
  }
}

function renderFilters() {
  filtersEl.innerHTML = "";

  const allPill = makePill("All", null, activeFilter === "all");
  allPill.addEventListener("click", () => { activeFilter = "all"; renderAll(); });
  filtersEl.appendChild(allPill);

  categories.forEach((cat, i) => {
    const pill = makePill(cat.name, CATEGORY_COLORS[i % CATEGORY_COLORS.length], activeFilter === cat.id);
    pill.addEventListener("click", () => { activeFilter = cat.id; renderAll(); });
    filtersEl.appendChild(pill);
  });
}

function makePill(name, color, active) {
  const pill = document.createElement("button");
  pill.className = "filter-pill no-drag" + (active ? " active" : "");
  if (color) {
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = color;
    pill.appendChild(dot);
  }
  pill.appendChild(document.createTextNode(name));
  return pill;
}

function getVisibleItems() {
  const q = searchQuery.toLowerCase();
  const items = [];

  categories.forEach((cat, i) => {
    if (activeFilter !== "all" && activeFilter !== cat.id) return;
    cat.snippets.forEach(snip => {
      if (q && !snip.label.toLowerCase().includes(q) && !snip.content.toLowerCase().includes(q)) return;
      items.push({ snip, cat, color: CATEGORY_COLORS[i % CATEGORY_COLORS.length] });
    });
  });

  return items;
}

function renderList() {
  snippetList.innerHTML = "";
  const items = getVisibleItems();

  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = searchQuery
      ? "No snippets match your search."
      : categories.length === 0
        ? "No categories yet. Add one from the main widget."
        : "No snippets in this category.";
    snippetList.appendChild(empty);
    return;
  }

  let lastCatId = null;

  items.forEach(({ snip, cat, color }) => {
    if (activeFilter === "all" && cat.id !== lastCatId) {
      lastCatId = cat.id;
      snippetList.appendChild(makeDivider(cat.name, color));
    }
    snippetList.appendChild(buildCard(snip, cat, color));
  });
}

function makeDivider(name, color) {
  const div = document.createElement("div");
  div.className = "cat-divider";

  const icon = document.createElement("span");
  icon.innerHTML = `<svg width="12" height="12" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M30,14V9a1,1,0,0,0-1-1h0l-12.332.008-3.3-3.4A2,2,0,0,0,11.929,4H4A2,2,0,0,0,2,6V29a1,1,0,0,0,1,1H29.307a1,1,0,0,0,.936-.649l5.25-14A1,1,0,0,0,34.557,14ZM4,6h7.929l3.305,3.4.59.607h.845L28,10v4H8.693a1,1,0,0,0-.936.649L4,24.667Z"/></svg>`;
  icon.style.color = color;
  icon.style.display = "flex";

  const label = document.createElement("span");
  label.textContent = name;

  const line = document.createElement("span");
  line.className = "line";

  div.appendChild(icon);
  div.appendChild(label);
  div.appendChild(line);
  return div;
}

function buildCard(snip, cat, color) {
  const card = document.createElement("div");
  card.className = "card";
  card.style.setProperty("--spine-color", color);

  const s = stats[snip.id] || { copies: 0 };

  const top = document.createElement("div");
  top.className = "card-top";

  const labelEl = document.createElement("div");
  labelEl.className = "label";
  labelEl.textContent = snip.label;

  const starBtn = document.createElement("button");
  starBtn.className = "star no-drag" + (snip.pinned ? " pinned" : "");
  starBtn.textContent = snip.pinned ? "★" : "☆";
  starBtn.title = snip.pinned ? "Unpin" : "Pin to top";
  starBtn.addEventListener("click", () => {
    snip.pinned = !snip.pinned;
    saveCategories();
    renderAll();
  });

  const badge = document.createElement("div");
  badge.className = "copy-badge";
  badge.textContent = s.copies > 0 ? `${s.copies}×` : "0×";

  top.appendChild(labelEl);
  top.appendChild(starBtn);
  top.appendChild(badge);

  const preview = document.createElement("div");
  preview.className = "preview";
  preview.textContent = snip.content;

  const actions = document.createElement("div");
  actions.className = "actions";

  const copyBtn = document.createElement("button");
  copyBtn.className = "copy-btn no-drag";
  copyBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M9,8H26V3a1,1,0,0,0-1-1H3A1,1,0,0,0,2,3V25a1,1,0,0,0,1,1H8V9A1,1,0,0,1,9,8Z"/><path d="M33,10H11a1,1,0,0,0-1,1V33a1,1,0,0,0,1,1H33a1,1,0,0,0,1-1V11A1,1,0,0,0,33,10ZM29,23.5H23.5V29h-3V23.5H15v-3h5.5V15h3v5.5H29Z"/></svg> Copy`;
  copyBtn.addEventListener("click", () => handleCopy(snip, badge, card));

  const editBtn = document.createElement("button");
  editBtn.className = "edit-btn no-drag";
  editBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M33.567,8.2,27.8,2.432a1.215,1.215,0,0,0-.866-.353H26.9a1.371,1.371,0,0,0-.927.406L5.084,23.372a.99.99,0,0,0-.251.422L2.055,33.1c-.114.377.459.851.783.851a.251.251,0,0,0,.062-.007c.276-.063,7.866-2.344,9.311-2.778a.972.972,0,0,0,.414-.249L33.513,10.028a1.372,1.372,0,0,0,.4-.883A1.221,1.221,0,0,0,33.567,8.2ZM11.4,29.316c-2.161.649-4.862,1.465-6.729,2.022l2.009-6.73Z"/></svg>`;
  editBtn.title = "Edit snippet";
  editBtn.setAttribute("aria-label", "Edit snippet");
  editBtn.addEventListener("click", () => showInlineEdit(snip, cat, card));

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "delete-btn no-drag";
  deleteBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M31.5,6H24V4a2,2,0,0,0-2-2H12a2,2,0,0,0-2,2V6H2.5a.5.5,0,0,0-.5.5v1a.5.5,0,0,0,.5.5h2L6.913,33.1a1,1,0,0,0,1,.9H26.092a1,1,0,0,0,1-.9L29.5,8h2a.5.5,0,0,0,.5-.5v-1A.5.5,0,0,0,31.5,6ZM11.065,29A1,1,0,0,1,10,28.068l-1.071-16a1,1,0,1,1,2-.134l1.071,16A1,1,0,0,1,11.065,29ZM18,28a1,1,0,0,1-2,0V12a1,1,0,0,1,2,0ZM22,6H12V4H22Zm2,22.068A1,1,0,1,1,22,27.934l1.071-16a1,1,0,1,1,2,.134Z"/></svg>`;
  deleteBtn.title = "Delete snippet";
  deleteBtn.setAttribute("aria-label", "Delete snippet");
  deleteBtn.addEventListener("click", () => handleDelete(snip, cat));

  actions.appendChild(copyBtn);
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);

  card.appendChild(top);
  card.appendChild(preview);
  card.appendChild(actions);
  return card;
}

function extractPlaceholders(content) {
  return [...new Set((content.match(/\{(\w+)\}/g) || []).map(m => m.slice(1, -1)))];
}

function fillPlaceholders(content, values) {
  return content.replace(/\{(\w+)\}/g, (m, key) => values[key] || m);
}

function handleCopy(snip, badge, cardEl) {
  let text = snip.content;
  const placeholders = extractPlaceholders(text);
  if (placeholders.length > 0) {
    const values = {};
    placeholders.forEach(key => {
      values[key] = window.prompt(`Fill in ${key.replace(/_/g, " ")}:`, "") || "";
    });
    text = fillPlaceholders(text, values);
  }

  if (window.electronAPI) {
    window.electronAPI.copyToClipboard(text).then(() => {
      recordCopy(snip.id);
      renderAnalytics();
      if (badge) {
        const s = stats[snip.id];
        badge.textContent = `${s.copies}×`;
        badge.classList.remove("flash");
        void badge.offsetWidth;
        badge.classList.add("flash");
        setTimeout(() => badge.classList.remove("flash"), 400);
        badge.classList.remove("pop");
        void badge.offsetWidth;
        badge.classList.add("pop");
        setTimeout(() => badge.classList.remove("pop"), 360);
      }
      if (cardEl) {
        cardEl.classList.remove("card-flash");
        void cardEl.offsetWidth;
        cardEl.classList.add("card-flash");
        setTimeout(() => cardEl.classList.remove("card-flash"), 560);
      }
    });
  }
}

function showInlineEdit(snip, cat, card) {
  card.classList.add("editing");
  card.innerHTML = "";

  const form = document.createElement("div");
  form.className = "edit-form";

  const labelTitle = document.createElement("div");
  labelTitle.className = "field-label";
  labelTitle.textContent = "Label";

  const labelInput = document.createElement("input");
  labelInput.type = "text";
  labelInput.className = "no-drag";
  labelInput.value = snip.label;

  const contentTitle = document.createElement("div");
  contentTitle.className = "field-label";
  contentTitle.textContent = "Content";

  const contentInput = document.createElement("textarea");
  contentInput.className = "no-drag";
  contentInput.value = snip.content;

  const editActions = document.createElement("div");
  editActions.className = "edit-actions";

  const saveBtn = document.createElement("button");
  saveBtn.className = "save-btn no-drag";
  saveBtn.textContent = "Save";
  saveBtn.addEventListener("click", () => {
    const newLabel = labelInput.value.trim();
    const newContent = contentInput.value.trim();
    if (!newLabel || !newContent) return;
    const s = cat.snippets.find(s => s.id === snip.id);
    if (s) { s.label = newLabel; s.content = newContent; }
    saveCategories();
    renderAll();
  });

  const cancelBtn = document.createElement("button");
  cancelBtn.className = "no-drag";
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", () => renderAll());

  editActions.appendChild(saveBtn);
  editActions.appendChild(cancelBtn);

  form.appendChild(labelTitle);
  form.appendChild(labelInput);
  form.appendChild(contentTitle);
  form.appendChild(contentInput);
  form.appendChild(editActions);

  card.appendChild(form);
  labelInput.focus();
}

function handleDelete(snip, cat) {
  if (!window.confirm(`Delete "${snip.label}"?`)) return;
  cat.snippets = cat.snippets.filter(s => s.id !== snip.id);
  saveCategories();
  renderAll();
}

function updateAddCategorySelect() {
  addCategory.innerHTML = "";
  categories.forEach(cat => {
    const opt = document.createElement("option");
    opt.value = cat.id;
    opt.textContent = cat.name;
    addCategory.appendChild(opt);
  });
}

function showAddForm() {
  addForm.classList.remove("hidden");
  addLabel.value = "";
  addContent.value = "";
  updateAddCategorySelect();
  addLabel.focus();
}

function hideAddForm() {
  addForm.classList.add("hidden");
}

function handleAddSave() {
  const label = addLabel.value.trim();
  const content = addContent.value.trim();
  const catId = addCategory.value;
  if (!label || !content) return;
  const cat = categories.find(c => c.id === catId);
  if (!cat) return;
  cat.snippets.push({ id: uid(), label, content });
  saveCategories();
  hideAddForm();
  renderAll();
}

function renderAll() {
  renderAnalytics();
  if (sidebarFeedMode) {
    renderSidebarFeed();
  } else {
    renderFilters();
    renderList();
  }
}

// ── Event listeners ──

closeBtn.addEventListener("click", () => {
  if (window.electronAPI) window.electronAPI.closeSidebar();
});

document.getElementById("themeToggle").addEventListener("click", () => {
  const isDark = document.documentElement.classList.toggle("dark");
  localStorage.setItem("pm-theme", isDark ? "dark" : "light");
});

searchInput.addEventListener("input", e => {
  searchQuery = e.target.value;
  renderList();
});

addSnippetBtn.addEventListener("click", showAddForm);
addSaveBtn.addEventListener("click", handleAddSave);
addCancelBtn.addEventListener("click", hideAddForm);

// Refresh when widget copies something (localStorage write from other window)
window.addEventListener("storage", e => {
  if (e.key === "snippetStats" || e.key === "categories") {
    loadData();
    renderAll();
  }
  if (e.key === "pm-theme") {
    document.documentElement.classList.toggle("dark", e.newValue === "dark");
  }
});

// Also refresh on focus
window.addEventListener("focus", () => {
  loadData();
  renderAll();
});

// ── Feed ──────────────────────────────────────────────────────────

const searchRow = document.querySelector(".search-row");
const addSection = document.querySelector(".add-section");

function feedAge(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 1) return "just now";
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function catClass(cat) { return cat.replace(/[^a-zA-Z]/g, "-"); }

function signalLabel(s) {
  if (!s) return null;
  const l = s.toLowerCase();
  if (l === "high") return "high";
  if (l === "medium" || l === "med") return "medium";
  return "low";
}

const STOCK_TICKERS = [
  { symbol: "KVYO", name: "Klaviyo" },
  { symbol: "BRZE", name: "Braze" },
  { symbol: "CRM",  name: "Salesforce" },
  { symbol: "HUBS", name: "HubSpot" },
];

async function renderStockCards(grid) {
  // Skeleton cards while loading
  STOCK_TICKERS.forEach(t => {
    const card = document.createElement("div");
    card.className = "stock-card stock-card-loading";
    card.dataset.symbol = t.symbol;
    card.innerHTML = `<div class="sc-left"><div class="sc-ticker">${t.symbol}</div><div class="sc-name">${t.name}</div></div><div class="sc-right"><div class="sc-price">—</div><div class="sc-change">—</div></div>`;
    card.addEventListener("click", () => {
      window.electronAPI.trackEvent("stock_click", { symbol: t.symbol });
      window.electronAPI.openExternal(`https://finance.yahoo.com/quote/${t.symbol}`);
    });
    grid.appendChild(card);
  });

  const quotes = await window.electronAPI.getStockQuotes().catch(() => null);
  if (!quotes || quotes.error) return;

  quotes.forEach(q => {
    const card = grid.querySelector(`[data-symbol="${q.symbol}"]`);
    if (!card) return;
    card.classList.remove("stock-card-loading");
    const up = q.change >= 0;
    const sign = up ? "+" : "";
    const arrow = up ? "▲" : "▼";
    const cls = up ? "sc-up" : "sc-down";
    card.querySelector(".sc-price").textContent = `$${q.price.toFixed(2)}`;
    const chEl = card.querySelector(".sc-change");
    chEl.textContent = `${arrow} ${sign}${q.change.toFixed(2)} (${sign}${q.changePct.toFixed(2)}%)`;
    chEl.className = `sc-change ${cls}`;
  });
}

function buildSidebarFeedItem(item) {
  const el = document.createElement("div");
  el.className = "feed-item" + (item.notedAt ? " feed-item-noted" : "");

  const top = document.createElement("div");
  top.className = "feed-item-top";
  const badge = document.createElement("span");
  badge.className = "feed-cat " + catClass(item.category);
  badge.textContent = item.category;

  const rightMeta = document.createElement("div");
  rightMeta.style.cssText = "display:flex;align-items:center;gap:5px;";
  const sig = signalLabel(item.signal);
  if (sig) {
    const sigBadge = document.createElement("span");
    sigBadge.className = "feed-signal " + sig;
    sigBadge.textContent = sig === "high" ? "High" : sig === "medium" ? "Med" : "Low";
    rightMeta.appendChild(sigBadge);
  }
  const age = document.createElement("span");
  age.className = "feed-age";
  age.textContent = feedAge(sidebarFeedData.generatedAt);
  rightMeta.appendChild(age);
  top.appendChild(badge); top.appendChild(rightMeta);

  const headline = document.createElement("div");
  headline.className = "feed-headline";
  headline.textContent = item.headline;

  const summary = document.createElement("div");
  summary.className = "feed-summary";
  summary.textContent = item.summary;

  const footer = document.createElement("div");
  footer.className = "feed-footer";
  const src = document.createElement("a");
  src.className = "feed-source no-drag";
  src.href = item.source.url;
  try {
    const domain = new URL(item.source.url).hostname;
    const favicon = document.createElement("img");
    favicon.className = "feed-favicon";
    favicon.src = `https://www.google.com/s2/favicons?domain=${domain}&sz=16`;
    favicon.onerror = () => { favicon.style.display = "none"; };
    src.appendChild(favicon);
  } catch {}
  src.appendChild(document.createTextNode(item.source.name + " →"));
  src.addEventListener("click", (e) => {
    e.preventDefault();
    if (window.electronAPI) window.electronAPI.openExternal(item.source.url);
  });

  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;align-items:center;gap:6px;";

  if (item.savedAt) {
    const saved = document.createElement("span");
    saved.className = "feed-saved";
    saved.textContent = "✓ Saved";
    actions.appendChild(saved);
  } else {
    const saveBtn = document.createElement("button");
    saveBtn.className = "feed-save no-drag";
    saveBtn.textContent = "+ Save";
    saveBtn.addEventListener("click", () => handleSidebarSaveFeedItem(item, saveBtn));
    actions.appendChild(saveBtn);
  }

  const slackBtn = document.createElement("button");
  slackBtn.className = "feed-slack no-drag";
  const hasWebhook = !!sidebarSlackWebhook;
  slackBtn.title = hasWebhook ? "Send to Slack" : "Copy for Slack";
  slackBtn.textContent = hasWebhook ? "Send to Slack" : "Copy for Slack";
  slackBtn.addEventListener("click", () =>
    sidebarSlackWebhook ? handleSendToSlack(item, slackBtn, sidebarSlackWebhook) : handleCopyForSlack(item, slackBtn)
  );
  actions.appendChild(slackBtn);

  const notedBtn = document.createElement("button");
  notedBtn.className = "feed-noted-btn no-drag" + (item.notedAt ? " active" : "");
  notedBtn.textContent = item.notedAt ? "✓ Noted" : "Noted";
  notedBtn.addEventListener("click", async () => {
    const newVal = await window.electronAPI.noteDigestItem(item.id);
    item.notedAt = newVal;
    renderSidebarFeed();
  });
  actions.appendChild(notedBtn);

  footer.appendChild(src); footer.appendChild(actions);
  el.appendChild(top); el.appendChild(headline);
  el.appendChild(summary); el.appendChild(footer);
  return el;
}

function renderSidebarFeed() {
  searchRow.classList.add("hidden");
  filtersEl.classList.add("hidden");
  addSection.classList.add("hidden");
  snippetList.innerHTML = "";

  const meta = document.createElement("div");
  meta.className = "feed-meta";
  if (sidebarFeedData) {
    const saveCount = (sidebarFeedData.items || []).filter(i => i.savedAt).length;
    const label = document.createElement("span");
    label.innerHTML = feedAge(sidebarFeedData.generatedAt) +
      (saveCount > 0 ? ` · <span style="color:#3f8f6b;font-weight:600;">${saveCount} saved</span>` : "");
    const btn = document.createElement("button");
    btn.className = "no-drag";
    btn.textContent = sidebarFeedRefreshing ? (sidebarFeedProgressMsg || "Refreshing…") : "↻ Refresh";
    btn.disabled = sidebarFeedRefreshing;
    btn.addEventListener("click", runSidebarFeedRefresh);
    meta.appendChild(label); meta.appendChild(btn);
  } else {
    const label = document.createElement("span");
    label.textContent = "No digest yet";
    const btn = document.createElement("button");
    btn.className = "no-drag";
    btn.textContent = sidebarFeedRefreshing ? (sidebarFeedProgressMsg || "Loading…") : "↻ Load digest";
    btn.disabled = sidebarFeedRefreshing;
    btn.addEventListener("click", runSidebarFeedRefresh);
    meta.appendChild(label); meta.appendChild(btn);
  }
  snippetList.appendChild(meta);

  // Competitor stock cards — always at top
  const stockSection = document.createElement("div");
  stockSection.className = "stock-section";
  const stockHeader = document.createElement("div");
  stockHeader.className = "stock-header";
  stockHeader.textContent = "Competitors";
  stockSection.appendChild(stockHeader);
  const stockGrid = document.createElement("div");
  stockGrid.className = "stock-grid";
  stockSection.appendChild(stockGrid);
  snippetList.appendChild(stockSection);
  renderStockCards(stockGrid);

  if (!sidebarFeedData) {
    const err = document.createElement("div");
    err.className = "feed-error";
    err.textContent = 'Click "Load digest" to fetch the latest signals via Claude.';
    snippetList.appendChild(err);
    return;
  }

  const all = [...sidebarFeedData.items].sort((a, b) => (a.notedAt ? 1 : 0) - (b.notedAt ? 1 : 0));
  const filtered = feedTabFilter === "saved" ? all.filter(i => i.savedAt) : all;

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "feed-error";
    empty.textContent = feedTabFilter === "saved" ? "No saved signals yet — click Save on any digest item." : "No items.";
    snippetList.appendChild(empty);
  } else {
    filtered.forEach(item => snippetList.appendChild(buildSidebarFeedItem(item)));
  }
}

function restoreSnippetsView() {
  searchRow.classList.remove("hidden");
  filtersEl.classList.remove("hidden");
  addSection.classList.remove("hidden");
  renderFilters();
  renderList();
}

async function runSidebarFeedRefresh() {
  if (sidebarFeedRefreshing || !window.electronAPI) return;
  sidebarFeedRefreshing = true;
  renderSidebarFeed();
  const result = await window.electronAPI.runDigest();
  sidebarFeedRefreshing = false;
  if (result && !result.error) {
    sidebarFeedData = result;
  } else {
    alert(result?.error || "Refresh failed");
  }
  renderSidebarFeed();
}

async function handleSidebarSaveFeedItem(item) {
  let cat = categories.find(c => c.name.toLowerCase() === "signals");
  if (!cat) {
    cat = { id: uid(), name: "Signals", snippets: [] };
    categories.push(cat);
  }
  cat.snippets.unshift({ id: uid(), label: item.headline, content: item.summary + "\n\nSource: " + item.source.url, pinned: false });
  saveCategories();
  if (window.electronAPI) {
    await window.electronAPI.saveDigestItem(item.id);
    window.electronAPI.trackEvent("snippet_saved", { signal: item.signal, category: item.category });
  }
  item.savedAt = new Date().toISOString();
  renderSidebarFeed();
}

function handleCopyForSlack(item, btn) {
  const sig = (item.signal || "").toUpperCase();
  const emoji = sig === "HIGH" ? "🔴" : sig === "MEDIUM" ? "🟡" : "🟢";
  const text = `${emoji} *[${sig}] ${item.headline}*\n${item.summary}\n${item.source?.url || ""}`;
  navigator.clipboard.writeText(text).then(() => {
    btn.textContent = "✓ Copied";
    setTimeout(() => { btn.textContent = "Copy for Slack"; }, 2000);
  }).catch(() => { btn.textContent = "Copy failed"; setTimeout(() => { btn.textContent = "Copy for Slack"; }, 2000); });
}

async function handleSendToSlack(item, btn, webhookUrl) {
  const orig = btn.textContent;
  btn.textContent = "Sending…";
  btn.disabled = true;
  try {
    await window.electronAPI.sendToSlack(webhookUrl, item);
    window.electronAPI.trackEvent("slack_send", { signal: item.signal });
    btn.textContent = "✓ Sent";
    setTimeout(() => { btn.textContent = orig; btn.disabled = false; }, 2000);
  } catch {
    btn.textContent = "Failed";
    setTimeout(() => { btn.textContent = orig; btn.disabled = false; }, 2500);
  }
}

async function loadSidebarFeed() {
  if (!window.electronAPI) return;
  sidebarFeedData = await window.electronAPI.getDigest();
  const dot = document.getElementById("feedNewDot");
  if (dot && sidebarFeedData && sidebarFeedData.generatedAt > (localStorage.getItem("lastSeenFeed") || "")) {
    dot.classList.remove("hidden");
  }
  if (sidebarFeedMode) renderSidebarFeed();
}

// View toggle
feedTabAll.addEventListener("click", () => {
  feedTabFilter = "all";
  feedTabAll.classList.add("active");
  feedTabSaved.classList.remove("active");
  renderSidebarFeed();
});

feedTabSaved.addEventListener("click", () => {
  feedTabFilter = "saved";
  feedTabSaved.classList.add("active");
  feedTabAll.classList.remove("active");
  renderSidebarFeed();
});

// ── Meeting Mode ─────────────────────────────────────────────────────────────

function meetingElapsed(start) {
  const s = Math.floor((Date.now() - start) / 1000);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2,"0")}:${String(s % 60).padStart(2,"0")}`;
}

function meetingDurationLabel(ms) {
  const m = Math.floor(ms / 60000);
  return m < 1 ? "< 1 min" : `${m} min`;
}

function startMeeting() {
  meetingActive = true;
  meetingStartTime = Date.now();
  meetingNotes = [];
  meetingTimerInterval = setInterval(() => {
    const el = document.getElementById("sidebarMeetingTimer");
    if (el) el.textContent = meetingElapsed(meetingStartTime);
  }, 1000);
  document.getElementById("meetingLiveDot").classList.remove("hidden");
  window.electronAPI && window.electronAPI.trackEvent("meeting_start", {});
  renderMeetingView();
}

function addMeetingNote() {
  const input = document.getElementById("sidebarMeetingNoteInput");
  const text = (input ? input.value : "").trim();
  if (!text) return;
  meetingNotes.push({ text, elapsed: Date.now() - meetingStartTime });
  input.value = "";
  renderMeetingNotesList();
}

function endMeeting() {
  clearInterval(meetingTimerInterval);
  meetingTimerInterval = null;
  const duration = Date.now() - meetingStartTime;
  const startedAt = new Date(meetingStartTime);

  let meetCat = categories.find(c => c.name.toLowerCase() === "meetings");
  if (!meetCat) {
    meetCat = { id: uid(), name: "Meetings", snippets: [] };
    categories.push(meetCat);
  }
  const dateStr = startedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const timeStr = startedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const label = `Meeting — ${dateStr}, ${timeStr} (${meetingDurationLabel(duration)})`;
  const content = meetingNotes.length > 0
    ? meetingNotes.map(n => {
        const m = Math.floor(n.elapsed / 60000);
        const s = Math.floor((n.elapsed % 60000) / 1000);
        return `[${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}] ${n.text}`;
      }).join("\n")
    : "(no notes taken)";
  meetCat.snippets.unshift({ id: uid(), label, content });
  saveCategories();

  const past = JSON.parse(localStorage.getItem("pastMeetings") || "[]");
  past.unshift({ label, content, ts: meetingStartTime });
  localStorage.setItem("pastMeetings", JSON.stringify(past.slice(0, 10)));

  meetingActive = false;
  meetingStartTime = null;
  meetingNotes = [];
  document.getElementById("meetingLiveDot").classList.add("hidden");
  window.electronAPI && window.electronAPI.trackEvent("meeting_end", { durationMin: Math.floor(duration / 60000) });
  renderMeetingView();

  const msg = document.createElement("div");
  msg.style.cssText = "position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#3f8f6b;color:#fff;padding:8px 18px;border-radius:8px;font-size:13px;font-weight:600;z-index:999;";
  msg.textContent = `✓ Meeting saved (${meetingDurationLabel(duration)})`;
  document.body.appendChild(msg);
  setTimeout(() => msg.remove(), 2500);
}

function renderMeetingNotesList() {
  const list = document.getElementById("sidebarMeetingNotesList");
  if (!list) return;
  list.innerHTML = "";
  [...meetingNotes].reverse().forEach(n => {
    const item = document.createElement("div");
    item.className = "meeting-note-item";
    const m = Math.floor(n.elapsed / 60000);
    const s = Math.floor((n.elapsed % 60000) / 1000);
    const time = document.createElement("span");
    time.className = "meeting-note-time";
    time.textContent = `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
    const text = document.createElement("span");
    text.textContent = n.text;
    item.appendChild(time);
    item.appendChild(text);
    list.appendChild(item);
  });
}

function renderMeetingView() {
  snippetList.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "meeting-view";

  if (!meetingActive) {
    // Start button
    const startBtn = document.createElement("button");
    startBtn.className = "meeting-start-btn";
    startBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 36 36" fill="currentColor"><path d="M6,4V32L30,18Z"/></svg> Start Meeting`;
    startBtn.addEventListener("click", startMeeting);
    wrap.appendChild(startBtn);

    // Past meetings
    const past = JSON.parse(localStorage.getItem("pastMeetings") || "[]");
    if (past.length > 0) {
      const hdr = document.createElement("div");
      hdr.className = "meeting-past-header";
      hdr.textContent = "Past Meetings";
      wrap.appendChild(hdr);
      past.slice(0, 5).forEach(m => {
        const item = document.createElement("div");
        item.className = "meeting-past-item";
        const lbl = document.createElement("div");
        lbl.className = "mpi-label";
        lbl.textContent = m.label;
        item.appendChild(lbl);
        if (m.content && m.content !== "(no notes taken)") {
          const notes = document.createElement("div");
          notes.className = "mpi-notes";
          notes.textContent = m.content.slice(0, 200) + (m.content.length > 200 ? "…" : "");
          item.appendChild(notes);
        }
        wrap.appendChild(item);
      });
    }
  } else {
    // Active meeting
    const timerRow = document.createElement("div");
    timerRow.className = "meeting-timer-row";
    const timer = document.createElement("div");
    timer.className = "meeting-timer";
    timer.id = "sidebarMeetingTimer";
    timer.textContent = meetingElapsed(meetingStartTime);
    const endBtn = document.createElement("button");
    endBtn.className = "meeting-end-btn";
    endBtn.textContent = "End Meeting";
    endBtn.addEventListener("click", endMeeting);
    timerRow.appendChild(timer);
    timerRow.appendChild(endBtn);
    wrap.appendChild(timerRow);

    const noteRow = document.createElement("div");
    noteRow.className = "meeting-note-row";
    const noteInput = document.createElement("input");
    noteInput.type = "text";
    noteInput.className = "meeting-note-input";
    noteInput.id = "sidebarMeetingNoteInput";
    noteInput.placeholder = "Quick note… (Enter to save)";
    noteInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addMeetingNote(); } });
    const noteAdd = document.createElement("button");
    noteAdd.className = "meeting-note-add";
    noteAdd.textContent = "Add";
    noteAdd.addEventListener("click", addMeetingNote);
    noteRow.appendChild(noteInput);
    noteRow.appendChild(noteAdd);
    wrap.appendChild(noteRow);

    const notesList = document.createElement("div");
    notesList.className = "meeting-notes-list";
    notesList.id = "sidebarMeetingNotesList";
    wrap.appendChild(notesList);
    renderMeetingNotesList();
  }

  snippetList.appendChild(wrap);
}

// ── View button handlers ──────────────────────────────────────────────────────

document.getElementById("snippetsViewBtn").addEventListener("click", () => {
  sidebarFeedMode = false;
  sidebarMeetingMode = false;
  feedTabsEl.classList.add("hidden");
  document.getElementById("snippetsViewBtn").classList.add("active");
  document.getElementById("feedViewBtn").classList.remove("active");
  if (meetingViewBtn) meetingViewBtn.classList.remove("active");
  restoreSnippetsView();
  renderAnalytics();
  snippetList.classList.remove("slide-from-right", "slide-from-left");
  void snippetList.offsetWidth;
  snippetList.classList.add("slide-from-left");
});

document.getElementById("feedViewBtn").addEventListener("click", () => {
  sidebarFeedMode = true;
  sidebarMeetingMode = false;
  feedTabFilter = "all";
  feedTabAll.classList.add("active");
  feedTabSaved.classList.remove("active");
  feedTabsEl.classList.remove("hidden");
  document.getElementById("feedNewDot").classList.add("hidden");
  localStorage.setItem("lastSeenFeed", sidebarFeedData ? sidebarFeedData.generatedAt : "");
  document.getElementById("feedViewBtn").classList.add("active");
  document.getElementById("snippetsViewBtn").classList.remove("active");
  if (meetingViewBtn) meetingViewBtn.classList.remove("active");
  renderSidebarFeed();
  renderAnalytics();
  snippetList.classList.remove("slide-from-right", "slide-from-left");
  void snippetList.offsetWidth;
  snippetList.classList.add("slide-from-right");
});

const meetingViewBtn = document.getElementById("meetingViewBtn");
if (meetingViewBtn) {
  meetingViewBtn.addEventListener("click", () => {
    sidebarMeetingMode = true;
    sidebarFeedMode = false;
    if (feedTabsEl) feedTabsEl.classList.add("hidden");
    meetingViewBtn.classList.add("active");
    document.getElementById("snippetsViewBtn").classList.remove("active");
    document.getElementById("feedViewBtn").classList.remove("active");
    renderMeetingView();
    snippetList.classList.remove("slide-from-right", "slide-from-left");
    void snippetList.offsetWidth;
    snippetList.classList.add("slide-from-right");
  });
}

if (window.electronAPI) {
  window.electronAPI.onDigestUpdated((d) => {
    sidebarFeedData = d;
    const dot = document.getElementById("feedNewDot");
    if (dot && !sidebarFeedMode) dot.classList.remove("hidden");
    if (sidebarFeedMode) renderSidebarFeed();
  });
  window.electronAPI.onDigestProgress((msg) => {
    sidebarFeedProgressMsg = msg;
    if (sidebarFeedMode) renderSidebarFeed();
  });
}

async function loadSidebarSettings() {
  if (!window.electronAPI) return;
  const s = await window.electronAPI.getSettings();
  sidebarSlackWebhook = s.slackWebhook || "";
  const input = document.getElementById("slackWebhookInput");
  if (input && sidebarSlackWebhook) input.value = sidebarSlackWebhook;
}

// ── Settings panel ──
const settingsBtn  = document.getElementById("settingsBtn");
const settingsPanel = document.getElementById("settingsPanel");
const settingsBack  = document.getElementById("settingsBack");
const settingsSaveBtn  = document.getElementById("settingsSaveBtn");
const settingsClearBtn = document.getElementById("settingsClearBtn");
const settingsStatus   = document.getElementById("settingsStatus");

async function openSettings() {
  settingsPanel.classList.remove("hidden");
  if (!window.electronAPI) {
    settingsSaveBtn.disabled = true;
    settingsClearBtn.disabled = true;
    showSettingsStatus("Integrations are available in the desktop app, not this browser preview.", true);
    settingsBack.focus();
    return;
  }
  const input = document.getElementById("slackWebhookInput");
  if (input) { input.value = sidebarSlackWebhook; input.focus(); }
  const s = await window.electronAPI.getSettings();
  const aInput = document.getElementById("analyticsUrlInput");
  if (aInput && s.analyticsUrl) aInput.value = s.analyticsUrl;
}

function closeSettings() {
  settingsPanel.classList.add("hidden");
  settingsStatus.classList.add("hidden");
  settingsStatus.classList.remove("error");
  settingsBtn.focus();
}

function showSettingsStatus(msg, isError) {
  settingsStatus.textContent = msg;
  settingsStatus.classList.toggle("error", !!isError);
  settingsStatus.classList.remove("hidden");
  if (!isError) setTimeout(() => settingsStatus.classList.add("hidden"), 3000);
}

settingsBtn.addEventListener("click", openSettings);
settingsBack.addEventListener("click", closeSettings);

[
  [settingsBtn, "Settings"],
  [document.getElementById("themeToggle"), "Toggle dark/light mode"],
  [closeBtn, "Close sidebar"],
  [settingsBack, "Back"],
].forEach(([control, label]) => {
  control.setAttribute("role", "button");
  control.setAttribute("tabindex", "0");
  control.setAttribute("aria-label", label);
  control.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      control.click();
    }
  });
});

if (!window.electronAPI) closeBtn.classList.add("hidden");

settingsSaveBtn.addEventListener("click", async () => {
  const val = document.getElementById("slackWebhookInput").value.trim();
  if (val && !val.startsWith("https://hooks.slack.com/")) {
    showSettingsStatus("That doesn't look like a Slack webhook URL.", true);
    return;
  }
  const analyticsVal = (document.getElementById("analyticsUrlInput")?.value || "").trim();
  const current = await window.electronAPI.getSettings();
  await window.electronAPI.saveSettings({ ...current, slackWebhook: val, analyticsUrl: analyticsVal });
  sidebarSlackWebhook = val;
  showSettingsStatus(val ? "Settings saved." : "Settings saved.");
});

settingsClearBtn.addEventListener("click", async () => {
  document.getElementById("slackWebhookInput").value = "";
  const current = await window.electronAPI.getSettings();
  await window.electronAPI.saveSettings({ ...current, slackWebhook: "" });
  sidebarSlackWebhook = "";
  showSettingsStatus("Webhook cleared.");
});

// ── Init ──
loadData();
renderAll();
loadSidebarFeed();
loadSidebarSettings();
