// Smoke test: open every screen, collect errors and stray "null/undefined/NaN" text, take screenshots.
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765/fasaha/index.html';
const SHOTS = path.join(__dirname, 'shots');
const routes = ['home', 'journey', 'level/1', 'level/6', 'ex/1.1.1', 'ex/1.1.2', 'ex/3.2.1', 'ex/3.5.1', 'ex/6.1.1', 'studio', 'calib',
  'boot', 'boot/1', 'boot/1/1', 'boot/1/2', 'boot/3/2', 'boot/5/8', 'boot/7/6', 'boot/9/3', 'lab', 'talk', 'talk/majlis', 'polish', 'library', 'progress', 'science', 'prefs'];
(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const wav = path.join(__dirname, '..', '..', 'test', 'voice.wav');
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--autoplay-policy=no-user-gesture-required'] });
  const out = {};
  for (const [label, vp] of [['ipad', { width: 1180, height: 820 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport: vp, permissions: ['microphone'], deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errs.push('console: ' + m.text()); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto(BASE);
    await page.waitForTimeout(700);
    const bad = [];
    for (const r of routes) {
      await page.evaluate(h => { location.hash = '#/' + h; }, r);
      await page.waitForTimeout(r.startsWith('ex/') || r === 'studio' ? 900 : 450);
      const t = await page.evaluate(() => ({ text: document.querySelector('#view').innerText, ttl: document.querySelector('#ttl').textContent, kids: document.querySelector('#view').children.length }));
      if (/\bnull\b|\bundefined\b|NaN|\[object/.test(t.text)) bad.push(r + ': ' + (t.text.match(/.{0,30}(null|undefined|NaN|\[object).{0,30}/) || [''])[0]);
      if (!t.kids || /تعذّر فتح هذه الصفحة/.test(t.text)) bad.push(r + ': render failed');
      if (label === 'ipad' && ['home', 'journey', 'ex/1.1.2', 'studio', 'boot', 'boot/1/1', 'lab', 'talk', 'prefs', 'progress', 'polish'].includes(r)) await page.screenshot({ path: path.join(SHOTS, `${label}-${r.replace(/\//g, '_')}.png`) });
      if (label === 'phone' && ['home', 'ex/1.1.2', 'talk/majlis', 'boot/9/3'].includes(r)) await page.screenshot({ path: path.join(SHOTS, `${label}-${r.replace(/\//g, '_')}.png`) });
    }
    out[label] = { errs, bad };
    await ctx.close();
  }
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
