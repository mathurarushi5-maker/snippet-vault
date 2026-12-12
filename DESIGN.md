# Signal Vault design

## Direction

A working index of reusable words: a quiet desk, not a dashboard. Product
managers use this alongside conversations and documents, so the default is a
light, low-distraction workspace. A user-selected dark theme preserves the same
hierarchy.

## Visual system

- Palette: porcelain & cobalt. Base `#f5f7fa`, rail `#eaeef4`, ink `#202a3a`.
- Accent: cobalt `#315bce` with white text (`--on-accent`); reserved for
  creation and selected navigation. Dark theme uses slate `#161b24` with
  cobalt `#7c9cf0` and dark on-accent text.
- Secondary text: `#5b6577`; rules: `#d8dee8`.
- Display: Iowan / Palatino / Georgia; text: the system UI stack.
- Shapes: 5px control corners, thin rules, flat surfaces. No card shadows in the
  workspace; the floating companion retains a small neutral elevation shadow.
- Icons: custom 24px monoline SVGs, 1.5px strokes. No emoji navigation.
- Motion: mechanical and brief. 140ms ease-out control transitions; copy
  confirms with a ticked button and a single row wash; insight bars rise once
  on load. Reduced motion removes all of it; nothing animates continuously.
- Hues: six semantic tones (`--hue-cobalt #315bce`, `--hue-teal #138377`,
  `--hue-saffron #c7880c`, `--hue-coral #d4573a`, `--hue-plum #8a4dbf`,
  `--hue-moss #4d8a2c`), lifted for dark. Cobalt still owns actions; the others
  carry meaning only:
  - Categories cycle through them (`CATEGORY_COLORS`): entry spines, filter
    pills, shelf spines. Feed categories hash to a stable tone.
  - Views: Snippets cobalt, Feed coral, Meetings teal on the active nav item.
  - Charts: rhythm ramps teal to cobalt, today in coral; the dial colours hours
    by daypart (night cobalt, morning saffron, afternoon coral, evening plum).
  - Meetings: each series and person hashes to a tone (ticket edge, prep sheet
    cap, record date, monogram). Day load reads moss / saffron / coral at
    3h / 5h. Markers: decision cobalt, action teal, question plum, note
    saffron; recording coral.
- Tints use `color-mix` with `--tone-mix` (10% light, 16% dark). Tone text is
  mixed toward ink (55-60%) to keep 4.5:1 contrast.
- Fill tokens: `{placeholders}` in previews render as cobalt-tinted tokens.

## Insights

Three small drawn charts sit above the ledger, all from local copy history
(`copyLog`, seeded once from existing snippet stats, 90 days kept):

- Shelf: one book spine per category; height grows with copies. Clicking a
  spine searches that category's most copied snippet.
- Rhythm: 14-day copy line on a ruled baseline.
- Dial: 24-hour clock of copies; the centre names the peak hour.

Insights hide in the feed, in compact mode, and on short windows; below 600px
only the shelf remains. Empty history shows quiet zero states, never sample
data.

## Quick copy and density

⌘K / Ctrl+K opens a quick-copy palette: search, arrow keys, Enter to copy.
Snippets with placeholders open an inline fill step first; Esc steps back.
A compact toggle in the toolbar tightens rows and hides insights
(`sv-density`, applied before first paint).

## Meetings

`docs/meetings.js` and `docs/meetings.css` build the Meetings view from three
signature pieces: a week strip of day tiles with load bars, an hour rail of
tickets (dashed once past, accent when live), and a tape
player whose waveform carries lettered markers (D, A, ?, N). Marker kinds use
`--k-*` tokens; recording uses `--rec`. Motion uses `--mt-motion` and respects
reduced motion. The Sample data switch sits at the top right and routes reads
and writes to an in-memory store built by `docs/meetings-sample.js`; only the
switch preference (`sv-meetings-sample`) touches local storage.

## Composition

At 960px and above, a 216px navigation rail anchors the snippet ledger. Below
960px, navigation becomes a compact top bar. The primary task stays in the main
pane: search, category filters, ruled entries, and an inline creation form.
Activity is a secondary strip, not a set of hero metrics. The floating companion
uses the same palette, book-spine mark, and compact ruled entries.

## Implementation and content

`docs/workspace.css` and `docs/workspace-ui.js` are shared by the desktop full
view and hosted web app. `docs/companion.css` adapts the system to the launcher.
Use actual saved snippets and computed activity; never fabricate usage metrics
or overwrite local storage with demonstration data. Empty states explain the
next action. Native-only integrations are identified explicitly in the browser
preview.
