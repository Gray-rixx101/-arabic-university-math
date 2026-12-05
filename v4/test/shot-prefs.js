const path = require('path');
const { chromium } = require('playwright');
const src = require('fs').readFileSync(__dirname + '/e2e.js', 'utf8');
eval(src.slice(src.indexOf('const BASE'), src.indexOf('/* ---------- tiny harness')).replace(/^const /gm, 'var '));
(async () => {
  const browser = await chromium.launch();
  for (const [name, opt] of [['ok', {}], ['fail', { failText: { status: 429, message: 'You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, model: gemini-3.8-flash', st: 'RESOURCE_EXHAUSTED' } }]]) {
    const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1 });
    const log = []; await mockGemini(ctx, log, opt);
    const page = await ctx.newPage();
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill(KEY);
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await page.waitForFunction(() => /يعمل ✓|المفتاح مقبول/.test(document.body.innerText), null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const card = page.locator('.card').filter({ hasText: 'مفتاح Gemini الخاص بك' }).first();
    await card.screenshot({ path: `shots/prefs-${name}.png` });
    console.log(name, (await page.locator('p.status').first().innerText()).slice(0, 300));
    await ctx.close();
  }
  await browser.close();
})();
