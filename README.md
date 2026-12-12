# Signal Vault

A floating, always-on-top workspace for product managers. It keeps the links,
replies and boilerplate you retype every day one click away, brings a short
daily digest of the signals you follow, and gives every meeting a calendar,
notes, recording and a searchable record.

It runs as a macOS desktop app (Electron) and as a static web app in `docs/`.
Everything is stored on your device. There are no accounts and no backend.

## What's inside

**Snippets**
- Save snippets by category (Links, Tickets, Messages, Meetings, or your own)
  and copy them in one click. `{placeholders}` prompt for values first.
- **⌘K / Ctrl+K** opens quick copy: type, arrow keys, Enter.
- Pin favourites, switch to compact rows, and press `/` to search.
- Insight charts above the list: a category shelf, a 14-day copy rhythm and an
  hour-of-day dial.

**Feed** (desktop)
- A daily digest pulled from live RSS sources and summarised by Claude, with
  signal levels, save-for-later, notes and Send to Slack.
- Competitor stock quotes.

**Meetings**
- Connect an ICS calendar (URL or file) to see your week, today's timeline and
  a prep sheet with attendees, agenda and carried-over actions.
- Turn **Record this meeting** on per event. Mark decisions, actions and
  questions as you go; recordings play back with markers on the waveform.
- Each meeting keeps Summary, Transcript and Notes tabs, and search covers all
  of them.
- The **Sample data** switch shows a sample week. It's held in memory only and
  never saved.

## Run it

### Desktop app

```sh
npm install
npm start          # run in development
npm run dist       # build a macOS .dmg into dist/
```

The Feed digest uses the `claude` CLI if it is installed and logged in.
Otherwise it uses an API key from a `.env` file in the project root:

```sh
ANTHROPIC_API_KEY=your-key
```

`.env` is ignored by git. Recording asks for microphone access the first time
you turn it on.

### Web app

`docs/index.html` is a self-contained build of the workspace (snippets and
meetings) that can be served from GitHub Pages using the `docs/` folder. Live
digests and stock quotes need the desktop app.

### Local UI preview

```sh
python3 -m http.server 4174 --bind 127.0.0.1
```

Open `http://127.0.0.1:4174/sidebar.html` and reload after edits. This previews
the desktop UI only, with browser storage that is separate from the desktop
app.

## Project layout

| Path | What it is |
|---|---|
| `main.js`, `preload.js` | Electron main process, windows, IPC, digest and calendar fetching |
| `index.html`, `renderer.js` | Floating companion launcher |
| `sidebar.html`, `sidebar.js` | Full workspace: snippets, feed, meetings |
| `docs/index.html` | Hosted web app |
| `docs/workspace.css`, `docs/workspace-ui.js` | Shared visual system and insight charts |
| `docs/meetings.js`, `docs/meetings.css`, `docs/meetings-sample.js` | Meetings module and sample week |
| `docs/companion.css` | Companion launcher styles |
| `DESIGN.md` | Design conventions: palette, type, shape, motion |

## Design

Porcelain base, ink type and a cobalt accent for actions, with six semantic
hues (cobalt, teal, saffron, coral, plum, moss) for categories, views, charts
and meeting series. Serif display type, system UI text, monoline icons, flat
surfaces and brief mechanical motion that respects reduced-motion settings.
Light and dark themes. See [DESIGN.md](DESIGN.md).

## Not there yet

- Recording captures the microphone only (not system audio from the call).
- Automatic transcription and meeting summaries are not connected; the sample
  week shows how they will look.
- A live recording does not survive an app reload.
- No sharing or export of snippets between teammates yet.
