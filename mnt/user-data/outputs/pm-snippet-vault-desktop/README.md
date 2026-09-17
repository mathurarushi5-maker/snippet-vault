# PM Snippet Vault — Desktop Companion

An always-on-top floating widget that sits in the corner of your screen no
matter what application you're using — Slack desktop, Outlook desktop,
Word, anything. Click it, pick a snippet, it's copied to your clipboard,
paste it wherever you need it.

This is the companion to the **Chrome extension** version: the extension
gives you precise one-click *insertion* directly into browser-based tools
(Jira, Slack web, Gmail). This app gives you *reach* — visible everywhere,
copy-only, since there's no equivalent to "insert into the focused field"
outside a browser.

## Setup

You'll need [Node.js](https://nodejs.org) installed (you already have it if
`node -v` works in a terminal).

1. Open a terminal and `cd` into this folder.
2. Run:
   ```
   npm install
   ```
3. Run:
   ```
   npm start
   ```
4. A small dark circle with an amber dot should appear in the bottom-right
   corner of your screen, floating above everything.

To stop it, click the small ✕ in the panel header to close the panel, then
close the terminal window (Ctrl+C), or quit it from your system's app
switcher.

## Usage

1. Click the floating circle — a panel opens above it with your categories.
2. Click a category tab, then **Copy** on a snippet.
3. If the snippet has a `{placeholder}`, you'll get a quick prompt to fill
   it in first.
4. Click into whatever app/field you want the text in, and paste
   (Cmd+V / Ctrl+V).
5. Click **Edit** on a snippet to update it, or **Delete** to remove it.
6. Click **+ Add snippet** to create a new one, or the **+** next to the
   tabs to add a category. Click the small **×** on a tab to delete that
   category (you always need at least one).
7. Drag the header bar to reposition the widget anywhere on screen.

## What it doesn't do yet

- **Copy-only, no auto-insert.** Unlike the browser extension, this can't
  detect or write into a focused field in another app — that requires OS-level
  automation permissions (macOS Accessibility access, or equivalent on
  Windows) which is a real next step, not attempted here to keep this
  buildable and reliable in the time available.
- **Separate storage from the Chrome extension.** Snippets you add here
  don't automatically show up in the browser extension, and vice versa.
  Unifying them (e.g. via the same export/import JSON format planned for
  the extension) is the natural next step so you only maintain one vault.
- **Not packaged as an installable app yet.** Right now you run it from a
  terminal with `npm start` each time. Packaging it into a real
  double-click `.app`/`.exe` (via `electron-builder`) is the next step for
  something you'd actually keep running day to day.
- **The invisible window area around the fab still blocks clicks** to
  whatever's directly underneath it in that corner, even when collapsed —
  a known Electron limitation with transparent windows, worth being upfront
  about rather than discovering live.
- **Category rename isn't supported** — add or delete, not rename in place.

## Demo script

Launch it, drag it somewhere visible, open a native app (or anything that
isn't a browser tab), click into a field, click the floating widget, Copy
a snippet, paste it in. Contrast this with the Chrome extension's direct
insertion to make clear why both exist.
