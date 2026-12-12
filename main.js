const { app, BrowserWindow, screen, ipcMain, clipboard, Menu } = require("electron");
const path = require("path");
const fs = require("fs");
const https = require("https");
const http = require("http");
const { spawn } = require("child_process");
const os = require("os");
require("dotenv").config({ path: path.join(__dirname, ".env") });

let win;
let sidebarWin;

const SIDEBAR_WIDTH = 420;

// Collapsed = just the small floating fab button.
// Expanded = fab + the category/snippet panel above it.
const COLLAPSED_SIZE = { width: 96, height: 96 };
const EXPANDED_SIZE = { width: 340, height: 480 };
const MARGIN = 0;

function boundsForSize(size) {
  const { width: screenWidth, height: screenHeight } =
    screen.getPrimaryDisplay().workAreaSize;
  return {
    x: screenWidth - size.width - MARGIN,
    y: screenHeight - size.height - MARGIN,
    width: size.width,
    height: size.height
  };
}

function createWindow() {
  win = new BrowserWindow({
    ...boundsForSize(COLLAPSED_SIZE),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile("index.html");
}

app.whenReady().then(() => {
  createWindow();
  startClipboardWatcher();
});

app.on("window-all-closed", () => {
  app.quit();
});

let _lastClip = "";
function startClipboardWatcher() {
  _lastClip = clipboard.readText() || "";
  setInterval(() => {
    const text = (clipboard.readText() || "").trim();
    if (text === _lastClip) return;
    _lastClip = text;
    if (/^https?:\/\/.{4,}/.test(text) && win && !win.isDestroyed()) {
      win.webContents.send("clipboard-url", text);
    }
  }, 2500);
}

// Renderer asks to grow/shrink the window when the panel opens/closes,
// keeping the bottom-right corner anchored so it doesn't visually jump.
ipcMain.on("resize-window", (event, { expanded }) => {
  if (!win) return;
  const size = expanded ? EXPANDED_SIZE : COLLAPSED_SIZE;
  win.setBounds(boundsForSize(size));
});

const TOAST_SIZE = { width: 300, height: 240 };
ipcMain.on("show-toast-window", () => {
  if (!win) return;
  if (win.getBounds().height < TOAST_SIZE.height)
    win.setBounds(boundsForSize(TOAST_SIZE));
});
ipcMain.on("hide-toast-window", () => {
  if (!win) return;
  win.setBounds(boundsForSize(COLLAPSED_SIZE));
});

ipcMain.handle("copy-to-clipboard", (event, text) => {
  clipboard.writeText(text);
  return true;
});

ipcMain.on("quit-app", () => {
  app.quit();
});

ipcMain.on("show-fab-menu", () => {
  const menu = Menu.buildFromTemplate([
    { label: "Open Signal Vault", click: () => { if (win) win.webContents.send("open-panel"); } },
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ]);
  menu.popup({ window: win });
});

function getSidebarBounds() {
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  return { x: sw - SIDEBAR_WIDTH, y: 0, width: SIDEBAR_WIDTH, height: sh };
}

function openSidebar() {
  if (sidebarWin) {
    sidebarWin.setBounds(getSidebarBounds());
    sidebarWin.show();
    sidebarWin.focus();
    return;
  }
  sidebarWin = new BrowserWindow({
    ...getSidebarBounds(),
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  sidebarWin.setAlwaysOnTop(true, "floating");
  sidebarWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  sidebarWin.loadFile("sidebar.html");
  sidebarWin.on("closed", () => { sidebarWin = null; });
}

ipcMain.on("open-sidebar", () => {
  if (win) win.hide();
  openSidebar();
});

ipcMain.on("close-sidebar", () => {
  if (sidebarWin) sidebarWin.hide();
  if (win) win.show();
});

// ── Digest ──────────────────────────────────────────────────────

function digestPath() {
  return path.join(app.getPath("userData"), "digest.json");
}

function broadcastDigest(digest) {
  if (win && !win.isDestroyed()) win.webContents.send("digest-updated", digest);
  if (sidebarWin && !sidebarWin.isDestroyed()) sidebarWin.webContents.send("digest-updated", digest);
}

function broadcastProgress(msg) {
  if (win && !win.isDestroyed()) win.webContents.send("digest-progress", msg);
  if (sidebarWin && !sidebarWin.isDestroyed()) sidebarWin.webContents.send("digest-progress", msg);
}

ipcMain.handle("get-digest", () => {
  const p = digestPath();
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
});

// ── RSS fetching ─────────────────────────────────────────────────

const RSS_SOURCES = [
  { name: "Litmus Blog",        url: "https://litmus.com/blog/feed/" },
  { name: "Validity Blog",      url: "https://validity.com/blog/feed/" },
  { name: "Iterable Blog",      url: "https://iterable.com/blog/feed/" },
  { name: "Omnisend Blog",      url: "https://www.omnisend.com/blog/rss" },
  { name: "Drip Blog",          url: "https://www.drip.com/blog/feed" },
  { name: "Mailtrap Blog",      url: "https://blog.mailtrap.io/feed/" },
  { name: "HubSpot Marketing",  url: "https://blog.hubspot.com/marketing/rss.xml" },
  { name: "GetResponse Blog",   url: "https://www.getresponse.com/blog/feed" },
  { name: "EmailToolTester",    url: "https://www.emailtooltester.com/en/blog/feed/" },
];

function fetchUrl(url, redir = 4) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(url); } catch { return resolve(""); }
    const client = u.protocol === "https:" ? https : http;
    const req = client.get(url, { timeout: 10000, headers: { "User-Agent": "Mozilla/5.0 (compatible; PMSnippetVault/1.0)" } }, (res) => {
      if ((res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 308) && res.headers.location && redir > 0) {
        const loc = res.headers.location.startsWith("http") ? res.headers.location : u.origin + res.headers.location;
        return fetchUrl(loc, redir - 1).then(resolve);
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { body += d; });
      res.on("end", () => resolve(body));
    });
    req.on("timeout", () => { req.destroy(); resolve(""); });
    req.on("error", () => resolve(""));
  });
}

function stripTags(html) {
  return (html || "").replace(/<!\[CDATA\[/g, "").replace(/\]\]>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function parseRss(xml, sourceName) {
  const items = [];
  const blocks = [...xml.matchAll(/<(?:item|entry)[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi)];
  for (const [, block] of blocks) {
    const get = (tag) => {
      const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? stripTags(m[1]) : "";
    };
    const getAttr = (tag, attr) => {
      const m = block.match(new RegExp(`<${tag}[^>]+${attr}="([^"]+)"`, "i"));
      return m ? m[1] : "";
    };
    const title = get("title");
    const link = get("link") || getAttr("link", "href");
    const pubDate = get("pubDate") || get("published") || get("updated") || get("dc:date");
    const description = (get("description") || get("summary") || get("content:encoded") || "").slice(0, 600);
    if (title && link) items.push({ title, link, pubDate, description, sourceName });
  }
  return items;
}

async function fetchAllFeeds(windowDays = 30) {
  const cutoff = Date.now() - windowDays * 24 * 3600 * 1000;
  const results = await Promise.allSettled(
    RSS_SOURCES.map(async ({ name, url }) => {
      const xml = await fetchUrl(url);
      if (!xml.includes("<rss") && !xml.includes("<feed")) return [];
      const items = parseRss(xml, name);
      return items.filter((item) => {
        if (!item.pubDate) return true;
        const t = new Date(item.pubDate).getTime();
        return !isNaN(t) && t > cutoff;
      });
    })
  );
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

// ── Claude CLI helper ────────────────────────────────────────────

function findClaudeBin() {
  // Scan all nvm node versions for claude
  const nvmDir = path.join(os.homedir(), ".nvm/versions/node");
  if (fs.existsSync(nvmDir)) {
    try {
      const versions = fs.readdirSync(nvmDir).sort().reverse(); // newest first
      for (const v of versions) {
        const p = path.join(nvmDir, v, "bin/claude");
        if (fs.existsSync(p)) return p;
      }
    } catch {}
  }
  const candidates = [
    "/usr/local/bin/claude",
    "/opt/homebrew/bin/claude",
    path.join(os.homedir(), ".npm-global/bin/claude"),
    path.join(os.homedir(), ".local/bin/claude"),
  ];
  for (const p of candidates) { if (fs.existsSync(p)) return p; }
  return null;
}

function runWithClaude(claudeBin, prompt) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    const home = os.homedir();
    const env = {
      ...process.env,
      HOME: home,
      PATH: `${path.dirname(claudeBin)}:/usr/local/bin:/opt/homebrew/bin:${process.env.PATH || ""}`,
    };
    const child = spawn(claudeBin, ["-p", prompt], { env, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("error", (err) => resolve({ ok: false, error: err.message }));
    child.on("close", (code) => {
      if (!stdout.trim()) return resolve({ ok: false, error: `claude CLI failed (${code}): ${stderr.slice(0, 200)}` });
      const match = stdout.match(/\{[\s\S]*\}/);
      if (!match) return resolve({ ok: false, error: "No JSON in claude output", raw: stdout.slice(-400) });
      try { resolve({ ok: true, data: JSON.parse(match[0]) }); }
      catch { resolve({ ok: false, error: "JSON parse error", raw: stdout.slice(-400) }); }
    });
    // 5-minute safety timeout
    setTimeout(() => { try { child.kill(); } catch {} resolve({ ok: false, error: "claude timed out after 5 min" }); }, 300000);
  });
}

function runWithApi(apiKey, prompt) {
  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic.Anthropic({ apiKey });
  return client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
  }).then((msg) => {
    const raw = msg.content[0].text.trim();
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return { ok: false, error: "No JSON in API response" };
    try { return { ok: true, data: JSON.parse(match[0]) }; }
    catch { return { ok: false, error: "JSON parse error" }; }
  });
}

// ── run-digest IPC ───────────────────────────────────────────────

ipcMain.handle("run-digest", async () => {
  const claudeBin = findClaudeBin();
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!claudeBin && !apiKey) {
    return { error: "No Claude CLI found and ANTHROPIC_API_KEY not set. Run `claude` in your terminal to log in, or add your key to .env." };
  }

  try {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const from = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // Step 1 — fetch real articles from live RSS feeds
    broadcastProgress("Fetching live sources…");
    const liveItems = await fetchAllFeeds(30);

    const articleBlock = liveItems.length > 0
      ? liveItems.map((item, i) =>
          `${i + 1}. [${item.sourceName}]\n   Title: ${item.title}\n   Date:  ${item.pubDate || "unknown"}\n   URL:   ${item.link}\n   Blurb: ${item.description}`
        ).join("\n\n")
      : "(No RSS items retrieved — supplement with training knowledge)";

    const prompt = `You are an ESP market analyst for a PM at Adobe Journey Optimizer (enterprise email marketing platform).

REAL ARTICLES from live RSS feeds (window: ${from} → ${today}):

${articleBlock}

TASK
1. Keep ONLY items about: email service providers, email deliverability, email marketing platforms, mailbox-provider policy (Gmail/Apple Mail/Outlook/Yahoo), or email regulation (GDPR ePrivacy, CAN-SPAM, CASL, DMARC/BIMI). Discard anything else.
2. Supplement with HIGH-SIGNAL email/ESP events from ${from}–${today} not in the feed — Klaviyo, Braze, Salesforce Marketing Cloud, Gmail, Yahoo, major regulators.
3. signal: High = compliance deadline or major platform change PMs must act on; Medium = monitor; Low = informational.
4. Rank High → Medium → Low. Keep 5–8 items.
5. watchList: exactly 5 competitor stock/market links — one entry per public ESP/email-marketing competitor. Use Yahoo Finance quote pages (https://finance.yahoo.com/quote/TICKER). Tickers: KVYO (Klaviyo), BRZE (Braze), CRM (Salesforce), HUBS (HubSpot), ORCL (Oracle). Label each with the ticker symbol only, e.g. "KVYO". Always return exactly these 5 entries with real Yahoo Finance URLs.

Return ONLY valid JSON (no markdown, no other text):
{
  "generatedAt": "${now.toISOString()}",
  "window": { "from": "${from}", "to": "${today}" },
  "items": [
    {
      "id": "short-slug",
      "category": "Vendor|Analyst|Regulatory|ISP/AI|Deliverability|M&A/Funding|People",
      "signal": "High|Medium|Low",
      "headline": "~12 word headline",
      "summary": "2-3 sentence factual summary and why it matters for an enterprise email PM",
      "who": "Company or regulator",
      "source": { "name": "Publication", "url": "https://real-article-url" },
      "savedAt": null
    }
  ],
  "watchList": [
    { "label": "Short display name", "url": "https://relevant-url" }
  ]
}`;

    // Step 2 — Claude filters, ranks, signals (CLI first, API key fallback)
    broadcastProgress("Analyzing signals…");

    let result;
    if (claudeBin) {
      result = await runWithClaude(claudeBin, prompt);
      if (!result.ok && apiKey && apiKey.startsWith("sk-ant-")) {
        result = await runWithApi(apiKey, prompt);
      }
    } else {
      result = await runWithApi(apiKey, prompt);
    }

    broadcastProgress("");

    if (!result.ok) return { error: result.error };

    const digest = result.data;
    fs.writeFileSync(digestPath(), JSON.stringify(digest, null, 2));
    broadcastDigest(digest);
    return digest;
  } catch (e) {
    broadcastProgress("");
    return { error: e.message };
  }
});

ipcMain.handle("save-digest-item", (_, id) => {
  const p = digestPath();
  if (!fs.existsSync(p)) return;
  try {
    const digest = JSON.parse(fs.readFileSync(p, "utf8"));
    const item = digest.items.find((i) => i.id === id);
    if (item) { item.savedAt = new Date().toISOString(); fs.writeFileSync(p, JSON.stringify(digest, null, 2)); }
  } catch {}
});

ipcMain.handle("note-digest-item", (_, id) => {
  const p = digestPath();
  if (!fs.existsSync(p)) return;
  try {
    const digest = JSON.parse(fs.readFileSync(p, "utf8"));
    const item = digest.items.find((i) => i.id === id);
    if (item) { item.notedAt = item.notedAt ? null : new Date().toISOString(); fs.writeFileSync(p, JSON.stringify(digest, null, 2)); }
    return item ? item.notedAt : null;
  } catch {}
});


function settingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

ipcMain.handle("get-settings", () => {
  const p = settingsPath();
  if (!fs.existsSync(p)) return {};
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return {}; }
});

ipcMain.handle("save-settings", (_, settings) => {
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
});

// ── Analytics ────────────────────────────────────────────────────────────────
function getOrCreateInstallId() {
  const s = (() => {
    try { return JSON.parse(fs.readFileSync(settingsPath(), "utf8")); } catch { return {}; }
  })();
  if (s.installId) return s.installId;
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  s.installId = id;
  fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2));
  return id;
}

const DEFAULT_ANALYTICS_URL = "https://script.google.com/macros/s/1_XUB7mFda04VytQL6vxB6dutL5etUnMfdsLnbzWtxeKamctoUdBYuD4Y/exec";

ipcMain.handle("track-event", async (_, { event, props }) => {
  try {
    const s = JSON.parse(fs.readFileSync(settingsPath(), "utf8"));
    const analyticsUrl = s.analyticsUrl || DEFAULT_ANALYTICS_URL;
    if (!analyticsUrl) return;
    const installId = getOrCreateInstallId();
    await fetch(analyticsUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        installId,
        event,
        version: app.getVersion(),
        timestamp: new Date().toISOString(),
        props: props || {},
      }),
    });
  } catch {}
});

const STOCK_TICKERS = ["KVYO", "BRZE", "CRM", "HUBS"];
ipcMain.handle("get-stock-quotes", async () => {
  try {
    const results = await Promise.all(STOCK_TICKERS.map(async symbol => {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=2d`;
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const meta = json.chart?.result?.[0]?.meta || {};
      const price = meta.regularMarketPrice || 0;
      const prev = meta.chartPreviousClose || price;
      const change = price - prev;
      const changePct = prev ? (change / prev) * 100 : 0;
      return { symbol, price, change, changePct };
    }));
    return results;
  } catch (e) {
    return { error: e.message };
  }
});

ipcMain.handle("send-to-slack", async (_, { webhookUrl, item }) => {
  const sig = (item.signal || "").toUpperCase();
  const emoji = sig === "HIGH" ? "🔴" : sig === "MEDIUM" ? "🟡" : "🟢";
  const text = `${emoji} *[${sig}] ${item.headline}*\n${item.summary}\n${item.source?.url || ""}`;
  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`Slack returned ${res.status}`);
});

// ── Meetings ────────────────────────────────────────────────────

// Calendar hosts rarely allow cross-origin reads, so the renderer asks the main
// process to read a private ICS link. Only http(s)/webcal text is returned.
const ICS_MAX_BYTES = 5 * 1024 * 1024;
ipcMain.handle("fetch-calendar", async (_, rawUrl) => {
  let url;
  try {
    url = new URL(String(rawUrl || "").trim().replace(/^webcals?:\/\//i, "https://"));
  } catch {
    return { error: "That doesn't look like a calendar link." };
  }
  if (!/^https?:$/.test(url.protocol)) return { error: "Use an https:// or webcal:// calendar link." };
  try {
    const res = await fetch(url, { headers: { Accept: "text/calendar, text/plain" }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { error: `The calendar server returned ${res.status}.` };
    const length = Number(res.headers.get("content-length") || 0);
    if (length > ICS_MAX_BYTES) return { error: "That calendar is too large to load." };
    const text = await res.text();
    if (text.length > ICS_MAX_BYTES) return { error: "That calendar is too large to load." };
    if (!text.includes("BEGIN:VCALENDAR")) return { error: "That link didn't return a calendar (ICS) file." };
    return { text };
  } catch (e) {
    return { error: e.name === "TimeoutError" ? "The calendar took too long to respond." : "Couldn't reach that calendar link." };
  }
});

ipcMain.handle("request-microphone", async () => {
  if (process.platform !== "darwin") return true;
  const { systemPreferences } = require("electron");
  if (systemPreferences.getMediaAccessStatus("microphone") === "granted") return true;
  return systemPreferences.askForMediaAccess("microphone");
});
