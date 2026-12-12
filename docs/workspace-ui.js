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
      const value = JSON.parse(localStorage.getItem(key));
      return value == null ? fallback : value;
    } catch {
      return fallback;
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
      localStorage.setItem("copyLog", JSON.stringify(log));
    }
    if (!Array.isArray(log.hours) || log.hours.length !== 24) log.hours = Array(24).fill(0);
    return log;
  }
  function logCopy() {
    const log = readLog();
    const now = new Date();
    const key = dayKey(now);
    log.days[key] = (log.days[key] || 0) + 1;
    log.hours[now.getHours()] += 1;
    Object.keys(log.days).sort().slice(0, -90).forEach(old => delete log.days[old]);
    localStorage.setItem("copyLog", JSON.stringify(log));
    scheduleInsights();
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
    function placeholders(content) {
      return [...new Set((content.match(/\{(\w+)\}/g) || []).map(match => match.slice(1, -1)))];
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
      preview.append(...tokenize(entry.snip.content));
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
      const submit = () => {
        const values = Object.fromEntries(fields.map(field => [field.dataset.blank, field.value]));
        copyEntry(entry, entry.snip.content.replace(/\{(\w+)\}/g, (match, key) => values[key] || match));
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
      try {
        await (window.electronAPI ? window.electronAPI.copyToClipboard(text) : navigator.clipboard.writeText(text));
      } catch (error) {
        console.error("Quick copy failed", error);
        notice("Could not copy. Allow clipboard access and try again.");
        return;
      }
      const stats = readJSON("snippetStats", {});
      const utcToday = new Date().toISOString().slice(0, 10);
      const record = stats[entry.snip.id] || { copies: 0, lastCopied: 0, todayCopies: 0, todayDate: "" };
      if (record.todayDate !== utcToday) { record.todayCopies = 0; record.todayDate = utcToday; }
      record.copies++;
      record.todayCopies++;
      record.lastCopied = Date.now();
      stats[entry.snip.id] = record;
      localStorage.setItem("snippetStats", JSON.stringify(stats));
      logCopy();
      dialog.close();
      window.dispatchEvent(new CustomEvent("vault:data-changed"));
      notice(`Copied “${entry.snip.label}”.`);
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
    document.addEventListener("keydown", event => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        open();
      }
    });
  }

  function setDensity(compact) {
    document.documentElement.classList.toggle("density-compact", compact);
    const button = document.getElementById("densityToggle");
    if (button) {
      button.setAttribute("aria-pressed", String(compact));
      button.title = compact ? "Comfortable rows and insights" : "Compact rows";
      button.setAttribute("aria-label", button.title);
    }
  }

  window.vaultUI = { icon, notice, logCopy, copied, categoryColors: CATEGORY_COLORS };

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
        description.textContent = message.includes("No categories")
          ? "Start with a reply, a useful link, or a phrase you find yourself typing again. Add your first snippet below."
          : message;
        empty.append(drawing, heading, description);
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
