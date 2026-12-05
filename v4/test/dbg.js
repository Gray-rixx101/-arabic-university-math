const { chromium } = require('playwright');
const path = require('path');
const src = require('fs').readFileSync(__dirname + '/e2e.js', 'utf8');
// reuse the mock and data from e2e.js without running its tests
eval(src.slice(src.indexOf('const BASE'), src.indexOf('/* ---------- tiny harness')).replace(/^const /gm, 'var '));
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const log = []; await mockGemini(ctx, log, { rejectSchema: true, quotaModels: ['gemini-flash-latest'] });
  await ctx.addInitScript(k => localStorage.setItem('fasaha.gkey', k), KEY);
  const page = await ctx.newPage(); page.on('pageerror', e => console.log('PAGEERROR', e.message));
  await page.goto(BASE + '#/polish');
  console.log('static match before click:', await page.evaluate(t => document.body.innerText.includes(t), OUT.polish.fusha.slice(0, 20)));
  await page.locator('textarea').fill('ابي منك تسوي لي الشغل بسرعة');
  await page.getByRole('button', { name: 'اصقل العبارة' }).click();
  await page.waitForTimeout(4000);
  console.log(log.filter(r => r.method === 'POST').map(r => r.model + (r.body.generationConfig && r.body.generationConfig.responseJsonSchema ? '+schema' : '') + (r.body.generationConfig && r.body.generationConfig.thinkingConfig ? '+think' : '')).join(' > '));
  console.log((await page.evaluate(() => document.querySelector('main, #view, body').innerText)).slice(0, 700));
  await browser.close();
})();
