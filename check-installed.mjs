import { _electron as electron } from 'playwright-core';
const SHOTS = '/private/tmp/claude-503/-Users-parushi-Downloads-snippet/69851281-537c-46fd-837c-9ef64a827999/scratchpad/shots';

const app = await electron.launch({
  executablePath: '/Applications/PM Snippet Vault.app/Contents/MacOS/PM Snippet Vault',
  timeout: 25_000
});

const errors = [];
const win = app.windows()[0];
win.on('console', msg => { if (msg.type() === 'error') errors.push('WIDGET: ' + msg.text()); });
win.on('pageerror', e => errors.push('WIDGET ERR: ' + e.message));

await new Promise(r => setTimeout(r, 4000));
await win.screenshot({ path: `${SHOTS}/installed-widget.png` });
console.log('widget shot');

// Click FAB → should open sidebar
await win.evaluate(() => document.querySelector('.fab')?.click());
await new Promise(r => setTimeout(r, 2500));

const wins = app.windows();
console.log('Windows:', wins.length);
const sidebar = wins.find(w => w !== win);

if (sidebar) {
  sidebar.on('console', msg => { if (msg.type() === 'error') errors.push('SIDEBAR: ' + msg.text()); });
  sidebar.on('pageerror', e => errors.push('SIDEBAR ERR: ' + e.message));

  await sidebar.screenshot({ path: `${SHOTS}/installed-sidebar.png` });
  console.log('sidebar shot');

  await sidebar.evaluate(() => document.getElementById('feedViewBtn')?.click());
  await new Promise(r => setTimeout(r, 700));
  await sidebar.screenshot({ path: `${SHOTS}/installed-feed.png` });
  console.log('feed shot');

  // Switch to Saved tab
  await sidebar.evaluate(() => document.getElementById('feedTabSaved')?.click());
  await new Promise(r => setTimeout(r, 400));
  await sidebar.screenshot({ path: `${SHOTS}/installed-feed-saved.png` });
  console.log('saved tab shot');
} else {
  console.log('No sidebar window found');
}

await new Promise(r => setTimeout(r, 500));
console.log('Errors:', errors.length ? errors : 'none');
await app.close();
