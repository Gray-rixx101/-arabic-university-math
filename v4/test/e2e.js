// End-to-end tests for فصاحة v4 (installable build), with a fake microphone and a mocked Gemini API.
// Each test runs in a fresh browser context, so nothing leaks between tests.
// Run: NODE_PATH=$(npm root -g) node e2e.js   (local server on :8765 serving ../../site)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:8765/fasaha/index.html';
const WAV = path.join(__dirname, '..', '..', 'test', 'voice.wav');
const KEY = 'AIzaTEST_' + 'k'.repeat(30);          // fake key with a valid shape
const WRONG = 'AIzaWRONG_' + 'w'.repeat(30);
const AQKEY = 'AQ.Fake00' + 'q'.repeat(40) + '-_x';   // fake key in the new AI Studio format (AQ.…)
const AQBAD = 'AQ.Fake00' + 'z'.repeat(43);

/* ---------- mocked Gemini answers, shaped like the real schemas ---------- */
const OUT = {
  polish: { white: 'لو سمحت، أبيك تخلّص لي الشغل بأسرع وقت تقدر عليه.', fusha: 'لو تكرّمتَ، أرجو أن تُنجز لي هذا العمل في أقرب وقت.', formal: 'أستأذنك في أن تتولّى إنجاز هذا العمل على وجه السرعة.', changes: [{ from: 'ابي منك', to: 'أرجو منك', why: 'الرجاء ألطف من الأمر' }, { from: 'بسرعة', to: 'في أقرب وقت', why: 'يصف الظرف لا الضغط' }], delivery: 'ابدأ بنبرة دافئة واضغط على «أرجو».', paced: 'لو [تكرّمتَ] | أرجو أن تُنجز لي هذا العمل || في أقرب وقت.' },
  turn: { heard: 'الحمد لله بخير', reply: 'الحمد لله على سلامتك يا ولدي. وكيف حال الوالدة؟', feedback: { good: 'بدأت بالحمد وهذا لائق.', improve: 'اسأل سؤال متابعة.', better: 'الحمد لله بخير، وأنت يا عم كيف صحتك؟' }, flags: { asked_question: false, too_long: false, fillers: 0 }, scores: { clarity: 80, politeness: 90, engagement: 60, eloquence: 70 } },
  report: { summary: 'محادثة لطيفة وواضحة.', strengths: ['تحية لائقة'], improve: ['أسئلة متابعة أكثر'], phrases: [{ from: 'بخير', to: 'بخير ولله الحمد' }], next: 'ثلاثة أسئلة متابعة في المحادثة القادمة.', scores: { clarity: 80, politeness: 92, engagement: 64, eloquence: 72 } },
  coach: { heard: '', strength: 'صوتك ثابت وواضح في أول الجملة.', notes: [{ issue: 'النبرة مسطّحة', why: 'تلوين قليل', drill: 'سُلّم «مرحبًا» ثلاث طبقات' }], pron: [], target: 'مدى نبرة ٥ أنصاف نغمات', scores: { clarity: 78, intonation: 55, pace: 70, confidence: 74, fusha: 80 } },
  imit: { similarity: 72, intonation: 'صعد النموذج في آخر الجملة وأنت هبطت.', stress: 'ضغط النموذج على الكلمة الثانية.', rhythm: 'إيقاعك أسرع قليلًا.', pronunciation: '', tip: 'ارفع نبرتك في آخر الجملة كما فعل النموذج.', drill: 'كرر الجملة ثلاث مرات ببطء.' },
  prep: { paced: 'الكلمة الطيبة | مفتاح [القلوب].', tips: 'تمهّل.' },
  bootrep: { summary: 'تحسّن واضح.', wins: [], focus: [], habit: 'دقيقتان يوميًا.' }
};
function pcmB64(secs = 2, rate = 24000) { const n = Math.round(secs * rate), b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 200 * i / rate) * 7000), i * 2); return b.toString('base64'); }

/* top-level keys of the JSON shape written into a prompt (used when the schema setting was dropped) */
function topKeys(s) {
  const i = s.lastIndexOf('بهذا الشكل'); if (i < 0) return [];
  const t = s.slice(s.indexOf('{', i)), keys = []; let d = 0, m;
  const re = /"((?:[^"\\]|\\.)*)"\s*(:)?|[{}\[\]]/g;
  while ((m = re.exec(t))) {
    if (m[0][0] === '"') { if (m[2] && d === 1) keys.push(m[1]); continue; }
    if (m[0] === '{' || m[0] === '[') d++; else { d--; if (d === 0) break; }
  }
  return keys;
}
async function mockGemini(ctx, log, opt = {}) {
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route('https://generativelanguage.googleapis.com/**', async route => {
    const req = route.request(), url = req.url(), hdr = await req.allHeaders();
    let body = null; try { body = req.postDataJSON(); } catch {}
    const model = (url.match(/models\/([^:?]+):/) || [])[1] || (body && body.model) || '';
    log.push({ url, method: req.method(), key: hdr['x-goog-api-key'], body, model });
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    const err = (status, message, st, arr) => { const e = { error: { code: status, message, status: st } }; return json(status, arr ? [e] : e); };
    const k = hdr['x-goog-api-key'];
    // like Google: an AQ. key it will not take comes back as 401 ACCESS_TOKEN_TYPE_UNSUPPORTED; AQ. keys also get it on retired models
    const aq401 = () => json(401, { error: { code: 401, message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'ACCESS_TOKEN_TYPE_UNSUPPORTED', metadata: { service: 'generativelanguage.googleapis.com' } }] } });
    if (/^AQ\./.test(k || '') && k !== AQKEY) return aq401();
    if (k === AQKEY && ((opt.aqNoList && /\/models\?/.test(url)) || (opt.aqRetired && opt.aqRetired.includes(model)))) return aq401();
    if (k !== KEY && k !== AQKEY) return json(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } });
    if (/\/models\?/.test(url)) return json(200, { models: (opt.models || ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'text-embedding-005']).map(id => ({ name: 'models/' + id, displayName: id })) });
    if (/\/interactions$/.test(url)) { // only model voices use this route; real errors here come wrapped in an array
      if (opt.interactFail) return err(400, 'Request contains an invalid argument.', 'INVALID_ARGUMENT', true);
      return json(200, { id: 'i-tts', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/L16;codec=pcm;rate=24000', data: pcmB64() }] }] });
    }
    if (/:generateContent$/.test(url)) {
      const gc = body.generationConfig || {};
      if (gc.responseModalities) return json(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcmB64() } }] }, finishReason: 'STOP' }] });
      if (opt.abortText) return route.abort('failed');
      if (opt.busyModels && opt.busyModels.includes(model)) return err(503, 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.', 'UNAVAILABLE');
      if (opt.failText) return err(opt.failText.status, opt.failText.message, opt.failText.st);
      if (opt.quotaModels && opt.quotaModels.includes(model)) return err(429, 'You exceeded your current quota. Quota exceeded for metric: generate_content_free_tier_requests, limit: 20', 'RESOURCE_EXHAUSTED');
      if (opt.rejectSchema && gc.responseJsonSchema) return err(400, 'Invalid JSON payload received. Unknown name "responseJsonSchema" at \'generation_config\': Cannot find field.', 'INVALID_ARGUMENT');
      if (opt.rejectThinking && gc.thinkingConfig) return err(400, 'Thinking level is not supported for this model.', 'INVALID_ARGUMENT');
      const props = gc.responseJsonSchema ? Object.keys(gc.responseJsonSchema.properties || {}) : topKeys((body.contents[0].parts[0] || {}).text || '');
      const has = k => props.includes(k);
      const out = has('white') ? OUT.polish : has('reply') ? OUT.turn : has('phrases') ? OUT.report : has('similarity') ? OUT.imit : has('strength') ? OUT.coach : has('wins') ? OUT.bootrep : has('tips') ? OUT.prep : null;
      return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: out ? JSON.stringify(out) : 'جاهز' }] }, finishReason: 'STOP' }] });
    }
    return err(404, 'not found', 'NOT_FOUND');
  });
}

/* ---------- tiny harness ---------- */
let browser;
const results = [];
async function newCtx({ key = true, viewport = { width: 1180, height: 820 }, opt } = {}) {
  const ctx = await browser.newContext({ viewport, permissions: ['microphone'], acceptDownloads: true });
  const log = [], errs = [];
  await mockGemini(ctx, log, opt);
  if (key) await ctx.addInitScript(k => { try { if (!localStorage.getItem('fasaha.gkey') && !sessionStorage.getItem('fasaha.noseed')) localStorage.setItem('fasaha.gkey', k); } catch {} }, KEY);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  return { ctx, page, log, errs };
}
async function test(name, fn) {
  const t0 = Date.now(); let env = null;
  try { env = await fn(); if (env && env.errs && env.errs.length) throw new Error('page errors: ' + env.errs.join(' | ')); results.push({ name, ok: true, s: ((Date.now() - t0) / 1000).toFixed(1) }); }
  catch (e) { results.push({ name, ok: false, s: ((Date.now() - t0) / 1000).toFixed(1), err: String((e && e.message) || e).split('\n')[0].slice(0, 300) }); }
  finally { if (env && env.ctx) await env.ctx.close().catch(() => {}); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const go = (page, r) => page.evaluate(h => { location.hash = '#/' + h; }, r);
const prog = page => page.evaluate(() => JSON.parse(localStorage.getItem('fasaha.v2') || 'null'));
const waitText = (page, t, timeout = 15000) => page.getByText(t, { exact: false }).first().waitFor({ state: 'visible', timeout });

(async () => {
  browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + WAV, '--autoplay-policy=no-user-gesture-required'] });

  await test('Key: a wrong key is rejected with a clear message and is not kept', async () => {
    const env = await newCtx({ key: false }); const { page } = env;
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill(WRONG);
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await waitText(page, 'رفض Google المفتاح');
    const kept = await page.evaluate(() => localStorage.getItem('fasaha.gkey') || sessionStorage.getItem('fasaha.gkey'));
    assert(!kept, 'wrong key was kept in storage');
    assert(await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).isVisible(), 'key form not shown again');
    return env;
  });

  await test('Key: saving a valid key connects, sends it only in a header, and masks it on screen', async () => {
    const env = await newCtx({ key: false }); const { page, log } = env;
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill(KEY);
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await waitText(page, 'يعمل ✓'); await waitText(page, 'ردّ المدرّب');
    assert(await page.evaluate(k => localStorage.getItem('fasaha.gkey') === k, KEY), 'key not remembered on device');
    assert(log.length && log.every(r => r.key === KEY && !/[?&]key=/.test(r.url)), 'key missing from header or present in URL');
    const text = await page.evaluate(() => document.body.innerText);
    assert(!text.includes(KEY) && text.includes(KEY.slice(-4)), 'key shown unmasked or mask missing');
    await waitText(page, 'نموذج المدرّب');
    return env;
  });

  await test('Backup export never contains the key', async () => {
    const env = await newCtx(); const { page } = env;
    await page.goto(BASE + '#/prefs');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.getByRole('button', { name: 'صدّر نسخة احتياطية' }).click()]);
    const txt = fs.readFileSync(await dl.path(), 'utf8');
    assert(txt.includes('"app":"fasaha"'), 'not a fasaha backup');
    assert(!txt.includes(KEY) && !txt.includes('gkey'), 'backup contains the key');
    return env;
  });

  await test('Polish: three versions, changes and practice text; learner text is fenced and not stored', async () => {
    const env = await newCtx(); const { page, log } = env;
    await page.goto(BASE + '#/polish');
    await page.locator('textarea').fill('ابي منك تسوي لي الشغل بسرعة');
    await page.getByRole('button', { name: 'اصقل العبارة' }).click();
    await waitText(page, OUT.polish.fusha);   // the full mock text; the screen's built-in sample starts the same way
    await waitText(page, OUT.polish.formal);
    await waitText(page, 'أرجو منك');
    const req = log.find(r => /generateContent$/.test(r.url) && r.body.generationConfig && r.body.generationConfig.responseJsonSchema);
    assert(req && req.body.generationConfig.responseJsonSchema.properties.white, 'output schema not sent');
    assert(/<user_text>[\s\S]*ابي منك[\s\S]*<\/user_text>/.test(req.body.contents[0].parts[0].text), 'learner text not fenced');
    assert(!log.some(r => /interactions$/.test(r.url)), 'text went to the interactions route');
    return env;
  });

  await test('Polish: a rate limit shows the quota message, not a crash', async () => {
    const env = await newCtx({ opt: { failText: { status: 429, message: 'Resource has been exhausted (e.g. check quota).', st: 'RESOURCE_EXHAUSTED' } } }); const { page } = env;
    await page.goto(BASE + '#/polish');
    await page.locator('textarea').fill('شكرًا لك');
    await page.getByRole('button', { name: 'اصقل العبارة' }).click();
    await waitText(page, 'بلغت حد الاستعمال المجاني'); await waitText(page, '(HTTP 429)');
    return env;
  });

  await test('Resilience: a refused schema is dropped, and a model at its quota hands over to the next', async () => {
    const env = await newCtx({ opt: { rejectSchema: true, quotaModels: ['gemini-flash-latest'] } }); const { page, log } = env;
    await page.goto(BASE + '#/polish');
    await page.locator('textarea').fill('ابي منك تسوي لي الشغل بسرعة');
    await page.getByRole('button', { name: 'اصقل العبارة' }).click();
    await waitText(page, OUT.polish.fusha);   // the full mock text; the screen's built-in sample starts the same way
    const seq = log.filter(r => /generateContent$/.test(r.url)).map(r => r.model + (r.body.generationConfig.responseJsonSchema ? '+schema' : ''));
    const nx = (seq[2] || '');  // the next model in line takes over, first with the schema setting, then without it
    assert(seq[0] === 'gemini-flash-latest+schema' && nx && nx !== 'gemini-flash-latest' && seq[1] === nx + '+schema' && seq.length === 3, 'unexpected sequence: ' + seq.join(' > '));
    assert(seq.length <= 4, 'too many requests: ' + seq.join(' > '));
    return env;
  });

  await test('Resilience: a model that refuses the thinking setting is asked again without it', async () => {
    const env = await newCtx({ opt: { rejectThinking: true } }); const { page, log } = env;
    await page.goto(BASE + '#/polish');
    await page.locator('textarea').fill('شكرًا لك');
    await page.getByRole('button', { name: 'اصقل العبارة' }).click();
    await waitText(page, OUT.polish.fusha);   // the full mock text; the screen's built-in sample starts the same way
    const g = log.filter(r => /generateContent$/.test(r.url));
    assert(g.length === 2 && g[0].body.generationConfig.thinkingConfig && !g[1].body.generationConfig.thinkingConfig && g[1].body.generationConfig.responseJsonSchema, 'retry did not drop only the thinking setting');
    return env;
  });

  await test('Busy service: an overloaded model is left at once for one that answers, and is skipped next time', async () => {
    const env = await newCtx({ opt: { models: ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.8-flash-tts'], busyModels: ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.7-flash'] } }); const { page, log } = env;
    const gens = () => log.filter(r => /:generateContent$/.test(r.url) && !(r.body.generationConfig || {}).responseModalities).map(r => r.model);
    await page.goto(BASE + '#/prefs');
    await page.getByRole('button', { name: 'اختبر الاتصال' }).click();
    await waitText(page, 'يعمل ✓'); await waitText(page, 'الأساسي مزدحم');
    const first = gens();
    assert(first.join(',') === 'gemini-flash-latest,gemini-flash-lite-latest', 'unexpected tries for the key test: ' + first.join(' > '));
    await go(page, 'polish');
    await page.locator('textarea').fill('ابي منك تسوي لي الشغل بسرعة');
    await page.getByRole('button', { name: 'اصقل العبارة' }).click();
    await waitText(page, OUT.polish.fusha);
    const next = gens().slice(first.length);
    assert(next[0] === 'gemini-flash-lite-latest' && !next.includes('gemini-flash-latest'), 'the busy model was tried again first: ' + next.join(' > '));
    return env;
  });

  await test('No connection: the message says so and carries its code', async () => {
    const env = await newCtx({ opt: { abortText: true } }); const { page } = env;
    await page.goto(BASE + '#/polish');
    await page.locator('textarea').fill('شكرًا لك');
    await page.getByRole('button', { name: 'اصقل العبارة' }).click();
    await waitText(page, 'تعذّر الاتصال بخدمة Gemini'); await waitText(page, '(network)');
    return env;
  });

  await test('Settings test: a key that lists models but cannot generate shows Google\'s exact reason and is kept', async () => {
    const env = await newCtx({ key: false, opt: { failText: { status: 403, message: 'Permission denied: Consumer has been suspended.', st: 'PERMISSION_DENIED' } } }); const { page } = env;
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill(KEY);
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await waitText(page, 'المفتاح مقبول ✓'); await waitText(page, 'Consumer has been suspended');
    assert(await page.evaluate(k => localStorage.getItem('fasaha.gkey') === k, KEY), 'a key Google accepts was dropped');
    return env;
  });

  await test('Key: invisible direction marks and spaces from an Arabic keyboard are removed before saving', async () => {
    const env = await newCtx({ key: false }); const { page } = env;
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill('‏ ' + KEY + '‎⁩ ');
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await waitText(page, 'يعمل ✓');
    assert(await page.evaluate(k => localStorage.getItem('fasaha.gkey') === k, KEY), 'key saved with stray characters');
    return env;
  });

  await test('Key: a new-format key (AQ.…) from AI Studio is accepted, sent in the header and works', async () => {
    const env = await newCtx({ key: false }); const { page, log } = env;
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill(AQKEY);
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await waitText(page, 'يعمل ✓');
    const txt = await page.evaluate(() => document.body.innerText);
    assert(!txt.includes('هذا لا يشبه مفتاح'), 'the AQ. key was rejected by the local format check');
    assert(await page.evaluate(k => localStorage.getItem('fasaha.gkey') === k, AQKEY), 'AQ. key not saved');
    assert(log.length && log.every(r => r.key === AQKEY && !/[?&]key=/.test(r.url)), 'AQ. key missing from the header or present in the URL');
    return env;
  });

  await test('Key: an AQ. key that cannot list models and hits a retired model still works by switching model', async () => {
    const env = await newCtx({ key: false, opt: { aqNoList: true, aqRetired: ['gemini-flash-latest'] } }); const { page, log } = env;
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill(AQKEY);
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await waitText(page, 'يعمل ✓');
    const gens = log.filter(r => /:generateContent$/.test(r.url)).map(r => r.model);
    assert(gens[0] === 'gemini-flash-latest' && gens.length >= 2 && gens[gens.length - 1] !== 'gemini-flash-latest', 'did not move past the retired model: ' + gens.join(','));
    assert(await page.evaluate(k => localStorage.getItem('fasaha.gkey') === k, AQKEY), 'a working AQ. key was dropped');
    return env;
  });

  await test('Key: an AQ. key Google refuses shows a clear reason with Google\'s words and is not kept', async () => {
    const env = await newCtx({ key: false }); const { page } = env;
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill(AQBAD);
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await waitText(page, 'رفض Google هذا المفتاح'); await waitText(page, 'API key not valid');
    assert(await page.evaluate(() => !localStorage.getItem('fasaha.gkey') && !sessionStorage.getItem('fasaha.gkey')), 'a refused key was kept');
    return env;
  });

  await test('Key: text that cannot be a key is still caught on the device', async () => {
    const env = await newCtx({ key: false }); const { page, log } = env;
    await page.goto(BASE + '#/prefs');
    await page.getByLabel('مفتاح Gemini').fill('مفتاحي هو');
    await page.getByRole('button', { name: 'احفظ المفتاح وجرّبه' }).click();
    await waitText(page, 'هذا لا يشبه مفتاح Gemini');
    assert(!log.length, 'sent something to Google for an obviously wrong key');
    return env;
  });

  await test('Model voice: when the Interactions route fails, the voice comes through generateContent', async () => {
    const env = await newCtx({ opt: { interactFail: true } }); const { page, log } = env;
    await page.goto(BASE + '#/ex/1.1.2');
    await page.getByRole('button', { name: /اسمع النموذج/ }).first().click();
    await page.getByRole('button', { name: 'إيقاف' }).first().waitFor({ timeout: 15000 });   // playing
    await page.getByRole('button', { name: /اسمع النموذج/ }).first().waitFor({ timeout: 15000 }); // finished
    assert(log.some(r => /\/interactions$/.test(r.url)) && log.some(r => /generateContent$/.test(r.url) && r.body.generationConfig && r.body.generationConfig.responseModalities), 'no fallback to a generateContent speech request');
    const txt = await page.evaluate(() => document.body.innerText);
    assert(!txt.includes('سأقرأ بصوت الجهاز'), 'fell back to the device voice');
    return env;
  });

  await test('Talk: a typed turn gets a reply and feedback; ending gives a saved report', async () => {
    const env = await newCtx(); const { page } = env;
    await page.goto(BASE + '#/talk/majlis');
    const input = page.getByLabel('اكتب ردّك');
    await input.fill('الحمد لله بخير'); await input.press('Enter');
    await waitText(page, 'وكيف حال الوالدة');
    await waitText(page, OUT.turn.feedback.better.slice(0, 15));
    await waitText(page, 'يظهر تقييمك بعد ردّين');      // the end button explains why it waits
    assert(await page.getByRole('button', { name: 'أنهِ المحادثة وقيّمني' }).isDisabled(), 'report allowed after one turn');
    await input.fill('بخير والحمد لله، والوالدة بخير'); await input.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.bub.me').length >= 2 && !document.querySelector('.bub.pending'), null, { timeout: 15000 });
    await page.getByRole('button', { name: 'أنهِ المحادثة وقيّمني' }).click();
    await waitText(page, OUT.report.summary);
    await page.waitForFunction(() => { const p = JSON.parse(localStorage.getItem('fasaha.v2') || 'null'); return p && p.talk.sessions.length === 1; }, null, { timeout: 3000 }).catch(() => { throw new Error('report not saved to progress'); });
    return env;
  });

  await test('Studio: record with the mic, see results, then get the coach (audio sent)', async () => {
    const env = await newCtx(); const { page, log } = env;
    await page.goto(BASE + '#/studio');
    const rec = page.locator('button.recbig');
    await rec.click(); await page.waitForTimeout(3000); await rec.click();
    await waitText(page, 'اسمع تسجيلك');
    await page.getByRole('button', { name: /رأي المدرّب/ }).click();
    await waitText(page, OUT.coach.strength.slice(0, 18));
    const req = log.find(r => /generateContent$/.test(r.url) && r.body.contents[0].parts.some(p => p.inlineData && p.inlineData.mimeType === 'audio/wav' && p.inlineData.data.length > 1000));
    assert(req, 'recording not sent as audio');
    await page.waitForFunction(() => { const p = JSON.parse(localStorage.getItem('fasaha.v2') || 'null'); return p && p.hist.length >= 1 && p.secs >= 2; }, null, { timeout: 3000 }).catch(() => { throw new Error('take not saved to progress'); });
    return env;
  });

  await test('Model voice: Gemini reads the exercise aloud and it plays', async () => {
    const env = await newCtx(); const { page, log } = env;
    await page.goto(BASE + '#/ex/1.1.2');
    await page.getByRole('button', { name: /اسمع النموذج/ }).first().click();
    await page.getByRole('button', { name: 'إيقاف' }).first().waitFor({ timeout: 15000 });   // playing
    await page.getByRole('button', { name: /اسمع النموذج/ }).first().waitFor({ timeout: 15000 }); // finished
    assert(log.some(r => r.body && r.body.response_format && r.body.response_format.type === 'audio'), 'no speech request');
    const txt = await page.evaluate(() => document.body.innerText);
    assert(!txt.includes('سأقرأ بصوت الجهاز'), 'fell back to the device voice');
    const cached = await page.evaluate(() => new Promise(res => { const r = indexedDB.open('fasaha'); r.onsuccess = () => { try { const q = r.result.transaction('tts').objectStore('tts').count(); q.onsuccess = () => res(q.result); q.onerror = () => res(-1); } catch { res(-2); } }; r.onerror = () => res(-3); }));
    assert(cached >= 1, 'speech not cached for offline replay (' + cached + ')');
    return env;
  });

  await test('Lab: upload any voice, split into phrases, imitate one, get scores and the AI comparison', async () => {
    const env = await newCtx(); const { page } = env;
    await page.goto(BASE + '#/lab');
    await page.locator('input[type=file]').first().setInputFiles(WAV);
    await page.waitForFunction(() => /^#\/lab\/.+/.test(location.hash), null, { timeout: 20000 });
    await page.locator('.phr').first().waitFor({ timeout: 20000 });
    const rec = page.locator('button.recbig');
    await rec.click(); await page.waitForTimeout(3500);
    if (await page.evaluate(() => !!document.querySelector('button.recbig.on, button.recbig.recording, button.recbig[aria-label*="أوقف"]'))) await rec.click();
    await page.locator('.scores').first().waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: /مقارنة دقيقة/ }).click();
    await waitText(page, OUT.imit.tip.slice(0, 18));
    return env;
  });

  await test('Program: steps are marked done, saved, and the app reopens where you left off', async () => {
    const env = await newCtx(); const { page } = env;
    await page.goto(BASE + '#/boot/1/1');
    await page.getByRole('button', { name: /فهمت/ }).click();
    await page.waitForFunction(() => location.hash === '#/boot/1/2', null, { timeout: 8000 });
    // saves are batched for 300 ms (and flushed when the app is hidden), so wait for the write
    await page.waitForFunction(() => { const p = JSON.parse(localStorage.getItem('fasaha.v2') || 'null'); return p && Object.keys(p.boot.done).length === 1; }, null, { timeout: 3000 });
    await page.goto(BASE);            // reopen with no address: should resume at the same step
    await page.waitForFunction(() => location.hash === '#/boot/1/2', null, { timeout: 8000 });
    const p2 = await prog(page);
    assert(Object.keys(p2.boot.done).length === 1, 'progress lost after reopening');
    return env;
  });

  await test('Phone layout: every main screen opens without horizontal scrolling', async () => {
    const env = await newCtx({ viewport: { width: 390, height: 844 } }); const { page } = env;
    await page.goto(BASE);
    const wide = [];
    for (const r of ['home', 'journey', 'studio', 'lab', 'talk', 'talk/majlis', 'polish', 'library', 'progress', 'prefs', 'boot', 'boot/2/1', 'ex/3.2.1']) {
      await go(page, r); await page.waitForTimeout(500);
      const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (w > 1) wide.push(r + ' +' + w + 'px');
    }
    assert(!wide.length, 'horizontal overflow: ' + wide.join(', '));
    return env;
  });

  await test('Accessibility basics: every button and field has a name', async () => {
    const env = await newCtx(); const { page } = env;
    await page.goto(BASE);
    const miss = [];
    for (const r of ['home', 'studio', 'lab', 'talk/majlis', 'polish', 'prefs', 'progress', 'ex/1.1.2', 'boot/1/2']) {
      await go(page, r); await page.waitForTimeout(500);
      const m = await page.evaluate(() => [...document.querySelectorAll('button, input:not([type=hidden]):not([hidden]), select, textarea, a[href]')].filter(e => e.offsetParent !== null).filter(e => {
        const name = (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || e.getAttribute('placeholder') || '').trim();
        const lab = e.id && document.querySelector(`label[for="${e.id}"]`); const wrap = e.closest('label');
        return !name && !lab && !(wrap && wrap.innerText.trim());
      }).map(e => e.outerHTML.slice(0, 80)));
      m.forEach(x => miss.push(r + ': ' + x));
    }
    assert(!miss.length, 'unnamed controls: ' + miss.slice(0, 5).join(' || '));
    return env;
  });

  await browser.close();
  const pass = results.filter(r => r.ok).length;
  results.forEach(r => console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  (${r.s}s)${r.ok ? '' : '\n      → ' + r.err}`));
  console.log(`\n${pass}/${results.length} passed`);
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('HARNESS FAIL', e); process.exit(2); });
