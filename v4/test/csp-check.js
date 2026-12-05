// Loads the installable build with its CSP, walks key screens, records any CSP violations and checks the service worker.
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765/fasaha/index.html';
(async () => {
  const wav = path.join(__dirname, '..', '..', 'test', 'voice.wav');
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, permissions: ['microphone'] });
  await ctx.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
  await page.goto(BASE); await page.waitForTimeout(1500);
  for (const r of ['studio', 'lab', 'talk/majlis', 'ex/1.1.2', 'progress', 'prefs', 'home']) { await page.evaluate(h => { location.hash = '#/' + h; }, r); await page.waitForTimeout(800); }
  // record a short take in the studio to exercise mic, encoder, blob audio and IndexedDB under the policy
  await page.evaluate(() => { location.hash = '#/studio'; }); await page.waitForTimeout(900);
  const rec = page.locator('button.recbig').first();
  let recorded = false;
  if (await rec.count()) { await rec.click(); await page.waitForTimeout(2500); await rec.click(); await page.waitForTimeout(2500); recorded = true; }
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return r ? r.scope + ' active=' + !!(r.active || r.waiting || r.installing) : 'none'; });
  const res = await page.evaluate(() => ({ csp: window.__csp, results: document.body.innerText.includes('اسمع تسجيلك'), status: [...document.querySelectorAll('p.status')].map(p => p.textContent).join(' | ') }));
  console.log(JSON.stringify({ sw, recorded, resultsShown: res.results, status: res.status, cspViolations: res.csp, errs }, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
