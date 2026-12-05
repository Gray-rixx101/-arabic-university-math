// the iOS wrapper sets window.fasahaNative before the page runs: install hints must disappear
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8765/fasaha/index.html';
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const native of [false, true]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    p.on('pageerror', e => errs.push(String(e)));
    if (native) await p.addInitScript(() => { window.fasahaNative = Object.freeze({ platform: 'ios', version: 'test' }); });
    await p.goto(BASE + '#/'); await p.waitForSelector('#tabbar button, #tabbar a');
    const installLink = await p.locator('a.link', { hasText: 'ثبّته على جهازك' }).count();
    await p.goto(BASE + '#/prefs'); await p.waitForTimeout(600);
    const note = await p.locator('p.note', { hasText: 'التطبيق مثبّت على جهازك' }).count();
    console.log(native ? 'native ' : 'browser', { installLink, installedNote: note });
    if (native && (installLink !== 0 || note !== 1)) { console.log('FAIL'); process.exitCode = 1; }
    if (!native && installLink !== 1) { console.log('FAIL'); process.exitCode = 1; }
    await p.close();
  }
  console.log(errs.length ? 'PAGE ERRORS ' + errs.join(' | ') : 'no page errors'); if (errs.length) process.exitCode = 1;
  await b.close();
})();
