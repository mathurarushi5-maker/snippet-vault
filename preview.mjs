import { _electron as electron } from 'playwright-core';
import * as path from 'node:path';

const APP_DIR = '/Users/parushi/Downloads/snippet/pm-snippet-desktop';
const SHOT_DIR = '/private/tmp/claude-503/-Users-parushi-Downloads-snippet/69851281-537c-46fd-837c-9ef64a827999/scratchpad/shots';
const electronBin = path.join(APP_DIR, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');

const app = await electron.launch({ executablePath: electronBin, args: [APP_DIR], timeout: 30_000 });
await new Promise(r => setTimeout(r, 3500));
const win = app.windows()[0];

// Widget
await win.screenshot({ path: path.join(SHOT_DIR, 'final-widget.png') });
console.log('shot: final-widget');

// Open sidebar → snippets tab
await win.evaluate(() => document.querySelector('.fab')?.click());
await new Promise(r => setTimeout(r, 1500));
await win.evaluate(() => document.querySelector('#expandBtn')?.click());
await new Promise(r => setTimeout(r, 3500));
const sidebar = app.windows().find(w => w.url().includes('sidebar'));

await sidebar.screenshot({ path: path.join(SHOT_DIR, 'final-snippets.png') });
console.log('shot: final-snippets');

// Feed tab
await sidebar.evaluate(() => document.querySelector('#feedViewBtn')?.click());
await new Promise(r => setTimeout(r, 700));
await sidebar.screenshot({ path: path.join(SHOT_DIR, 'final-feed.png') });
console.log('shot: final-feed');

// Settings panel
await sidebar.evaluate(() => document.querySelector('#settingsBtn')?.click());
await new Promise(r => setTimeout(r, 400));
await sidebar.screenshot({ path: path.join(SHOT_DIR, 'final-settings.png') });
console.log('shot: final-settings');

await app.close();
