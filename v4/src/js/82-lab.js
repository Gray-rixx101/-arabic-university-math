/* ================= mimicry lab: any voice → phrases → imitate → compare ================= */
const LAB_MAX = 90; // seconds analysed at a time (long files: pick the starting point)
const Lab = { cache: new Map() };
const REF_KIND = { upload: ['upload', 'ملف مرفوع'], tts: ['ai', 'صوت مولّد'], rec: ['mic', 'تسجيل نموذج'] };
const nextFrame = () => new Promise(r => setTimeout(r, 30));
async function labLoad(id, from) {
  const c = Lab.cache.get(id);
  if (c && (from == null || from === c.from)) return c;
  const ref = await IDB.get('refs', id); if (!ref || !ref.blob) return null;
  const audio = c ? c.audio : await decodeFile(ref.blob);
  const f = clamp(from != null ? from : (ref.from || 0), 0, Math.max(0, audio.duration - 2));
  await nextFrame();
  const fr = framesFromBuffer(audio, LAB_MAX, f), segs = segmentPhrases(fr);
  const o = { id, ref, audio, fr, segs, from: f, wav: new Map() };
  Lab.cache.clear(); Lab.cache.set(id, o); return o;
}
function segWav(L, i) { // a phrase as its own small WAV: exact start, and slow playback keeps the voice's pitch
  if (L.wav.has(i)) return L.wav.get(i);
  const { s, e } = L.segs[i], a = L.audio, sr = a.sampleRate, i0 = Math.floor(s * sr), i1 = Math.min(a.length, Math.ceil(e * sr));
  const out = new Float32Array(Math.max(1, i1 - i0)), ch0 = a.getChannelData(0), ch1 = a.numberOfChannels > 1 ? a.getChannelData(1) : null;
  for (let k = 0; k < out.length; k++) out[k] = ch1 ? (ch0[i0 + k] + ch1[i0 + k]) / 2 : ch0[i0 + k];
  const w = encodeWav(out, sr); L.wav.set(i, w); return w;
}
async function saveRef(o) { const id = await IDB.add('refs', Object.assign({ date: Date.now(), from: 0 }, o)); IDB.prune('refs', 30); return id; }

/* the comparison canvas: model contour (gold) and your contour (ink), both in semitones around each voice's own centre */
function drawLab(cv, A, { onA = null, live = null, cursor = null, peaks = null } = {}) {
  const c = prepCanvas(cv); if (!c || !A) return; const { g, W, H } = c;
  const lo = -9, hi = 9, Y = s => H - 14 - ((clamp(s, lo, hi) - lo) / (hi - lo)) * (H - 30), X = i => W - 10 - (i / Math.max(1, A.n - 1)) * (W - 20);
  g.fillStyle = css('--gold'); g.globalAlpha = .16; const bw = Math.max(1.5, (W - 20) / A.n - 1);
  for (let i = 0; i < A.n; i++) { const e = clamp((A.en[i] + 2.2) / 4.4, 0, 1); g.fillRect(X(i) - bw / 2, H - e * H * 0.32, bw, e * H * 0.32); }
  g.globalAlpha = 1;
  g.strokeStyle = css('--line'); g.lineWidth = 1; g.setLineDash([4, 5]); [0, -6, 6].forEach(s => { g.beginPath(); g.moveTo(0, Y(s)); g.lineTo(W, Y(s)); g.stroke(); }); g.setLineDash([]);
  g.font = '11px ' + css('--f-ui'); g.fillStyle = css('--muted'); g.textAlign = 'left'; g.fillText('أعلى', 6, Y(6) - 4); g.fillText('أخفض', 6, Y(-6) - 4);
  const line = (arr, color, w) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); let on = false; for (let i = 0; i < arr.length; i++) { const v = arr[i]; if (v == null || isNaN(v)) { on = false; continue; } const x = X(i), y = Y(v); if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; } g.stroke(); };
  line(A.st, css('--gold'), 6);
  g.fillStyle = css('--gold'); (peaks || []).forEach(i => { const x = X(i); g.beginPath(); g.moveTo(x, 10); g.lineTo(x - 6, 0); g.lineTo(x + 6, 0); g.closePath(); g.fill(); });
  if (onA) line(onA, css('--ink'), 3.2);
  if (live && live.length) { g.fillStyle = css('--rec'); live.forEach(p => { g.globalAlpha = .75; g.beginPath(); g.arc(X(p.i), Y(p.st), 2.6, 0, Math.PI * 2); g.fill(); }); g.globalAlpha = 1; }
  if (cursor != null) { const x = X(clamp(cursor, 0, 1) * (A.n - 1)); g.strokeStyle = css('--rec'); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
}
function drawOverview(cv, L, sel) {
  const c = prepCanvas(cv); if (!c) return; const { g, W, H } = c;
  const fr = L.fr; if (!fr.length) return; const t0 = fr[0].t, T = Math.max(1, fr[fr.length - 1].t - t0), X = t => W - ((t - t0) / T) * W;
  L.segs.forEach((s, i) => { g.fillStyle = css(i === sel ? '--gold' : '--ink'); g.globalAlpha = i === sel ? .22 : .07; g.fillRect(X(s.e), 0, X(s.s) - X(s.e), H); });
  g.globalAlpha = 1; g.fillStyle = css('--ink');
  const step = Math.max(1, Math.floor(fr.length / W));
  for (let i = 0; i < fr.length; i += step) { const v = clamp((fr[i].db + 60) / 55, 0, 1) * H * 0.9; g.fillRect(X(fr[i].t), (H - v) / 2, 1.4, Math.max(1, v)); }
}

/* ---------- lab home: choose or create a model voice ---------- */
screen('lab', {
  tab: true, mic: p => p.length > 0,
  title: p => p.length ? 'المحاكاة' : 'مختبر المحاكاة',
  parent: p => p.length ? 'lab' : 'home',
  render(v, p) { return p.length ? labPractice(v, +p[0]) : labHome(v); }
});
function labHome(v) {
  const st = statusLine(), list = h('div.list');
  // 1. upload any voice
  const file = h('input', { type: 'file', accept: 'audio/*,video/*', hidden: true });
  file.onchange = async () => {
    const f = file.files && file.files[0]; file.value = ''; if (!f) return;
    if (f.size > 80e6) { st.textContent = 'الملف كبير جدًا (أكثر من ٨٠ ميغابايت). اقتطع منه مقطعًا أقصر.'; return; }
    st.replaceChildren(h('span.spin'), ' يقرأ الملف...');
    try {
      const audio = await decodeFile(f);
      const id = await saveRef({ kind: 'upload', name: (f.name || 'صوت').replace(/\.[^.]+$/, '').slice(0, 60), blob: f, dur: audio.duration });
      go('lab/' + id);
    } catch { st.textContent = 'تعذّر قراءة هذا الملف. جرّب m4a أو mp3 أو wav أو mp4.'; }
  };
  const upCard = h('div.card.stack', null, h('span.tag.ink', null, icon('upload'), 'أي صوت تحبه'), h('h3', { text: 'ارفع تسجيلًا' }),
    h('p.note', { text: 'خطبة، قصيدة، مذيع، معلّم... صوتًا أو فيديو. نقسّمه إلى جمل، فتقلّد كل جملة وتقارن نبرتك بنبرته.' }), btn('', 'upload', 'اختر ملفًا', () => file.click()), file);
  // 2. generate a model reading with Gemini
  const ta = h('textarea', { rows: 3, 'aria-label': 'نص النموذج', placeholder: 'اكتب جملة تريد سماعها بإلقاء مثالي ثم تقلّدها...', value: Drafts.get('labtts') });
  ta.oninput = () => Drafts.set('labtts', ta.value);
  const vsel = h('select', { 'aria-label': 'الصوت' }, ...GEM_VOICES.map(([n, d]) => h('option', { value: n, selected: n === Prefs.gVoice ? true : null }, `${n} · ${d}`)));
  const ssel = h('select', { 'aria-label': 'أسلوب الإلقاء' }, ...Object.keys(TTS_STYLES).map(k => h('option', { value: k }, TTS_STYLES[k][0])));
  const samples = ITEMS.filter(it => it.t === 'read' && (it.c || /\[/.test(it.x) || it.pace) && plain(it.x).length < 140).filter((_, i) => i % 3 === 0).slice(0, 8);
  const chips = h('div.chips', null, ...samples.map(it => h('button.chip', { type: 'button', onclick: () => { ta.value = it.x; Drafts.set('labtts', ta.value); if (it.c === 'expr') ssel.value = 'warm'; else if (/\s\/\s/.test(it.x)) ssel.value = 'poetry'; else if (it.pace) ssel.value = 'orator'; } }, plain(it.x).slice(0, 34) + (plain(it.x).length > 34 ? '…' : ''))));
  const gen = btn('gold', 'ai', 'ولّد الصوت وابدأ', null), prep = btn('ghost small', 'pen', 'أضف علامات الوقف والضغط', null);
  let ctl = null;
  gen.onclick = async () => {
    const text = ta.value.trim().slice(0, 600); if (!text) { ta.focus(); return; }
    gen.disabled = true; st.replaceChildren(h('span.spin'), ' يولّد Gemini الإلقاء...'); ctl = new AbortController();
    try {
      const wav = await AI.speechWav(text, vsel.value, { style: ssel.value, signal: ctl.signal });
      const audio = await decodeFile(wav);
      const id = await saveRef({ kind: 'tts', name: plain(text).slice(0, 48), text, voice: vsel.value, style: ssel.value, blob: wav, dur: audio.duration });
      go('lab/' + id);
    } catch (e) { st.textContent = AI.errText(e); } finally { gen.disabled = false; }
  };
  prep.onclick = async () => {
    const text = ta.value.trim().slice(0, 1200); if (!text) { ta.focus(); return; }
    prep.disabled = true; st.replaceChildren(h('span.spin'), ' يهيّئ النص...');
    try { const r = await AI.ask({ system: SYS_COACH, prompt: P_prep(text), schema: SC_PREP, fast: true }); if (r.paced) { ta.value = r.paced; Drafts.set('labtts', ta.value); } st.textContent = r.tips || ''; }
    catch (e) { st.textContent = AI.errText(e); } finally { prep.disabled = false; }
  };
  const gemOn = AI.mode() === 'gemini';
  const ttsCard = h('div.card.stack', null, h('span.tag.ink', null, icon('ai'), 'إلقاء نموذجي'), h('h3', { text: 'ولّد صوتًا بالذكاء الاصطناعي' }),
    gemOn ? h('div.stack', null, ta, chips, h('div.grid2', null, h('label.lbl', null, 'الصوت', vsel), h('label.lbl', null, 'الأسلوب', ssel)), h('div.row', null, gen, prep))
      : h('div.stack', null, h('p.note', { text: 'يحتاج مفتاح Gemini: يولّد إلقاءً طبيعيًا لأي نص بثلاثين صوتًا وستة أساليب (خطابي، حكواتي، شعر...).' }), aiChip()));
  // 3. record a model (yourself on a good day, a teacher, a friend)
  const recB = btn('rec', 'mic', 'سجّل النموذج', null), nameIn = h('input', { type: 'text', 'aria-label': 'اسم النموذج', placeholder: 'اسم النموذج (اختياري)', maxlength: '60' });
  recB.onclick = async () => {
    if (Eng.recording) { const r = await Rec.stop(); recB.classList.remove('on'); recB.replaceChildren(icon('mic'), 'سجّل النموذج'); if (!r || !r.blob || r.dur < 1) { st.textContent = 'التسجيل قصير جدًا.'; return; } const id = await saveRef({ kind: 'rec', name: nameIn.value.trim().slice(0, 60) || 'نموذج ' + fmtDate(Date.now(), true), blob: r.blob, dur: r.dur }); go('lab/' + id); return; }
    const ok = await Rec.start(120); if (!ok) { st.textContent = 'تعذّر تشغيل الميكروفون.'; return; }
    recB.classList.add('on'); recB.replaceChildren(icon('stop'), 'أوقف واحفظ'); st.textContent = 'يسجّل... اقرأ النموذج بإلقاء متقن، ثم أوقف.';
  };
  const recCard = h('div.card.stack', null, h('span.tag.ink', null, icon('mic'), 'من حولك'), h('h3', { text: 'سجّل نموذجًا' }), h('p.note', { text: 'اطلب من معلّمك أو قارئ متقن أن يقرأ أمام الجهاز، أو سجّل أفضل محاولاتك لتقارن بها لاحقًا.' }), micNotice(), nameIn, recB);
  v.append(page(
    h('div.lead', null, h('h2', { text: 'مختبر المحاكاة' }), h('p', { text: 'اختر صوتًا تحبه، وسنقسّمه جملًا. قلّد كل جملة، فنرسم خط نبرتك فوق خط نبرته بعد تحويله إلى طبقة صوتك، ونقيس التنغيم والضغط والإيقاع.' })),
    h('div.tiles.labsrc', null, upCard, ttsCard, recCard), st,
    section('نماذجك المحفوظة', list)));
  (async () => {
    const refs = (await IDB.all('refs')).sort((a, b) => b.date - a.date);
    list.replaceChildren(h('h3', { text: refs.length ? `${nf(refs.length)} نموذج` : 'لا نماذج بعد' }));
    if (!refs.length) list.append(h('p.note', { style: 'padding:0 16px 14px', text: 'ابدأ بأحد المصادر الثلاثة أعلاه. تُحفظ النماذج على جهازك فقط.' }));
    refs.forEach(r => { const best = Object.keys(Prog.lab.best).filter(k => k.startsWith(r.id + ':')).map(k => Prog.lab.best[k]); const k = REF_KIND[r.kind] || REF_KIND.upload; list.append(rowLink('#/lab/' + r.id, k[0], r.name || 'نموذج', `${k[1]} · ${mmss(r.dur || 0)} · ${fmtDate(r.date)}`, best.length ? h('span.pill.' + (Math.max(...best) >= 75 ? 'good' : 'warn'), { text: 'أفضل ' + nf(Math.max(...best)) }) : null)); });
  })();
  return () => { if (ctl) ctl.abort(); if (Eng.recording) Rec.stop(); };
}

/* ---------- practice one model, phrase by phrase ---------- */
function labPractice(v, id) {
  const S = { playTok: 0, L: null, i: 0, A: null, peaks: [], B: null, cmp: null, take: null, live: [], dead: false, mode: Prefs.labMode, rate: 1, aiCtl: null, auto: null };
  const st = statusLine(), head = h('div.stack'), phrases = h('div.phrases', { role: 'group', 'aria-label': 'الجمل' });
  const ov = h('canvas.overview', { 'aria-hidden': 'true' }), cv = h('canvas.labcv', { role: 'img', 'aria-label': 'خط نبرة النموذج بالذهبي وخط نبرتك بالداكن' });
  const legend = h('div.legend', null, h('span.ref', null, h('i'), 'النموذج'), h('span.you', null, h('i'), 'أنت'), h('span.note', { text: 'المثلثات: مواضع ضغط النموذج' }));
  const results = h('div.stack', { 'aria-live': 'polite' }), offsetBox = h('div');
  const recB = h('button.recbig', { type: 'button', 'aria-label': 'قلّد الآن' }, icon('mic'));
  const playB = btn('soft', 'play', 'اسمع النموذج', null);
  const rateSeg = segCtl([[1, 'عادي'], [0.85, 'أبطأ'], [0.7, 'بطيء']], 1, r => { S.rate = r; }, 'سرعة النموذج');
  const modeSeg = segCtl([['after', 'اسمع ثم قلّد'], ['shadow', 'ظلّل معه']], S.mode, m => { S.mode = m; Prefs.labMode = m; savePrefs(); modeNote.textContent = MODE_NOTE[m]; }, 'طريقة المحاكاة');
  const MODE_NOTE = { after: 'اسمع الجملة، ثم اضغط وقلّدها. يتوقف التسجيل وحده حين تسكت.', shadow: 'يبدأ النموذج وتتكلم معه في الوقت نفسه. استعمل سماعات الرأس.' };
  const modeNote = h('p.note', { text: MODE_NOTE[S.mode] });
  const prevB = btn('ghost small', null, 'الجملة السابقة', () => pick(S.i - 1)), nextB = btn('ghost small', null, 'الجملة التالية', () => pick(S.i + 1));
  const practice = h('div.card.stack.labcard', null, h('div.between.row', null, h('b', { id: 'phrTitle' }), h('div.row', null, prevB, nextB)), h('div.cvwrap', null, cv), legend,
    h('div.row', null, playB, rateSeg), h('div.row', null, recB, h('div.stack', { style: 'gap:4px' }, modeSeg, modeNote)), st, results);
  v.append(page(head, micNotice() || null, offsetBox, h('div.cvwrap.ovwrap', null, ov), phrases, practice));
  st.replaceChildren(h('span.spin'), ' يحلّل الصوت ويقسّمه إلى جمل...');

  const redraw = cursor => { if (S.A) drawLab(cv, S.A, { onA: S.cmp ? S.cmp.onA : null, live: S.live, cursor, peaks: S.peaks }); };
  const view = { tick(now, db, f) { // live trail + automatic stop after the attempt
    if (S.dead || !Eng.recording || !S.A || !S.auto) return;
    const t = Rec.elapsed(), base = baseF0() || S.auto.med;
    if (f && base) { const i = clamp(t / S.A.dur, 0, 1.4) * (S.A.n - 1); if (i <= S.A.n - 1) S.live.push({ i, st: st12(f, base) }); }
    if (db > S.auto.thr) { S.auto.voiced += 1; S.auto.last = t; }
    if (S.mode === 'after' && S.auto.voiced > 12 && t - S.auto.last > 1.2) finish();
    if (t > S.A.dur * 2.6 + 3) finish();
    if (!Play.playing()) redraw(S.mode === 'shadow' ? null : clamp(t / S.A.dur, 0, 1));
  } };
  Eng.views.add(view);
  if (Eng.micState === 'off') openMic();

  async function load(from) {
    try { S.L = await labLoad(id, from); } catch { S.L = null; }
    if (S.dead) return;
    if (!S.L) { head.replaceChildren(h('div.empty', null, icon('info'), h('p', { text: 'تعذّر فتح هذا النموذج. ربما حُذف أو تلف الملف.' }), btn('soft', 'lab', 'إلى المختبر', () => go('lab')))); st.textContent = ''; return; }
    const r = S.L.ref, k = REF_KIND[r.kind] || REF_KIND.upload;
    head.replaceChildren(h('div.lead', null, h('h2', { text: r.name || 'نموذج' }), h('p', null, h('span.tag', null, icon(k[0]), k[1]), ` · ${mmss(S.L.audio.duration)} · ${nf(S.L.segs.length)} جملة`)),
      r.text ? h('div.excard', null, richText(r.text, h('div.extext'))) : null,
      h('div.row', null, iconBtn('trash', 'احذف النموذج', () => confirmSheet('حذف النموذج', 'سيُحذف هذا النموذج من جهازك.', 'احذف', async () => { await IDB.del('refs', id); Lab.cache.delete(id); go('lab', { dir: 'back' }); })), r.kind !== 'tts' ? iconBtn('save', 'احفظ نسخة', () => saveFile(`fasaha-model-${id}.${/wav/.test(r.blob.type) ? 'wav' : /mp4|m4a|aac/.test(r.blob.type) ? 'm4a' : /mpeg|mp3/.test(r.blob.type) ? 'mp3' : 'webm'}`, r.blob, r.blob.type)) : null));
    offsetBox.replaceChildren();
    if (S.L.audio.duration > LAB_MAX + 2) {
      const lbl = h('span', { text: `يُحلَّل من الثانية ${nf(Math.round(S.L.from))} إلى ${nf(Math.round(Math.min(S.L.audio.duration, S.L.from + LAB_MAX)))}` });
      const rng = h('input', { type: 'range', min: '0', max: String(Math.floor(S.L.audio.duration - 10)), step: '5', value: String(Math.round(S.L.from)), 'aria-label': 'بداية المقطع المحلَّل' });
      rng.onchange = async () => { const f = +rng.value; r.from = f; IDB.put('refs', r); st.replaceChildren(h('span.spin'), ' يحلّل المقطع الجديد...'); await load(f); };
      offsetBox.append(h('label.lbl', null, 'التسجيل طويل: اختر المقطع الذي تتدرّب عليه', rng, lbl));
    }
    phrases.replaceChildren(...S.L.segs.map((s, i) => { const best = Prog.lab.best[id + ':' + i]; return h('button.phr' + (best >= 75 ? '.best' : ''), { type: 'button', 'aria-pressed': 'false', onclick: () => pick(i), title: best != null ? 'أفضل نتيجة ' + nf(best) : '' }, nf(i + 1), h('small', { text: ' ' + nf(s.e - s.s, 1) + 'ث' })); }));
    if (!S.L.segs.length) { st.textContent = 'لم نجد كلامًا واضحًا في هذا المقطع. جرّب مقطعًا آخر أو تسجيلًا أنقى.'; practice.hidden = true; return; }
    practice.hidden = false; st.textContent = '';
    stagger(phrases); pick(Math.min(S.i, S.L.segs.length - 1));
  }
  function pick(i) {
    if (!S.L || i < 0 || i >= S.L.segs.length) return;
    if (Eng.recording) { Rec.stop(); S.auto = null; recB.classList.remove('on'); recB.replaceChildren(icon('mic')); recB.setAttribute('aria-label', 'قلّد الآن'); }
    S.playTok++; Play.stop();
    S.i = i; S.cmp = null; S.B = null; S.take = null; S.live = []; results.replaceChildren(); if (S.aiCtl) S.aiCtl.abort();
    const s = S.L.segs[i]; S.A = contourFeat(S.L.fr, s.s, s.e); S.peaks = S.A ? compareImitationPeaks(S.A) : [];
    $$('.phr', phrases).forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    const ttl = $('#phrTitle', practice); if (ttl) ttl.textContent = `الجملة ${nf(i + 1)} من ${nf(S.L.segs.length)} · ${nf(s.e - s.s, 1)} ثانية`;
    prevB.disabled = i === 0; nextB.disabled = i === S.L.segs.length - 1;
    drawOverview(ov, S.L, i); redraw();
    if (!S.A) st.textContent = 'هذه الجملة قصيرة أو غير واضحة النبرة. اختر غيرها.'; else st.textContent = '';
  }
  ov.onclick = e => { if (!S.L || !S.L.fr.length) return; const r = ov.getBoundingClientRect(), fr = S.L.fr, t0 = fr[0].t, T = Math.max(1, fr[fr.length - 1].t - t0), t = t0 + (1 - (e.clientX - r.left) / r.width) * T; const k = S.L.segs.findIndex(s => t >= s.s - 0.2 && t <= s.e + 0.2); if (k >= 0) pick(k); };
  function playModel(after) {
    if (!S.L) return Promise.resolve(); const s = S.L.segs[S.i], tok = ++S.playTok;
    const w = segWav(S.L, S.i); playB.replaceChildren(icon('stop'), 'إيقاف');
    return new Promise(res => Play.blob(w, { rate: S.rate, onTime: t => redraw(clamp(t / Math.max(0.1, s.e - s.s), 0, 1)), onEnd: () => { playB.replaceChildren(icon('play'), 'اسمع النموذج'); if (!S.dead) redraw(); res(); if (after && tok === S.playTok && !S.dead) after(); } }));
  }
  playB.onclick = () => { if (Play.playing()) { S.playTok++; Play.stop(); return; } playModel(); };
  async function begin() {
    if (!S.A) return;
    Play.stop(); results.replaceChildren(); S.cmp = null; S.live = [];
    const ok = await Rec.start(Math.ceil(S.A.dur * 2.6 + 4)); if (!ok) { st.textContent = 'تعذّر تشغيل الميكروفون.'; return; }
    const dbs = Eng.live.slice(-20).map(p => p.db), floor = dbs.length ? median(dbs) : -60;
    S.auto = { thr: Math.max(-50, floor + 10), voiced: 0, last: 0, med: S.A.med };
    recB.classList.add('on'); recB.replaceChildren(icon('stop')); recB.setAttribute('aria-label', 'أوقف');
    st.textContent = S.mode === 'shadow' ? 'تكلّم مع النموذج الآن...' : 'قلّد الآن... وسيتوقف التسجيل حين تسكت.';
    if (S.mode === 'shadow') playModel(() => { setTimeout(() => { if (Eng.recording && !S.dead) finish(); }, 900); });
  }
  let finishing = false;
  async function finish() {
    if (finishing || !Eng.recording) return; finishing = true;
    try {
      Play.stop(); const r = await Rec.stop(); S.auto = null;
      recB.classList.remove('on'); recB.replaceChildren(icon('mic')); recB.setAttribute('aria-label', 'قلّد الآن');
      if (S.dead || !r) return;
      const B = contourFeat(r.frames, 0, 1e9);
      if (!B) { st.textContent = 'لم يُلتقط صوت كافٍ. اقترب من الميكروفون وقلّد الجملة كاملة.'; redraw(); return; }
      S.B = B; S.take = r; S.cmp = compareImitation(S.A, B); S.live = []; st.textContent = '';
      redraw(); showScores(); bump(1);
      if (S.cmp && S.cmp.overall != null) { const key = id + ':' + S.i, sc = Math.round(S.cmp.overall); if (!(Prog.lab.best[key] >= sc)) { Prog.lab.best[key] = sc; const b = $$('.phr', phrases)[S.i]; if (b && sc >= 75) b.classList.add('best'); } BootTask.done('lab'); }
      saveProg();
    } finally { finishing = false; }
  }
  recB.onclick = () => { if (Eng.recording) finish(); else begin(); };
  function showScores() {
    const c = S.cmp; results.replaceChildren();
    if (!c) { results.append(h('p.note', { text: 'تعذّرت المقارنة. أعد المحاولة بصوت أوضح.' })); return; }
    const best = Prog.lab.best[id + ':' + S.i];
    results.append(h('div.scores', null, gaugeSvg(c.overall, 'التشابه', true), gaugeSvg(c.inton, 'التنغيم'), gaugeSvg(c.stress, 'الضغط'), gaugeSvg(c.pace, 'الإيقاع'), gaugeSvg(c.range, 'التلوين')));
    if (best != null) results.append(h('p.note', { text: `أفضل نتيجة لك في هذه الجملة: ${nf(best)}` }));
    results.append(h('div.ailist', null, ...imitationTips(c).map(([t, d]) => h('div.it' + (/قريبة جدًا/.test(t) ? '' : '.warn'), null, h('b', { text: t }), h('span', { text: d })))));
    const abModel = btn('ghost small', 'play', 'النموذج', () => playModel()), abYou = btn('ghost small', 'play', 'أنت', () => { S.playTok++; if (S.take && S.take.blob) Play.blob(S.take.blob, { onEnd: () => redraw() }); });
    const abBoth = btn('soft small', 'compare', 'بالتناوب', () => playModel(() => { if (S.take && S.take.blob) Play.blob(S.take.blob, { onEnd: () => redraw() }); }));
    results.append(h('div.row', null, h('span.note', { text: 'قارن بأذنك:' }), abModel, S.take && S.take.blob ? abYou : null, S.take && S.take.blob ? abBoth : null, btn('', 'mic', 'حاول مرة أخرى', () => begin())));
    if (AI.canHear() && S.take && S.take.blob) {
      const aiB = btn('gold', 'ai', 'مقارنة دقيقة: يستمع المدرّب للصوتين', null), aiSt = statusLine(), aiBody = h('div');
      aiB.onclick = async () => {
        aiB.disabled = true; aiSt.replaceChildren(h('span.spin'), ' يستمع المدرّب إلى النموذج ثم إليك...'); S.aiCtl = new AbortController();
        const scores = { overall: Math.round(c.overall || 0), intonation: c.inton == null ? null : Math.round(c.inton), stress: c.stress == null ? null : Math.round(c.stress), pace: Math.round(c.pace), range: c.range == null ? null : Math.round(c.range) };
        try {
          const r = await AI.ask({ system: SYS_COACH, prompt: P_imit({ text: S.L.ref.text || '', scores }), schema: SC_IMIT, audio: [segWav(S.L, S.i), S.take.blob], signal: S.aiCtl.signal });
          if (S.dead) return; aiSt.textContent = '';
          aiBody.replaceChildren(h('div.card.stack', null, h('div.between.row', null, h('b', { text: 'رأي المدرّب في محاكاتك' }), gaugeSvg(r.similarity, 'التشابه')),
            ...[['التنغيم', r.intonation], ['الضغط', r.stress], ['الإيقاع', r.rhythm], ['النطق', r.pronunciation]].filter(([, t]) => t).map(([k, t]) => h('div.it', null, h('b', { text: k + ': ' }), h('span', { text: t }))),
            r.tip ? h('p.extip', { text: r.tip }) : null, r.drill ? h('p.note', null, h('b', { text: 'تمرين: ' }), r.drill) : null));
        } catch (e) { if (!S.dead) aiSt.textContent = AI.errText(e); } finally { aiB.disabled = false; }
      };
      results.append(h('div.row', null, aiB), aiSt, aiBody);
    } else if (AI.mode() === 'none') results.append(h('p.note', null, 'أضف مفتاح Gemini ليستمع المدرّب للصوتين ويقارن النطق والنبر بالكلمات. ', h('a.link', { href: '#/prefs' }, 'الإعدادات')));
    stagger(results);
  }
  const onResize = debounce(() => { if (S.L) { drawOverview(ov, S.L, S.i); redraw(); } }, 120);
  window.addEventListener('resize', onResize);
  load();
  return () => { S.dead = true; Eng.views.delete(view); window.removeEventListener('resize', onResize); if (S.aiCtl) S.aiCtl.abort(); if (Eng.recording) Rec.stop(); Play.stop(); };
}
function compareImitationPeaks(A) { try { return featPeaks(A).map(p => p.i); } catch { return []; } }
