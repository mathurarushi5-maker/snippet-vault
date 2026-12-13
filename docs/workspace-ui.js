(() => {
  const shapes = {
    snippets: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    feed: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    meeting: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M8 2v4M16 2v4M8 11h8M8 15h5"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',
    edit: '<path d="m15 4 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/>',
    delete: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
    pin: '<path d="m9 3 6 0-1 5 4 4v2H6v-2l4-4-1-5ZM12 14v7"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3 1 2h4l1-2 3 2-1 2 2 3 2 1v3l-2 1-2 3 1 2-3 2-1-2h-4l-1 2-3-2 1-2-2-3-2-1v-3l2-1 2-3-1-2 3-2Z"/>',
    theme: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    folder: '<path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    play: '<path d="m8 4 12 8-12 8V4Z"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 2M4 17l2 2a8 8 0 0 0 13-3"/>',
    expand: '<path d="M14 3h7v7M21 3l-9 9M10 3H3v18h18v-7"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    command: '<path d="M9 9V6.5A2.5 2.5 0 1 0 6.5 9H9Zm0 0h6m-6 0v6m6-6V6.5A2.5 2.5 0 1 1 17.5 9H15Zm0 0v6m0 0h2.5a2.5 2.5 0 1 1-2.5 2.5V15Zm0 0H9m0 0v2.5A2.5 2.5 0 1 1 6.5 15H9Z"/>',
    density: '<path d="M4 5h16M4 9.5h16M4 14h16M4 18.5h16"/>',
  };
  const CATEGORY_COLORS = ["var(--hue-cobalt)", "var(--hue-teal)", "var(--hue-saffron)", "var(--hue-coral)", "var(--hue-plum)", "var(--hue-moss)"];
  const icon = name => `<svg class="vault-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;
  let noticeTimer;
  function notice(message) {
    let element = document.getElementById("workspaceNotice");
    if (!element) {
      element = document.createElement("div");
      element.id = "workspaceNotice";
      element.className = "workspace-notice";
      element.setAttribute("role", "status");
      document.querySelector(".sidebar").appendChild(element);
    }
    clearTimeout(noticeTimer);
    element.textContent = message;
    element.classList.remove("hidden");
    noticeTimer = setTimeout(() => element.classList.add("hidden"), 4000);
  }
  function readJSON(key, fallback) {
    try {
      const value = JSON.parse(store().getItem(key));
      return value == null ? fallback : value;
    } catch {
      return fallback;
    }
  }
  const store = () => window.vaultStore || localStorage;
  function writeJSON(key, value) {
    try {
      store().setItem(key, JSON.stringify(value));
      return true;
    } catch {
      notice("This device is out of storage space. Delete a few snippets and try again.");
      return false;
    }
  }
  const dayKey = time => {
    const date = new Date(time);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };

  // copyLog keeps local day and hour counts for the charts. When it is first
  // created, existing stats contribute only what they can prove: each copied
  // snippet's last copy, plus today's count when it was copied today.
  function readLog() {
    let log = readJSON("copyLog", null);
    if (!log || typeof log !== "object" || typeof log.days !== "object") {
      const today = dayKey(Date.now());
      const utcToday = new Date().toISOString().slice(0, 10);
      log = { since: today, days: {}, hours: Array(24).fill(0) };
      Object.values(readJSON("snippetStats", {})).forEach(entry => {
        if (!entry || !entry.lastCopied) return;
        const key = dayKey(entry.lastCopied);
        const count = key === today && entry.todayDate === utcToday ? Math.max(1, entry.todayCopies || 0) : 1;
        log.days[key] = (log.days[key] || 0) + count;
        log.hours[new Date(entry.lastCopied).getHours()] += count;
        if (key < log.since) log.since = key;
      });
      writeJSON("copyLog", log);
    }
    if (!Array.isArray(log.hours) || log.hours.length !== 24) log.hours = Array(24).fill(0);
    return log;
  }
  // Per-snippet day counts feed the row sparklines and the detail pane; they
  // are kept for 30 days so the log stays small.
  function logCopy(id) {
    const log = readLog();
    const now = new Date();
    const key = dayKey(now);
    log.days[key] = (log.days[key] || 0) + 1;
    log.hours[now.getHours()] += 1;
    Object.keys(log.days).sort().slice(0, -90).forEach(old => delete log.days[old]);
    if (id) {
      const snips = log.snips && typeof log.snips === "object" ? log.snips : {};
      snips[id] = snips[id] || {};
      snips[id][key] = (snips[id][key] || 0) + 1;
      const cutoff = dayKey(Date.now() - 30 * 86400000);
      Object.keys(snips).forEach(snipId => {
        Object.keys(snips[snipId]).forEach(day => { if (day < cutoff) delete snips[snipId][day]; });
        if (!Object.keys(snips[snipId]).length) delete snips[snipId];
      });
      log.snips = snips;
    }
    writeJSON("copyLog", log);
    scheduleInsights();
  }

  const placeholders = content => [...new Set((content.match(/\{(\w+)\}/g) || []).map(match => match.slice(1, -1)))];
  const fillText = (content, values) => content.replace(/\{(\w+)\}/g, (match, key) => values[key] || match);
  // One copy path for the palette, the pinboard, the tape and the detail pane.
  async function copySnippet(id, text) {
    const entry = snippetEntries().find(item => item.snip.id === id);
    if (!entry) return false;
    try {
      await (window.electronAPI ? window.electronAPI.copyToClipboard(text) : navigator.clipboard.writeText(text));
    } catch (error) {
      console.error("Snippet copy failed", error);
      notice("Could not copy. Allow clipboard access and try again.");
      return false;
    }
    const stats = readJSON("snippetStats", {});
    const utcToday = new Date().toISOString().slice(0, 10);
    const record = stats[id] || { copies: 0, lastCopied: 0, todayCopies: 0, todayDate: "" };
    if (record.todayDate !== utcToday) { record.todayCopies = 0; record.todayDate = utcToday; }
    record.copies++;
    record.todayCopies++;
    record.lastCopied = Date.now();
    stats[id] = record;
    writeJSON("snippetStats", stats);
    logCopy(id);
    window.dispatchEvent(new CustomEvent("vault:data-changed"));
    notice(`Copied “${entry.snip.label}”.`);
    return true;
  }

  function copied(card) {
    if (!card) return;
    const button = card.querySelector(".copy-btn");
    card.classList.add("is-copied");
    if (button) {
      if (!button.dataset.restore) button.dataset.restore = button.innerHTML;
      button.innerHTML = `${icon("check")} Copied`;
    }
    clearTimeout(card.copiedTimer);
    card.copiedTimer = setTimeout(() => {
      card.classList.remove("is-copied");
      if (button && button.dataset.restore) {
        button.innerHTML = button.dataset.restore;
        delete button.dataset.restore;
      }
    }, 1400);
  }

  function tokenize(text) {
    return text.split(/(\{\w+\})/).filter(Boolean).map(part => {
      const match = part.match(/^\{(\w+)\}$/);
      if (!match) return document.createTextNode(part);
      const token = document.createElement("span");
      token.className = "fill-token";
      token.textContent = match[1].replace(/_/g, " ");
      token.title = "Filled in when you copy";
      return token;
    });
  }

  function snippetEntries() {
    const stats = readJSON("snippetStats", {});
    const categories = readJSON("categories", []);
    return (Array.isArray(categories) ? categories : []).flatMap((cat, index) =>
      (cat.snippets || []).map(snip => ({ snip, cat, color: CATEGORY_COLORS[index % CATEGORY_COLORS.length], copies: (stats[snip.id] || {}).copies || 0 })));
  }

  // ── Insights: the shelf, the 14-day rhythm, and the hour dial ──
  let insightsFrame = 0;
  let shelfSignature = "";
  function scheduleInsights() {
    if (insightsFrame || !document.querySelector(".sidebar .analytics")) return;
    insightsFrame = setTimeout(() => {
      insightsFrame = 0;
      renderInsights();
      if (library) library.refresh();
    }, 30);
  }
  const svgNS = "http://www.w3.org/2000/svg";
  function svg(tag, attributes) {
    const element = document.createElementNS(svgNS, tag);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    return element;
  }
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const copiesText = count => (count === 1 ? "1 copy" : `${count} copies`);
  const hourLabel = hour => `${String(hour).padStart(2, "0")}:00`;

  function renderInsights() {
    const host = document.querySelector(".sidebar .analytics");
    if (!host) return;
    let band = host.querySelector(".insights");
    if (!band) {
      band = document.createElement("div");
      band.className = "insights";
      band.innerHTML = `
        <figure class="insight insight-shelf">
          <figcaption><span>The shelf</span><small id="shelfCaption" aria-live="polite"></small></figcaption>
          <div class="shelf is-entering" id="shelf" role="group" aria-label="Snippets by category. Taller spines are copied more."></div>
        </figure>
        <figure class="insight insight-rhythm">
          <figcaption><span>Fourteen days</span><small id="rhythmCaption"></small></figcaption>
          <svg id="rhythmChart" viewBox="0 0 280 64" preserveAspectRatio="none" role="img"></svg>
          <div class="rhythm-axis" aria-hidden="true"><span id="rhythmStart"></span><span>Today</span></div>
        </figure>
        <figure class="insight insight-dial">
          <svg id="dialChart" viewBox="0 0 120 120" role="img"></svg>
          <figcaption><span>Hour of day</span><small id="dialCaption"></small></figcaption>
        </figure>`;
      host.append(band);
      setTimeout(() => band.querySelector(".shelf").classList.remove("is-entering"), 900);
    }
    renderShelf(band);
    renderRhythm(band);
    renderDial(band);
  }

  function renderShelf(band) {
    const shelf = band.querySelector("#shelf");
    const caption = band.querySelector("#shelfCaption");
    const entries = snippetEntries();
    const max = Math.max(0, ...entries.map(entry => entry.copies));
    const defaultCaption = entries.length === 0
      ? "Spines appear as you add snippets."
      : max === 0 ? "Spines grow as you copy." : "Taller spines, more copies.";
    caption.textContent = defaultCaption;
    shelf.dataset.caption = defaultCaption;
    const height = copies => (max === 0 ? 28 : 18 + Math.round(40 * Math.sqrt(copies / max)));
    const signature = entries.map(entry => `${entry.cat.id}:${entry.snip.id}`).join("|");
    if (signature === shelfSignature && shelf.childElementCount) {
      entries.forEach(entry => {
        const spine = shelf.querySelector(`[data-id="${CSS.escape(entry.snip.id)}"]`);
        if (spine) updateSpine(spine, entry, height(entry.copies));
      });
      return;
    }
    shelfSignature = signature;
    shelf.replaceChildren();
    let index = 0;
    const groups = new Map();
    entries.forEach(entry => {
      if (!groups.has(entry.cat.id)) groups.set(entry.cat.id, { cat: entry.cat, color: entry.color, entries: [] });
      groups.get(entry.cat.id).entries.push(entry);
    });
    groups.forEach(group => {
      const shelfGroup = document.createElement("div");
      shelfGroup.className = "shelf-group";
      const row = document.createElement("div");
      row.className = "shelf-row";
      group.entries.forEach((entry, position) => {
        const spine = document.createElement("button");
        spine.type = "button";
        spine.className = "spine";
        spine.dataset.id = entry.snip.id;
        spine.style.setProperty("--spine", entry.color);
        spine.style.setProperty("--i", Math.min(index++, 24));
        if (position === group.entries.length - 1 && group.entries.length > 2) spine.classList.add("leans");
        spine.addEventListener("click", () => showInLibrary(entry.snip.label));
        const describe = () => { caption.textContent = spine.dataset.summary; };
        const reset = () => { caption.textContent = shelf.dataset.caption; };
        spine.addEventListener("mouseenter", describe);
        spine.addEventListener("focus", describe);
        spine.addEventListener("mouseleave", reset);
        spine.addEventListener("blur", reset);
        updateSpine(spine, entry, height(entry.copies));
        row.append(spine);
      });
      const name = document.createElement("span");
      name.className = "shelf-label";
      name.textContent = group.cat.name;
      shelfGroup.append(row, name);
      shelf.append(shelfGroup);
    });
  }
  function updateSpine(spine, entry, height) {
    spine.style.height = `${height}px`;
    spine.classList.toggle("pinned", !!entry.snip.pinned);
    spine.dataset.summary = `${entry.snip.label} · ${copiesText(entry.copies)}`;
    spine.setAttribute("aria-label", `${entry.snip.label}, ${entry.cat.name}, ${copiesText(entry.copies)}. Show in library.`);
  }

  function showInLibrary(label) {
    const snippetsButton = document.getElementById("snippetsViewBtn");
    if (document.querySelector(".sidebar").dataset.view !== "snippets") snippetsButton.click();
    const allFilter = document.querySelector("#filters .filter-pill");
    if (allFilter && !allFilter.classList.contains("active")) allFilter.click();
    const search = document.getElementById("searchInput");
    search.value = label;
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const card = [...document.querySelectorAll("#snippetList .card")].find(element => element.querySelector(".label")?.textContent === label);
    if (!card) return;
    card.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    card.classList.add("is-found");
    setTimeout(() => card.classList.remove("is-found"), 1400);
  }

  function renderRhythm(band) {
    const chart = band.querySelector("#rhythmChart");
    const log = readLog();
    const days = Array.from({ length: 14 }, (_, offset) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - (13 - offset));
      const key = dayKey(date);
      return { key, date, count: log.days[key] || 0, tracked: key >= log.since };
    });
    const max = Math.max(1, ...days.map(day => day.count));
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const busiest = days.reduce((best, day) => (day.count > best.count ? day : best), days[0]);
    chart.replaceChildren();
    const width = 12, gap = (280 - 14 * width) / 13, base = 62;
    const defs = svg("defs", {});
    const ramp = svg("linearGradient", { id: "rhythmRamp", gradientUnits: "userSpaceOnUse", x1: 0, y1: base, x2: 0, y2: base - 58 });
    ramp.append(svg("stop", { offset: 0, class: "rhythm-ramp-low" }), svg("stop", { offset: 1, class: "rhythm-ramp-high" }));
    defs.append(ramp);
    chart.append(defs);
    chart.append(svg("line", { x1: 0, x2: 280, y1: base + .5, y2: base + .5, class: "rhythm-base" }));
    days.forEach((day, index) => {
      const x = index * (width + gap);
      const isToday = index === 13;
      const title = svg("title", {});
      title.textContent = `${day.date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${day.tracked ? copiesText(day.count) : "before tracking began"}`;
      let mark;
      if (!day.tracked) mark = svg("line", { x1: x, x2: x + width, y1: base - 2, y2: base - 2, class: "rhythm-untracked" });
      else if (day.count === 0) mark = svg("rect", { x, y: base - 3, width, height: 3, rx: 1, class: "rhythm-zero" + (isToday ? " today" : "") });
      else {
        const height = 6 + Math.round(52 * day.count / max);
        mark = svg("rect", { x, y: base - height, width, height, rx: 2, class: "rhythm-bar" + (isToday ? " today" : "") });
      }
      mark.append(title);
      chart.append(mark);
    });
    band.querySelector("#rhythmStart").textContent = days[0].date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
    band.querySelector("#rhythmCaption").textContent = total === 0 ? "Quiet so far." : copiesText(total);
    const busiestDay = busiest.date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    chart.setAttribute("aria-label", `Copies per day for the last 14 days. ${total === 0 ? "No copies yet." : `${copiesText(total)} in total, most on ${busiestDay}.`}`);
  }

  const daypart = hour => (hour >= 5 && hour < 11 ? "morning" : hour >= 11 && hour < 17 ? "afternoon" : hour >= 17 && hour < 22 ? "evening" : "night");

  function renderDial(band) {
    const chart = band.querySelector("#dialChart");
    const { hours } = readLog();
    const max = Math.max(0, ...hours);
    const peak = max ? hours.indexOf(max) : -1;
    const current = new Date().getHours();
    chart.replaceChildren();
    chart.append(svg("circle", { cx: 60, cy: 60, r: 21, class: "dial-ring" }));
    hours.forEach((count, hour) => {
      const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
      const inner = 25;
      const outer = count ? inner + 6 + 26 * (count / max) : inner + 3;
      const point = radius => [60 + Math.cos(angle) * radius, 60 + Math.sin(angle) * radius];
      const [x1, y1] = point(inner), [x2, y2] = point(outer);
      const tick = svg("line", { x1, y1, x2, y2, class: `dial-tick dp-${daypart(hour)}` + (count ? " used" : "") + (hour === peak ? " peak" : "") });
      const title = svg("title", {});
      title.textContent = `${hourLabel(hour)}: ${copiesText(count)}`;
      tick.append(title);
      chart.append(tick);
      if (hour % 6 === 0) {
        const [lx, ly] = point(56);
        const label = svg("text", { x: lx, y: ly, class: "dial-label", "text-anchor": "middle", "dominant-baseline": "central" });
        label.textContent = String(hour);
        chart.append(label);
      }
    });
    const nowAngle = (current / 24) * Math.PI * 2 - Math.PI / 2;
    chart.append(svg("circle", { cx: 60 + Math.cos(nowAngle) * 21, cy: 60 + Math.sin(nowAngle) * 21, r: 2.5, class: "dial-now" }));
    const center = svg("text", { x: 60, y: 60, class: "dial-center", "text-anchor": "middle", "dominant-baseline": "central" });
    center.textContent = peak < 0 ? "—" : String(peak).padStart(2, "0");
    chart.append(center);
    const summary = peak < 0 ? "Your busiest hour shows here." : `Busiest around ${hourLabel(peak)}.`;
    band.querySelector("#dialCaption").textContent = summary;
    chart.setAttribute("aria-label", `Copies by hour of day. ${summary} The small dot marks the current hour.`);
  }

  // ── Quick copy palette ──
  function initializePalette(openButton) {
    const dialog = document.createElement("dialog");
    dialog.className = "palette";
    dialog.setAttribute("aria-label", "Quick copy");
    dialog.innerHTML = `
      <div class="palette-search">${icon("search")}<input id="paletteInput" type="text" role="combobox" aria-expanded="true" aria-controls="paletteList" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="Type to find a snippet, then press Enter to copy" /><kbd>esc</kbd></div>
      <ul class="palette-list" id="paletteList" role="listbox" aria-label="Snippets"></ul>
      <div class="palette-fill hidden" id="paletteFill"></div>
      <footer class="palette-footer" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> copy</span><span><kbd>esc</kbd> close</span></footer>`;
    document.body.append(dialog);
    const input = dialog.querySelector("#paletteInput");
    const list = dialog.querySelector("#paletteList");
    const fill = dialog.querySelector("#paletteFill");
    let results = [];
    let active = 0;
    let filling = false;

    function score(entry, query) {
      if (!query) return 1;
      const label = entry.snip.label.toLowerCase();
      if (label.startsWith(query)) return 5;
      if (label.includes(query)) return 4;
      if (entry.cat.name.toLowerCase().includes(query)) return 3;
      if (entry.snip.content.toLowerCase().includes(query)) return 2;
      let position = 0;
      for (const character of label) if (character === query[position]) position++;
      return position === query.length ? 1 : 0;
    }
    function renderResults() {
      const query = input.value.trim().toLowerCase();
      results = snippetEntries()
        .map(entry => ({ ...entry, score: score(entry, query) }))
        .filter(entry => entry.score > 0)
        .sort((a, b) => b.score - a.score || (b.snip.pinned ? 1 : 0) - (a.snip.pinned ? 1 : 0) || b.copies - a.copies)
        .slice(0, 40);
      active = Math.min(active, Math.max(0, results.length - 1));
      list.replaceChildren();
      if (results.length === 0) {
        const empty = document.createElement("li");
        empty.className = "palette-empty";
        empty.textContent = query ? `No snippet matches “${input.value.trim()}”.` : "No snippets yet. Add one from the library.";
        list.append(empty);
        input.removeAttribute("aria-activedescendant");
        return;
      }
      results.forEach((entry, index) => {
        const option = document.createElement("li");
        option.id = `palette-option-${index}`;
        option.className = "palette-option";
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", String(index === active));
        option.style.setProperty("--spine", entry.color);
        const text = document.createElement("span");
        text.className = "palette-text";
        const label = document.createElement("strong");
        label.textContent = entry.snip.label;
        const preview = document.createElement("span");
        preview.className = "palette-preview";
        preview.append(...tokenize(entry.snip.content));
        text.append(label, preview);
        const meta = document.createElement("span");
        meta.className = "palette-meta";
        meta.textContent = `${entry.cat.name} · ${entry.copies}×`;
        option.append(text, meta);
        option.addEventListener("mousemove", () => { if (active !== index) { active = index; highlight(); } });
        option.addEventListener("click", () => choose(entry));
        list.append(option);
      });
      highlight();
    }
    function highlight() {
      list.querySelectorAll(".palette-option").forEach((option, index) => option.setAttribute("aria-selected", String(index === active)));
      const option = list.querySelector(`#palette-option-${active}`);
      if (option) {
        input.setAttribute("aria-activedescendant", option.id);
        option.scrollIntoView({ block: "nearest" });
      }
    }
    function choose(entry) {
      const blanks = placeholders(entry.snip.content);
      if (blanks.length === 0) {
        copyEntry(entry, entry.snip.content);
        return;
      }
      filling = true;
      list.classList.add("hidden");
      input.closest(".palette-search").classList.add("hidden");
      fill.classList.remove("hidden");
      fill.replaceChildren();
      const heading = document.createElement("h2");
      heading.textContent = `Fill in “${entry.snip.label}”`;
      const preview = document.createElement("p");
      preview.className = "palette-fill-preview";
      preview.setAttribute("aria-live", "polite");
      fill.append(heading, preview);
      const fields = blanks.map((blank, index) => {
        const id = `palette-blank-${index}`;
        const label = document.createElement("label");
        label.htmlFor = id;
        label.textContent = blank.replace(/_/g, " ");
        const field = document.createElement("input");
        field.id = id;
        field.type = "text";
        field.dataset.blank = blank;
        field.addEventListener("input", () => livePreview(preview, entry.snip.content, fields));
        field.addEventListener("keydown", event => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (index < blanks.length - 1) fields[index + 1].focus();
          else submit();
        });
        fill.append(label, field);
        return field;
      });
      const actions = document.createElement("div");
      actions.className = "palette-fill-actions";
      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "palette-copy";
      copyButton.innerHTML = `${icon("copy")} Copy`;
      const backButton = document.createElement("button");
      backButton.type = "button";
      backButton.textContent = "Back";
      actions.append(copyButton, backButton);
      fill.append(actions);
      livePreview(preview, entry.snip.content, fields);
      const submit = () => {
        const values = Object.fromEntries(fields.map(field => [field.dataset.blank, field.value]));
        copyEntry(entry, fillText(entry.snip.content, values));
      };
      copyButton.addEventListener("click", submit);
      backButton.addEventListener("click", leaveFill);
      fields[0].focus();
    }
    function leaveFill() {
      filling = false;
      fill.classList.add("hidden");
      list.classList.remove("hidden");
      input.closest(".palette-search").classList.remove("hidden");
      input.focus();
    }
    async function copyEntry(entry, text) {
      if (await copySnippet(entry.snip.id, text)) dialog.close();
    }
    function open() {
      if (dialog.open) return;
      if (filling) leaveFill();
      input.value = "";
      active = 0;
      renderResults();
      dialog.showModal();
      input.focus();
    }
    input.addEventListener("input", () => { active = 0; renderResults(); });
    input.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!results.length) return;
        active = (active + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
        highlight();
      } else if (event.key === "Enter" && results[active]) {
        event.preventDefault();
        choose(results[active]);
      }
    });
    dialog.addEventListener("cancel", event => {
      if (!filling) return;
      event.preventDefault();
      leaveFill();
    });
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => { if (filling) leaveFill(); openButton.focus(); });
    openButton.addEventListener("click", open);
    paletteFill = id => {
      const entry = snippetEntries().find(item => item.snip.id === id);
      if (!entry) return;
      if (!dialog.open) {
        input.value = "";
        renderResults();
        dialog.showModal();
      }
      choose(entry);
    };
    document.addEventListener("keydown", event => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        open();
      }
    });
  }

  // Renders the snippet with typed values in place and unfilled blanks as tokens.
  function livePreview(target, content, fields) {
    const values = Object.fromEntries(fields.map(field => [field.dataset.blank, field.value.trim()]));
    target.replaceChildren(...content.split(/(\{\w+\})/).filter(Boolean).map(part => {
      const match = part.match(/^\{(\w+)\}$/);
      if (!match) return document.createTextNode(part);
      if (values[match[1]]) {
        const filled = document.createElement("mark");
        filled.className = "fill-value";
        filled.textContent = values[match[1]];
        return filled;
      }
      return tokenize(part)[0];
    }));
  }
  let paletteFill = null;

  function setDensity(compact) {
    document.documentElement.classList.toggle("density-compact", compact);
    const button = document.getElementById("densityToggle");
    if (button) {
      button.setAttribute("aria-pressed", String(compact));
      button.title = compact ? "Comfortable rows and insights" : "Compact rows";
      button.setAttribute("aria-label", button.title);
    }
  }

  window.vaultUI = {
    icon, notice, logCopy, copied, categoryColors: CATEGORY_COLORS,
    fill: id => (library && library.fill(id)) || (paletteFill && paletteFill(id)),
  };
  let library = null;

  function initializeCompanion() {
    const root = document.getElementById("root");
    if (!root) return;
    ["themeToggle", "closeBtn", "expandBtn", "fab"].forEach(id => {
      const element = document.getElementById(id);
      const name = { themeToggle: "theme", closeBtn: "close", expandBtn: "expand" }[id];
      if (name) element.innerHTML = icon(name);
      element.setAttribute("role", "button");
      element.setAttribute("aria-label", element.title);
      element.tabIndex = 0;
      element.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          element.click();
        }
      });
    });
    function decorateCompanion() {
      [[".item .copy", "copy"], [".item .edit", "edit"], [".item .delete", "delete"], [".item .star", "pin"], [".tab-icon", "folder"], [".empty-icon", "snippets"], ["#meetingStartBtn", "play"]].forEach(([selector, name]) => {
        root.querySelectorAll(selector).forEach(element => {
          if (element.dataset.vaultIcon) return;
          if (["pin", "folder", "snippets"].includes(name)) element.innerHTML = icon(name);
          else if (element.querySelector("svg")) element.querySelector("svg").outerHTML = icon(name);
          element.dataset.vaultIcon = name;
          if (name === "pin") element.setAttribute("aria-label", element.title);
        });
      });
    }
    new MutationObserver(decorateCompanion).observe(root, { childList: true, subtree: true });
    decorateCompanion();
  }

  // ── Library: pinboard, recent tape, detail pane, row meta, collections, packs ──
  const DAY = 86400000;
  function relative(time) {
    if (!time) return "Never copied";
    const diff = Date.now() - time;
    if (diff < 60000) return "Just now";
    const minutes = Math.round(diff / 60000);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(diff / 3600000);
    if (hours < 24) return `${hours} h ago`;
    const days = Math.round(diff / DAY);
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    return new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }
  function usage(log, id, length) {
    const days = (log.snips || {})[id] || {};
    return Array.from({ length }, (_, index) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - (length - 1 - index));
      return days[dayKey(date)] || 0;
    });
  }
  function sparkline(values, width, height, className) {
    const chart = svg("svg", { viewBox: `0 0 ${width} ${height}`, class: `spark ${className}`, preserveAspectRatio: "none", "aria-hidden": "true" });
    const max = Math.max(1, ...values);
    const step = width / values.length;
    const bar = Math.max(1.5, step * .68);
    values.forEach((value, index) => {
      const tall = value ? 2.5 + (height - 2.5) * value / max : 1;
      chart.append(svg("rect", { x: (index * step + (step - bar) / 2).toFixed(2), y: (height - tall).toFixed(2), width: bar.toFixed(2), height: tall.toFixed(2), rx: Math.min(1, bar / 2), class: value ? "spark-on" : "spark-off" }));
    });
    return chart;
  }

  const STARTER_PACKS = [
    { name: "PM replies", blurb: "Kind ways to say yes, not yet, and tell me more.", hue: "var(--hue-cobalt)", snippets: [
      ["Acknowledge and set a date", "Thanks for flagging, {name}. I've looped in the team and we'll have an update for you by {date}."],
      ["Not this quarter", "Appreciate the push on this. It isn't on this quarter's plan, but I've logged it against {theme} so it's weighed in the next planning cycle."],
      ["Ask for more context", "Before we size this, could you share who is blocked today and roughly how often it comes up? A couple of customer examples would help."],
      ["Decision recap", "Recapping today: we're going with {option} because {reason}. {owner} owns it, and we'll revisit on {date} if the numbers move."],
    ] },
    { name: "Standup", blurb: "Daily and weekly updates in a steady shape.", hue: "var(--hue-teal)", snippets: [
      ["Daily standup", "Yesterday: {yesterday}\nToday: {today}\nBlockers: {blockers}"],
      ["Weekly status", "This week we shipped {shipped}. Next up: {next}. Main risk: {risk}."],
      ["Blocked", "I'm blocked on {item} until {dependency} lands. Can anyone help unblock it, or should we re-sequence?"],
    ] },
    { name: "Launch", blurb: "Announce, check, and pause calmly.", hue: "var(--hue-saffron)", snippets: [
      ["Launch announcement", "Today we're rolling out {feature} to {percent}% of workspaces. Docs: {link}. Questions go to #{channel}."],
      ["Go/no-go checklist", "Go/no-go for {feature}\n- Support briefed\n- Dashboards live\n- Rollback tested\n- Customer comms scheduled"],
      ["Rollout paused", "We've paused the {feature} rollout while we look into elevated error rates. No customer data is affected, and the next update is at {time}."],
    ] },
    { name: "Stakeholder updates", blurb: "Monthly notes for leads and partner teams.", hue: "var(--hue-plum)", snippets: [
      ["Monthly update opener", "Here's the {month} update for {team}: what shipped, what moved, and where we need a decision."],
      ["Ask for a decision", "We need a call on {question} by {date}. Option A: {option_a}. Option B: {option_b}. I recommend {recommendation}."],
      ["Metric shift", "{metric} moved from {before} to {after} this month. The main driver looks like {driver}, and we're watching it for another two weeks."],
    ] },
  ];
  const uid = () => Math.random().toString(36).slice(2, 10);
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  function initializeLibrary(shell) {
    const list = document.getElementById("snippetList");
    const search = document.getElementById("searchInput");
    const frame = element("div", "library");
    const main = element("div", "library-main");
    const board = element("section", "pinboard");
    board.setAttribute("aria-label", "Pinned snippets");
    const pane = element("aside", "detail");
    pane.setAttribute("aria-label", "Selected snippet");
    list.before(frame);
    main.append(board, list);
    frame.append(main, pane);
    const tape = element("div", "tape");
    tape.setAttribute("aria-label", "Recently copied");
    document.querySelector(".search-row").append(tape);

    let selected = null;
    let editing = false;
    let paneSignature = "";
    const isSnippets = () => shell.dataset.view === "snippets";
    const paneVisible = () => isSnippets() && getComputedStyle(pane).display !== "none";
    const entryFor = id => snippetEntries().find(entry => entry.snip.id === id);
    const statsFor = id => readJSON("snippetStats", {})[id] || {};

    function mutateSnippet(id, change) {
      const categories = readJSON("categories", []);
      categories.forEach(category => (category.snippets || []).forEach(snippet => { if (snippet.id === id) change(snippet); }));
      writeJSON("categories", categories);
      window.dispatchEvent(new CustomEvent("vault:data-changed"));
    }
    function quickCopy(entry, source) {
      if (placeholders(entry.snip.content).length) {
        window.vaultUI.fill(entry.snip.id);
        return;
      }
      copySnippet(entry.snip.id, entry.snip.content).then(done => {
        if (!done || !source) return;
        source.classList.add("is-copied");
        setTimeout(() => source.classList.remove("is-copied"), 1200);
      });
    }

    function renderBoard() {
      const pinned = snippetEntries().filter(entry => entry.snip.pinned);
      const show = isSnippets() && pinned.length > 0 && !search.value.trim();
      board.hidden = !show;
      if (!show) return;
      const log = readLog();
      const stats = readJSON("snippetStats", {});
      const signature = JSON.stringify(pinned.map(entry => [entry.snip.id, entry.snip.label, entry.snip.content, entry.color, (stats[entry.snip.id] || {}).lastCopied, usage(log, entry.snip.id, 14)]));
      if (board.dataset.signature === signature) return;
      board.dataset.signature = signature;
      const head = element("header", "pinboard-head");
      head.append(element("h2", null, "Pinned"), element("small", null, "Click to copy. Blanks open a fill-in."));
      const grid = element("div", "pinboard-grid");
      pinned.forEach((entry, index) => {
        const tile = element("button", "pin-tile");
        tile.type = "button";
        tile.style.setProperty("--tone", entry.color);
        tile.style.setProperty("--tilt", `${[-1.2, .8, -.4, 1.1, -.9, .5][index % 6]}deg`);
        const stat = stats[entry.snip.id] || {};
        tile.setAttribute("aria-label", `Copy ${entry.snip.label}, ${entry.cat.name}`);
        const preview = element("span", "pin-preview");
        preview.append(...tokenize(entry.snip.content));
        const foot = element("span", "pin-foot");
        foot.append(sparkline(usage(log, entry.snip.id, 14), 56, 14, "pin-spark"), element("span", null, relative(stat.lastCopied)));
        tile.append(element("span", "pin-tack"), element("span", "pin-cat", entry.cat.name), element("strong", "pin-label", entry.snip.label), preview, foot, element("span", "pin-done", "Copied"));
        tile.addEventListener("click", () => quickCopy(entry, tile));
        grid.append(tile);
      });
      board.replaceChildren(head, grid);
    }

    function renderTape() {
      const stats = readJSON("snippetStats", {});
      const recent = snippetEntries()
        .filter(entry => (stats[entry.snip.id] || {}).lastCopied)
        .sort((a, b) => stats[b.snip.id].lastCopied - stats[a.snip.id].lastCopied)
        .slice(0, 8);
      tape.hidden = !isSnippets() || recent.length === 0;
      if (tape.hidden) return;
      const signature = JSON.stringify(recent.map(entry => [entry.snip.id, entry.snip.label, stats[entry.snip.id].lastCopied, entry.color]));
      if (tape.dataset.signature === signature) {
        tape.querySelectorAll("time").forEach(time => { time.textContent = relative(Number(time.dataset.at)); });
        return;
      }
      tape.dataset.signature = signature;
      const strip = element("div", "tape-strip");
      recent.forEach(entry => {
        const chip = element("button", "tape-chip");
        chip.type = "button";
        chip.style.setProperty("--tone", entry.color);
        chip.title = `Copy ${entry.snip.label}`;
        const time = element("time", null, relative(stats[entry.snip.id].lastCopied));
        time.dataset.at = stats[entry.snip.id].lastCopied;
        chip.append(element("span", "tape-label", entry.snip.label), time);
        chip.addEventListener("click", () => quickCopy(entry, chip));
        strip.append(chip);
      });
      tape.replaceChildren(element("span", "tape-title", "Recently copied"), strip);
    }

    function chooseDefault() {
      const entries = snippetEntries();
      if (entries.some(entry => entry.snip.id === selected)) return;
      const stats = readJSON("snippetStats", {});
      const best = entries.slice().sort((a, b) => (b.snip.pinned ? 1 : 0) - (a.snip.pinned ? 1 : 0) || ((stats[b.snip.id] || {}).lastCopied || 0) - ((stats[a.snip.id] || {}).lastCopied || 0))[0];
      selected = best ? best.snip.id : null;
      editing = false;
    }
    function renderPane(options = {}) {
      if (!isSnippets()) return;
      chooseDefault();
      const entry = selected && entryFor(selected);
      if (!entry) {
        paneSignature = "";
        pane.hidden = snippetEntries().length === 0;
        pane.replaceChildren(paneEmpty());
        return;
      }
      const stat = statsFor(entry.snip.id);
      const log = readLog();
      const values = usage(log, entry.snip.id, 30);
      const contentSignature = JSON.stringify([entry.snip.id, entry.snip.label, entry.snip.content, entry.snip.pinned, entry.cat.name, entry.color, editing]);
      if (contentSignature === paneSignature && !options.force) {
        updatePaneStats(entry, stat, values);
        return;
      }
      paneSignature = contentSignature;
      pane.style.setProperty("--tone", entry.color);
      const head = element("header", "detail-head");
      const topline = element("div", "detail-topline");
      const pin = element("button", "detail-pin" + (entry.snip.pinned ? " is-pinned" : ""));
      pin.type = "button";
      pin.innerHTML = `${icon("pin")}<span>${entry.snip.pinned ? "Pinned" : "Pin"}</span>`;
      pin.setAttribute("aria-pressed", String(!!entry.snip.pinned));
      pin.addEventListener("click", () => mutateSnippet(entry.snip.id, snippet => { snippet.pinned = !snippet.pinned; }));
      topline.append(element("span", "detail-cat", entry.cat.name), pin);
      head.append(topline, element("h2", "detail-title", entry.snip.label), element("p", "detail-meta"));
      const chart = element("figure", "detail-usage");
      const caption = element("figcaption");
      caption.append(element("span", null, "Last 30 days"), element("small"));
      chart.append(caption, element("div", "detail-spark"));
      pane.hidden = false;
      pane.replaceChildren(head, editing ? editForm(entry) : ticket(entry, options.focusFill), chart);
      updatePaneStats(entry, stat, values);
    }
    function updatePaneStats(entry, stat, values) {
      const meta = pane.querySelector(".detail-meta");
      if (!meta) return;
      meta.textContent = `${copiesText(stat.copies || 0)} \u00b7 ${relative(stat.lastCopied)}`;
      const total = values.reduce((sum, value) => sum + value, 0);
      pane.querySelector(".detail-usage small").textContent = total ? copiesText(total) : "History starts with your next copy";
      const host = pane.querySelector(".detail-spark");
      const signature = values.join(",");
      if (host.dataset.signature !== signature) {
        host.dataset.signature = signature;
        host.replaceChildren(sparkline(values, 300, 40, "detail-chart"));
      }
    }
    function ticket(entry, focusFill) {
      const wrap = element("div", "detail-body");
      const blanks = placeholders(entry.snip.content);
      const card = element("div", "ticket");
      const text = element("p", "ticket-text");
      text.setAttribute("aria-live", "polite");
      card.append(element("span", "ticket-stub", blanks.length ? `${plural(blanks.length, "blank")} to fill` : "Ready to copy"), text);
      wrap.append(card);
      const fields = blanks.map((blank, index) => {
        const id = `detail-blank-${index}`;
        const label = element("label", "detail-label", blank.replace(/_/g, " "));
        label.htmlFor = id;
        const field = element("input");
        field.id = id;
        field.type = "text";
        field.dataset.blank = blank;
        field.autocomplete = "off";
        wrap.append(label, field);
        return field;
      });
      const actions = element("div", "detail-actions");
      const copyButton = element("button", "detail-copy");
      copyButton.type = "button";
      copyButton.innerHTML = `${icon("copy")}<span>${blanks.length ? "Copy filled" : "Copy"}</span>`;
      const editButton = element("button", "detail-edit");
      editButton.type = "button";
      editButton.innerHTML = `${icon("edit")}<span>Edit</span>`;
      actions.append(copyButton, editButton);
      wrap.append(actions);
      const refreshPreview = () => livePreview(text, entry.snip.content, fields);
      const submit = async () => {
        const values = Object.fromEntries(fields.map(field => [field.dataset.blank, field.value]));
        if (await copySnippet(entry.snip.id, fillText(entry.snip.content, values))) {
          copyButton.classList.add("is-copied");
          copyButton.querySelector("span").textContent = "Copied";
          setTimeout(() => {
            copyButton.classList.remove("is-copied");
            copyButton.querySelector("span").textContent = blanks.length ? "Copy filled" : "Copy";
          }, 1400);
        }
      };
      fields.forEach((field, index) => {
        field.addEventListener("input", refreshPreview);
        field.addEventListener("keydown", event => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (index < fields.length - 1 && !(event.metaKey || event.ctrlKey)) fields[index + 1].focus();
          else submit();
        });
      });
      copyButton.addEventListener("click", submit);
      editButton.addEventListener("click", () => { editing = true; renderPane({ force: true }); });
      refreshPreview();
      if (focusFill && fields[0]) setTimeout(() => fields[0].focus(), 0);
      return wrap;
    }
    function editForm(entry) {
      const form = element("form", "detail-form");
      const labelField = element("input");
      labelField.id = "detailEditLabel";
      labelField.value = entry.snip.label;
      const contentField = element("textarea");
      contentField.id = "detailEditContent";
      contentField.value = entry.snip.content;
      contentField.rows = 7;
      const labelTitle = element("label", "detail-label", "Name");
      labelTitle.htmlFor = labelField.id;
      const contentTitle = element("label", "detail-label", "Content");
      contentTitle.htmlFor = contentField.id;
      const hint = element("p", "detail-hint", "Wrap a word in braces, like {name}, to make it a blank you fill in when copying.");
      const actions = element("div", "detail-actions");
      const save = element("button", "detail-copy");
      save.type = "submit";
      save.innerHTML = `${icon("check")}<span>Save</span>`;
      const cancel = element("button", "detail-edit", "Cancel");
      cancel.type = "button";
      actions.append(save, cancel);
      form.append(labelTitle, labelField, contentTitle, contentField, hint, actions);
      form.addEventListener("submit", event => {
        event.preventDefault();
        const label = labelField.value.trim();
        const content = contentField.value.trim();
        if (!label || !content) {
          notice("A snippet needs a name and some content.");
          (!label ? labelField : contentField).focus();
          return;
        }
        editing = false;
        mutateSnippet(entry.snip.id, snippet => { snippet.label = label; snippet.content = content; });
        notice("Saved.");
      });
      cancel.addEventListener("click", () => { editing = false; renderPane({ force: true }); });
      form.addEventListener("keydown", event => {
        if (event.key === "Escape") { event.stopPropagation(); cancel.click(); }
      });
      setTimeout(() => labelField.focus(), 0);
      return form;
    }
    function paneEmpty() {
      const empty = element("div", "detail-empty");
      empty.append(element("span", "detail-empty-mark"), element("p", null, "Pick a snippet to see it in full, fill in its blanks, and copy."));
      return empty;
    }
    function select(id, options = {}) {
      if (id !== selected) editing = false;
      selected = id;
      renderPane({ force: true, focusFill: options.focusFill });
      decorate();
    }

    list.addEventListener("click", event => {
      const card = event.target.closest(".card[data-id]");
      if (!card || card.classList.contains("editing") || event.target.closest(".star, .edit-btn, .delete-btn")) return;
      if (card.dataset.id !== selected) select(card.dataset.id);
    });
    list.addEventListener("focusin", event => {
      const card = event.target.closest(".card[data-id]");
      if (card && !card.classList.contains("editing") && card.dataset.id !== selected && paneVisible()) select(card.dataset.id);
    });

    function decorate() {
      if (!isSnippets()) return;
      const log = readLog();
      const stats = readJSON("snippetStats", {});
      const visible = paneVisible();
      list.querySelectorAll(".card[data-id]").forEach(card => {
        card.classList.toggle("is-selected", visible && card.dataset.id === selected);
        if (card.classList.contains("editing")) return;
        const stat = stats[card.dataset.id] || {};
        const values = usage(log, card.dataset.id, 14);
        const signature = `${stat.lastCopied || 0}|${values.join(",")}`;
        let meta = card.querySelector(".card-meta");
        if (meta && meta.dataset.signature === signature) return;
        if (!meta) {
          meta = element("div", "card-meta");
          card.append(meta);
        }
        meta.dataset.signature = signature;
        meta.replaceChildren(sparkline(values, 56, 12, "row-spark"), element("span", null, stat.lastCopied ? `Last used ${relative(stat.lastCopied).toLowerCase()}` : "Not copied yet"));
      });
    }

    // Collections: counts and hue on each tab, plus the starter-pack entry point.
    const filters = document.getElementById("filters");
    function decorateFilters() {
      const categories = readJSON("categories", []);
      const pills = [...filters.querySelectorAll(".filter-pill")];
      pills.forEach((pill, index) => {
        const count = index === 0
          ? categories.reduce((sum, category) => sum + (category.snippets || []).length, 0)
          : ((categories[index - 1] || {}).snippets || []).length;
        let badge = pill.querySelector(".pill-count");
        if (!badge) {
          badge = element("span", "pill-count");
          pill.append(badge);
        }
        if (badge.textContent !== String(count)) badge.textContent = String(count);
      });
      if (!filters.querySelector(".packs-btn") && pills.length) {
        const button = element("button", "packs-btn");
        button.type = "button";
        button.innerHTML = `${icon("plus")}<span>Packs</span>`;
        button.title = "Starter packs";
        button.addEventListener("click", openPacks);
        filters.append(button);
      }
    }
    new MutationObserver(decorateFilters).observe(filters, { childList: true });

    const packs = document.createElement("dialog");
    packs.className = "packs";
    packs.setAttribute("aria-labelledby", "packsTitle");
    document.body.append(packs);
    packs.addEventListener("click", event => { if (event.target === packs) packs.close(); });
    function packCard(pack, compact) {
      const names = new Set(readJSON("categories", []).map(category => String(category.name).toLowerCase()));
      const added = names.has(pack.name.toLowerCase());
      const card = element("article", "pack" + (compact ? " pack-compact" : ""));
      card.style.setProperty("--tone", pack.hue);
      const items = element("ul", "pack-items");
      pack.snippets.slice(0, 3).forEach(([label]) => items.append(element("li", null, label)));
      if (pack.snippets.length > 3) items.append(element("li", "pack-more", `+${pack.snippets.length - 3} more`));
      const button = element("button", "pack-add");
      button.type = "button";
      button.disabled = added;
      button.innerHTML = added ? `${icon("check")}<span>In your library</span>` : `${icon("plus")}<span>Add ${pack.snippets.length} snippets</span>`;
      button.addEventListener("click", () => {
        const categories = readJSON("categories", []);
        if (categories.some(category => String(category.name).toLowerCase() === pack.name.toLowerCase())) return;
        categories.push({ id: uid(), name: pack.name, snippets: pack.snippets.map(([label, content]) => ({ id: uid(), label, content })) });
        if (!writeJSON("categories", categories)) return;
        window.dispatchEvent(new CustomEvent("vault:data-changed"));
        notice(`Added the ${pack.name} pack.`);
        if (packs.open) renderPacks();
      });
      card.append(element("span", "pack-band"), element("h3", null, pack.name), element("p", null, pack.blurb), items, button);
      return card;
    }
    function renderPacks() {
      const head = element("header", "packs-head");
      const title = element("h2", null, "Starter packs");
      title.id = "packsTitle";
      const close = element("button", "packs-close");
      close.type = "button";
      close.setAttribute("aria-label", "Close");
      close.innerHTML = icon("close");
      close.addEventListener("click", () => packs.close());
      head.append(title, element("p", null, "Each pack adds a collection you can edit. Blanks in braces get filled in when you copy."), close);
      const grid = element("div", "packs-grid");
      STARTER_PACKS.forEach(pack => grid.append(packCard(pack)));
      packs.replaceChildren(head, grid);
    }
    function openPacks() {
      renderPacks();
      packs.showModal();
      const first = packs.querySelector(".pack-add:not(:disabled)") || packs.querySelector(".packs-close");
      first.focus({ preventScroll: true });
    }
    function emptyPacks(empty) {
      const grid = element("div", "empty-packs");
      STARTER_PACKS.forEach(pack => grid.append(packCard(pack, true)));
      empty.append(grid);
    }

    // Navigation meta lines and the sample switch.
    function updateNav() {
      const entries = snippetEntries();
      const meta = {
        snippetsViewBtn: entries.length ? plural(entries.length, "snippet") : "Start your library",
        feedViewBtn: "Fresh signals",
        meetingViewBtn: "Plan, record, recap",
      };
      Object.entries(meta).forEach(([id, text]) => {
        const small = document.querySelector(`#${id} .view-meta`);
        if (small && small.textContent !== text) small.textContent = text;
      });
    }
    const intro = document.querySelector(".workspace-intro");
    const status = intro.querySelector(".local-status");
    const side = element("div", "intro-side");
    const toggle = element("label", "sv-switch");
    toggle.htmlFor = "snippetSampleToggle";
    const input = element("input");
    input.type = "checkbox";
    input.id = "snippetSampleToggle";
    input.setAttribute("role", "switch");
    const track = element("span", "sv-switch-track");
    track.setAttribute("aria-hidden", "true");
    track.append(element("i"));
    toggle.append(element("span", null, "Sample data"), input, track);
    if (status) side.append(status);
    side.append(toggle);
    intro.append(side);
    function syncSample() {
      const on = !!(window.vaultStore && window.vaultStore.isSample());
      input.checked = on;
      shell.classList.toggle("is-sample", on);
      if (status) status.lastChild.textContent = on ? "Sample library. Nothing here is saved." : "Stored on this device";
    }
    input.addEventListener("change", () => {
      if (!window.vaultStore) return;
      window.vaultStore.setSample(input.checked);
      selected = null;
      editing = false;
      const all = document.querySelector("#filters .filter-pill");
      if (all && !all.classList.contains("active")) all.click();
      syncSample();
      window.dispatchEvent(new CustomEvent("vault:data-changed"));
      refresh();
    });
    syncSample();

    function refresh() {
      updateNav();
      renderBoard();
      renderTape();
      renderPane();
      decorate();
      decorateFilters();
    }
    search.addEventListener("input", () => renderBoard());
    window.addEventListener("storage", event => { if (event.key === "sv-snippets-sample") { syncSample(); refresh(); } });
    return {
      refresh,
      decorate,
      emptyPacks,
      fill(id) {
        if (!paneVisible()) return false;
        editing = false;
        select(id, { focusFill: true });
        pane.scrollIntoView({ block: "nearest" });
        return true;
      },
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    const shell = document.querySelector(".sidebar");
    if (!shell) {
      initializeCompanion();
      return;
    }
    const views = {
      snippets: ["The snippet library.", "Good words, ready when you need them."],
      feed: ["A little signal. Less noise.", "Review what matters. Keep what is useful."],
      meeting: ["The week, the room, the record.", "See what\u2019s next, mark what matters, and find it again later."],
    };
    const navigation = [["snippetsViewBtn", "snippets"], ["feedViewBtn", "feed"], ["meetingViewBtn", "meeting"]];
    function updateView(view) {
      shell.dataset.view = view;
      document.getElementById("workspaceHeading").textContent = views[view][0];
      document.getElementById("workspaceDescription").textContent = views[view][1];
      navigation.forEach(([id, key]) => {
        const button = document.getElementById(id);
        if (key === view) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      });
      if (library) library.refresh();
    }
    function addIcon(element, name) {
      if (element.dataset.vaultIcon === name) return;
      const svg = element.querySelector("svg");
      if (svg) svg.outerHTML = icon(name);
      else element.insertAdjacentHTML("afterbegin", icon(name));
      element.dataset.vaultIcon = name;
    }
    navigation.forEach(([id, view]) => {
      const button = document.getElementById(id);
      addIcon(button, view);
      if (!button.querySelector(".view-chip")) {
        const chip = document.createElement("span");
        chip.className = "view-chip";
        chip.setAttribute("aria-hidden", "true");
        chip.append(button.querySelector(".vault-icon"));
        const text = document.createElement("span");
        text.className = "view-text";
        const name = document.createElement("span");
        name.className = "view-name";
        [...button.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).forEach(node => {
          name.textContent += node.textContent.trim();
          node.remove();
        });
        const meta = document.createElement("small");
        meta.className = "view-meta";
        text.append(name, meta);
        button.prepend(chip, text);
      }
      button.addEventListener("click", () => updateView(view));
    });
    [["settingsBtn", "settings"], ["themeToggle", "theme"], ["closeBtn", "close"], ["addSnippetBtn", "plus"]].forEach(([id, name]) => {
      const element = document.getElementById(id);
      addIcon(element, name);
      if (element.tagName !== "BUTTON") {
        element.setAttribute("role", "button");
        element.tabIndex = 0;
        element.setAttribute("aria-label", element.title || name);
        element.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            element.click();
          }
        });
        if (!document.querySelector(".workspace-tools")) {
          const tools = document.createElement("div");
          tools.className = "workspace-tools";
          ["settingsBtn", "themeToggle", "closeBtn"].forEach(id => tools.append(document.getElementById(id)));
          document.querySelector(".header-controls").append(tools);
          document.getElementById("closeBtn").classList.add("hidden");
        }
        if (!document.querySelector(".rail-note")) {
          const note = document.createElement("div");
          note.className = "rail-note";
          note.innerHTML = '<span class="rail-note-mark" aria-hidden="true"></span><p>Less retyping.<br>More moving things forward.</p>';
          document.querySelector(".workspace-tools").before(note);
        }
        const oldSearchIcon = document.querySelector(".search-icon");
        if (oldSearchIcon.tagName.toLowerCase() === "svg") oldSearchIcon.outerHTML = `<span class="search-icon" aria-hidden="true">${icon("search")}</span>`;
      }
    });
    const tools = document.querySelector(".workspace-tools");
    if (tools && !document.getElementById("paletteBtn")) {
      const makeTool = (id, name, title) => {
        const button = document.createElement("button");
        button.type = "button";
        button.id = id;
        button.title = title;
        button.setAttribute("aria-label", title);
        button.innerHTML = icon(name);
        button.dataset.vaultIcon = name;
        return button;
      };
      const paletteButton = makeTool("paletteBtn", "command", "Quick copy (⌘K)");
      const densityButton = makeTool("densityToggle", "density", "Compact rows");
      tools.prepend(paletteButton, densityButton);
      densityButton.addEventListener("click", () => {
        const compact = !document.documentElement.classList.contains("density-compact");
        localStorage.setItem("sv-density", compact ? "compact" : "comfortable");
        setDensity(compact);
      });
      setDensity(localStorage.getItem("sv-density") === "compact");
      initializePalette(paletteButton);
    }
    document.querySelectorAll("[data-icon]").forEach(element => addIcon(element, element.dataset.icon));
    const search = document.getElementById("searchInput");
    search.setAttribute("aria-label", "Search snippets");
    document.addEventListener("keydown", event => {
      const editing = event.target.closest("input, textarea, select, [contenteditable='true']");
      if (event.key === "/" && !editing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        document.getElementById("snippetsViewBtn").click();
        search.focus();
      }
      if (event.key === "Escape" && !document.getElementById("settingsPanel").classList.contains("hidden")) {
        document.getElementById("settingsBack").click();
      }
    });
    const list = document.getElementById("snippetList");
    library = initializeLibrary(shell);
    function decorateEntries() {
      [[".copy-btn", "copy"], [".edit-btn", "edit"], [".delete-btn", "delete"], [".cat-divider > span:first-child", "folder"]].forEach(([selector, name]) => {
        list.querySelectorAll(selector).forEach(element => addIcon(element, name));
      });
      list.querySelectorAll(".star").forEach(button => {
        if (button.dataset.vaultIcon) return;
        button.innerHTML = icon("pin");
        button.dataset.vaultIcon = "pin";
        button.setAttribute("aria-label", button.title);
        button.setAttribute("aria-pressed", String(button.classList.contains("pinned")));
      });
      list.querySelectorAll(".empty").forEach(empty => {
        if (empty.dataset.decorated) return;
        const message = empty.textContent;
        empty.replaceChildren();
        const drawing = document.createElement("div");
        drawing.className = "empty-illustration";
        drawing.setAttribute("aria-hidden", "true");
        drawing.innerHTML = '<span class="empty-sheet"><i></i><i></i><i></i></span><span class="empty-sheet"><i></i><i></i><i></i></span>';
        const heading = document.createElement("h2");
        const query = search.value.trim();
        heading.textContent = query ? "Nothing here just yet." : "Make room for your good words.";
        const description = document.createElement("p");
        const blankLibrary = !query && snippetEntries().length === 0;
        description.textContent = blankLibrary
          ? "Start from a pack of everyday PM phrases, or add a reply, link, or phrase you keep retyping."
          : message;
        empty.append(drawing, heading, description);
        if (blankLibrary && library) library.emptyPacks(empty);
        if (query && message.includes("No snippets match")) {
          const create = document.createElement("button");
          create.type = "button";
          create.className = "empty-create";
          create.innerHTML = `${icon("plus")}<span></span>`;
          create.querySelector("span").textContent = `Create “${query.length > 40 ? `${query.slice(0, 37)}…` : query}”`;
          create.addEventListener("click", () => {
            document.getElementById("addSnippetBtn").click();
            const label = document.getElementById("addLabel");
            const content = document.getElementById("addContent");
            if (query.length > 40) {
              content.value = query;
              label.focus();
            } else {
              label.value = query;
              content.focus();
            }
          });
          empty.append(create);
        }
        empty.dataset.decorated = "true";
      });
      list.querySelectorAll(".card .preview").forEach(preview => {
        if (preview.dataset.tokens === preview.textContent) return;
        if (/\{\w+\}/.test(preview.textContent)) preview.replaceChildren(...tokenize(preview.textContent));
        preview.dataset.tokens = preview.textContent;
      });
      if (library) library.decorate();
      scheduleInsights();
      list.querySelectorAll(".feed-meta button").forEach(element => {
        if (element.dataset.vaultIcon) return;
        element.textContent = element.textContent.replace("↻", "").trim();
        addIcon(element, "refresh");
      });
    }
    new MutationObserver(decorateEntries).observe(list, { childList: true, subtree: true });
    decorateEntries();
    updateView("snippets");
    readLog();
    renderInsights();
    window.addEventListener("vault:data-changed", scheduleInsights);
    window.addEventListener("storage", scheduleInsights);
    window.addEventListener("focus", scheduleInsights);
  });
})();
