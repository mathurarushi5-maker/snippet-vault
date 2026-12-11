# PM Snippet Vault

**What it solves:** PMs retype the same links, ticket responses, and boilerplate
messages dozens of times a day across Jira, Slack, Confluence, and email. This
extension stores them once, organized by category, and inserts them directly
into whatever field you're typing in with one click — no app-switching, no
hunting through tabs for the roadmap link again.

**Why this isn't already solved by existing tooling:** Slack, Jira, and email
each have their own saved-reply/template features, but none of them work
*across* the others — a PM's day spans all of them. This is a single vault
that follows you between tools, syncs across your devices, and can be
exported/shared with teammates.

## Setup

### Local UI preview

From the project directory, run `python3 -m http.server 4174 --bind 127.0.0.1`
and open `http://127.0.0.1:4174/sidebar.html`. Reload after source edits.
This previews the desktop sidebar UI only; Electron integrations, feed fetching,
and desktop window controls require the desktop app (`npm start`).
Snippet storage in the browser preview is separate from the desktop app.

### Chrome extension

1. Open `chrome://extensions` in Chrome (or `edge://extensions` in Edge).
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Pin the extension to your toolbar for quick access.

No accounts, no API keys, no backend — everything is stored locally via
`chrome.storage.sync`, which also means it syncs across your own
Chrome-signed-in devices automatically.

## Usage

**Toolbar popup** (full management — add/edit/delete snippets and categories):
1. Click into any field on any page (a Jira comment box, a Slack message,
   a Gmail compose window, a Confluence doc).
2. Click the extension icon in your toolbar.
3. Pick a category tab (Links / Tickets / Messages / Videos, or your own).
4. Click **Insert** on a snippet — it drops into the field at your cursor.
   If a snippet has a `{placeholder}` (e.g. `{ticket_id}`), you'll get a
   quick prompt to fill it in first.
5. Click **Copy** instead if you'd rather paste it yourself, or if insertion
   doesn't work on a particular site.
6. Click **Edit** on any snippet to update it in place, or **Delete** to
   remove it.
7. Click **+ Add snippet** to create a new one, or **+ Category** to add a
   new category. Click the small **×** on a tab to delete that category
   (you always need at least one).

**Floating button** (same capabilities, no toolbar click needed):
A small dark circle with an amber dot sits in the bottom-right corner of
every page. Click a field, click the floating button, and you get the same
categories, snippets, and add/edit/delete controls as the toolbar popup —
just without leaving the page or reaching for the toolbar. It reads and
writes the same storage, so anything you change in either place shows up
in both.

## What it doesn't do yet

- **No export/import between teammates yet** (planned — this is the piece that
  turns it from a personal tool into something the team shares).
- **Insertion coverage:** tested against standard `<input>`/`<textarea>` fields and
  `contenteditable` regions (Slack web, Gmail, Confluence). Some sites with
  unusual custom editors may not accept direct insertion — Copy is the
  fallback there, and the extension falls back to clipboard automatically
  if direct insertion fails.
- **No AI personalization of snippets yet** (e.g. auto-adjusting tone for a
  customer vs. a teammate) — cut from the initial build to keep the core
  loop reliable; a natural next step.
- **No capture-from-page yet.** Right now the vault only pushes snippets
  *into* pages. Letting a PM highlight text on a live page (a Slack thread,
  a customer email) and save it straight into a category — instead of
  retyping it into the Add Snippet form — is the highest-value next feature.
- **Floating button's placeholder fill uses a plain browser prompt**, not the
  nicer inline form the toolbar popup has. Fine functionally, worth
  upgrading to match if there's time.
- **Category rename isn't supported** — you can add or delete a category,
  but not rename one in place yet.

## Demo script

Open a real Jira ticket, a Slack message box, and an email draft. Using the
floating button on each page (no toolbar clicks needed), insert a link into
one, a filled-in ticket template into another, and a boilerplate message
into the third — without retyping anything, and without leaving the page.
