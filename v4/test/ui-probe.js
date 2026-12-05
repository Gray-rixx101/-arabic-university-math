// One real polish request through the built app, to see the answer rendered on screen. The key comes from the environment only.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } });
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:8765/fasaha/index.html#/polish');
  await page.evaluate(k => localStorage.setItem('fasaha.gkey', k), process.env.GKEY); await page.reload();
  const t0 = Date.now();
  await page.locator('textarea').fill('ابي منك تسوي لي الشغل بسرعة');
  await page.getByRole('button', { name: 'اصقل العبارة' }).click();
  await page.locator('.spin').first().waitFor({ timeout: 5000 }).catch(() => {});
  // the screen shows a ready-made example until the coach answers; wait for the spinner to end and the example note to go
  const ok = await page.waitForFunction(() => !document.querySelector('.spin') && !document.body.innerText.includes('مثال على النتيجة') && !!document.querySelector('.versions'), null, { timeout: 70000 }).then(() => true).catch(() => false);
  const txt = ok ? await page.locator('.versions').first().innerText() : await page.evaluate(() => [...document.querySelectorAll('.err,[role=alert]')].map(e => e.textContent).join(' | '));
  console.log(ok ? 'RENDERED' : 'NOT RENDERED', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  console.log(txt.replace(/\s+/g, ' ').slice(0, 260));
  await browser.close();
})();
