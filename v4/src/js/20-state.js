/* ================= state, autosave, backup ================= */
const Bus = { m: {}, on(e, f) { (this.m[e] = this.m[e] || new Set()).add(f); return () => this.m[e].delete(f); }, emit(e, d) { (this.m[e] || []).forEach(f => { try { f(d); } catch (err) { console.error(err); } }); } };
const PROG_KEY = 'fasaha.v2';
const PROG_DEFAULT = () => ({ done: {}, days: [], secs: 0, hist: [], baseF0: null, cal: null, act: {}, boot: { done: {}, last: null, base: null, final: null, started: null, finished: null }, talk: { sessions: [] }, lab: { best: {} } });
function normalizeProg(p) {
  const d = PROG_DEFAULT();
  if (!p || typeof p !== 'object') return d;
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  const num = v => typeof v === 'number' && isFinite(v) ? v : null;
  const clean = o => { const r = {}; if (obj(o)) for (const k of Object.keys(o)) if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') r[k] = o[k]; return r; };
  d.done = clean(p.done);
  d.days = Array.isArray(p.days) ? p.days.filter(x => typeof x === 'string').slice(-800) : [];
  d.secs = num(p.secs) || 0;
  d.hist = Array.isArray(p.hist) ? p.hist.filter(obj).slice(-200) : [];
  d.baseF0 = num(p.baseF0);
  if (obj(p.cal) && num(p.cal.f0)) d.cal = { f0: num(p.cal.f0), lo: num(p.cal.lo), hi: num(p.cal.hi), db: num(p.cal.db), d: typeof p.cal.d === 'string' ? p.cal.d : null };
  d.act = clean(p.act);
  if (obj(p.boot)) { d.boot.done = clean(p.boot.done); d.boot.last = typeof p.boot.last === 'string' ? p.boot.last : null; d.boot.base = obj(p.boot.base) ? clean(p.boot.base) : null; d.boot.final = obj(p.boot.final) ? clean(p.boot.final) : null; d.boot.started = p.boot.started || null; d.boot.finished = p.boot.finished || null; }
  if (obj(p.talk) && Array.isArray(p.talk.sessions)) d.talk.sessions = p.talk.sessions.filter(obj).slice(-60);
  if (obj(p.lab)) d.lab.best = clean(p.lab.best);
  return d;
}
let Prog = store.get(PROG_KEY, null);
if (!Prog) { const old = store.get('fasaha.progress', null); Prog = PROG_DEFAULT(); if (old && Array.isArray(old.days)) Prog.days = old.days.slice(-400); }
Prog = normalizeProg(Prog);
let progDirty = false;
const saveProgNow = () => { if (!store.set(PROG_KEY, Prog)) toast('تعذّر حفظ التقدّم: مساحة التخزين ممتلئة أو محجوبة.'); progDirty = false; };
const saveProgSoon = debounce(saveProgNow, 300);
function saveProg() { progDirty = true; saveProgSoon(); Bus.emit('prog'); }
function bump(n = 1) {
  const t = todayStr(); Prog.act[t] = (Prog.act[t] || 0) + n;
  if (Prog.act[t] >= 3 && !Prog.days.includes(t)) Prog.days.push(t);
  const keys = Object.keys(Prog.act).sort(); if (keys.length > 120) keys.slice(0, keys.length - 120).forEach(k => delete Prog.act[k]);
}
function streak() {
  const set = new Set(Prog.days); let n = 0; const d = new Date();
  if (!set.has(todayStr())) d.setDate(d.getDate() - 1);
  while (set.has(dayStr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function markDone(id) {
  if (!id) return false;
  const first = !Prog.done[id];
  Prog.done[id] = todayStr(); if (first) bump(1);
  saveProg(); return first;
}
const isDone = id => !!Prog.done[id];
const nextItem = () => ITEMS.find(it => !Prog.done[it.id]) || ITEMS[0];
const levelStats = li => { const its = ITEMS.filter(i => i.li === li); const d = its.filter(i => Prog.done[i.id]).length; return { n: its.length, d, frac: its.length ? d / its.length : 0 }; };
const bootStepDone = key => !!Prog.boot.done[key];
function bootMinutesDone() { return BOOT.reduce((t, s) => { const n = s.steps.length, d = s.steps.filter(st => Prog.boot.done[st.key]).length; return t + s.mins * (d / n); }, 0); }
function bootNext() { for (const s of BOOT) for (const st of s.steps) if (!Prog.boot.done[st.key]) return st.key; return null; }

/* ---- preferences (autosaved) ---- */
const PREFS_DEFAULT = { theme: 'auto', rate: 0.9, voice: 'buttery', gModel: 'auto', gTtsModel: 'auto', gVoice: 'Charon', aiVoice: true, boost: 1.6, monitor: false, labMode: 'after', stt: !isIOS(), level: 2 };
const Prefs = Object.assign({}, PREFS_DEFAULT);
(() => { const p = store.get('fasaha.prefs', null); if (p && typeof p === 'object') for (const k of Object.keys(PREFS_DEFAULT)) if (typeof p[k] === typeof PREFS_DEFAULT[k]) Prefs[k] = p[k]; const r = store.get('fasaha.rate', null); if (!p && typeof r === 'number') Prefs.rate = r; })();
const savePrefs = () => { store.set('fasaha.prefs', Prefs); Bus.emit('prefs'); };
function applyTheme() { const r = document.documentElement; if (hasClaude) return; if (Prefs.theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', Prefs.theme); }

/* ---- the user's own Gemini API key: device only, never in backups or exports ---- */
const Key = {
  get() { try { return localStorage.getItem('fasaha.gkey') || sessionStorage.getItem('fasaha.gkey') || ''; } catch { return ''; } },
  remembered() { try { return !!localStorage.getItem('fasaha.gkey'); } catch { return false; } },
  set(k, remember) { this.clear(); store.del('fasaha.gavoid'); try { (remember ? localStorage : sessionStorage).setItem('fasaha.gkey', k); } catch {} Bus.emit('ai'); },
  clear() { try { localStorage.removeItem('fasaha.gkey'); sessionStorage.removeItem('fasaha.gkey'); } catch {} Bus.emit('ai'); },
  // Google issues both the classic keys (AIza…) and the newer Auth keys (AQ.…); only reject what cannot be a key and let Google judge the rest
  looksValid: k => /^[A-Za-z0-9._~+\/=\-]{20,400}$/.test(k)
};

/* ---- drafts ---- */
const Drafts = { get: k => store.get('fasaha.d.' + k, ''), set: debounce((k, v) => store.set('fasaha.d.' + k, v), 250) };

/* ---- backup ---- */
function exportBackup() {
  const data = { app: 'fasaha', v: 4, date: new Date().toISOString(), prog: Prog, prefs: Prefs, drafts: { free: Drafts.get('free'), polish: Drafts.get('polish') } };
  return saveFile(`fasaha-backup-${todayStr()}.json`, JSON.stringify(data), 'application/json');
}
async function importBackup(file) {
  let data;
  try { if (file.size > 5e6) throw 0; data = JSON.parse(await file.text()); } catch { return 'الملف ليس نسخة احتياطية صالحة.'; }
  if (!data || data.app !== 'fasaha' || !data.prog || typeof data.prog !== 'object') return 'هذا الملف ليس نسخة احتياطية من فصاحة.';
  Prog = normalizeProg(data.prog); saveProgNow();
  if (data.prefs && typeof data.prefs === 'object') { for (const k of Object.keys(PREFS_DEFAULT)) if (typeof data.prefs[k] === typeof PREFS_DEFAULT[k]) Prefs[k] = data.prefs[k]; savePrefs(); applyTheme(); }
  if (data.drafts && typeof data.drafts === 'object') ['free', 'polish'].forEach(k => { if (typeof data.drafts[k] === 'string') store.set('fasaha.d.' + k, data.drafts[k].slice(0, 20000)); });
  Bus.emit('prog'); return '';
}
async function askPersist() { try { if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {} }
window.addEventListener('pagehide', () => { if (progDirty) saveProgNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && progDirty) saveProgNow(); });
