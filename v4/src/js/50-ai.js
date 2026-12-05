/* ================= AI layer =================
   Standalone app: Google Gemini with the user's own key.
   Text and listening use generateContent: fully supported by Google, and Google checks
   its request shape before anything else, so its behaviour from a browser is predictable.
   Model voices try the Interactions API first (it takes a delivery style), then
   generateContent. Inside claude.ai: the `sample` capability (text only).
   The key lives on this device only and is sent only to generativelanguage.googleapis.com. */
class AIError extends Error { constructor(code, msg, status) { super(msg || code); this.code = code; this.status = status || 0; this.detail = msg || ''; } }
const wait = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(new AIError('cancelled')); }, { once: true }); });

const GEM_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEM_TEXT_FALLBACK = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite'];
const GEM_TTS_MODELS = [['gemini-3.8-flash-tts', 'أعلى جودة للصوت'], ['gemini-3.8-flash-lite-tts', 'أسرع وأوفر']];
/* errors after which another model may still answer */
const AI_SWITCH = ['no_model', 'quota', 'server', 'empty', 'forbidden', 'http', 'bad_request', 'key_type']; // key_type: Google also answers retired models this way for AQ. keys
/* errors after which another route to the same model cannot help */
const AI_STOP = ['no_key', 'bad_key', 'key_expired', 'referrer', 'disabled', 'api_blocked', 'region', 'billing', 'cancelled', 'timeout', 'quota'];
/* the 30 prebuilt voices from Google's docs, with their documented character */
const GEM_VOICES = [['Charon', 'إخباري رصين'], ['Orus', 'حازم'], ['Kore', 'حازم'], ['Alnilam', 'حازم'], ['Iapetus', 'واضح'], ['Erinome', 'واضح'], ['Sadaltager', 'عارف'], ['Rasalgethi', 'إخباري'], ['Gacrux', 'ناضج'], ['Schedar', 'متّزن'], ['Algieba', 'ناعم'], ['Despina', 'ناعم'], ['Sulafat', 'دافئ'], ['Achird', 'ودود'], ['Vindemiatrix', 'لطيف'], ['Achernar', 'ليّن'], ['Umbriel', 'هادئ'], ['Callirrhoe', 'هادئ'], ['Algenib', 'أجشّ'], ['Enceladus', 'هامس'], ['Zubenelgenubi', 'عفوي'], ['Aoede', 'منساب'], ['Puck', 'مرح'], ['Laomedeia', 'مرح'], ['Sadachbia', 'حيوي'], ['Fenrir', 'متحمّس'], ['Zephyr', 'مشرق'], ['Autonoe', 'مشرق'], ['Leda', 'شبابي'], ['Pulcherrima', 'جريء']];
/* delivery styles for model readings (speech_metadata.style) */
const TTS_STYLES = {
  calm: ['هادئ رصين', 'Calm, clear and dignified Modern Standard Arabic. Measured pace with natural pauses at punctuation.'],
  orator: ['خطابي واثق', 'Confident, eloquent public speaker. Strong, steady voice, deliberate pauses, clear emphasis on key words.'],
  warm: ['ودود دافئ', 'Warm, friendly and welcoming, with a gentle smile in the voice. Relaxed conversational pace.'],
  story: ['حكواتي', 'Engaging storyteller in a majlis. Expressive, varied intonation and short suspenseful pauses.'],
  news: ['مذيع أخبار', 'Professional news anchor. Crisp, neutral and precise articulation.'],
  poetry: ['إلقاء شعر', 'Classical Arabic poetry recitation. Slow, rhythmic, a pause between the two halves of each line, gently elongating the rhyme.']
};
const cyrb = s => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
const apiSchema = sc => JSON.parse(JSON.stringify(sc, (k, v) => k.startsWith('x_') ? undefined : v));
const verOf = id => parseFloat((String(id).match(/gemini-(\d+(?:\.\d+)?)/) || [])[1]) || 0;
const byVer = (a, b) => verOf(b) - verOf(a) || (/preview|exp/.test(a) - /preview|exp/.test(b));

const Gemini = {
  models: null, live: new Set(), caps: {}, lastModel: '', noInteract: false,
  async req(path, body, { signal, timeout = 60000, method = body ? 'POST' : 'GET' } = {}) {
    const k = Key.get(); if (!k) throw new AIError('no_key');
    const ac = new AbortController(); let timedOut = false;
    const t = setTimeout(() => { timedOut = true; ac.abort(); }, timeout);
    const onAbort = () => ac.abort();
    if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true }); }
    this.live.add(ac);
    try {
      let r;
      try {
        r = await fetch(GEM_BASE + path, { method, headers: body ? { 'Content-Type': 'application/json', 'x-goog-api-key': k } : { 'x-goog-api-key': k }, body: body ? JSON.stringify(body) : undefined, signal: ac.signal, credentials: 'omit', cache: 'no-store' });
      } catch (e) { throw new AIError(timedOut ? 'timeout' : ac.signal.aborted ? 'cancelled' : 'network', String((e && e.message) || '').slice(0, 120)); }
      let data = null;
      try { data = await r.json(); } catch { if (ac.signal.aborted) throw new AIError(timedOut ? 'timeout' : 'cancelled'); }
      if (!r.ok) throw this.errOf(r.status, data);
      return data || {};
    } finally { clearTimeout(t); this.live.delete(ac); if (signal) signal.removeEventListener('abort', onAbort); }
  },
  errOf(status, data) {
    const d = Array.isArray(data) ? data[0] : data; // the Interactions API wraps its errors in an array
    const e = (d && d.error) || {}, msg = String(e.message || ''), all = msg + ' ' + JSON.stringify(e.details || '') + ' ' + String(e.status || '');
    let code = 'http';
    if (/API_KEY_EXPIRED|key expired/i.test(all)) code = 'key_expired';
    else if (status === 401 && /ACCESS_TOKEN_TYPE_UNSUPPORTED/.test(all) && /^AQ\./.test(Key.get())) code = 'key_type'; // a new-style key (AQ.…) Google would not accept
    else if ((status === 400 && /API_KEY_INVALID|API key not valid|API_KEY/i.test(all)) || status === 401) code = 'bad_key';
    else if (status === 403) code = /referer|referrer/i.test(all) ? 'referrer' : /API_KEY_SERVICE_BLOCKED|are blocked/i.test(all) ? 'api_blocked' : /SERVICE_DISABLED|has not been used|is disabled|not enabled/i.test(all) ? 'disabled' : /location|region|country/i.test(all) ? 'region' : 'forbidden';
    else if (status === 404) code = 'no_model';
    else if (status === 429) code = 'quota';
    else if (status === 413 || (status === 400 && /too large|exceeds the maximum|size limit|payload size/i.test(msg))) code = 'too_large';
    else if (status === 400 && /billing|free tier/i.test(msg)) code = 'billing';
    else if (status === 400 && /location|region|not supported in your|country/i.test(msg)) code = 'region';
    else if (status === 400) code = 'bad_request';
    else if (status >= 500) code = 'server';
    return new AIError(code, msg.slice(0, 300), status);
  },
  async retry(fn, signal) { try { return await fn(); } catch (e) { if (e.code !== 'network' && (e.code !== 'server' || e.status === 503)) throw e; await wait(e.code === 'network' ? 800 : 1500, signal); return fn(); } }, // 503 = model busy: switch model instead of waiting
  /* models Google just turned away: busy ones go to the back of the line for 10 minutes, retired ones are skipped for a week */
  avoidMark(model, e) {
    const gone = e.code === 'no_model', ttl = gone ? 7 * 864e5 : (e.code === 'server' && e.status === 503) || e.code === 'quota' ? 10 * 6e4 : 0;
    if (!ttl || !model) return;
    const now = Date.now(), m = store.get('fasaha.gavoid', {}) || {}, out = {};
    for (const k in m) if (m[k] && m[k].u > now) out[k] = m[k];
    out[model] = { u: now + ttl, gone }; store.set('fasaha.gavoid', out);
  },
  avoidOrder(list) {
    const m = store.get('fasaha.gavoid', {}) || {}, now = Date.now(), st = id => { const x = m[id]; return x && x.u > now ? (x.gone ? 2 : 1) : 0; };
    return list.filter(id => st(id) < 2).sort((a, b) => st(a) - st(b)); // sort is stable, so the preferred order holds within each group
  },
  abortAll() { this.live.forEach(ac => { try { ac.abort(); } catch {} }); this.live.clear(); },

  /* ---- models ---- */
  async listModels(signal) {
    const out = []; let token = '';
    for (let i = 0; i < 6; i++) {
      const d = await this.req('/models?pageSize=200' + (token ? '&pageToken=' + encodeURIComponent(token) : ''), null, { signal, timeout: 20000 });
      (d.models || []).forEach(m => { const id = String(m.name || '').replace(/^models\//, ''); if (/^gemini-/.test(id) && id.length < 80) out.push({ id, label: String(m.displayName || id).slice(0, 80) }); });
      token = d.nextPageToken; if (!token) break;
    }
    this.models = out; store.set('fasaha.gmodels', { d: Date.now(), ids: out.map(m => m.id) });
    return out;
  },
  knownIds() { if (this.models) return this.models.map(m => m.id); const c = store.get('fasaha.gmodels', null); return c && Array.isArray(c.ids) && Date.now() - c.d < 5 * 864e5 ? c.ids.filter(x => typeof x === 'string') : []; },
  textModels() { return this.knownIds().filter(id => /flash|pro|gemini-4/.test(id) && !/tts|image|live|audio|embed|transcribe|translate|robotics|computer|banana|decision|omni|aqa/.test(id)); },
  ttsModels() { const ids = this.knownIds().filter(id => /tts/.test(id)); return ids.length ? ids : GEM_TTS_MODELS.map(m => m[0]); },
  textModel() {
    if (Prefs.gModel && Prefs.gModel !== 'auto') return Prefs.gModel;
    const ids = this.knownIds();
    if (!ids.length || ids.includes('gemini-flash-latest')) return 'gemini-flash-latest';
    return this.textModels().filter(id => /flash/.test(id) && !/lite/.test(id)).sort(byVer)[0] || 'gemini-flash-latest';
  },
  /* the chosen model first, then other models that may still answer (each has its own free quota) */
  textCandidates() {
    const ids = this.knownIds(), first = this.textModel();
    let list = [first, ...GEM_TEXT_FALLBACK];
    if (ids.length) {
      const tm = this.textModels(), flash = tm.filter(id => /flash/.test(id) && !/lite/.test(id)).sort(byVer), lite = tm.filter(id => /flash-lite/.test(id)).sort(byVer), mix = [];
      // when Google is busy the newest flash models are usually busy together, so the tries alternate with the lighter models
      for (let i = 0; i < Math.max(flash.length, lite.length); i++) mix.push(flash[i], lite[i]);
      list = [first, 'gemini-flash-latest', 'gemini-flash-lite-latest', ...mix].filter(id => id && (id === first || ids.includes(id)));
    }
    return this.avoidOrder([...new Set(list)]).slice(0, 8);
  },
  ttsModel() {
    if (Prefs.gTtsModel && Prefs.gTtsModel !== 'auto') return Prefs.gTtsModel;
    const ids = this.knownIds().filter(id => /tts/.test(id) && !/lite/.test(id)).sort(byVer);
    return ids[0] || GEM_TTS_MODELS[0][0];
  },
  ttsCandidates() { const ids = this.ttsModels().sort(byVer); return this.avoidOrder([...new Set([this.ttsModel(), ...ids.filter(id => /lite/.test(id)), ...ids])]).slice(0, 3); },

  /* ---- text / JSON (generateContent) ---- */
  textOf(d) {
    const parts = ((((d && d.candidates) || [])[0] || {}).content || {}).parts || [];
    return parts.filter(p => p && typeof p.text === 'string' && !p.thought).map(p => p.text).join('').trim();
  },
  thinkFor(model) { const v = verOf(model); return v && v < 3 ? null : { thinkingLevel: 'low' }; }, // Gemini 3+ and the -latest aliases
  async gen(model, opts) {
    const { system, prompt, audios = [], schema, signal, plain } = opts;
    const cp = this.caps[model] || (this.caps[model] = {});
    const body = { contents: [{ role: 'user', parts: [{ text: prompt }, ...audios.map(a => ({ inlineData: { mimeType: 'audio/wav', data: a } }))] }] };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const gc = {}, think = plain || cp.noThink ? null : this.thinkFor(model);
    if (schema) { gc.responseMimeType = 'application/json'; if (!plain && !cp.noSchema) gc.responseJsonSchema = apiSchema(schema); }
    if (think) gc.thinkingConfig = think;
    if (Object.keys(gc).length) body.generationConfig = gc;
    let d;
    try { d = await this.retry(() => this.req(`/models/${encodeURIComponent(model)}:generateContent`, body, { signal, timeout: audios.length ? 120000 : 90000 }), signal); }
    catch (e) {
      // a model that refuses an optional setting is asked again without it (the prompt still carries the JSON shape)
      if (e.code !== 'bad_request' || plain || (!gc.thinkingConfig && !gc.responseJsonSchema)) throw e;
      // each setting can be dropped only once, so this asks at most three more times
      const why = e.detail || ''; let dropped = false;
      if (/thinking/i.test(why) && gc.thinkingConfig) { cp.noThink = true; dropped = true; }
      else if (/schema/i.test(why) && gc.responseJsonSchema) { cp.noSchema = true; dropped = true; }
      return this.gen(model, Object.assign({}, opts, { plain: !dropped }));
    }
    const out = this.textOf(d);
    if (!out) {
      const c = (d.candidates || [])[0] || {}, why = String(c.finishReason || (d.promptFeedback || {}).blockReason || '');
      throw new AIError(/SAFETY|BLOCK|PROHIBITED|SPII|RECITATION/.test(why) ? 'blocked' : 'empty', why);
    }
    this.lastModel = model;
    return out;
  },
  async text(opts) {
    let last = null, bad = 0; const t0 = Date.now();
    for (const model of this.textCandidates()) {
      if (last && Date.now() - t0 > 45000) break; // do not keep the learner waiting on a service that is down
      try { return await this.gen(model, opts); }
      catch (e) { last = e; this.avoidMark(model, e); if (!AI_SWITCH.includes(e.code) || (e.code === 'bad_request' && ++bad > 1)) throw e; }
    }
    throw last || new AIError('empty');
  },

  /* ---- speech (text to speech) ---- */
  audioOf(d) {
    let out = null; const look = arr => (arr || []).forEach(c => { if (c && c.type === 'audio' && c.data) out = { data: c.data, mime: c.mime_type || c.mimeType || '' }; });
    if (d && Array.isArray(d.steps)) d.steps.forEach(s => { if (s && s.type !== 'thought') look(s.content); });
    if (!out && d && Array.isArray(d.outputs)) look(d.outputs);
    if (!out && d && Array.isArray(d.candidates)) (((d.candidates[0] || {}).content || {}).parts || []).forEach(p => { if (p && p.inlineData && p.inlineData.data) out = { data: p.inlineData.data, mime: p.inlineData.mimeType || '' }; });
    return out;
  },
  speakText(raw, model) {
    const tags = /gemini-(3\.[89]|[4-9])/.test(model); // Gemini 3.8+ TTS reads angle-bracket vocal tags
    return String(raw).replace(/[<>]/g, ' ').replace(/\s*\|\|\s*/g, tags ? ' <short pause> ' : '، ').replace(/\s*\|\s*/g, '، ').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 1800);
  },
  async ttsOnce(model, text, voice, style, signal) {
    let a = null, last = null;
    if (!this.noInteract) {
      try { a = this.audioOf(await this.req('/interactions', { model, input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style }] }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice }] }, store: false }, { signal, timeout: 60000 })); }
      catch (e) { if (AI_STOP.includes(e.code)) throw e; last = e; }
      if (!a && (!last || last.code !== 'server')) this.noInteract = true; // use generateContent for the rest of this session
    }
    if (!a) a = this.audioOf(await this.retry(() => this.req(`/models/${encodeURIComponent(model)}:generateContent`, { contents: [{ role: 'user', parts: [{ text: text.replace(/\s*<short pause>\s*/g, '، ') }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }, { signal, timeout: 120000 }), signal));
    if (!a) throw new AIError('empty');
    return a;
  },
  async tts(raw, { voice, style, slow, signal } = {}) {
    const v = voice || Prefs.gVoice || 'Charon';
    const st = [TTS_STYLES[style] ? TTS_STYLES[style][1] : TTS_STYLES.calm[1], slow ? 'Speak slowly.' : ''].join(' ').trim();
    let last = null;
    for (const model of this.ttsCandidates()) {
      const text = this.speakText(raw, model);
      if (!text) throw new AIError('empty');
      try {
        const a = await this.ttsOnce(model, text, v, st, signal);
        const bytes = b64ToBytes(a.data);
        if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return new Blob([bytes], { type: 'audio/wav' }); // already WAV (RIFF)
        return pcm16ToWav(bytes, +((a.mime.match(/rate=(\d+)/) || [])[1]) || 24000);
      } catch (e) { last = e; this.avoidMark(model, e); if (!AI_SWITCH.includes(e.code)) throw e; }
    }
    throw last || new AIError('empty');
  },
  /* the settings test: is the key accepted, and does the coach really answer? */
  async test(signal) {
    // an AQ. key that may not list models can still generate: only give up once generating fails too
    let ms = null, listErr = null;
    try { ms = await this.listModels(signal); } catch (e) { if (e.code !== 'key_type') throw e; listErr = e; }
    let reply = '', err = null;
    try { reply = await this.text({ prompt: 'هذا اختبار اتصال. أجب بكلمة واحدة فقط: جاهز', signal }); }
    catch (e) { if (e.code === 'cancelled' || listErr) throw e; err = e; }
    return { n: ms ? ms.length : 0, main: this.textModel(), text: this.lastModel || this.textModel(), tts: this.ttsModel(), reply: reply.replace(/\s+/g, ' ').slice(0, 40), err };
  }
};

/* ---- shape AI output to the schema so the UI never trusts raw model text ---- */
function shapeTo(schema, v) {
  if (!schema) return v;
  switch (schema.type) {
    case 'object': { const o = {}, src = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; for (const k in schema.properties || {}) o[k] = shapeTo(schema.properties[k], src[k]); return o; }
    case 'array': return (Array.isArray(v) ? v : []).slice(0, schema.x_max || 12).map(x => shapeTo(schema.items, x));
    case 'integer': case 'number': { const n = Number(v); return isFinite(n) ? clamp(Math.round(n), 0, 100) : null; }
    case 'boolean': return v === true || v === 'true';
    default: return v == null ? '' : String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 4000);
  }
}
function parseLoose(t) {
  if (t && typeof t === 'object') return t;
  const s = String(t || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(s); } catch {}
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) try { return JSON.parse(s.slice(a, b + 1)); } catch {}
  return null;
}
const skeleton = sc => sc.type === 'object' ? '{' + Object.keys(sc.properties || {}).map(k => `"${k}": ${skeleton(sc.properties[k])}`).join(', ') + '}' : sc.type === 'array' ? '[' + skeleton(sc.items) + ']' : sc.type === 'integer' || sc.type === 'number' ? '0' : sc.type === 'boolean' ? 'false' : '"' + (sc.description || '...') + '"';

/* ================= the facade the screens use ================= */
const AI = {
  mode() { if (!hasClaude && Key.get()) return 'gemini'; if (cap.sample) return 'claude'; return 'none'; },
  label() { return { gemini: 'Gemini', claude: 'Claude', none: '' }[this.mode()]; },
  canHear() { return this.mode() === 'gemini'; },
  ttsReady() { return this.mode() === 'gemini' && Prefs.aiVoice; },
  /* ask({system, prompt, schema?, audio?: [Blob|{blob, from, to}], signal, fast, onText}) */
  async ask({ system = '', prompt, schema = null, audio = [], signal, fast = false, onText = null }) {
    const m = this.mode();
    if (m === 'gemini') {
      const audios = [];
      for (const a of audio) { try { const wav = await toWav16k(a.blob || a, a.from || 0, a.to == null ? null : a.to, 90); audios.push(await blobToB64(wav)); } catch {} }
      const note = audio.length && !audios.length ? '\n(تعذّر إرفاق التسجيل؛ اعتمد على النص والقياسات.)' : '';
      // the shape also goes in the prompt, so the answer keeps its keys even on a model that refuses the schema setting
      const shape = schema ? '\n\nأعد كائن JSON صالحًا فقط بهذا الشكل، والقيم بالعربية:\n' + skeleton(schema) : '';
      let tries = schema ? 2 : 1, last = null;
      while (tries--) {
        const txt = await Gemini.text({ system, prompt: prompt + note + shape, audios, schema, fast, signal });
        if (!schema) { if (onText) onText(txt); return txt; }
        const v = parseLoose(txt); if (v) return shapeTo(schema, v);
        last = new AIError('invalid_json');
      }
      throw last;
    }
    if (m === 'claude') {
      const input = (system ? system + '\n\n' : '') + prompt + (schema ? '\n\nأعد كائن JSON صالحًا فقط بهذا الشكل، والقيم بالعربية:\n' + skeleton(schema) : '');
      try {
        if (schema) return shapeTo(schema, parseLoose(await cap.sample.json(input, { signal, modelTier: fast ? 'quick' : 'default', cache: false })));
        const r = await cap.sample(input, { signal, modelTier: fast ? 'quick' : 'default', cache: false, onText: onText ? ({ text }) => onText(text) : undefined });
        return r.text;
      } catch (e) { const err = new AIError(e && e.code || 'claude', e && e.message); err.claude = true; err.partial = e && e.text; throw err; }
    }
    throw new AIError('no_ai');
  },
  /* model voice with an on-device cache, so repeated sentences cost nothing */
  async speechWav(text, voice, { style = 'calm', slow = false, signal } = {}) {
    const model = Gemini.ttsModel(), v = voice || Prefs.gVoice;
    const k = cyrb([model, v, style, slow ? 1 : 0, String(text)].join('|'));
    const hit = await IDB.get('tts', k);
    if (hit && hit.blob) { hit.date = Date.now(); IDB.put('tts', hit); return hit.blob; }
    // a private controller so stopping the voice never cancels a coaching request in flight
    const ac = new AbortController(), on = () => ac.abort();
    if (signal) { if (signal.aborted) ac.abort(); else signal.addEventListener('abort', on, { once: true }); }
    this.ttsLive.add(ac);
    try {
      const blob = await Gemini.tts(text, { voice: v, style, slow, signal: ac.signal });
      await IDB.put('tts', { k, blob, date: Date.now(), text: String(text).slice(0, 200) });
      IDB.prune('tts', 80);
      return blob;
    } finally { this.ttsLive.delete(ac); if (signal) signal.removeEventListener('abort', on); }
  },
  ttsLive: new Set(),
  abortTts() { this.ttsLive.forEach(ac => { try { ac.abort(); } catch {} }); this.ttsLive.clear(); },
  errText(e) {
    if (!e) return '';
    if (e.claude) return claudeErr(e.code);
    const msg = ({
      no_key: 'أضف مفتاح Gemini من الإعدادات أولًا.',
      no_ai: 'المدرّب الذكي غير مفعّل بعد. أضف مفتاح Gemini من الإعدادات (دقيقة واحدة).',
      bad_key: 'رفض Google المفتاح: غير صحيح أو أُوقف. أنشئ مفتاحًا جديدًا من Google AI Studio وانسخه كاملًا كما هو، ثم الصقه هنا.',
      key_type: 'رفض Google هذا المفتاح (النوع الجديد الذي يبدأ بـ AQ.). تأكد أنك نسخته كاملًا وأنه لم يُحذف. وإن تكرر: أنشئ في Google AI Studio مشروعًا جديدًا ومفتاحًا جديدًا فيه، وإن كنت وضعت للمفتاح قيودًا في Google Cloud فجرّبه بلا قيود.',
      key_expired: 'انتهت صلاحية هذا المفتاح. أنشئ مفتاحًا جديدًا من Google AI Studio ثم الصقه هنا.',
      referrer: 'المفتاح مقيّد بمواقع لا تشمل عنوان هذا التطبيق. أضف عنوانه في قيود المفتاح.',
      api_blocked: 'المفتاح مقيّد بواجهات لا تشمل Gemini. افتح قيود المفتاح وأضف Generative Language API.',
      disabled: 'واجهة Gemini غير مفعّلة في مشروع هذا المفتاح. فعّل Generative Language API ثم أعد المحاولة.',
      forbidden: 'لا يملك هذا المفتاح صلاحية استعمال هذا النموذج. اختر «تلقائي» من الإعدادات.',
      region: 'خدمة Gemini غير متاحة من منطقتك حاليًا.',
      billing: 'الاستعمال المجاني لـ Gemini غير متاح لهذا المفتاح أو من منطقتك. فعّل الفوترة في Google AI Studio أو جرّب مفتاحًا آخر.',
      no_model: 'النموذج المختار غير متاح لهذا المفتاح. اختر «تلقائي» من الإعدادات.',
      quota: 'بلغت حد الاستعمال المجاني الآن. انتظر دقيقة ثم أعد المحاولة، وإن كان الحد اليومي فجرّب غدًا.',
      too_large: 'التسجيل طويل جدًا للإرسال. سجّل مقطعًا أقصر.',
      bad_request: 'رفضت الخدمة الطلب. أعد المحاولة أو اختر نموذجًا آخر من الإعدادات.',
      blocked: 'امتنعت الخدمة عن الرد على هذا المحتوى. غيّر الصياغة ثم أعد المحاولة.',
      server: 'نماذج Gemini مزدحمة الآن عند Google، وهذا ضغط مؤقت من جهتهم. انتظر دقيقة ثم أعد المحاولة.',
      http: 'تعذّر الوصول إلى خدمة Gemini الآن. أعد المحاولة بعد قليل.',
      network: 'تعذّر الاتصال بخدمة Gemini. تأكد من الإنترنت، وإن كان لديك مانع إعلانات أو VPN فجرّب إيقافه.',
      timeout: 'تأخّر الرد كثيرًا. أعد المحاولة.',
      cancelled: 'أُوقف الطلب.',
      empty: 'وصل رد فارغ. أعد المحاولة بصياغة أخرى.',
      invalid_json: 'وصل رد غير مكتمل. أعد المحاولة.'
    })[e.code] || 'تعذّر الوصول إلى المدرّب الذكي الآن. أعد المحاولة.';
    // a short code at the end, so a screenshot is enough to tell what went wrong
    const tag = e.status ? 'HTTP ' + e.status : e.code ? (['cancelled', 'no_key', 'no_ai'].includes(e.code) ? '' : e.code) : String(e.message || e).slice(0, 60);
    return tag ? `${msg} ⁦(${tag})⁩` : msg;
  },
  /* Google's own wording of an error, for the settings test */
  errDetail(e) { return e && !e.claude && e.detail ? String(e.detail).slice(0, 220) : ''; }
};
