import { _electron as electron } from 'playwright-core';

const APP_DIR = '/Users/parushi/Downloads/snippet/pm-snippet-desktop';
const electronBin = `${APP_DIR}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`;

const errors = [];
const logs = [];

const app = await electron.launch({
  executablePath: electronBin,
  args: [APP_DIR],
  timeout: 20_000
});

const win = app.windows()[0];
win.on('console', msg => {
  logs.push('WIDGET [' + msg.type() + ']: ' + msg.text());
  if (msg.type() === 'error') errors.push(msg.text());
});
win.on('pageerror', e => { errors.push('PAGEERR: ' + e.message); });

await new Promise(r => setTimeout(r, 4000));

// Click FAB to open sidebar
await win.evaluate(() => document.querySelector('.fab')?.click());
await new Promise(r => setTimeout(r, 3000));

const wins = app.windows();
console.log('Windows open:', wins.length);
for (const w of wins) {
  if (w !== win) {
    w.on('console', msg => {
      logs.push('SIDEBAR [' + msg.type() + ']: ' + msg.text());
      if (msg.type() === 'error') errors.push('SIDEBAR: ' + msg.text());
    });
    w.on('pageerror', e => errors.push('SIDEBAR PAGEERR: ' + e.message));
  }
}

await new Promise(r => setTimeout(r, 2000));

console.log('\n=== ALL LOGS ===');
logs.forEach(l => console.log(l));
console.log('\n=== ERRORS ===');
if (errors.length === 0) console.log('No errors!');
errors.forEach(e => console.log(' ✗', e));

await app.close();
