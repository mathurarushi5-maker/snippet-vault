// Meetings: calendar planner, prep sheet, live notes with markers and optional
// recording, and a review page with playback, transcript, and summary.
// Shared by the desktop sidebar and the hosted web app; everything stays local.
(() => {
  const KEYS = { meetings: "sv-meetings", calendar: "sv-calendar", prefs: "sv-meeting-prefs", live: "sv-live-meeting" };
  // Sample mode swaps every meeting key for an in-memory store, so previewing a
  // full week never touches the user's real meetings, calendar, or recordings.
  const SAMPLE_FLAG = "sv-meetings-sample";
  const SAMPLE_KEYS = new Set([...Object.values(KEYS), "pastMeetings"]);
  let sampleStore = null;
  const sampleAudio = new Map();
  const sampleOn = () => { try { return localStorage.getItem(SAMPLE_FLAG) === "1"; } catch { return false; } };
  function sampleData() {
    if (!sampleStore) {
      const source = window.vaultMeetingsSample;
      sampleStore = source ? source.build({ now: Date.now(), parseICS }) : {};
    }
    return sampleStore;
  }
  const routed = key => sampleOn() && SAMPLE_KEYS.has(key);
  const KINDS = {
    decision: { label: "Decision", plural: "Decisions", mark: "D" },
    action: { label: "Action", plural: "Action items", mark: "A" },
    question: { label: "Question", plural: "Open questions", mark: "?" },
    note: { label: "Note", plural: "Notes", mark: "N" },
  };
  const DAY = 86400000;
  const HOUR = 3600000;
  const STOP_WORDS = new Set("with your this that from into about weekly daily sync meeting call team chat review update monthly".split(" "));

  const shapes = {
    back: '<path d="M15 5 8 12l7 7"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
    record: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/>',
    play: '<path d="m8 5 11 7-11 7V5Z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 2M4 17l2 2a8 8 0 0 0 13-3"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  };
  const icon = name => `<svg class="vault-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;

  function h(tag, attrs, ...children) {
    const element = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      if (value == null || value === false) return;
      if (key === "class") element.className = value;
      else if (key === "html") element.innerHTML = value;
      else if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
      else if (key === "style" && typeof value === "object") Object.entries(value).forEach(([name, css]) => name.startsWith("--") ? element.style.setProperty(name, css) : (element.style[name] = css));
      else element.setAttribute(key, value === true ? "" : value);
    });
    children.flat().forEach(child => {
      if (child == null || child === false) return;
      element.append(child instanceof Node ? child : document.createTextNode(String(child)));
    });
    return element;
  }
  const button = (label, onclick, attrs = {}) => h("button", { type: "button", ...attrs, onclick }, label);
  const withIcon = (name, label) => [h("span", { class: "mt-icon", html: icon(name) }), h("span", null, label)];

  function readJSON(key, fallback) {
    try {
      if (routed(key)) { const stored = sampleData()[key]; return stored == null ? fallback : JSON.parse(JSON.stringify(stored)); }
      const value = JSON.parse((window.vaultStore || localStorage).getItem(key));
      return value == null ? fallback : value;
    } catch {
      return fallback;
    }
  }
  function writeJSON(key, value) {
    try {
      if (routed(key)) { sampleData()[key] = JSON.parse(JSON.stringify(value)); return true; }
      (window.vaultStore || localStorage).setItem(key, JSON.stringify(value));
      return true;
    } catch {
      notice("This device is out of storage space for meetings. Delete an old recording or meeting and try again.");
      return false;
    }
  }
  function removeKey(key) {
    if (routed(key)) delete sampleData()[key];
    else (window.vaultStore || localStorage).removeItem(key);
  }
  const notice = message => window.vaultUI && window.vaultUI.notice ? window.vaultUI.notice(message) : null;
  const uid = () => Math.random().toString(36).slice(2, 10);
  const pad = n => String(n).padStart(2, "0");
  const startOfDay = time => { const d = new Date(time); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const addDays = (time, days) => { const d = new Date(time); d.setDate(d.getDate() + days); return d.getTime(); };
  const startOfWeek = time => { const d = new Date(startOfDay(time)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const clock = time => new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const longDate = time => new Date(time).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const shortDate = time => new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  function stamp(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
    return hours ? `${hours}:${rest}` : rest;
  }
  function span(ms) {
    const minutes = Math.round(ms / 60000);
    if (minutes < 1) return "under a minute";
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
  }
  function relativeDay(time) {
    const diff = Math.round((startOfDay(time) - startOfDay(Date.now())) / DAY);
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    if (diff === -1) return "Yesterday";
    return new Date(time).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }
  const TONES = ["var(--hue-cobalt)", "var(--hue-teal)", "var(--hue-saffron)", "var(--hue-coral)", "var(--hue-plum)", "var(--hue-moss)"];
  const toneFor = text => { let n = 0; for (const ch of String(text || "")) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return TONES[n % TONES.length]; };
  const seriesTone = item => toneFor(item.series || normalizeTitle(item.title || ""));
  const loadTone = booked => (booked <= 3 * HOUR ? "var(--hue-moss)" : booked <= 5 * HOUR ? "var(--hue-saffron)" : "var(--hue-coral)");
  const initials = name => name.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "?";
  const normalizeTitle = title => String(title || "").toLowerCase().replace(/\s+/g, " ").trim();

  // ── ICS parsing ─────────────────────────────────────────────────────────────

  const WINDOWS_ZONES = {
    "India Standard Time": "Asia/Kolkata", "Pacific Standard Time": "America/Los_Angeles", "Mountain Standard Time": "America/Denver",
    "Central Standard Time": "America/Chicago", "Eastern Standard Time": "America/New_York", "GMT Standard Time": "Europe/London",
    "W. Europe Standard Time": "Europe/Berlin", "Romance Standard Time": "Europe/Paris", "Central Europe Standard Time": "Europe/Budapest",
    "Singapore Standard Time": "Asia/Singapore", "Tokyo Standard Time": "Asia/Tokyo", "China Standard Time": "Asia/Shanghai",
    "AUS Eastern Standard Time": "Australia/Sydney", "UTC": "UTC", "Coordinated Universal Time": "UTC",
  };
  function zoneOffset(time, zone) {
    const parts = {};
    new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(new Date(time)).forEach(part => { parts[part.type] = Number(part.value); });
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second) - Math.floor(time / 1000) * 1000;
  }
  function zonedTime(parts, zone) {
    const [y, mo, d, hr, mi, s] = parts;
    const name = WINDOWS_ZONES[zone] || zone;
    try {
      const guess = Date.UTC(y, mo, d, hr, mi, s);
      let time = guess - zoneOffset(guess, name);
      const second = zoneOffset(time, name);
      if (guess - second !== time) time = guess - second;
      return time;
    } catch {
      return new Date(y, mo, d, hr, mi, s).getTime();
    }
  }
  function parseDate(value, params) {
    const date = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
    if (date || params.VALUE === "DATE") {
      const m = date || /^(\d{4})(\d{2})(\d{2})/.exec(value);
      return { time: new Date(+m[1], m[2] - 1, +m[3]).getTime(), allDay: true };
    }
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
    if (!m) return null;
    const parts = [+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]];
    if (m[7]) return { time: Date.UTC(...parts), allDay: false };
    if (params.TZID) return { time: zonedTime(parts, params.TZID.replace(/^"|"$/g, "").replace(/^\/[^/]+\/[^/]+\//, "")), allDay: false };
    return { time: new Date(...parts).getTime(), allDay: false };
  }
  function parseDuration(value) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value || "");
    if (!m) return null;
    const ms = ((+m[2] || 0) * 7 * DAY) + ((+m[3] || 0) * DAY) + ((+m[4] || 0) * HOUR) + ((+m[5] || 0) * 60000) + ((+m[6] || 0) * 1000);
    return m[1] === "-" ? -ms : ms;
  }
  const unescapeText = value => value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
  function parseLine(line) {
    let quoted = false;
    let colon = -1;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') quoted = !quoted;
      else if (line[i] === ":" && !quoted) { colon = i; break; }
    }
    if (colon < 0) return null;
    const [name, ...rawParams] = line.slice(0, colon).split(";");
    const params = {};
    rawParams.forEach(param => {
      const eq = param.indexOf("=");
      if (eq > 0) params[param.slice(0, eq).toUpperCase()] = param.slice(eq + 1);
    });
    return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
  }
  function findJoinLink(...texts) {
    const urls = texts.join(" ").match(/https?:\/\/[^\s<>"')]+/g) || [];
    return urls.find(url => /zoom\.us\/|meet\.google\.com\/|teams\.microsoft\.com\/|teams\.live\.com\/|webex\.com\/|whereby\.com\/|around\.co\//i.test(url)) || null;
  }
  function parseICS(text) {
    const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
    const events = [];
    let name = "";
    let current = null;
    for (const raw of lines) {
      const line = parseLine(raw);
      if (!line) continue;
      if (line.name === "BEGIN" && line.value === "VEVENT") { current = { attendees: [], exdates: [] }; continue; }
      if (line.name === "END" && line.value === "VEVENT") {
        if (current && current.start != null) events.push(current);
        current = null;
        continue;
      }
      if (!current) {
        if (line.name === "X-WR-CALNAME") name = unescapeText(line.value);
        continue;
      }
      switch (line.name) {
        case "UID": current.uid = line.value; break;
        case "SUMMARY": current.title = unescapeText(line.value).trim(); break;
        case "LOCATION": current.location = unescapeText(line.value).trim(); break;
        case "DESCRIPTION": current.description = unescapeText(line.value); break;
        case "URL": current.url = line.value; break;
        case "STATUS": current.status = line.value.toUpperCase(); break;
        case "RRULE": current.rrule = line.value; break;
        case "DTSTART": {
          const date = parseDate(line.value, line.params);
          if (date) { current.start = date.time; current.allDay = date.allDay; }
          break;
        }
        case "DTEND": { const date = parseDate(line.value, line.params); if (date) current.end = date.time; break; }
        case "DURATION": current.duration = parseDuration(line.value); break;
        case "RECURRENCE-ID": { const date = parseDate(line.value, line.params); if (date) current.recurrenceId = date.time; break; }
        case "EXDATE":
          line.value.split(",").forEach(value => { const date = parseDate(value, line.params); if (date) current.exdates.push(date.time); });
          break;
        case "ATTENDEE":
        case "ORGANIZER": {
          if (line.params.PARTSTAT === "DECLINED") break;
          const person = (line.params.CN || line.value.replace(/^mailto:/i, "")).replace(/^"|"$/g, "").trim();
          if (person && !current.attendees.includes(person)) current.attendees.push(person);
          break;
        }
      }
    }
    const cleaned = events.map(event => {
      const end = event.end != null ? event.end : event.start + (event.duration != null ? event.duration : event.allDay ? DAY : 0);
      const description = (event.description || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/\n{3,}/g, "\n\n").trim();
      return {
        uid: event.uid || `${event.title || ""}-${event.start}`,
        title: event.title || "Untitled meeting",
        start: event.start,
        end: Math.max(end, event.start),
        allDay: !!event.allDay,
        location: event.location || "",
        description: description.slice(0, 1200),
        join: findJoinLink(event.location || "", event.url || "", event.description || ""),
        attendees: event.attendees.slice(0, 40),
        rrule: event.rrule || null,
        exdates: event.exdates,
        recurrenceId: event.recurrenceId != null ? event.recurrenceId : null,
        cancelled: event.status === "CANCELLED",
      };
    });
    // Keep recurring series and anything from the last 60 days onward.
    const cutoff = Date.now() - 60 * DAY;
    return { name, events: cleaned.filter(event => event.rrule || event.recurrenceId != null || event.end >= cutoff) };
  }

  const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  function occurrenceStarts(event, from, to) {
    const rule = {};
    event.rrule.split(";").forEach(part => { const [key, value] = part.split("="); rule[key] = value; });
    const interval = Math.max(1, +rule.INTERVAL || 1);
    const until = rule.UNTIL ? (parseDate(rule.UNTIL, {}) || {}).time : Infinity;
    const count = rule.COUNT ? +rule.COUNT : Infinity;
    const byDay = rule.BYDAY ? rule.BYDAY.split(",").map(code => ({ ordinal: parseInt(code, 10) || 0, day: WEEKDAYS.indexOf(code.slice(-2)) })) : null;
    const byMonthDay = rule.BYMONTHDAY ? rule.BYMONTHDAY.split(",").map(Number) : null;
    const base = new Date(event.start);
    const at = (y, m, d) => new Date(y, m, d, base.getHours(), base.getMinutes(), base.getSeconds()).getTime();
    const starts = [];
    let seen = 0;
    const accept = time => {
      if (time < event.start || time > until || seen >= count) return time > until || seen >= count;
      seen++;
      if (time <= to && time + (event.end - event.start) >= from) starts.push(time);
      return time > to;
    };
    for (let step = 0; step < 2000; step++) {
      let candidates = [];
      if (rule.FREQ === "DAILY") candidates = [at(base.getFullYear(), base.getMonth(), base.getDate() + step * interval)];
      else if (rule.FREQ === "WEEKLY") {
        const monday = base.getDate() - ((base.getDay() + 6) % 7) + step * interval * 7;
        const days = byDay ? byDay.map(entry => entry.day) : [base.getDay()];
        candidates = days.map(day => at(base.getFullYear(), base.getMonth(), monday + ((day + 6) % 7))).sort((a, b) => a - b);
      } else if (rule.FREQ === "MONTHLY") {
        const month = new Date(base.getFullYear(), base.getMonth() + step * interval, 1);
        const y = month.getFullYear();
        const m = month.getMonth();
        const length = new Date(y, m + 1, 0).getDate();
        if (byDay) {
          byDay.forEach(({ ordinal, day }) => {
            const matches = [];
            for (let d = 1; d <= length; d++) if (new Date(y, m, d).getDay() === day) matches.push(d);
            const picks = ordinal > 0 ? [matches[ordinal - 1]] : ordinal < 0 ? [matches[matches.length + ordinal]] : matches;
            picks.filter(Boolean).forEach(d => candidates.push(at(y, m, d)));
          });
        } else {
          (byMonthDay || [base.getDate()]).forEach(d => {
            const dayOfMonth = d < 0 ? length + d + 1 : d;
            if (dayOfMonth >= 1 && dayOfMonth <= length) candidates.push(at(y, m, dayOfMonth));
          });
        }
        candidates.sort((a, b) => a - b);
      } else if (rule.FREQ === "YEARLY") candidates = [at(base.getFullYear() + step * interval, base.getMonth(), base.getDate())];
      else return event.start <= to && event.end >= from ? [event.start] : [];
      for (const time of candidates) if (accept(time)) return starts;
    }
    return starts;
  }
  function eventsBetween(from, to) {
    const calendar = readJSON(KEYS.calendar, null);
    if (!calendar || !Array.isArray(calendar.events)) return [];
    const overrides = new Map();
    calendar.events.filter(event => event.recurrenceId != null).forEach(event => overrides.set(`${event.uid}|${event.recurrenceId}`, event));
    const list = [];
    const push = (event, start, end) => {
      if (event.cancelled) return;
      list.push({ ...event, start, end, key: `${event.uid}|${start}`, series: event.uid });
    };
    calendar.events.forEach(event => {
      if (event.recurrenceId != null) return;
      if (!event.rrule) {
        if (event.start <= to && event.end >= from) push(event, event.start, event.end);
        return;
      }
      const length = event.end - event.start;
      occurrenceStarts(event, from, to).forEach(start => {
        if (event.exdates.some(time => Math.abs(time - start) < 60000)) return;
        const override = overrides.get(`${event.uid}|${start}`);
        if (override) {
          overrides.delete(`${event.uid}|${start}`);
          if (override.start <= to && override.end >= from) push(override, override.start, override.end);
        } else push(event, start, start + length);
      });
    });
    overrides.forEach(event => { if (event.start <= to && event.end >= from) push(event, event.start, event.end); });
    return list.sort((a, b) => a.start - b.start || b.end - a.end);
  }

  async function loadCalendarText(text, source) {
    const parsed = parseICS(text);
    if (!parsed.events.length) throw new Error("That calendar didn't contain any events.");
    const saved = { source, name: parsed.name || (source.type === "file" ? source.label : "Your calendar"), fetchedAt: Date.now(), events: parsed.events };
    if (!writeJSON(KEYS.calendar, saved)) throw new Error("This calendar is too large to keep on this device.");
    return saved;
  }
  async function fetchCalendar(url) {
    if (window.electronAPI && window.electronAPI.fetchCalendar) {
      const result = await window.electronAPI.fetchCalendar(url);
      if (result.error) throw new Error(result.error);
      return result.text;
    }
    let response;
    try {
      response = await fetch(url.replace(/^webcals?:\/\//i, "https://"));
    } catch {
      throw new Error("This browser can't read that link directly. Download the .ics file and import it, or use the desktop app.");
    }
    if (!response.ok) throw new Error(`The calendar server returned ${response.status}.`);
    const text = await response.text();
    if (!text.includes("BEGIN:VCALENDAR")) throw new Error("That link didn't return a calendar (ICS) file.");
    return text;
  }

  // ── Meeting records ─────────────────────────────────────────────────────────

  function legacyRecords(existing) {
    const known = new Set(existing.map(record => record.start));
    return readJSON("pastMeetings", []).filter(entry => entry && entry.ts && !known.has(entry.ts)).map(entry => {
      const minutes = /\((\d+) min\)/.exec(entry.label || "");
      const notes = String(entry.content || "").split("\n").map(line => /^\[(\d+):(\d{2})\]\s*(.*)$/.exec(line)).filter(Boolean)
        .map(m => ({ id: uid(), t: (+m[1] * 60 + +m[2]) * 1000, audio: null, kind: "note", text: m[3] }));
      return { id: `legacy-${entry.ts}`, title: "Meeting", start: entry.ts, duration: minutes ? +minutes[1] * 60000 : 0, attendees: [], notes, actions: [], recording: null, transcript: null };
    });
  }
  function loadMeetings() {
    const list = readJSON(KEYS.meetings, []);
    const legacy = legacyRecords(list);
    if (legacy.length) {
      list.push(...legacy);
      list.sort((a, b) => b.start - a.start);
      writeJSON(KEYS.meetings, list);
    }
    return list;
  }
  const saveMeetings = list => writeJSON(KEYS.meetings, list);
  function updateMeeting(id, change) {
    const list = loadMeetings();
    const record = list.find(item => item.id === id);
    if (!record) return null;
    change(record);
    saveMeetings(list);
    return record;
  }
  const seriesMatches = (record, series, title) => (series && record.series === series) || (title && normalizeTitle(record.title) === normalizeTitle(title) && record.title !== "Meeting");
  const openActions = (series, title) => loadMeetings().filter(record => seriesMatches(record, series, title))
    .flatMap(record => (record.actions || []).filter(action => !action.done).map(action => ({ ...action, meetingId: record.id, meetingStart: record.start })));

  // ── Recording storage (IndexedDB) ───────────────────────────────────────────

  let databasePromise;
  function database() {
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open("signal-vault-meetings", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("recordings");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return databasePromise;
  }
  async function blobStore(mode, action) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const request = action(db.transaction("recordings", mode).objectStore("recordings"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  function putRecording(id, blob) {
    if (sampleOn()) { sampleAudio.set(id, blob); return Promise.resolve(); }
    return blobStore("readwrite", store => store.put(blob, id));
  }
  function getRecording(id) {
    if (!sampleOn()) return blobStore("readonly", store => store.get(id));
    if (!sampleAudio.has(id)) {
      const record = loadMeetings().find(item => item.id === id);
      const source = window.vaultMeetingsSample;
      if (record && record.recording && source) sampleAudio.set(id, source.audio(id, record.recording.duration));
    }
    return Promise.resolve(sampleAudio.get(id));
  }
  function deleteRecording(id) {
    if (sampleOn()) { sampleAudio.delete(id); return Promise.resolve(); }
    return blobStore("readwrite", store => store.delete(id));
  }
  const track = (name, data) => { if (!sampleOn() && window.electronAPI) window.electronAPI.trackEvent(name, data); };

  // ── State ───────────────────────────────────────────────────────────────────

  const state = {
    container: null,
    page: readJSON(KEYS.live, null) ? "live" : "plan",
    day: startOfDay(Date.now()),
    selected: null,
    recordId: null,
    tab: "summary",
    query: "",
    calendarPanel: false,
    calendarBusy: false,
    calendarError: "",
    confirmDelete: null,
  };
  let live = readJSON(KEYS.live, null);
  const recorder = { media: null, stream: null, chunks: [], mime: "", startedAt: 0, accumulated: 0, active: false, meter: null, raf: 0 };
  let liveTimer = null;
  let nowTimer = null;
  let player = null;

  const prefs = () => readJSON(KEYS.prefs, {});
  function setRecordPreference(key, value) {
    const all = prefs();
    if (value) all[key] = { record: true };
    else delete all[key];
    writeJSON(KEYS.prefs, all);
  }
  const wantsRecording = key => !!(prefs()[key] || {}).record;
  const isVisible = () => state.container && state.container.isConnected && document.querySelector(".sidebar")?.dataset.view === "meeting";
  function rerender() {
    if (isVisible()) render(state.container);
  }
  function setLiveDot() {
    const dot = document.getElementById("meetingLiveDot");
    if (dot) dot.classList.toggle("hidden", !live);
  }

  // ── Recording ───────────────────────────────────────────────────────────────

  const recordingSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  const audioPosition = () => recorder.active ? recorder.accumulated + (Date.now() - recorder.startedAt) : recorder.media ? recorder.accumulated : null;

  async function startRecording() {
    if (!recordingSupported()) throw new Error("Recording isn't available here.");
    if (window.electronAPI && window.electronAPI.requestMicrophone) {
      const allowed = await window.electronAPI.requestMicrophone();
      if (!allowed) throw new Error("Microphone access is off. Allow Signal Vault in System Settings → Privacy & Security → Microphone.");
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      throw new Error("Couldn't use the microphone. Check that it's connected and that access is allowed.");
    }
    recorder.mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type)) || "";
    recorder.media = new MediaRecorder(stream, recorder.mime ? { mimeType: recorder.mime } : undefined);
    recorder.stream = stream;
    recorder.chunks = [];
    recorder.accumulated = 0;
    recorder.media.addEventListener("dataavailable", event => { if (event.data.size) recorder.chunks.push(event.data); });
    recorder.media.start(1000);
    recorder.startedAt = Date.now();
    recorder.active = true;
    startMeter(stream);
  }
  function pauseRecording() {
    if (!recorder.media || !recorder.active) return;
    recorder.media.pause();
    recorder.accumulated += Date.now() - recorder.startedAt;
    recorder.active = false;
  }
  function resumeRecording() {
    if (!recorder.media || recorder.active) return;
    recorder.media.resume();
    recorder.startedAt = Date.now();
    recorder.active = true;
  }
  function stopRecording() {
    return new Promise(resolve => {
      if (!recorder.media) return resolve(null);
      if (recorder.active) recorder.accumulated += Date.now() - recorder.startedAt;
      const duration = recorder.accumulated;
      const finish = () => {
        const blob = recorder.chunks.length ? new Blob(recorder.chunks, { type: recorder.media.mimeType || recorder.mime || "audio/webm" }) : null;
        recorder.stream.getTracks().forEach(track => track.stop());
        stopMeter();
        Object.assign(recorder, { media: null, stream: null, chunks: [], active: false, accumulated: 0 });
        resolve(blob ? { blob, duration } : null);
      };
      if (recorder.media.state === "inactive") finish();
      else {
        recorder.media.addEventListener("stop", finish, { once: true });
        recorder.media.stop();
      }
    });
  }
  function startMeter(stream) {
    try {
      const context = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      recorder.meter = { context, analyser, data: new Uint8Array(analyser.fftSize), levels: new Array(32).fill(0), last: 0 };
      const tick = time => {
        recorder.raf = requestAnimationFrame(tick);
        if (time - recorder.meter.last < 90) return;
        recorder.meter.last = time;
        const { analyser: node, data, levels } = recorder.meter;
        node.getByteTimeDomainData(data);
        let peak = 0;
        for (const value of data) peak = Math.max(peak, Math.abs(value - 128) / 128);
        levels.shift();
        levels.push(recorder.active ? Math.min(1, peak * 2.4) : 0);
        const bars = document.querySelectorAll(".mt-meter i");
        bars.forEach((bar, index) => { bar.style.transform = `scaleY(${Math.max(0.06, levels[index] || 0)})`; });
      };
      recorder.raf = requestAnimationFrame(tick);
    } catch {
      recorder.meter = null;
    }
  }
  function stopMeter() {
    cancelAnimationFrame(recorder.raf);
    if (recorder.meter) recorder.meter.context.close().catch(() => {});
    recorder.meter = null;
  }

  // ── Live meeting ────────────────────────────────────────────────────────────

  function saveLive() {
    if (live) writeJSON(KEYS.live, live);
    else removeKey(KEYS.live);
    setLiveDot();
  }
  async function startMeeting({ title, key = null, series = null, attendees = [], record = false }) {
    if (live) return;
    live = { id: uid(), title: title || "Unscheduled meeting", key, series, attendees, start: Date.now(), notes: [], recording: false };
    saveLive();
    track("meeting_start", {});
    if (record) {
      try {
        await startRecording();
        live.recording = true;
        saveLive();
      } catch (error) {
        notice(`${error.message} Notes will still be saved.`);
      }
    }
    state.page = "live";
    rerender();
  }
  function addNote(kind, text) {
    if (!live) return;
    const clean = String(text || "").trim();
    const note = { id: uid(), t: Date.now() - live.start, audio: audioPosition(), kind, text: clean };
    live.notes.push(note);
    saveLive();
    return note;
  }
  function summaryText(record) {
    const lines = [`${record.title} — ${shortDate(record.start)}, ${clock(record.start)} (${span(record.duration)})`];
    const section = (title, items) => { if (items.length) lines.push("", `${title}:`, ...items); };
    const byKind = kind => (record.notes || []).filter(note => note.kind === kind && note.text);
    section("Decisions", byKind("decision").map(note => `- ${note.text}`));
    section("Action items", (record.actions || []).map(action => `- [${action.done ? "x" : " "}] ${action.text}`));
    section("Open questions", byKind("question").map(note => `- ${note.text}`));
    section("Notes", byKind("note").map(note => `- [${stamp(note.t)}] ${note.text}`));
    if (lines.length === 1) lines.push("", "(no notes taken)");
    return lines.join("\n");
  }
  function saveAsSnippet(record) {
    if (sampleOn()) return;
    const categories = readJSON("categories", []);
    let category = categories.find(item => String(item.name).toLowerCase() === "meetings");
    if (!category) {
      category = { id: uid(), name: "Meetings", snippets: [] };
      categories.push(category);
    }
    const label = `${record.title} — ${shortDate(record.start)}, ${clock(record.start)} (${span(record.duration)})`;
    category.snippets.unshift({ id: uid(), label, content: summaryText(record) });
    writeJSON("categories", categories);
    window.dispatchEvent(new Event("vault:data-changed"));
  }
  async function endMeeting() {
    if (!live) return;
    clearInterval(liveTimer);
    const ended = live;
    const duration = Date.now() - ended.start;
    const audio = await stopRecording();
    const record = {
      id: ended.id, title: ended.title, key: ended.key, series: ended.series, attendees: ended.attendees,
      start: ended.start, duration, notes: ended.notes,
      actions: ended.notes.filter(note => note.kind === "action" && note.text).map(note => ({ id: uid(), noteId: note.id, text: note.text, done: false })),
      recording: null, transcript: null,
    };
    if (audio) {
      try {
        await putRecording(record.id, audio.blob);
        record.recording = { mime: audio.blob.type, duration: audio.duration, bytes: audio.blob.size };
      } catch {
        notice("The recording couldn't be saved on this device. Your notes were kept.");
      }
    }
    const list = loadMeetings();
    list.unshift(record);
    saveMeetings(list);
    saveAsSnippet(record);
    live = null;
    saveLive();
    track("meeting_end", { durationMin: Math.floor(duration / 60000) });
    notice(sampleOn() ? `Sample meeting kept until you turn sample data off (${span(duration)}).` : `Meeting saved (${span(duration)}). A summary is in your Meetings snippets.`);
    state.page = "record";
    state.recordId = record.id;
    state.tab = "summary";
    rerender();
  }

  // ── Plan page ───────────────────────────────────────────────────────────────

  function layoutDay(events) {
    const placed = [];
    let cluster = [];
    let clusterEnd = -Infinity;
    const flush = () => {
      const lanes = [];
      cluster.forEach(item => {
        let lane = lanes.findIndex(end => end <= item.start);
        if (lane < 0) { lane = lanes.length; lanes.push(0); }
        lanes[lane] = item.end;
        item.lane = lane;
      });
      cluster.forEach(item => { item.lanes = lanes.length; placed.push(item); });
      cluster = [];
    };
    events.forEach(event => {
      if (event.start >= clusterEnd) flush();
      cluster.push({ ...event });
      clusterEnd = Math.max(clusterEnd === -Infinity ? 0 : clusterEnd, event.end);
    });
    flush();
    return placed;
  }

  function weekStrip(weekStart, weekEvents) {
    const strip = h("ol", { class: "mt-week", "aria-label": "Week" });
    for (let i = 0; i < 7; i++) {
      const day = addDays(weekStart, i);
      const next = addDays(day, 1);
      const timed = weekEvents.filter(event => !event.allDay && event.start < next && event.end > day);
      const booked = timed.reduce((sum, event) => sum + Math.min(event.end, next) - Math.max(event.start, day), 0);
      const date = new Date(day);
      const label = `${longDate(day)}: ${timed.length ? `${timed.length} ${timed.length === 1 ? "meeting" : "meetings"}, ${span(booked)} booked` : "no meetings"}`;
      const cellId = `mtDay-${i}`;
      const cell = button([
        h("span", { class: "mt-week-day" }, date.toLocaleDateString(undefined, { weekday: "short" })),
        h("span", { class: "mt-week-date" }, date.getDate()),
        h("span", { class: "mt-week-load", "aria-hidden": "true" }, h("i", { style: { width: `${Math.min(100, (booked / (8 * HOUR)) * 100)}%`, "--load": loadTone(booked) } })),
        h("span", { class: "mt-week-hours" }, timed.length ? span(booked) : "Clear"),
      ], () => { state.day = day; state.selected = null; rerender(); }, {
        id: cellId,
        class: `mt-week-cell${day === state.day ? " is-selected" : ""}${day === startOfDay(Date.now()) ? " is-today" : ""}`,
        "aria-label": label,
        "aria-pressed": String(day === state.day),
      });
      strip.append(h("li", null, cell));
    }
    return strip;
  }

  function calendarPanel(calendar) {
    const panel = h("section", { class: "mt-connect", "aria-label": "Calendar" });
    const urlInput = h("input", { type: "url", class: "mt-input", id: "mtCalendarUrl", placeholder: "https://calendar.google.com/calendar/ical/…/basic.ics", spellcheck: "false", value: calendar && calendar.source.type === "url" ? calendar.source.url : "" });
    const fileInput = h("input", { type: "file", accept: ".ics,text/calendar", class: "mt-file", id: "mtCalendarFile" });
    const load = async () => {
      const url = urlInput.value.trim();
      if (!url) { urlInput.focus(); return; }
      state.calendarBusy = true; state.calendarError = ""; rerender();
      try {
        const saved = await loadCalendarText(await fetchCalendar(url), { type: "url", url });
        state.calendarPanel = false;
        notice(`Loaded ${saved.events.length} events from ${saved.name}.`);
      } catch (error) {
        state.calendarError = error.message;
      }
      state.calendarBusy = false; rerender();
    };
    urlInput.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); load(); } });
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files[0];
      if (!file) return;
      state.calendarError = "";
      try {
        if (file.size > 5 * 1024 * 1024) throw new Error("That file is too large to import.");
        const saved = await loadCalendarText(await file.text(), { type: "file", label: file.name.replace(/\.ics$/i, "") });
        state.calendarPanel = false;
        notice(`Imported ${saved.events.length} events from ${file.name}.`);
      } catch (error) {
        state.calendarError = error.message;
      }
      rerender();
    });
    panel.append(
      h("h3", null, calendar ? "Calendar link" : "Bring your schedule in."),
      h("p", { class: "mt-hint" }, "Paste your calendar's private address in iCal format. Signal Vault reads it and never changes your calendar."),
      h("label", { class: "mt-label", for: "mtCalendarUrl" }, "Calendar address"),
      h("div", { class: "mt-connect-row" }, urlInput, button(state.calendarBusy ? "Loading…" : "Load calendar", load, { class: "mt-primary", disabled: state.calendarBusy })),
      ...(state.calendarError ? [h("p", { class: "mt-error", role: "alert" }, state.calendarError)] : []),
      h("div", { class: "mt-connect-row mt-connect-alt" }, h("label", { class: "mt-secondary mt-file-label", for: "mtCalendarFile", html: `${icon("upload")}<span>Import an .ics file</span>` }), fileInput),
      h("details", { class: "mt-help" },
        h("summary", null, "Where do I find this link?"),
        h("dl", null,
          h("dt", null, "Google Calendar"), h("dd", null, "Settings → your calendar → Integrate calendar → Secret address in iCal format."),
          h("dt", null, "Outlook"), h("dd", null, "Settings → Calendar → Shared calendars → Publish a calendar → ICS link."),
          h("dt", null, "Apple Calendar"), h("dd", null, "Right-click a calendar → Share Calendar → Public Calendar, or File → Export to get an .ics file."))),
    );
    if (calendar) {
      panel.append(h("div", { class: "mt-connect-row mt-connect-alt" },
        button("Disconnect calendar", () => { removeKey(KEYS.calendar); state.calendarPanel = false; notice("Calendar disconnected. Your meeting notes are unchanged."); rerender(); }, { class: "mt-quiet" }),
        button("Done", () => { state.calendarPanel = false; state.calendarError = ""; rerender(); }, { class: "mt-secondary" })));
    }
    return panel;
  }

  function dayTimeline(dayEvents) {
    const now = Date.now();
    const allDay = dayEvents.filter(event => event.allDay);
    const timed = dayEvents.filter(event => !event.allDay);
    const section = h("section", { class: "mt-day", "aria-label": `Schedule for ${longDate(state.day)}` });
    if (allDay.length) {
      section.append(h("div", { class: "mt-allday" }, allDay.map(event => button(event.title, () => { state.selected = event.key; rerender(); }, { class: `mt-allday-item${state.selected === event.key ? " is-selected" : ""}` }))));
    }
    if (!timed.length) {
      section.append(h("div", { class: "mt-day-empty" },
        h("p", { class: "mt-day-empty-title" }, state.day === startOfDay(now) ? "Nothing on the calendar today." : `Nothing on the calendar for ${longDate(state.day)}.`),
        h("p", { class: "mt-hint" }, "Unplanned conversations still count. Start notes from the sheet beside this.")));
      return section;
    }
    const dayEnd = addDays(state.day, 1);
    const startHour = Math.min(8, ...timed.map(event => new Date(Math.max(event.start, state.day)).getHours()));
    const endHour = Math.max(19, ...timed.map(event => { const end = new Date(Math.min(event.end, dayEnd)); return end.getTime() >= dayEnd ? 24 : end.getHours() + (end.getMinutes() ? 1 : 0); }));
    const hours = endHour - startHour;
    const origin = state.day + startHour * HOUR;
    const rail = h("div", { class: "mt-rail", style: { "--hours": hours } });
    for (let hour = startHour; hour <= endHour; hour++) {
      const label = hour === 24 ? "" : new Date(state.day + hour * HOUR).toLocaleTimeString(undefined, { hour: "numeric" });
      rail.append(h("span", { class: "mt-hour", style: { top: `calc(${hour - startHour} * var(--hour))` } }, label));
    }
    const lane = h("ol", { class: "mt-lane", "aria-label": "Meetings" });
    layoutDay(timed).forEach((event, index) => {
      const top = (Math.max(event.start, origin) - origin) / HOUR;
      const height = Math.max(0.4, (Math.min(event.end, dayEnd) - Math.max(event.start, origin)) / HOUR);
      const status = event.end <= now ? " is-past" : event.start <= now ? " is-now" : "";
      const ticket = button([
        h("span", { class: "mt-ticket-time" }, `${clock(event.start)} – ${clock(event.end)}`),
        h("span", { class: "mt-ticket-title" }, event.title),
        wantsRecording(event.key) ? h("span", { class: "mt-ticket-rec", title: "Recording on", html: icon("record") }) : null,
      ], () => { state.selected = event.key; rerender(); }, {
        id: `mtTicket-${index}`,
        style: { "--tone": seriesTone(event) },
        class: `mt-ticket${status}${state.selected === event.key ? " is-selected" : ""}${height < 1 ? " is-short" : ""}`,
        "aria-pressed": String(state.selected === event.key),
        "aria-label": `${event.title}, ${clock(event.start)} to ${clock(event.end)}${status === " is-now" ? ", happening now" : ""}`,
      });
      lane.append(h("li", {
        class: "mt-slot",
        style: { top: `calc(${top} * var(--hour))`, height: `calc(${height} * var(--hour) - 3px)`, left: `${(event.lane / event.lanes) * 100}%`, width: `calc(${100 / event.lanes}% - 4px)` },
      }, ticket));
    });
    rail.append(lane);
    if (now >= origin && now <= state.day + endHour * HOUR) {
      rail.append(h("span", { class: "mt-now", "aria-hidden": "true", style: { top: `calc(${(now - origin) / HOUR} * var(--hour))` } }, h("span", null, clock(now))));
    }
    section.append(rail);
    return section;
  }

  function relatedSnippets(title) {
    const words = normalizeTitle(title).split(/[^\p{L}\p{N}]+/u).filter(word => word.length >= 4 && !STOP_WORDS.has(word));
    if (!words.length) return [];
    const stats = readJSON("snippetStats", {});
    return readJSON("categories", []).flatMap(category => (category.snippets || []).map(snippet => ({ ...snippet, category: category.name })))
      .filter(snippet => String(snippet.category).toLowerCase() !== "meetings")
      .map(snippet => {
        const haystack = `${snippet.label} ${snippet.content}`.toLowerCase();
        return { snippet, score: words.filter(word => haystack.includes(word)).length };
      })
      .filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score || ((stats[b.snippet.id] || {}).copies || 0) - ((stats[a.snippet.id] || {}).copies || 0))
      .slice(0, 3).map(entry => entry.snippet);
  }
  async function copySnippet(snippet, element) {
    try {
      if (window.electronAPI && window.electronAPI.copyToClipboard) await window.electronAPI.copyToClipboard(snippet.content);
      else await navigator.clipboard.writeText(snippet.content);
    } catch {
      notice("Couldn't copy to the clipboard. Select the text and copy it instead.");
      return;
    }
    const stats = readJSON("snippetStats", {});
    const today = new Date().toISOString().slice(0, 10);
    const entry = stats[snippet.id] || { copies: 0, lastCopied: 0, todayCopies: 0, todayDate: "" };
    if (entry.todayDate !== today) { entry.todayCopies = 0; entry.todayDate = today; }
    entry.copies++; entry.todayCopies++; entry.lastCopied = Date.now();
    stats[snippet.id] = entry;
    writeJSON("snippetStats", stats);
    if (window.vaultUI) window.vaultUI.logCopy(snippet.id);
    window.dispatchEvent(new Event("vault:data-changed"));
    element.classList.add("is-copied");
    element.querySelector(".mt-copy-label").textContent = "Copied";
    setTimeout(() => { element.classList.remove("is-copied"); element.querySelector(".mt-copy-label").textContent = "Copy"; }, 1400);
  }

  function recordToggle(key, onchange) {
    const id = "mtRecordToggle";
    const checked = key ? wantsRecording(key) : !!state.adhocRecord;
    const input = h("input", { type: "checkbox", role: "switch", id, checked, disabled: !recordingSupported() });
    input.addEventListener("change", () => {
      if (key) setRecordPreference(key, input.checked);
      else state.adhocRecord = input.checked;
      onchange && onchange(input.checked);
      rerender();
    });
    return h("div", { class: `mt-record${checked ? " is-on" : ""}` },
      h("label", { class: "mt-switch", for: id }, input, h("span", { class: "mt-switch-track", "aria-hidden": "true" }, h("i")), h("span", null, "Record this meeting")),
      h("p", { class: "mt-hint" }, !recordingSupported()
        ? "Recording isn't available in this browser."
        : checked ? "Records this device's microphone. Let everyone know before you start." : "Off. Only your notes and markers are kept."));
  }

  function prepSheet(event) {
    const sheet = h("aside", { class: "mt-sheet", style: event ? { "--tone": seriesTone(event) } : null, "aria-label": event ? `Prepare for ${event.title}` : "Start a meeting" });
    if (live) {
      sheet.append(h("h3", { class: "mt-sheet-title" }, live.title), h("p", { class: "mt-sheet-meta" }, `In progress since ${clock(live.start)}`),
        button("Return to the meeting", () => { state.page = "live"; rerender(); }, { class: "mt-primary" }));
      return sheet;
    }
    if (!event) {
      const titleInput = h("input", { type: "text", class: "mt-input", id: "mtAdhocTitle", placeholder: "e.g. Pricing follow-up with Maya", value: state.adhocTitle || "" });
      titleInput.addEventListener("input", () => { state.adhocTitle = titleInput.value; });
      const start = () => startMeeting({ title: titleInput.value.trim() || "Unscheduled meeting", record: !!state.adhocRecord });
      titleInput.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); start(); } });
      sheet.append(
        h("h3", { class: "mt-sheet-title" }, "Unscheduled conversation"),
        h("p", { class: "mt-sheet-meta" }, "Not on the calendar? Give it a name and start taking notes."),
        h("label", { class: "mt-label", for: "mtAdhocTitle" }, "What's it about?"), titleInput,
        recordToggle(null),
        button(withIcon("play", "Start notes"), start, { class: "mt-primary" }));
      return sheet;
    }
    const now = Date.now();
    const when = [relativeDay(event.start), event.allDay ? "All day" : `${clock(event.start)} – ${clock(event.end)}`, event.allDay ? null : span(event.end - event.start)].filter(Boolean).join(" · ");
    sheet.append(h("h3", { class: "mt-sheet-title" }, event.title), h("p", { class: "mt-sheet-meta" }, when));
    if (event.join) {
      const join = h("a", { class: "mt-join", href: event.join, target: "_blank", rel: "noopener noreferrer" }, ...withIcon("link", "Join call"));
      if (window.electronAPI && window.electronAPI.openExternal) join.addEventListener("click", e => { e.preventDefault(); window.electronAPI.openExternal(event.join); });
      sheet.append(join);
    } else if (event.location) sheet.append(h("p", { class: "mt-sheet-meta" }, event.location));
    if (event.attendees.length) {
      const shown = event.attendees.slice(0, 6);
      sheet.append(h("div", { class: "mt-people" },
        h("div", { class: "mt-monograms", "aria-hidden": "true" }, shown.map(person => h("span", { title: person, style: { "--tone": toneFor(person) } }, initials(person)))),
        h("p", null, shown.slice(0, 3).join(", ") + (event.attendees.length > 3 ? ` and ${event.attendees.length - 3} more` : ""))));
    }
    sheet.append(recordToggle(event.key));
    const startsSoon = event.start - now < 30 * 60000 && event.end > now;
    sheet.append(button(withIcon("play", startsSoon ? "Start notes" : "Start notes now"), () => startMeeting({ title: event.title, key: event.key, series: event.series, attendees: event.attendees, record: wantsRecording(event.key) }), { class: "mt-primary" }));

    const carried = openActions(event.series, event.title);
    const previous = loadMeetings().find(record => seriesMatches(record, event.series, event.title) && record.start < event.start);
    if (previous || carried.length) {
      const block = h("section", { class: "mt-sheet-block" }, h("h4", null, "From last time"));
      if (previous) {
        block.append(h("p", { class: "mt-sheet-meta" }, button(`${shortDate(previous.start)} · ${span(previous.duration)}`, () => openRecord(previous.id), { class: "mt-text-link" }),
          ` · ${(previous.notes || []).filter(note => note.kind === "decision").length} decisions`));
      }
      if (carried.length) block.append(actionList(carried.slice(0, 6)));
      else block.append(h("p", { class: "mt-hint" }, "No open action items."));
      sheet.append(block);
    }
    const snippets = relatedSnippets(event.title);
    if (snippets.length) {
      sheet.append(h("section", { class: "mt-sheet-block" }, h("h4", null, "Snippets that may help"),
        h("ul", { class: "mt-snippets" }, snippets.map(snippet => {
          const copy = button([h("span", { class: "mt-icon", html: icon("copy") }), h("span", { class: "mt-copy-label" }, "Copy")], () => copySnippet(snippet, copy), { class: "mt-chip", "aria-label": `Copy ${snippet.label}` });
          return h("li", null, h("span", null, snippet.label), copy);
        }))));
    }
    if (event.description) {
      sheet.append(h("section", { class: "mt-sheet-block" }, h("h4", null, "Agenda"), h("p", { class: "mt-agenda" }, event.description.length > 420 ? `${event.description.slice(0, 417)}…` : event.description)));
    }
    return sheet;
  }

  function actionList(actions) {
    return h("ul", { class: "mt-actions" }, actions.map(action => {
      const id = `mtAction-${action.id}`;
      const box = h("input", { type: "checkbox", id, checked: !!action.done });
      box.addEventListener("change", () => {
        updateMeeting(action.meetingId || state.recordId, record => {
          const target = (record.actions || []).find(item => item.id === action.id);
          if (target) target.done = box.checked;
        });
        box.closest("li").classList.toggle("is-done", box.checked);
      });
      return h("li", { class: action.done ? "is-done" : "" }, box, h("label", { for: id }, action.text),
        action.meetingStart ? h("span", { class: "mt-action-from" }, shortDate(action.meetingStart)) : null);
    }));
  }

  function archive() {
    const section = h("section", { class: "mt-archive", "aria-label": "Past meetings" });
    const meetings = loadMeetings();
    const searchBox = h("input", { type: "search", class: "mt-input", id: "mtSearch", placeholder: "Search notes, decisions, and transcripts", value: state.query, "aria-label": "Search past meetings" });
    const results = h("ol", { class: "mt-archive-list" });
    const draw = () => {
      const query = state.query.trim().toLowerCase();
      results.replaceChildren();
      const rows = meetings.map(record => {
        if (!query) return { record, match: null };
        const sources = [
          ...(record.notes || []).map(note => ({ text: note.text, at: note.audio, kind: KINDS[note.kind]?.label || "Note" })),
          ...(record.transcript || []).map(line => ({ text: `${line.speaker ? `${line.speaker}: ` : ""}${line.text}`, at: line.start, kind: "Transcript" })),
          ...(record.attendees || []).map(person => ({ text: person, at: null, kind: "Attendee" })),
        ];
        const titleHit = record.title.toLowerCase().includes(query);
        const match = sources.find(source => source.text.toLowerCase().includes(query));
        return titleHit || match ? { record, match } : null;
      }).filter(Boolean);
      if (!rows.length) {
        results.append(h("li", { class: "mt-archive-empty" }, query ? `No meetings mention “${state.query.trim()}”.` : "Meetings you take notes in will be kept here."));
        return;
      }
      rows.slice(0, query ? 30 : 12).forEach(({ record, match }) => {
        const decisions = (record.notes || []).filter(note => note.kind === "decision").length;
        const open = (record.actions || []).filter(action => !action.done).length;
        const facts = [span(record.duration), decisions && `${decisions} ${decisions === 1 ? "decision" : "decisions"}`, open && `${open} open ${open === 1 ? "action" : "actions"}`].filter(Boolean).join(" · ");
        let excerpt = null;
        if (match) {
          const index = match.text.toLowerCase().indexOf(query);
          const begin = Math.max(0, index - 40);
          excerpt = h("p", { class: "mt-archive-match" }, h("span", { class: "mt-archive-kind" }, match.kind),
            `${begin ? "…" : ""}${match.text.slice(begin, index)}`, h("mark", null, match.text.slice(index, index + query.length)), `${match.text.slice(index + query.length, index + query.length + 80)}${match.text.length > index + query.length + 80 ? "…" : ""}`);
        }
        const row = button([
          h("span", { class: "mt-archive-date" }, h("b", null, new Date(record.start).getDate()), new Date(record.start).toLocaleDateString(undefined, { month: "short" })),
          h("span", { class: "mt-archive-body" }, h("span", { class: "mt-archive-title" }, record.title), h("span", { class: "mt-archive-facts" }, `${clock(record.start)} · ${facts}`), excerpt),
          h("span", { class: "mt-archive-marks" }, record.recording ? h("span", { title: "Recorded", html: icon("record") }) : null, record.transcript ? h("span", { class: "mt-archive-t", title: "Transcript" }, "T") : null),
        ], () => openRecord(record.id, match && match.at != null ? match.at : null), { class: "mt-archive-row", style: { "--tone": seriesTone(record) } });
        results.append(h("li", null, row));
      });
    };
    searchBox.addEventListener("input", () => { state.query = searchBox.value; draw(); });
    section.append(h("div", { class: "mt-archive-head" }, h("h3", null, "Meeting record"), h("div", { class: "mt-search", html: icon("search") }, searchBox)), results);
    draw();
    return section;
  }

  function renderPlan(root) {
    const calendar = readJSON(KEYS.calendar, null);
    const weekStart = startOfWeek(state.day);
    const weekEvents = eventsBetween(weekStart, addDays(weekStart, 7));
    const dayEvents = weekEvents.filter(event => event.start < addDays(state.day, 1) && event.end > state.day && !(event.allDay && event.end === state.day));
    if (state.selected && !dayEvents.some(event => event.key === state.selected)) state.selected = null;
    if (!state.selected && state.day === startOfDay(Date.now())) {
      const upcoming = dayEvents.find(event => !event.allDay && event.end > Date.now());
      if (upcoming) state.selected = upcoming.key;
    }
    const selected = dayEvents.find(event => event.key === state.selected) || null;

    const monthLabel = new Date(state.day).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const head = h("header", { class: "mt-head" },
      h("h2", { class: "mt-month" }, monthLabel),
      h("div", { class: "mt-nav" },
        button("", () => { state.day = addDays(state.day, -7); state.selected = null; rerender(); }, { class: "mt-icon-btn", "aria-label": "Previous week", html: icon("back") }),
        button("Today", () => { state.day = startOfDay(Date.now()); state.selected = null; rerender(); }, { class: "mt-secondary", disabled: state.day === startOfDay(Date.now()) }),
        button("", () => { state.day = addDays(state.day, 7); state.selected = null; rerender(); }, { class: "mt-icon-btn", "aria-label": "Next week", html: icon("next") })),
      calendar ? h("div", { class: "mt-source" },
        h("span", null, `${calendar.name} · updated ${relativeDay(calendar.fetchedAt).toLowerCase()} ${clock(calendar.fetchedAt)}`),
        calendar.source.type === "url" ? button("", () => refreshCalendar(true), { class: "mt-icon-btn", "aria-label": "Refresh calendar", title: "Refresh calendar", html: icon("refresh"), disabled: state.calendarBusy }) : null,
        button("", () => { state.calendarPanel = !state.calendarPanel; rerender(); }, { class: "mt-icon-btn", "aria-label": "Calendar settings", title: "Calendar settings", "aria-expanded": String(state.calendarPanel), html: icon("calendar") })) : null);
    root.append(head, weekStrip(weekStart, weekEvents));
    const split = h("div", { class: "mt-split" });
    if (!calendar || state.calendarPanel) split.append(calendarPanel(calendar));
    else split.append(dayTimeline(dayEvents));
    split.append(prepSheet(selected));
    root.append(split, archive());
  }

  async function refreshCalendar(manual) {
    const calendar = readJSON(KEYS.calendar, null);
    if (!calendar || calendar.source.type !== "url" || state.calendarBusy) return;
    state.calendarBusy = true;
    try {
      await loadCalendarText(await fetchCalendar(calendar.source.url), calendar.source);
      if (manual) notice("Calendar updated.");
    } catch (error) {
      if (manual) notice(error.message);
    }
    state.calendarBusy = false;
    rerender();
  }

  // ── Live page ───────────────────────────────────────────────────────────────

  function renderLive(root) {
    if (!live) { state.page = "plan"; renderPlan(root); return; }
    const timerText = document.createTextNode(stamp(Date.now() - live.start));
    clearInterval(liveTimer);
    liveTimer = setInterval(() => { if (live) timerText.data = stamp(Date.now() - live.start); }, 1000);
    const noteInput = h("input", { type: "text", class: "mt-input mt-live-input", id: "mtNoteInput", placeholder: "Write a note and press Enter", "aria-label": "Meeting note" });
    const ledger = h("ol", { class: "mt-ledger", "aria-live": "polite" });
    const drawLedger = () => {
      ledger.replaceChildren(...[...live.notes].reverse().map(note => h("li", { class: `mt-entry is-${note.kind}` },
        h("span", { class: "mt-entry-time" }, stamp(note.t)),
        h("span", { class: "mt-mark", "aria-label": KINDS[note.kind].label }, KINDS[note.kind].mark),
        h("span", { class: "mt-entry-text" }, note.text || h("em", null, `${KINDS[note.kind].label} marked`)),
        button("", () => { live.notes = live.notes.filter(item => item.id !== note.id); saveLive(); drawLedger(); }, { class: "mt-icon-btn mt-entry-remove", "aria-label": "Remove this note", html: icon("close") }))));
      if (!live.notes.length) ledger.append(h("li", { class: "mt-ledger-empty" }, "Notes and markers you add appear here with the time they happened."));
    };
    const commit = kind => {
      const text = noteInput.value;
      if (kind === "note" && !text.trim()) return;
      addNote(kind, text);
      noteInput.value = "";
      noteInput.focus();
      drawLedger();
    };
    noteInput.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); commit("note"); }
      const shortcut = { "1": "decision", "2": "action", "3": "question" }[event.key];
      if (shortcut && (event.metaKey || event.ctrlKey)) { event.preventDefault(); commit(shortcut); }
    });
    const markers = h("div", { class: "mt-markers", role: "group", "aria-label": "Mark this moment" },
      ["decision", "action", "question"].map((kind, index) => button([h("span", { class: "mt-mark", "aria-hidden": "true" }, KINDS[kind].mark), h("span", null, KINDS[kind].label), h("kbd", null, `⌘${index + 1}`)], () => commit(kind), { class: `mt-marker is-${kind}`, title: `Save as ${KINDS[kind].label.toLowerCase()}, or mark this moment if the note is empty` })));

    const recordingRow = h("div", { class: `mt-taperow${recorder.media ? (recorder.active ? " is-recording" : " is-paused") : ""}` });
    if (recorder.media) {
      recordingRow.append(
        h("span", { class: "mt-rec-label" }, h("i", { "aria-hidden": "true" }), recorder.active ? "Recording" : "Paused"),
        h("span", { class: "mt-meter", "aria-hidden": "true" }, Array.from({ length: 32 }, () => h("i"))),
        button(recorder.active ? "Pause" : "Resume", () => { recorder.active ? pauseRecording() : resumeRecording(); rerender(); }, { class: "mt-secondary" }));
    } else {
      recordingRow.append(h("span", { class: "mt-rec-label is-off" }, live.recording ? "Recording stopped when the window reloaded" : "Not recording"),
        recordingSupported() ? button(withIcon("record", "Start recording"), async () => {
          try { await startRecording(); live.recording = true; saveLive(); notice("Recording. Let everyone know."); } catch (error) { notice(error.message); }
          rerender();
        }, { class: "mt-secondary" }) : null);
    }
    root.append(
      h("header", { class: "mt-live-head" },
        h("div", null, h("h2", { class: "mt-live-title" }, live.title), h("p", { class: "mt-sheet-meta" }, `Started ${clock(live.start)}${live.attendees.length ? ` · ${live.attendees.length} people` : ""}`)),
        h("div", { class: "mt-live-clock", role: "timer", "aria-label": "Elapsed time" }, timerText),
        h("div", { class: "mt-live-end" },
          button("Back to schedule", () => { state.page = "plan"; rerender(); }, { class: "mt-quiet" }),
          button("End meeting", endMeeting, { class: "mt-end" }))),
      recordingRow,
      h("div", { class: "mt-compose" }, noteInput, button("Add note", () => commit("note"), { class: "mt-secondary" })),
      markers,
      ledger);
    drawLedger();
    requestAnimationFrame(() => { if (document.activeElement === document.body) noteInput.focus(); });
  }

  // ── Record page ─────────────────────────────────────────────────────────────

  function parseTranscript(text) {
    const toMs = value => {
      const m = /(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?/.exec(value);
      return m ? (((+m[1] || 0) * 3600 + +m[2] * 60 + +m[3]) * 1000) + (+(m[4] || "0").padEnd(3, "0")) : null;
    };
    const lines = [];
    const clean = text.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
    if (/-->/.test(clean)) {
      clean.split(/\n{2,}/).forEach(block => {
        const rows = block.split("\n").filter(Boolean);
        const timing = rows.findIndex(row => row.includes("-->"));
        if (timing < 0) return;
        const [from, to] = rows[timing].split("-->");
        let body = rows.slice(timing + 1).join(" ").trim();
        let speaker = "";
        const voice = /^<v(?:\.[^ >]*)?\s+([^>]+)>/.exec(body);
        if (voice) speaker = voice[1].trim();
        body = body.replace(/<[^>]+>/g, "").trim();
        const named = !speaker && /^([^:]{2,40}):\s+(.+)$/.exec(body);
        if (named) { speaker = named[1]; body = named[2]; }
        if (body) lines.push({ start: toMs(from), end: toMs(to), speaker, text: body });
      });
    } else {
      clean.split("\n").map(row => row.trim()).filter(Boolean).forEach(row => {
        const m = /^\[?((?:\d+:)?\d{1,2}:\d{2})\]?\s*(?:([^:]{2,40}):\s+)?(.*)$/.exec(row);
        if (m && m[3]) lines.push({ start: toMs(m[1]), end: null, speaker: m[2] || "", text: m[3] });
        else lines.push({ start: null, end: null, speaker: "", text: row });
      });
    }
    // Merge consecutive cues from the same speaker so the transcript reads as paragraphs.
    const merged = [];
    lines.forEach(line => {
      const last = merged[merged.length - 1];
      if (last && line.speaker && last.speaker === line.speaker && last.text.length < 400 && line.start != null && last.end != null && line.start - last.end < 2000) {
        last.text += ` ${line.text}`;
        last.end = line.end;
      } else merged.push({ ...line });
    });
    return merged.slice(0, 4000);
  }

  function openRecord(id, seek = null) {
    state.page = "record";
    state.recordId = id;
    state.tab = seek != null ? "transcript" : "summary";
    state.pendingSeek = seek;
    state.confirmDelete = null;
    rerender();
  }

  async function waveformPeaks(blob, count) {
    try {
      const context = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 2, 44100);
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      const data = buffer.getChannelData(0);
      const size = Math.floor(data.length / count) || 1;
      const peaks = [];
      for (let i = 0; i < count; i++) {
        let peak = 0;
        for (let j = i * size; j < Math.min(data.length, (i + 1) * size); j += 16) peak = Math.max(peak, Math.abs(data[j]));
        peaks.push(peak);
      }
      const max = Math.max(...peaks) || 1;
      return peaks.map(peak => Math.sqrt(peak / max));
    } catch {
      return null;
    }
  }

  function renderRecord(root) {
    const record = loadMeetings().find(item => item.id === state.recordId);
    if (!record) { state.page = "plan"; renderPlan(root); return; }
    if (player) { player.audio.pause(); URL.revokeObjectURL(player.url); player = null; }
    const decisions = (record.notes || []).filter(note => note.kind === "decision");
    const questions = (record.notes || []).filter(note => note.kind === "question");
    const notes = (record.notes || []).filter(note => note.kind === "note");
    root.append(h("header", { class: "mt-record-head" },
      button(withIcon("back", "Schedule"), () => { state.page = "plan"; rerender(); }, { class: "mt-quiet mt-back" }),
      h("h2", { class: "mt-live-title" }, record.title),
      h("p", { class: "mt-sheet-meta" }, [longDate(record.start), clock(record.start), span(record.duration), record.attendees.length ? `${record.attendees.length} people` : null].filter(Boolean).join(" · "))));

    const tape = h("section", { class: "mt-tape", "aria-label": "Recording" });
    root.append(tape);
    if (record.recording) {
      const duration = record.recording.duration || record.duration;
      const audio = new Audio();
      audio.preload = "metadata";
      const playedText = document.createTextNode(`00:00 / ${stamp(duration)}`);
      const played = h("span", { class: "mt-tape-time" }, playedText);
      const playButton = button("", () => { audio.paused ? audio.play().catch(() => notice("This recording couldn't be played.")) : audio.pause(); }, { class: "mt-play", "aria-label": "Play recording", html: icon("play") });
      const waveform = h("div", { class: "mt-wave", role: "slider", tabindex: "0", "aria-label": "Playback position", "aria-valuemin": "0", "aria-valuemax": String(Math.round(duration / 1000)), "aria-valuenow": "0", "aria-valuetext": "0:00" });
      const bars = h("div", { class: "mt-wave-bars" });
      const head = h("span", { class: "mt-wave-head", "aria-hidden": "true" });
      const markerLayer = h("div", { class: "mt-wave-marks" });
      (record.notes || []).filter(note => note.audio != null && note.kind !== "note").forEach(note => {
        markerLayer.append(button(KINDS[note.kind].mark, () => seek(note.audio), { class: `mt-wave-mark is-${note.kind}`, style: { left: `${Math.min(100, (note.audio / duration) * 100)}%` }, title: `${KINDS[note.kind].label} at ${stamp(note.audio)}${note.text ? `: ${note.text}` : ""}`, "aria-label": `${KINDS[note.kind].label} at ${stamp(note.audio)}` }));
      });
      waveform.append(bars, head);
      const speeds = [1, 1.5, 2];
      const speed = button("1×", () => { const next = speeds[(speeds.indexOf(audio.playbackRate) + 1) % speeds.length]; audio.playbackRate = next; speed.textContent = `${next}×`; }, { class: "mt-secondary mt-speed", "aria-label": "Playback speed" });
      tape.append(playButton, h("div", { class: "mt-tape-track" }, markerLayer, waveform), h("div", { class: "mt-tape-side" }, played, speed));
      const seek = ms => {
        if (!player) return;
        audio.currentTime = Math.max(0, ms / 1000);
        if (audio.paused) audio.play().catch(() => {});
      };
      const fraction = () => (audio.currentTime * 1000) / duration;
      const update = () => {
        const position = Math.min(1, fraction());
        head.style.left = `${position * 100}%`;
        const count = String(Math.round(position * bars.children.length));
        if (count !== bars.dataset.played) {
          Array.from(bars.children).forEach((bar, index) => bar.classList.toggle("is-played", index < +count));
          bars.dataset.played = count;
        }
        playedText.data = `${stamp(audio.currentTime * 1000)} / ${stamp(duration)}`;
        waveform.setAttribute("aria-valuenow", String(Math.round(audio.currentTime)));
        waveform.setAttribute("aria-valuetext", stamp(audio.currentTime * 1000));
        highlightTranscript(audio.currentTime * 1000);
      };
      waveform.addEventListener("click", event => { const box = waveform.getBoundingClientRect(); seek(((event.clientX - box.left) / box.width) * duration); });
      waveform.addEventListener("keydown", event => {
        const step = { ArrowRight: 5000, ArrowLeft: -5000, PageUp: 30000, PageDown: -30000 }[event.key];
        if (step) { event.preventDefault(); audio.currentTime = Math.max(0, audio.currentTime + step / 1000); update(); }
        if (event.key === " ") { event.preventDefault(); playButton.click(); }
      });
      audio.addEventListener("timeupdate", update);
      audio.addEventListener("play", () => { playButton.innerHTML = icon("pause"); playButton.setAttribute("aria-label", "Pause recording"); });
      audio.addEventListener("pause", () => { playButton.innerHTML = icon("play"); playButton.setAttribute("aria-label", "Play recording"); });
      player = { audio, url: "", seek };
      getRecording(record.id).then(async blob => {
        if (!blob || !player || player.audio !== audio) {
          if (!blob) tape.replaceChildren(h("p", { class: "mt-hint" }, "This recording is no longer on this device."));
          return;
        }
        player.url = URL.createObjectURL(blob);
        audio.src = player.url;
        if (state.pendingSeek != null) { audio.currentTime = state.pendingSeek / 1000; state.pendingSeek = null; update(); }
        const peaks = (await waveformPeaks(blob, 120)) || new Array(120).fill(0.18);
        bars.replaceChildren(...peaks.map(peak => h("i", { style: { transform: `scaleY(${Math.max(0.05, peak)})` } })));
        delete bars.dataset.played;
        update();
      }).catch(() => tape.replaceChildren(h("p", { class: "mt-hint" }, "The recording couldn't be opened.")));
      bars.append(...Array.from({ length: 120 }, () => h("i", { style: { transform: "scaleY(.05)" } })));
    } else {
      tape.classList.add("is-empty");
      tape.append(h("p", { class: "mt-hint" }, "Not recorded. Notes and markers below were taken live."));
    }

    const tabs = [["summary", "Summary"], ["transcript", "Transcript"], ["notes", `Notes · ${(record.notes || []).length}`]];
    const tabList = h("div", { class: "mt-tabs", role: "tablist", "aria-label": "Meeting record" }, tabs.map(([key, label]) => button(label, () => { state.tab = key; drawPanel(); tabList.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === key))); }, { role: "tab", "data-tab": key, "aria-selected": String(state.tab === key), id: `mtTab-${key}`, "aria-controls": "mtPanel" })));
    const panel = h("div", { class: "mt-panel", role: "tabpanel", id: "mtPanel" });
    root.append(tabList, panel);

    const seekTo = ms => player && ms != null ? player.seek(ms) : null;
    function drawPanel() {
      panel.setAttribute("aria-labelledby", `mtTab-${state.tab}`);
      panel.replaceChildren();
      if (state.tab === "summary") {
        const group = (title, items, empty) => h("section", { class: "mt-summary-group" }, h("h4", null, title),
          items.length ? items : h("p", { class: "mt-hint" }, empty));
        const noteItems = list => h("ul", { class: "mt-summary-list" }, list.map(note => h("li", null,
          note.audio != null && record.recording ? button(stamp(note.audio), () => seekTo(note.audio), { class: "mt-stamp", "aria-label": `Play from ${stamp(note.audio)}` }) : h("span", { class: "mt-stamp is-static" }, stamp(note.t)),
          h("span", null, note.text || `${KINDS[note.kind].label} marked`))));
        panel.append(
          h("div", { class: "mt-summary" },
            group("Decisions", decisions.length ? [noteItems(decisions)] : [], "No decisions were marked."),
            group("Action items", (record.actions || []).length ? [actionList(record.actions)] : [], "No action items were marked."),
            group("Open questions", questions.length ? [noteItems(questions)] : [], "No questions were marked.")),
          h("section", { class: "mt-engine" }, h("h4", null, "Written summary"),
            h("p", { class: "mt-hint" }, "A written summary from the transcript will appear here once a summary engine is connected. Until then, this page is built from the markers you added.")),
          h("div", { class: "mt-summary-actions" },
            button(withIcon("copy", "Copy summary"), async () => {
              try {
                if (window.electronAPI && window.electronAPI.copyToClipboard) await window.electronAPI.copyToClipboard(summaryText(record));
                else await navigator.clipboard.writeText(summaryText(record));
                notice("Summary copied. Paste it into Slack, Jira, or email.");
              } catch { notice("Couldn't copy to the clipboard."); }
            }, { class: "mt-secondary" })));
      } else if (state.tab === "transcript") {
        const fileInput = h("input", { type: "file", accept: ".vtt,.srt,.txt,text/vtt,text/plain", class: "mt-file", id: "mtTranscriptFile" });
        fileInput.addEventListener("change", async () => {
          const file = fileInput.files[0];
          if (!file) return;
          if (file.size > 2 * 1024 * 1024) { notice("That transcript is too large to import."); return; }
          const lines = parseTranscript(await file.text());
          if (!lines.length) { notice("That file didn't contain any transcript lines."); return; }
          updateMeeting(record.id, item => { item.transcript = lines; });
          notice(`Imported ${lines.length} transcript ${lines.length === 1 ? "line" : "lines"}.`);
          state.tab = "transcript";
          rerender();
        });
        const importLabel = h("label", { class: "mt-secondary mt-file-label", for: "mtTranscriptFile", html: `${icon("upload")}<span>${record.transcript ? "Replace transcript" : "Import transcript"}</span>` });
        if (!record.transcript) {
          panel.append(h("div", { class: "mt-transcript-empty" },
            h("h4", null, "No transcript yet."),
            h("p", { class: "mt-hint" }, "Automatic transcription isn't connected yet. Import a transcript exported from Zoom, Teams, or Meet (.vtt, .srt, or .txt) to read it alongside the recording."),
            h("div", null, importLabel, fileInput)));
          return;
        }
        const list = h("ol", { class: "mt-transcript" }, record.transcript.map((line, index) => {
          const content = [h("span", { class: "mt-stamp" }, line.start != null ? stamp(line.start) : ""), h("span", { class: "mt-line-body" }, line.speaker ? h("b", null, line.speaker) : null, line.text)];
          return h("li", { "data-index": index, "data-start": line.start != null ? line.start : "" },
            line.start != null && record.recording ? button(content, () => seekTo(line.start), { class: "mt-line", "aria-label": `Play from ${stamp(line.start)}: ${line.text.slice(0, 60)}` }) : h("div", { class: "mt-line" }, content));
        }));
        panel.append(list, h("div", { class: "mt-summary-actions" }, importLabel, fileInput,
          button("Remove transcript", () => { updateMeeting(record.id, item => { item.transcript = null; }); rerender(); }, { class: "mt-quiet" })));
        if (player) highlightTranscript(player.audio.currentTime * 1000, true);
      } else {
        const all = record.notes || [];
        panel.append(all.length ? h("ol", { class: "mt-ledger" }, all.map(note => h("li", { class: `mt-entry is-${note.kind}` },
          note.audio != null && record.recording ? button(stamp(note.t), () => seekTo(note.audio), { class: "mt-entry-time mt-stamp", "aria-label": `Play from this note` }) : h("span", { class: "mt-entry-time" }, stamp(note.t)),
          h("span", { class: "mt-mark", "aria-label": KINDS[note.kind].label }, KINDS[note.kind].mark),
          h("span", { class: "mt-entry-text" }, note.text || h("em", null, `${KINDS[note.kind].label} marked`))))) : h("p", { class: "mt-hint" }, "No notes were taken in this meeting."));
      }
    }
    drawPanel();

    const confirming = state.confirmDelete;
    root.append(h("footer", { class: "mt-record-foot" },
      record.recording ? button(confirming === "recording" ? "Confirm: delete recording" : "Delete recording", async () => {
        if (confirming !== "recording") { state.confirmDelete = "recording"; rerender(); return; }
        await deleteRecording(record.id).catch(() => {});
        updateMeeting(record.id, item => { item.recording = null; item.notes.forEach(note => { note.audio = null; }); });
        state.confirmDelete = null;
        notice("Recording deleted. Notes and transcript were kept.");
        rerender();
      }, { class: `mt-quiet${confirming === "recording" ? " is-danger" : ""}` }) : null,
      button(confirming === "meeting" ? "Confirm: delete meeting" : "Delete meeting", async () => {
        if (confirming !== "meeting") { state.confirmDelete = "meeting"; rerender(); return; }
        await deleteRecording(record.id).catch(() => {});
        saveMeetings(loadMeetings().filter(item => item.id !== record.id));
        // Keep the legacy archive from re-importing a deleted meeting.
        writeJSON("pastMeetings", readJSON("pastMeetings", []).filter(entry => entry.ts !== record.start));
        state.page = "plan";
        state.confirmDelete = null;
        notice("Meeting deleted.");
        rerender();
      }, { class: `mt-quiet${confirming === "meeting" ? " is-danger" : ""}` })));
  }

  let activeLine = -1;
  function highlightTranscript(ms, force) {
    const list = document.querySelector(".mt-transcript");
    if (!list) return;
    const rows = list.children;
    let index = -1;
    for (let i = 0; i < rows.length; i++) {
      const start = rows[i].dataset.start;
      if (start === "") continue;
      if (+start <= ms) index = i;
      else break;
    }
    if (index === activeLine && !force) return;
    activeLine = index;
    list.querySelectorAll(".is-active").forEach(row => row.classList.remove("is-active"));
    if (index >= 0) {
      rows[index].classList.add("is-active");
      if (!force) rows[index].scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }

  // ── Entry ───────────────────────────────────────────────────────────────────

  function sampleSwitch() {
    const on = sampleOn();
    const input = h("input", { type: "checkbox", role: "switch", id: "mtSampleToggle", checked: on, onchange: event => setSample(event.target.checked) });
    return h("div", { class: `mt-sample${on ? " is-on" : ""}` },
      on ? h("span", { class: "mt-sample-note" }, "Sample week. Nothing here is saved.") : null,
      h("label", { class: "mt-switch", for: "mtSampleToggle" }, h("span", null, "Sample data"), input, h("span", { class: "mt-switch-track", "aria-hidden": "true" }, h("i"))));
  }
  function setSample(on) {
    if (recorder.media) {
      notice("End the current meeting before switching data.");
      rerender();
      return;
    }
    clearInterval(liveTimer);
    if (player) { player.audio.pause(); if (player.url) URL.revokeObjectURL(player.url); player = null; }
    try {
      if (on) localStorage.setItem(SAMPLE_FLAG, "1");
      else localStorage.removeItem(SAMPLE_FLAG);
    } catch {}
    sampleStore = null;
    sampleAudio.clear();
    live = readJSON(KEYS.live, null);
    Object.assign(state, { page: live ? "live" : "plan", day: startOfDay(Date.now()), selected: null, recordId: null, tab: "summary", query: "", calendarPanel: false, calendarError: "", confirmDelete: null });
    rerender();
  }

  function render(container) {
    state.container = container;
    const focusedId = document.activeElement && container.contains(document.activeElement) ? document.activeElement.id : "";
    const root = h("div", { class: `mt mt-page-${state.page}` }, sampleSwitch());
    if (state.page === "live") renderLive(root);
    else if (state.page === "record") renderRecord(root);
    else renderPlan(root);
    if (state.page !== "record" && player) { player.audio.pause(); if (player.url) URL.revokeObjectURL(player.url); player = null; }
    container.replaceChildren(root);
    if (focusedId) { const again = document.getElementById(focusedId); if (again) again.focus(); }
    setLiveDot();
    const calendar = readJSON(KEYS.calendar, null);
    if (state.page === "plan" && calendar && calendar.source.type === "url" && Date.now() - calendar.fetchedAt > 15 * 60000 && !state.calendarBusy && !state.autoRefreshed) {
      state.autoRefreshed = true;
      setTimeout(() => { state.autoRefreshed = false; }, 15 * 60000);
      refreshCalendar(false);
    }
    clearInterval(nowTimer);
    nowTimer = setInterval(() => { if (state.page === "plan" && isVisible() && !container.contains(document.activeElement)) rerender(); }, 60000);
  }

  window.addEventListener("storage", event => {
    if (event.key === KEYS.live) { live = readJSON(KEYS.live, null); setLiveDot(); }
    if ([KEYS.meetings, KEYS.calendar, KEYS.live, "pastMeetings"].includes(event.key) && state.page !== "live") rerender();
  });
  window.addEventListener("beforeunload", event => {
    if (recorder.media) { event.preventDefault(); event.returnValue = ""; }
  });
  document.addEventListener("DOMContentLoaded", setLiveDot);
  if (document.readyState !== "loading") setLiveDot();

  window.vaultMeetings = { render, parseICS, eventsBetween, parseTranscript, isLive: () => !!live };
})();
