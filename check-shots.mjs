import { _electron as electron } from 'playwright-core';
const APP_DIR = '/Users/parushi/Downloads/snippet/pm-snippet-desktop';
const electronBin = `${APP_DIR}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`;
const SHOTS = '/private/tmp/claude-503/-Users-parushi-Downloads-snippet/69851281-537c-46fd-837c-9ef64a827999/scratchpad/shots';

const app = await electron.launch({ executablePath: electronBin, args: [APP_DIR], timeout: 20_000 });
await new Promise(r => setTimeout(r, 3500));

const win = app.windows()[0];
await win.screenshot({ path: `${SHOTS}/widget.png` });
console.log('widget shot done');

// Click FAB → should open sidebar directly
await win.evaluate(() => document.querySelector('.fab')?.click());
await new Promise(r => setTimeout(r, 2500));

const sidebar = app.windows().find(w => w !== win);
if (sidebar) {
  await sidebar.screenshot({ path: `${SHOTS}/sidebar-snippets.png` });
  console.log('sidebar snippets shot done');

  // Switch to feed tab
  await sidebar.evaluate(() => document.getElementById('feedViewBtn')?.click());
  await new Promise(r => setTimeout(r, 600));
  await sidebar.screenshot({ path: `${SHOTS}/sidebar-feed.png` });
  console.log('sidebar feed shot done');
} else {
  console.log('ERROR: sidebar window not found');
}

await app.close();
