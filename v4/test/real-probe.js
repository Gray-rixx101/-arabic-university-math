// Runs the built app in Chromium against the REAL Gemini API (through the session proxy)
// with a dummy key, to see what a real browser does on each request path.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8765/fasaha/index.html';
const DUMMY = process.env.DUMMY || 'AIzaSy' + 'D'.repeat(33);
(async () => {
  const browser = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } });
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage();
  const net = [];
  page.on('requestfinished', async r => { if (/generativelanguage/.test(r.url()) && r.method() !== 'OPTIONS') { const res = await r.response(); let msg = ''; try { const j = await res.json(); const e = (Array.isArray(j) ? j[0] : j).error || {}; msg = (e.message || '').slice(0, 90); } catch {} let gc = ''; try { const b = r.postDataJSON(); gc = b && b.generationConfig ? ' gc=' + Object.keys(b.generationConfig).join(',') : ''; } catch {} net.push(`${r.method()} ${r.url().replace(/\?.*/, '').replace('https://generativelanguage.googleapis.com/v1beta', '')} -> ${res ? res.status() : '?'} ${msg}${gc}`); } });
  page.on('requestfailed', r => { if (/generativelanguage/.test(r.url())) net.push(`${r.method()} ${r.url()} FAILED ${r.failure() && r.failure().errorText}`); });
  page.on('console', m => { if (m.type() === 'error') net.push('console: ' + m.text().slice(0, 200)); });
  // 1) settings: save the dummy key and test it
  await page.goto(BASE + '#/prefs');
  await page.getByLabel('مفتاح Gemini').fill(DUMMY);
  await page.getByRole('button', { name: /احفظ المفتاح وجرّبه/ }).click();
  await page.waitForFunction(() => /المفتاح|تعذّر|متصل|رفضت|صلاحية|منطقتك/.test(document.querySelector('.card .status, [role=status]')?.textContent || document.body.innerText), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const st1 = await page.evaluate(() => [...document.querySelectorAll('.err')].map(e => e.textContent).join(' | '));
  console.log('PREFS TEST ->', st1);
  // 2) a real AI call: put the dummy key in storage directly, then polish a sentence
  await page.evaluate(k => localStorage.setItem('fasaha.gkey', k), DUMMY);
  await page.goto(BASE + '#/polish'); await page.reload();
  await page.locator('textarea').fill('ابي منك تسوي لي الشغل بسرعة');
  await page.getByRole('button', { name: 'اصقل العبارة' }).click();
  await page.waitForTimeout(8000);
  const st2 = await page.evaluate(() => [...document.querySelectorAll('.err, .status, [role=status], [role=alert]')].map(e => e.textContent.trim()).filter(Boolean).join(' | '));
  console.log('POLISH ->', st2);
  console.log(net.join('\n'));
  await browser.close();
})().catch(e => { console.error('PROBE ERROR', e); process.exit(1); });
