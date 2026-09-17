// Signal Vault — desktop companion.
// Stores its own snippets locally (separate from the Chrome extension's
// storage for now — see README for the plan to unify them via export/import).

const CATEGORY_COLORS = ["#e8a33d", "#5b7fde", "#3f8f6b", "#c15b5b", "#8b6fc9"];

const DEFAULT_CATEGORIES = [
  {
    id: "links",
    name: "Links",
    snippets: [
      { id: "l1", label: "Roadmap doc", content: "https://confluence.example.com/roadmap" },
      { id: "l2", label: "Jira board", content: "https://jira.example.com/board/123" }
    ]
  },
  {
    id: "tickets",
    name: "Tickets",
    snippets: [
      {
        id: "t1",
        label: "Needs repro info",
        content:
          "Thanks for filing this. Could you attach exact repro steps and a screenshot/video for {ticket_id}? Marking as needs-info until then."
      }
    ]
  },
  {
    id: "messages",
    name: "Messages",
    snippets: [
      {
        id: "m1",
        label: "Escalation ack",
        content: "Got it, escalating this now and will follow up with an update within the hour."
      }
    ]
  }
];

let categories = [];
let activeCategoryId = null;
let isOpen = false;
let editingSnippetId = null;
let searchQuery = "";
let toastTimeout = null;
let feedMode = false;
let meetingMode = false;
let feedData = null;
let feedRefreshing = false;
let feedProgressMsg = "";
let slackWebhook = "";

// Meeting state
let meetingActive = false;
let meetingStartTime = null;
let meetingNotes = []; // [{text, elapsed}]
let meetingTimerInterval = null;

const fab = document.getElementById("fab");
const fabBadge = document.getElementById("fabBadge");
const panel = document.getElementById("panel");

function updateFabBadge(animate) {
  if (!fabBadge || !feedData) { fabBadge && fabBadge.classList.add("hidden"); return; }
  const unread = (feedData.items || []).filter(i => !i.notedAt).length;
  if (unread > 0) {
    fabBadge.textContent = unread;
    fabBadge.classList.remove("hidden");
    if (animate) {
      fabBadge.classList.remove("pulse");
      void fabBadge.offsetWidth;
      fabBadge.classList.add("pulse");
    }
  } else {
    fabBadge.classList.add("hidden");
  }
}
const tabsEl = document.getElementById("tabs");
const listEl = document.getElementById("list");
const addRowEl = document.getElementById("addRow");
const toastEl = document.getElementById("toast");
const toastMsg = document.getElementById("toastMsg");
const closeBtn = document.getElementById("closeBtn");
const searchRow = document.getElementById("searchRow");
const searchInput = document.getElementById("searchInput");

const snippetForm = document.getElementById("snippetForm");
const formCategory = document.getElementById("formCategory");
const formNewCategory = document.getElementById("formNewCategory");
const formLabel = document.getElementById("formLabel");
const formContent = document.getElementById("formContent");
const formSave = document.getElementById("formSave");
const formCancel = document.getElementById("formCancel");

const categoryForm = document.getElementById("categoryForm");
const formCategoryName = document.getElementById("formCategoryName");
const categoryFormSave = document.getElementById("categoryFormSave");
const categoryFormCancel = document.getElementById("categoryFormCancel");

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function loadCategories() {
  const raw = localStorage.getItem("categories");
  if (raw) {
    categories = JSON.parse(raw);
  } else {
    categories = DEFAULT_CATEGORIES;
    localStorage.setItem("categories", JSON.stringify(categories));
  }
  if (!activeCategoryId && categories.length > 0) {
    activeCategoryId = categories[0].id;
  }
}

function persistCategories() {
  localStorage.setItem("categories", JSON.stringify(categories));
}

function showToast(msg) {
  toastMsg.textContent = msg;
  toastEl.classList.remove("show");
  void toastEl.offsetWidth;
  toastEl.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toastEl.classList.remove("show"), 1800);
}

function triggerHappy() {
  fab.classList.remove("mascot-happy");
  void fab.offsetWidth; // reflow so re-adding the class re-triggers the animation
  fab.classList.add("mascot-happy");
  setTimeout(() => fab.classList.remove("mascot-happy"), 650);
}

function extractPlaceholders(content) {
  const matches = content.match(/\{(\w+)\}/g) || [];
  return [...new Set(matches.map((m) => m.slice(1, -1)))];
}

function fillPlaceholders(content, values) {
  return content.replace(/\{(\w+)\}/g, (m, key) => (values[key] ? values[key] : m));
}

function recordCopy(snippetId) {
  const stats = JSON.parse(localStorage.getItem("snippetStats") || "{}");
  const today = new Date().toISOString().slice(0, 10);
  if (!stats[snippetId]) stats[snippetId] = { copies: 0, lastCopied: 0, todayCopies: 0, todayDate: "" };
  const s = stats[snippetId];
  if (s.todayDate !== today) { s.todayCopies = 0; s.todayDate = today; }
  s.copies++;
  s.todayCopies++;
  s.lastCopied = Date.now();
  localStorage.setItem("snippetStats", JSON.stringify(stats));
}

function handleCopyClick(snip, itemEl, badgeEl) {
  const placeholders = extractPlaceholders(snip.content);
  let text = snip.content;
  if (placeholders.length > 0) {
    const values = {};
    placeholders.forEach((key) => {
      values[key] = window.prompt(`Fill in ${key.replace(/_/g, " ")}:`, "") || "";
    });
    text = fillPlaceholders(snip.content, values);
  }
  window.electronAPI.copyToClipboard(text).then(() => {
    recordCopy(snip.id);
    showToast("Copied — press Cmd/Ctrl+V to paste");
    triggerHappy();
    if (itemEl) {
      itemEl.classList.remove("flash");
      void itemEl.offsetWidth;
      itemEl.classList.add("flash");
      setTimeout(() => itemEl.classList.remove("flash"), 560);
    }
    if (badgeEl) {
      const s = JSON.parse(localStorage.getItem("snippetStats") || "{}");
      badgeEl.textContent = `${(s[snip.id] || {}).copies || 0}×`;
      badgeEl.classList.remove("pop");
      void badgeEl.offsetWidth;
      badgeEl.classList.add("pop");
      setTimeout(() => badgeEl.classList.remove("pop"), 360);
    }
  });
}

// ---------- View state ----------

function showListView() {
  snippetForm.classList.add("hidden");
  categoryForm.classList.add("hidden");
  document.getElementById("meetingPanel").classList.add("hidden");
  listEl.classList.remove("hidden");
  addRowEl.classList.remove("hidden");
  searchRow.classList.remove("hidden");
}

function showSnippetForm(snippetToEdit) {
  editingSnippetId = snippetToEdit ? snippetToEdit.id : null;
  formLabel.value = snippetToEdit ? snippetToEdit.label : "";
  formContent.value = snippetToEdit ? snippetToEdit.content : "";

  // Populate category select
  formCategory.innerHTML = "";
  categories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat.id;
    opt.textContent = cat.name;
    if (cat.id === activeCategoryId) opt.selected = true;
    formCategory.appendChild(opt);
  });
  const newOpt = document.createElement("option");
  newOpt.value = "__new__";
  newOpt.textContent = "New category…";
  formCategory.appendChild(newOpt);

  formNewCategory.classList.add("hidden");
  formNewCategory.value = "";

  // When editing, pre-select the snippet's current category but allow changing it
  if (snippetToEdit) {
    const ownerCat = categories.find((c) => c.snippets.some((s) => s.id === snippetToEdit.id));
    if (ownerCat) formCategory.value = ownerCat.id;
  }
  formCategory.disabled = false;

  listEl.classList.add("hidden");
  addRowEl.classList.add("hidden");
  categoryForm.classList.add("hidden");
  document.getElementById("meetingPanel").classList.add("hidden");
  snippetForm.classList.remove("hidden");
  searchRow.classList.add("hidden");
}

function showCategoryForm() {
  formCategoryName.value = "";
  listEl.classList.add("hidden");
  addRowEl.classList.add("hidden");
  snippetForm.classList.add("hidden");
  document.getElementById("meetingPanel").classList.add("hidden");
  categoryForm.classList.remove("hidden");
  searchRow.classList.add("hidden");
}

// ---------- Rendering ----------

function renderAll() {
  renderTabs();
  renderList();
}

function getCategoryIcon(name, color) {
  const n = (name || "").toLowerCase();
  let paths;
  if (n.includes("link")) {
    paths = [
      "M31.7,4.3a7.176,7.176,0,0,0-10.148,0c-.385.386-4.264,4.222-5.351,5.309a8.307,8.307,0,0,1,3.743.607c.519-.52,3.568-3.526,3.783-3.741a4.1,4.1,0,0,1,5.8,5.8L22.408,19.39a4.617,4.617,0,0,1-3.372,1.3,3.953,3.953,0,0,1-2.7-1.109,4.154,4.154,0,0,1-1.241-1.626,2.067,2.067,0,0,0-.428.318l-1.635,1.712a7.144,7.144,0,0,0,1.226,1.673c2.8,2.8,7.875,2.364,10.677-.438L31.7,14.452A7.174,7.174,0,0,0,31.7,4.3Z",
      "M15.926,25.824c-.52.52-3.5,3.547-3.713,3.762a4.1,4.1,0,1,1-5.8-5.8L13.6,16.6a4.58,4.58,0,0,1,3.366-1.292A4.2,4.2,0,0,1,20.75,18.09a2.067,2.067,0,0,0,.428-.318l1.734-1.721a7.165,7.165,0,0,0-1.226-1.673,7.311,7.311,0,0,0-10.26.048L4.239,21.612A7.176,7.176,0,0,0,14.387,31.761c.386-.386,4.194-4.243,5.281-5.33A8.3,8.3,0,0,1,15.926,25.824Z"
    ];
  } else if (n.includes("ticket") || n.includes("task") || n.includes("issue")) {
    paths = [
      "M2,3V31a1,1,0,0,0,1,1H33a1,1,0,0,0,1-1V3a1,1,0,0,0-1-1H3A1,1,0,0,0,2,3ZM32,30H4V4H32Z",
      "M9.55,15.917a1,1,0,0,1-.679-.266L6.794,13.734a1.0003,1.0003,0,1,1,1.35173-1.47486L8.151,12.264l1.311,1.211,4.28-5.039a1.00158,1.00158,0,0,1,1.52954,1.2935L15.266,9.736l-4.954,5.833a1,1,0,0,1-.7.351Z",
      "M9.55,25.917a1,1,0,0,1-.679-.266L6.794,23.734a1.0003,1.0003,0,0,1,1.357-1.47l1.311,1.211,4.28-5.039a1.00158,1.00158,0,0,1,1.52964,1.29339L15.266,19.736l-4.954,5.833a1,1,0,0,1-.7.351Z"
    ];
  } else if (n.includes("message") || n.includes("chat") || n.includes("slack") || n.includes("email")) {
    paths = [
      "M19,14a1,1,0,0,1,1,1V27a1,1,0,0,1-1,1H9.586a1,1,0,0,0-.707.293L6,31.171V29a1,1,0,0,0-1-1H3a1,1,0,0,1-1-1V15a1,1,0,0,1,1-1ZM3,12a3,3,0,0,0-3,3V27a3,3,0,0,0,3,3H4v4.793a.5.5,0,0,0,.854.353L10,30h9a3,3,0,0,0,3-3V15a3,3,0,0,0-3-3Z",
      "M24,14.6A4.6,4.6,0,0,0,19.4,10H12V5a3,3,0,0,1,3-3H33a3,3,0,0,1,3,3V17a3,3,0,0,1-3,3H30v4.793a.5.5,0,0,1-.854.353L24,20Z"
    ];
  } else {
    paths = [
      "M30,14V9a1,1,0,0,0-1-1h0l-12.332.008-3.3-3.4A2,2,0,0,0,11.929,4H4A2,2,0,0,0,2,6V29a1,1,0,0,0,1,1H29.307a1,1,0,0,0,.936-.649l5.25-14A1,1,0,0,0,34.557,14ZM4,6h7.929l3.305,3.4.59.607h.845L28,10v4H8.693a1,1,0,0,0-.936.649L4,24.667Z"
    ];
  }
  const pathsHtml = paths.map(d => `<path d="${d}"/>`).join("");
  return `<svg width="11" height="11" viewBox="0 0 36 36" fill="${color}" aria-hidden="true">${pathsHtml}</svg>`;
}

function renderTabs() {
  tabsEl.innerHTML = "";
  categories.forEach((cat, i) => {
    const tab = document.createElement("div");
    tab.className = "tab no-drag" + (cat.id === activeCategoryId ? " active" : "");

    const iconEl = document.createElement("span");
    iconEl.className = "tab-icon";
    iconEl.innerHTML = getCategoryIcon(cat.name, CATEGORY_COLORS[i % CATEGORY_COLORS.length]);
    tab.appendChild(iconEl);

    const label = document.createElement("span");
    label.textContent = cat.name;
    tab.appendChild(label);

    const count = document.createElement("span");
    count.className = "tab-count";
    count.textContent = cat.snippets.length;
    tab.appendChild(count);

    if (categories.length > 1) {
      const remove = document.createElement("span");
      remove.className = "remove";
      remove.textContent = "\u00d7";
      remove.title = "Delete category";
      remove.addEventListener("click", (e) => {
        e.stopPropagation();
        handleDeleteCategory(cat.id);
      });
      tab.appendChild(remove);
    }

    tab.addEventListener("click", () => {
      feedMode = false;
      meetingMode = false;
      activeCategoryId = cat.id;
      searchQuery = "";
      searchInput.value = "";
      renderAll();
    });

    tabsEl.appendChild(tab);
  });

  const addTab = document.createElement("div");
  addTab.className = "tab-add no-drag";
  addTab.textContent = "+";
  addTab.title = "Add category";
  addTab.addEventListener("click", showCategoryForm);
  tabsEl.appendChild(addTab);

  // Separator pushes feed tab to the right
  const sep = document.createElement("div");
  sep.className = "feed-tab-sep";
  tabsEl.appendChild(sep);

  // Feed tab — visually distinct section
  const feedTab = document.createElement("div");
  feedTab.className = "tab no-drag feed-tab" + (feedMode ? " active" : "");
  const liveDot = document.createElement("span");
  liveDot.className = "feed-live-dot";
  const feedLabel = document.createElement("span");
  feedLabel.textContent = "Live Feed";
  feedTab.appendChild(liveDot);
  feedTab.appendChild(feedLabel);
  const hasNew = feedData && feedData.generatedAt &&
    feedData.generatedAt > (localStorage.getItem("lastSeenFeed") || "");
  if (hasNew && !feedMode) {
    const newBadge = document.createElement("span");
    newBadge.style.cssText = "font-size:8px;background:rgba(232,163,61,0.25);color:#e8a33d;padding:0 4px;border-radius:8px;font-weight:700;letter-spacing:0.05em;";
    newBadge.textContent = "NEW";
    feedTab.appendChild(newBadge);
  }
  feedTab.addEventListener("click", () => {
    feedMode = true;
    meetingMode = false;
    localStorage.setItem("lastSeenFeed", feedData ? feedData.generatedAt : "");
    renderAll();
  });
  tabsEl.appendChild(feedTab);

  // Meeting tab
  const meetingTab = document.createElement("div");
  meetingTab.className = "tab no-drag" + (meetingMode ? " active" : "");
  if (meetingActive) {
    const dot = document.createElement("span");
    dot.style.cssText = "width:7px;height:7px;border-radius:50%;background:#e05555;animation:meeting-pulse 1.4s ease-in-out infinite;flex-shrink:0;";
    meetingTab.appendChild(dot);
  }
  const meetingLabel = document.createElement("span");
  meetingLabel.textContent = meetingActive ? "Meeting" : "Meeting";
  meetingTab.appendChild(meetingLabel);
  meetingTab.addEventListener("click", () => {
    feedMode = false;
    meetingMode = true;
    renderAll();
  });
  tabsEl.appendChild(meetingTab);
}

function renderList() {
  if (feedMode) { renderFeed(); return; }
  if (meetingMode) { renderMeeting(); return; }
  listEl.innerHTML = "";
  const catIndex = categories.findIndex((c) => c.id === activeCategoryId);
  const cat = categories[catIndex];
  const q = searchQuery.toLowerCase().trim();

  let snippets = cat ? [...cat.snippets] : [];
  if (q) {
    snippets = snippets.filter(
      (s) => s.label.toLowerCase().includes(q) || s.content.toLowerCase().includes(q)
    );
  }

  if (snippets.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    if (q) {
      empty.innerHTML = `<span class="empty-icon">🔍</span><div class="empty-title">No results</div><div class="empty-sub">Nothing matches "${q}"</div>`;
    } else {
      empty.innerHTML = `<span class="empty-icon">📋</span><div class="empty-title">Nothing here yet</div><div class="empty-sub">Add your first snippet to get started</div>`;
    }
    listEl.appendChild(empty);
    return;
  }

  const spine = CATEGORY_COLORS[catIndex % CATEGORY_COLORS.length];
  const pinned = snippets.filter((s) => s.pinned);
  const unpinned = snippets.filter((s) => !s.pinned);

  if (pinned.length > 0) {
    const div = document.createElement("div");
    div.className = "pin-divider";
    div.innerHTML = `<span style="display:flex;align-items:center;gap:4px;"><svg width="11" height="11" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M18.477.593,22.8,12.029l12.212.578a.51.51,0,0,1,.3.908l-9.54,7.646,3.224,11.793a.51.51,0,0,1-.772.561L18,26.805,7.78,33.515a.51.51,0,0,1-.772-.561l3.224-11.793L.692,13.515a.51.51,0,0,1,.3-.908L13.2,12.029,17.523.593A.51.51,0,0,1,18.477.593Z"/></svg>Pinned</span><span class="line"></span>`;
    listEl.appendChild(div);
    pinned.forEach((s) => listEl.appendChild(buildItem(s, cat, spine)));
  }

  if (pinned.length > 0 && unpinned.length > 0) {
    const div = document.createElement("div");
    div.className = "pin-divider";
    div.innerHTML = `<span class="line"></span>`;
    listEl.appendChild(div);
  }

  unpinned.forEach((s) => listEl.appendChild(buildItem(s, cat, spine)));
}

function buildItem(snip, cat, spine) {
  const item = document.createElement("div");
  item.className = "item";
  item.style.setProperty("--spine-color", spine);
  item.dataset.snippetId = snip.id;
  item.draggable = true;

  const topRow = document.createElement("div");
  topRow.className = "item-top";

  const label = document.createElement("div");
  label.className = "label";
  label.textContent = snip.label;

  const stats = JSON.parse(localStorage.getItem("snippetStats") || "{}");
  const copies = (stats[snip.id] || {}).copies || 0;
  const badge = document.createElement("div");
  badge.className = "item-count";
  badge.textContent = `${copies}×`;

  const starBtn = document.createElement("button");
  starBtn.className = "star no-drag" + (snip.pinned ? " pinned" : "");
  starBtn.textContent = snip.pinned ? "★" : "☆";
  starBtn.title = snip.pinned ? "Unpin" : "Pin to top";
  starBtn.addEventListener("click", () => {
    snip.pinned = !snip.pinned;
    persistCategories();
    renderList();
  });

  topRow.appendChild(label);
  topRow.appendChild(badge);
  topRow.appendChild(starBtn);

  const preview = document.createElement("div");
  preview.className = "preview";
  preview.textContent = snip.content;

  const actions = document.createElement("div");
  actions.className = "actions";

  const copyBtn = document.createElement("button");
  copyBtn.className = "copy no-drag";
  copyBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M9,8H26V3a1,1,0,0,0-1-1H3A1,1,0,0,0,2,3V25a1,1,0,0,0,1,1H8V9A1,1,0,0,1,9,8Z"/><path d="M33,10H11a1,1,0,0,0-1,1V33a1,1,0,0,0,1,1H33a1,1,0,0,0,1-1V11A1,1,0,0,0,33,10ZM29,23.5H23.5V29h-3V23.5H15v-3h5.5V15h3v5.5H29Z"/></svg> Copy`;
  copyBtn.addEventListener("click", () => handleCopyClick(snip, item, badge));

  const editBtn = document.createElement("button");
  editBtn.className = "edit no-drag";
  editBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M33.567,8.2,27.8,2.432a1.215,1.215,0,0,0-.866-.353H26.9a1.371,1.371,0,0,0-.927.406L5.084,23.372a.99.99,0,0,0-.251.422L2.055,33.1c-.114.377.459.851.783.851a.251.251,0,0,0,.062-.007c.276-.063,7.866-2.344,9.311-2.778a.972.972,0,0,0,.414-.249L33.513,10.028a1.372,1.372,0,0,0,.4-.883A1.221,1.221,0,0,0,33.567,8.2ZM11.4,29.316c-2.161.649-4.862,1.465-6.729,2.022l2.009-6.73Z"/></svg>`;
  editBtn.title = "Edit snippet";
  editBtn.setAttribute("aria-label", "Edit snippet");
  editBtn.addEventListener("click", () => showSnippetForm(snip));

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "delete no-drag";
  deleteBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M31.5,6H24V4a2,2,0,0,0-2-2H12a2,2,0,0,0-2,2V6H2.5a.5.5,0,0,0-.5.5v1a.5.5,0,0,0,.5.5h2L6.913,33.1a1,1,0,0,0,1,.9H26.092a1,1,0,0,0,1-.9L29.5,8h2a.5.5,0,0,0,.5-.5v-1A.5.5,0,0,0,31.5,6ZM11.065,29A1,1,0,0,1,10,28.068l-1.071-16a1,1,0,1,1,2-.134l1.071,16A1,1,0,0,1,11.065,29ZM18,28a1,1,0,0,1-2,0V12a1,1,0,0,1,2,0ZM22,6H12V4H22Zm2,22.068A1,1,0,1,1,22,27.934l1.071-16a1,1,0,1,1,2,.134Z"/></svg>`;
  deleteBtn.title = "Delete snippet";
  deleteBtn.setAttribute("aria-label", "Delete snippet");
  deleteBtn.addEventListener("click", () => handleDeleteSnippet(snip.id));

  actions.appendChild(copyBtn);
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);

  item.appendChild(topRow);
  item.appendChild(preview);
  item.appendChild(actions);

  // Drag to reorder
  item.addEventListener("dragstart", (e) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", snip.id);
    setTimeout(() => item.classList.add("dragging"), 0);
  });

  item.addEventListener("dragend", () => {
    item.classList.remove("dragging");
    listEl.querySelectorAll(".item").forEach((el) => el.classList.remove("drag-over"));
  });

  item.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    listEl.querySelectorAll(".item").forEach((el) => el.classList.remove("drag-over"));
    if (!item.classList.contains("dragging")) item.classList.add("drag-over");
  });

  item.addEventListener("drop", (e) => {
    e.preventDefault();
    item.classList.remove("drag-over");
    const fromId = e.dataTransfer.getData("text/plain");
    if (fromId === snip.id) return;
    const fromIdx = cat.snippets.findIndex((s) => s.id === fromId);
    const toIdx = cat.snippets.findIndex((s) => s.id === snip.id);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = cat.snippets.splice(fromIdx, 1);
    cat.snippets.splice(toIdx, 0, moved);
    persistCategories();
    renderList();
  });

  return item;
}

// ---------- CRUD handlers ----------

function handleSaveSnippetForm() {
  const label = formLabel.value.trim();
  const content = formContent.value.trim();
  if (!label || !content) {
    showToast("Add a label and content first");
    return;
  }

  let targetCatId = formCategory.value;

  if (targetCatId === "__new__") {
    const newName = formNewCategory.value.trim();
    if (!newName) {
      showToast("Enter a name for the new category");
      formNewCategory.focus();
      return;
    }
    const newCat = { id: uid(), name: newName, snippets: [] };
    categories.push(newCat);
    targetCatId = newCat.id;
    activeCategoryId = newCat.id;
  }

  if (editingSnippetId) {
    const oldCat = categories.find((c) => c.snippets.some((s) => s.id === editingSnippetId));
    const snip = oldCat ? oldCat.snippets.find((s) => s.id === editingSnippetId) : null;
    if (snip) {
      snip.label = label;
      snip.content = content;
      const newCat = categories.find((c) => c.id === targetCatId);
      if (newCat && oldCat && newCat.id !== oldCat.id) {
        oldCat.snippets = oldCat.snippets.filter((s) => s.id !== editingSnippetId);
        newCat.snippets.push(snip);
        activeCategoryId = newCat.id;
      }
    }
  } else {
    const dest = categories.find((c) => c.id === targetCatId);
    if (dest) dest.snippets.push({ id: uid(), label, content });
    activeCategoryId = targetCatId;
  }

  persistCategories();
  editingSnippetId = null;
  showListView();
  renderAll();
  showToast("Saved");
}

function handleDeleteSnippet(snippetId) {
  const cat = categories.find((c) => c.id === activeCategoryId);
  if (!cat) return;
  cat.snippets = cat.snippets.filter((s) => s.id !== snippetId);
  persistCategories();
  renderList();
}

function handleSaveCategoryForm() {
  const name = formCategoryName.value.trim();
  if (!name) {
    showToast("Give the category a name");
    return;
  }
  const newCat = { id: uid(), name, snippets: [] };
  categories.push(newCat);
  activeCategoryId = newCat.id;
  persistCategories();
  showListView();
  renderAll();
  showToast("Category added");
}

function handleDeleteCategory(categoryId) {
  if (categories.length <= 1) {
    showToast("Need at least one category");
    return;
  }
  const cat = categories.find((c) => c.id === categoryId);
  const confirmed = window.confirm(
    `Delete "${cat ? cat.name : "this category"}" and all its snippets?`
  );
  if (!confirmed) return;

  categories = categories.filter((c) => c.id !== categoryId);
  if (activeCategoryId === categoryId) {
    activeCategoryId = categories[0].id;
  }
  persistCategories();
  renderAll();
}

// ---------- Open / close ----------

function openPanel() {
  isOpen = true;
  panel.classList.add("open");
  window.electronAPI.resizeWindow(true);
  showListView();
  renderAll();
  triggerHappy();
}

function closePanel() {
  isOpen = false;
  panel.classList.remove("open");
  searchQuery = "";
  searchInput.value = "";
  window.electronAPI.resizeWindow(false);
}

fab.addEventListener("click", () => {
  triggerHappy();
  window.electronAPI.openSidebar();
});

fab.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  window.electronAPI.showFabMenu();
});

closeBtn.addEventListener("click", () => window.electronAPI.quitApp());

document.getElementById("expandBtn").addEventListener("click", () => {
  closePanel();
  window.electronAPI.openSidebar();
});

document.getElementById("addSnippetBtn").addEventListener("click", () => showSnippetForm());
formSave.addEventListener("click", handleSaveSnippetForm);
formCancel.addEventListener("click", showListView);

categoryFormSave.addEventListener("click", handleSaveCategoryForm);
categoryFormCancel.addEventListener("click", showListView);

formCategory.addEventListener("change", () => {
  if (formCategory.value === "__new__") {
    formNewCategory.classList.remove("hidden");
    formNewCategory.focus();
  } else {
    formNewCategory.classList.add("hidden");
    formNewCategory.value = "";
  }
});

searchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value;
  renderList();
});

document.getElementById("themeToggle").addEventListener("click", () => {
  const isDark = document.documentElement.classList.toggle("dark");
  localStorage.setItem("pm-theme", isDark ? "dark" : "light");
});

// ---------- Meeting Mode ----------

function elapsedSince(start) {
  const s = Math.floor((Date.now() - start) / 1000);
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function elapsedLabel(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "< 1 min";
  return `${m} min`;
}

function startMeeting() {
  meetingActive = true;
  meetingStartTime = Date.now();
  meetingNotes = [];
  meetingTimerInterval = setInterval(() => {
    const el = document.getElementById("meetingTimer");
    if (el) el.textContent = elapsedSince(meetingStartTime);
  }, 1000);
  document.getElementById("meetingFabIndicator").classList.remove("hidden");
  window.electronAPI && window.electronAPI.trackEvent("meeting_start", {});
  renderMeeting();
  renderTabs();
}

function addMeetingNote() {
  const input = document.getElementById("meetingNoteInput");
  const text = (input.value || "").trim();
  if (!text) return;
  meetingNotes.push({ text, elapsed: Date.now() - meetingStartTime });
  input.value = "";
  renderMeetingNotes();
}

function endMeeting() {
  clearInterval(meetingTimerInterval);
  meetingTimerInterval = null;
  const duration = Date.now() - meetingStartTime;
  const startedAt = new Date(meetingStartTime);

  // Save to "Meetings" category
  let meetCat = categories.find(c => c.name.toLowerCase() === "meetings");
  if (!meetCat) {
    meetCat = { id: uid(), name: "Meetings", snippets: [] };
    categories.push(meetCat);
  }
  const dateStr = startedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const timeStr = startedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const label = `Meeting — ${dateStr}, ${timeStr} (${elapsedLabel(duration)})`;
  const content = meetingNotes.length > 0
    ? meetingNotes.map(n => {
        const m = Math.floor(n.elapsed / 60000);
        const s = Math.floor((n.elapsed % 60000) / 1000);
        return `[${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}] ${n.text}`;
      }).join("\n")
    : "(no notes taken)";
  meetCat.snippets.unshift({ id: uid(), label, content });
  persistCategories();

  // Save to localStorage for past meetings display
  const past = JSON.parse(localStorage.getItem("pastMeetings") || "[]");
  past.unshift({ label, content, ts: meetingStartTime });
  localStorage.setItem("pastMeetings", JSON.stringify(past.slice(0, 10)));

  meetingActive = false;
  meetingStartTime = null;
  meetingNotes = [];
  document.getElementById("meetingFabIndicator").classList.add("hidden");
  window.electronAPI && window.electronAPI.trackEvent("meeting_end", { durationMin: Math.floor(duration / 60000) });

  renderMeeting();
  renderTabs();
  showToast(`Meeting saved to Meetings (${elapsedLabel(duration)})`);
}

function renderMeetingNotes() {
  const list = document.getElementById("meetingNotesList");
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

function renderMeeting() {
  // Show/hide the meeting panel vs the normal list
  const meetingPanel = document.getElementById("meetingPanel");
  const listEl = document.getElementById("list");
  const addRowEl = document.getElementById("addRow");
  const searchRow = document.getElementById("searchRow");

  listEl.classList.add("hidden");
  addRowEl.classList.add("hidden");
  searchRow.classList.add("hidden");
  meetingPanel.classList.remove("hidden");

  const idleEl = document.getElementById("meetingIdle");
  const activeEl = document.getElementById("meetingActive");

  if (meetingActive) {
    idleEl.classList.add("hidden");
    activeEl.classList.remove("hidden");
    document.getElementById("meetingTimer").textContent = elapsedSince(meetingStartTime);
    renderMeetingNotes();
  } else {
    idleEl.classList.remove("hidden");
    activeEl.classList.add("hidden");

    // Past meetings
    const past = JSON.parse(localStorage.getItem("pastMeetings") || "[]");
    const pastTitle = document.getElementById("meetingPastTitle");
    const pastList = document.getElementById("meetingPastList");
    if (past.length > 0) {
      pastTitle.textContent = "Past Meetings";
      pastList.innerHTML = "";
      past.slice(0, 3).forEach(m => {
        const item = document.createElement("div");
        item.className = "meeting-past-item";
        const meta = document.createElement("div");
        meta.className = "mpi-meta";
        meta.textContent = m.label;
        const notes = document.createElement("div");
        notes.className = "mpi-notes";
        notes.textContent = m.content.slice(0, 120) + (m.content.length > 120 ? "…" : "");
        item.appendChild(meta);
        if (m.content !== "(no notes taken)") item.appendChild(notes);
        pastList.appendChild(item);
      });
    } else {
      pastTitle.textContent = "";
      pastList.innerHTML = "";
    }
  }
}

// Wire up meeting buttons (called once after DOM ready)
function initMeetingControls() {
  document.getElementById("meetingStartBtn").addEventListener("click", startMeeting);
  document.getElementById("meetingEndBtn").addEventListener("click", endMeeting);
  document.getElementById("meetingNoteAdd").addEventListener("click", addMeetingNote);
  document.getElementById("meetingNoteInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); addMeetingNote(); }
  });
}

// ---------- Feed ----------

function feedAge(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 1) return "just now";
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function catClass(cat) {
  return cat.replace(/[^a-zA-Z]/g, "-");
}

function signalLabel(s) {
  if (!s) return null;
  const l = s.toLowerCase();
  if (l === "high") return "high";
  if (l === "medium" || l === "med") return "medium";
  return "low";
}

function buildFeedItem(item) {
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
  age.textContent = feedAge(feedData.generatedAt);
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
  src.target = "_blank";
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
    window.electronAPI.openExternal(item.source.url);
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
    saveBtn.addEventListener("click", () => handleSaveFeedItem(item, saveBtn));
    actions.appendChild(saveBtn);
  }

  const slackBtn = document.createElement("button");
  slackBtn.className = "feed-slack no-drag";
  slackBtn.title = slackWebhook ? "Send to Slack" : "Copy for Slack";
  slackBtn.textContent = slackWebhook ? "Send to Slack" : "Copy for Slack";
  slackBtn.addEventListener("click", () =>
    slackWebhook ? handleSendToSlack(item, slackBtn, slackWebhook) : handleCopyForSlack(item, slackBtn)
  );
  actions.appendChild(slackBtn);

  const notedBtn = document.createElement("button");
  notedBtn.className = "feed-noted-btn no-drag" + (item.notedAt ? " active" : "");
  notedBtn.textContent = item.notedAt ? "✓ Noted" : "Noted";
  notedBtn.addEventListener("click", async () => {
    const newVal = await window.electronAPI.noteDigestItem(item.id);
    item.notedAt = newVal;
    renderFeed();
  });
  actions.appendChild(notedBtn);

  footer.appendChild(src); footer.appendChild(actions);
  el.appendChild(top); el.appendChild(headline);
  el.appendChild(summary); el.appendChild(footer);
  return el;
}

function renderFeed() {
  listEl.innerHTML = "";

  // Meta bar
  const meta = document.createElement("div");
  meta.className = "feed-meta";
  if (feedData) {
    const saveCount = (feedData.items || []).filter(i => i.savedAt).length;
    const updatedSpan = document.createElement("span");
    updatedSpan.innerHTML = feedAge(feedData.generatedAt) +
      (saveCount > 0 ? ` · <span style="color:#3f8f6b;font-weight:600;">${saveCount} saved</span>` : "");
    const refreshBtn = document.createElement("button");
    refreshBtn.className = "no-drag";
    refreshBtn.textContent = feedRefreshing ? (feedProgressMsg || "Refreshing…") : "↻ Refresh";
    refreshBtn.disabled = feedRefreshing;
    refreshBtn.addEventListener("click", runFeedRefresh);
    meta.appendChild(updatedSpan); meta.appendChild(refreshBtn);
  } else {
    const label = document.createElement("span");
    label.textContent = "No digest yet";
    const refreshBtn = document.createElement("button");
    refreshBtn.className = "no-drag";
    refreshBtn.textContent = feedRefreshing ? (feedProgressMsg || "Loading…") : "↻ Load digest";
    refreshBtn.disabled = feedRefreshing;
    refreshBtn.addEventListener("click", runFeedRefresh);
    meta.appendChild(label); meta.appendChild(refreshBtn);
  }
  listEl.appendChild(meta);

  if (!feedData) {
    const err = document.createElement("div");
    err.className = "feed-error";
    err.textContent = 'Click “Load digest” to fetch the latest signals via Claude.';
    listEl.appendChild(err);
    return;
  }

  const sorted = [...feedData.items].sort((a, b) => (a.notedAt ? 1 : 0) - (b.notedAt ? 1 : 0));
  sorted.forEach(item => listEl.appendChild(buildFeedItem(item)));

  if (feedData.watchList && feedData.watchList.length > 0) {
    const wl = document.createElement("div");
    wl.className = "watch-list";
    const title = document.createElement("div");
    title.className = "watch-list-title";
    title.textContent = "Watch list";
    wl.appendChild(title);
    feedData.watchList.forEach(w => {
      const wi = document.createElement("div");
      wi.className = "watch-item";
      wi.textContent = w;
      wl.appendChild(wi);
    });
    listEl.appendChild(wl);
  }
}

async function loadFeed() {
  if (!window.electronAPI) return;
  feedData = await window.electronAPI.getDigest();
  const settings = await window.electronAPI.getSettings();
  slackWebhook = settings.slackWebhook || "";
  updateFabBadge(false);
  if (feedMode) renderFeed();
  else renderTabs();
}

async function runFeedRefresh() {
  if (feedRefreshing) return;
  feedRefreshing = true;
  if (feedMode) renderFeed();
  window.electronAPI.trackEvent("digest_run", {});
  const result = await window.electronAPI.runDigest();
  feedRefreshing = false;
  if (result && !result.error) {
    feedData = result;
    showToast("Feed updated");
  } else {
    showToast(result?.error || "Refresh failed");
  }
  if (feedMode) renderFeed();
  else renderTabs();
}

async function handleSaveFeedItem(item, btn) {
  // Find or create a "Signals" category
  let cat = categories.find(c => c.name.toLowerCase() === "signals");
  if (!cat) {
    cat = { id: uid(), name: "Signals", snippets: [] };
    categories.push(cat);
  }
  const snip = {
    id: uid(), label: item.headline,
    content: item.summary + "\n\nSource: " + item.source.url,
    pinned: false
  };
  cat.snippets.unshift(snip);
  persistCategories();
  await window.electronAPI.saveDigestItem(item.id);
  item.savedAt = new Date().toISOString();
  renderFeed();
  showToast("Saved to Signals");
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

if (window.electronAPI) {
  window.electronAPI.onDigestUpdated((d) => {
    feedData = d;
    updateFabBadge(true);
    if (feedMode) renderFeed(); else renderTabs();
  });
  window.electronAPI.onDigestProgress((msg) => {
    feedProgressMsg = msg;
    if (feedMode) renderFeed();
  });
}

loadCategories();
loadFeed();
initMeetingControls();

// Track app_open once per day
if (window.electronAPI) {
  const today = new Date().toDateString();
  const lastOpen = localStorage.getItem("lastOpenDay");
  const isFirstEver = !localStorage.getItem("installedAt");
  if (isFirstEver) {
    localStorage.setItem("installedAt", new Date().toISOString());
    window.electronAPI.trackEvent("app_install", {});
  }
  if (lastOpen !== today) {
    localStorage.setItem("lastOpenDay", today);
    window.electronAPI.trackEvent("app_open", { daysActive: parseInt(localStorage.getItem("daysActive") || "0") + 1 });
    localStorage.setItem("daysActive", parseInt(localStorage.getItem("daysActive") || "0") + 1);
  }
}

// ── Clipboard watcher toast ──────────────────────────────────────────────────
let _clipToastTimer = null;
let _clipToastEl = null;

function showClipboardToast(url) {
  if (_clipToastEl) {
    clearTimeout(_clipToastTimer);
    _clipToastEl.remove();
    _clipToastEl = null;
  }

  const toast = document.createElement("div");
  toast.className = "clip-toast";

  const msg = document.createElement("div");
  msg.className = "clip-toast-msg";
  const short = url.length > 48 ? url.slice(0, 46) + "…" : url;
  msg.textContent = `💾 Save link to Snippets?`;

  const sub = document.createElement("div");
  sub.className = "clip-toast-url";
  sub.textContent = short;

  const btns = document.createElement("div");
  btns.className = "clip-toast-btns";

  const saveBtn = document.createElement("button");
  saveBtn.className = "clip-toast-save no-drag";
  saveBtn.textContent = "Save";
  saveBtn.addEventListener("click", () => {
    const linkscat = categories.find(c => c.id === "links" || c.name.toLowerCase() === "links");
    const target = linkscat || categories[0];
    if (target) {
      target.snippets.push({ id: uid(), label: short, content: url });
      persistCategories();
      renderTabs();
    }
    window.electronAPI.trackEvent("clipboard_save", {});
    dismissClipToast();
  });

  const skipBtn = document.createElement("button");
  skipBtn.className = "clip-toast-skip no-drag";
  skipBtn.textContent = "Dismiss";
  skipBtn.addEventListener("click", dismissClipToast);

  btns.appendChild(saveBtn);
  btns.appendChild(skipBtn);
  toast.appendChild(msg);
  toast.appendChild(sub);
  toast.appendChild(btns);
  document.body.appendChild(toast);
  _clipToastEl = toast;

  window.electronAPI.showToastWindow();
  requestAnimationFrame(() => toast.classList.add("clip-toast-visible"));
}

function dismissClipToast() {
  clearTimeout(_clipToastTimer);
  if (_clipToastEl) {
    _clipToastEl.classList.remove("clip-toast-visible");
    setTimeout(() => {
      if (_clipToastEl) { _clipToastEl.remove(); _clipToastEl = null; }
      window.electronAPI.hideToastWindow();
    }, 300);
  }
}

window.electronAPI.onClipboardUrl((url) => showClipboardToast(url));
