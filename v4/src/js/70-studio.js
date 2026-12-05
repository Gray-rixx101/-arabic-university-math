/* ================= the studio: live waves + pitch, record, measure, coach ================= */
const LOUD_ZONES = ['soft', 'normal', 'loud', 'loudladder'];
const relDb = db => (Prog.cal && Prog.cal.db != null) ? db - Prog.cal.db : null;
const loudWord = r => r == null ? '' : r <= -4 ? 'هادئ' : r >= 4 ? 'قوي' : 'عادي';
const zoneWordF = f => { const b = baseF0(); return b && f ? ZONE_WORD[zoneOfSt(st12(f, b))] : ''; };
const BADGE = { good: '✓', near: '~', retry: '↻' };

/* draw the live pitch trail (time flows right→left, newest at the left edge) */
function drawLive(cv, now, item) {
  const c = prepCanvas(cv); if (!c) return; const { g, W, H } = c;
  const [lo, hi, base] = pitchRange(), calib = !!baseF0();
  // loudness ribbon (the "waves")
  g.fillStyle = css('--ink'); g.globalAlpha = .12;
  const span = 8;
  Eng.live.forEach(p => { const x = ((now - p.t) / span) * W, hgt = clamp((p.db + 62) / 55, 0, 1) * H * 0.22; g.fillRect(x, H - hgt, Math.max(1.5, W / 420), hgt); });
  g.globalAlpha = 1;
  drawGrid(g, W, H, lo, hi, base, calib);
  // target band for level exercises
  if (item && item.t === 'zone' && ZONE_ST[item.zone] && calib) {
    const [a, b] = ZONE_ST[item.zone], y1 = yOf(base * 2 ** (b / 12), lo, hi, H), y2 = yOf(base * 2 ** (a / 12), lo, hi, H);
    g.fillStyle = css('--gold'); g.globalAlpha = .16; g.fillRect(0, y1, W, y2 - y1); g.globalAlpha = 1;
    g.strokeStyle = css('--gold'); g.lineWidth = 1.5; g.strokeRect(0.5, y1, W - 1, y2 - y1);
  }
  if (Eng.lock) { // sustain: hold the line inside the gold band
    const y1 = yOf(Eng.lock * 2 ** (0.8 / 12), lo, hi, H), y2 = yOf(Eng.lock * 2 ** (-0.8 / 12), lo, hi, H);
    g.fillStyle = css('--gold'); g.globalAlpha = .22; g.fillRect(0, y1, W, y2 - y1); g.globalAlpha = 1;
  }
  g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = Eng.recording ? css('--rec') : css('--ink');
  let prev = null; g.beginPath();
  for (const p of Eng.live) {
    if (!p.f0 || p.f0 < lo || p.f0 > hi) { prev = null; continue; }
    const x = ((now - p.t) / span) * W, y = yOf(p.f0, lo, hi, H);
    if (prev && prev.t - p.t < 0.09 && p.t - prev.t < 0.09) g.lineTo(x, y); else g.moveTo(x, y);
    prev = p;
  }
  g.stroke();
  if (Eng.lastF && Eng.lastF > lo && Eng.lastF < hi) { g.fillStyle = Eng.recording ? css('--rec') : css('--gold'); g.beginPath(); g.arc(3, yOf(Eng.lastF, lo, hi, H), 6, 0, Math.PI * 2); g.fill(); }
}

/* draw an analysed attempt (static), optional playback cursor (seconds) */
function drawTake(cv, a, cursor = null) {
  const c = prepCanvas(cv); if (!c || !a) return; const { g, W, H } = c;
  const [lo, hi, base] = pitchRange(), T = Math.max(0.5, a.total), X = t => W - (t / T) * W;
  g.fillStyle = css('--ink'); g.globalAlpha = .12;
  a.env.forEach((e, i) => { const x = X(a.ts[i]), w = Math.max(1.5, W / a.env.length + 0.5), hgt = e * H * 0.26; g.fillRect(x - w, H - hgt, w, hgt); });
  g.globalAlpha = 1;
  a.pauses.forEach(([s, e]) => { g.fillStyle = css('--gold'); g.globalAlpha = .08; g.fillRect(X(e), 0, X(s) - X(e), H); g.globalAlpha = 1; });
  drawGrid(g, W, H, lo, hi, base, !!baseF0());
  g.lineWidth = 3; g.lineCap = 'round'; g.strokeStyle = css('--ink'); g.beginPath();
  let prevT = null;
  a.pts.forEach(p => { const x = X(p.t), y = yOf(p.f, lo, hi, H); if (prevT != null && p.t - prevT < 0.1) g.lineTo(x, y); else g.moveTo(x, y); prevT = p.t; });
  g.stroke();
  g.fillStyle = css('--gold');
  (a.stress || []).forEach(s => { const x = X(s.t); g.beginPath(); g.moveTo(x, 6); g.lineTo(x - 5, 0); g.lineTo(x + 5, 0); g.closePath(); g.fill(); });
  if (cursor != null) { const x = X(cursor); g.strokeStyle = css('--rec'); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
}

/* metrics for an analysed attempt, by exercise type */
function takeMetrics(item, a, words) {
  const mins = Math.max(a.span, 0.5) / 60, out = [], put = (k, v, u, r, hint) => out.push({ k, v, u, r, hint });
  const t = item ? item.t : 'free';
  const nWords = words || (item && item.t === 'read' ? arWords(item.x).length : 0);
  a.wpm = nWords ? nWords / mins : null;
  const ppm = a.pauseCount / mins;
  if (t === 'sustain') {
    put('أطول صوت ممتد', nf(a.longest, 1), 'ثانية', a.longest >= (item.secs || 8) ? ['good', 'بلغت الهدف'] : ['warn', `الهدف ${nf(item.secs || 8)}`]);
    put('ثبات النبرة', a.longestStd == null ? '—' : nf(a.longestStd, 2), 'نصف نغمة', a.longestStd == null ? ['none', '—'] : a.longestStd <= 0.8 ? ['good', 'ثابت'] : ['warn', 'يتذبذب'], 'كلما قلّ كان أثبت');
  }
  if (t === 'glide') put('مقدار الانزلاق', a.glide == null ? '—' : nf(Math.abs(a.glide), 1), 'نصف نغمة', a.glide == null ? ['none', '—'] : Math.abs(a.glide) >= 6 ? ['good', 'واسع'] : ['warn', 'وسّعه']);
  if (t === 'zone' && !LOUD_ZONES.includes(item.zone) && baseF0() && a.pts.length) { const m = median(a.pts.map(p => st12(p.f, baseF0()))); put('طبقتك', ZONE_WORD[zoneOfSt(m)], `${m >= 0 ? '+' : '−'}${nf(Math.abs(m), 1)} نصف نغمة`, ['none', 'عن طبقتك المريحة']); }
  if (t === 'zone' && LOUD_ZONES.includes(item.zone) && Prog.cal && Prog.cal.db != null && a.vd.length) { const m = median(a.vd.map(v => v.db)) - Prog.cal.db; put('قوة صوتك', loudWord(m), `${m >= 0 ? '+' : '−'}${nf(Math.abs(m), 1)} ديسيبل`, ['none', 'عن صوتك العادي']); }
  if (['read', 'improv', 'free'].includes(t) && a.wpm) { const r = rate('wpm', a.wpm); put('السرعة', nf(Math.round(a.wpm)), 'كلمة/دقيقة', [r[0], r[1]], r[2]); }
  if (!['sustain', 'breath'].includes(t)) { const r = rate('range', a.rangeSt); put('تلوين النبرة', a.rangeSt == null ? '—' : nf(a.rangeSt, 1), 'نصف نغمة', [r[0], r[1]], r[2]); }
  if (['read', 'improv', 'free', 'pair'].includes(t) && a.span > 4) { const r = rate('ppm', ppm); put('الوقفات', nf(ppm, 1), 'في الدقيقة', [r[0], r[1]], r[2]); }
  if (['read', 'improv', 'free'].includes(t)) { const r = rate('loud', a.loudStd); put('تفاوت القوة', nf(a.loudStd, 1), 'ديسيبل', [r[0], r[1]], r[2]); }
  if (item && item.t === 'read' && (item.c === 'rise' || item.c === 'fall') && a.endSlope != null) put('ختام الجملة', a.endSlope > 0 ? 'صاعد ↗' : 'هابط ↘', `${nf(Math.abs(a.endSlope), 1)} نصف نغمة`, ['none', item.c === 'rise' ? 'المطلوب صعود' : 'المطلوب هبوط']);
  if (a.medianF0) put('طبقة صوتك', nf(Math.round(a.medianF0)), 'هرتز', ['none', zoneWordF(a.medianF0) ? 'طبقة ' + zoneWordF(a.medianF0) : 'الوسيط']);
  if (t === 'improv' || t === 'free') put('مدة الكلام', nf(Math.round(a.speech)), 'ثانية', ['none', item && item.secs ? `الهدف ${nf(item.secs)}` : 'دون الصمت']);
  const nums = { wpm: a.wpm ? Math.round(a.wpm) : null, range: a.rangeSt != null ? +a.rangeSt.toFixed(1) : null, ppm: +ppm.toFixed(1), loud: +a.loudStd.toFixed(1), steady: a.longestStd != null ? +a.longestStd.toFixed(2) : null, longest: +a.longest.toFixed(1), f0: a.medianF0 ? Math.round(a.medianF0) : null, end: a.endSlope != null ? +a.endSlope.toFixed(1) : null, speech: Math.round(a.speech) };
  return { list: out, nums };
}
const metricCard = m => h('div.m', null, h('span.k', { text: m.k }), h('span.v', null, String(m.v), m.u ? h('span.u', { text: ' ' + m.u }) : null), m.r && m.r[1] ? h('span.pill.' + m.r[0], { text: m.r[1] }) : null, m.hint ? h('span.hint', { text: m.hint }) : null);
function verdictCard(v) { if (!v) return null; return h('div.verdict.' + v[0], { role: 'status' }, h('span.badge', { 'aria-hidden': 'true', text: BADGE[v[0]] }), h('b', { text: v[1] }), h('span', { text: v[2] })); }
function readCheckView(item, heard) {
  const rc = compareRead(item.x, heard), box = h('div.readcheck.stack');
  const words = h('div.words'); rc.words.forEach((w, i) => { words.append(h('span.w.' + rc.marks[i], { text: w })); words.append(' '); });
  box.append(h('div.between.row', null, h('b', { text: 'مطابقة القراءة للنص' }), h('span.tag.ink', { text: nf(Math.round(rc.score * 100)) + '٪' })), words, h('p.note', { text: 'الأخضر مطابق، والبرتقالي قريب، والمسطّر لم يُلتقط. التحويل الآلي تقريبي.' }));
  return { el: box, score: rc.score };
}
function stressView(item, a) {
  const sc = stressCheck(item, a); if (!sc) return null;
  return h('div.stack', null, h('b', { text: 'أين وقع الضغط؟' }), h('div.stressbar', null, ...sc.words.map((w, i) => h('span' + (i === sc.k ? '.exp' : '') + (i === sc.hit ? '.hit' : ''), { text: w }))), h('p.note', { text: 'المسطّر بالذهبي هو المطلوب، والمظلّل هو أقوى ضغط في صوتك.' }));
}
function fillersView(text) {
  const f = countFillers(text), keys = Object.keys(f); if (!text) return null;
  const n = keys.reduce((t, k) => t + f[k], 0);
  return h('div.row', null, h('span.pill.' + (n ? 'warn' : 'good'), { text: n ? `كلمات حشو: ${nf(n)}` : 'بلا كلمات حشو' }), ...keys.map(k => h('span.tag', { text: `${k} × ${nf(f[k])}` })));
}
async function saveTake(itemId, blob, dur, v) {
  if (!blob) return null;
  const id = await IDB.add('recs', { item: itemId || 'free', date: Date.now(), dur, blob, v: v ? v[0] : null, title: v ? v[1] : '' });
  IDB.prune('recs', 40);
  return id;
}
function coachView(r) {
  const box = h('div.stack');
  if (r.strength) box.append(h('div.ailist', null, h('div.it', null, h('b', { text: 'ما أحسنت فيه' }), h('span', { text: r.strength }))));
  if (r.notes && r.notes.length) box.append(h('div.ailist', null, ...r.notes.filter(n => n.issue).map(n => h('div.it.warn', null, h('b', { text: n.issue }), n.why ? h('span', { text: n.why }) : null, n.drill ? h('span', null, h('b', { text: 'تمرين: ' }), n.drill) : null))));
  if (r.pron && r.pron.length) box.append(h('div.stack', null, h('b', { text: 'نطق يحتاج انتباهًا' }), ...r.pron.filter(p => p.word).map(p => h('div.chg', null, h('span.from', { text: p.word }), h('span.arr', { text: '←' }), h('span.to', { text: p.fix })))));
  if (r.target) box.append(h('p.extip', { text: 'هدفك القادم: ' + r.target }));
  const sc = r.scores || {}, labels = { clarity: 'الوضوح', intonation: 'النبرة', pace: 'الإيقاع', confidence: 'الثقة', fusha: 'اللغة' };
  const keys = Object.keys(labels).filter(k => sc[k] != null);
  if (keys.length) box.append(h('div.scores', null, ...keys.map(k => gaugeSvg(sc[k], labels[k]))));
  return box;
}
async function recsList(itemId, host, opts = {}) {
  const all = (await IDB.all('recs')).filter(r => !itemId || r.item === itemId).sort((a, b) => b.date - a.date).slice(0, opts.max || 6);
  host.replaceChildren();
  if (!all.length) { host.append(h('p.note', { text: 'لا تسجيلات محفوظة بعد. تُحفظ تسجيلاتك على جهازك فقط.' })); return; }
  all.forEach(r => {
    const playB = iconBtn('play', 'استمع', null, 'solid');
    playB.onclick = () => { if (playB.classList.contains('playing')) { Play.stop(); return; } $$('.recrow .playing', host).forEach(b => b.classList.remove('playing')); playB.classList.add('playing'); playB.replaceChildren(icon('stop')); Play.blob(r.blob, { onEnd: () => { playB.classList.remove('playing'); playB.replaceChildren(icon('play')); } }); };
    const del = iconBtn('trash', 'احذف التسجيل', () => confirmSheet('حذف التسجيل', 'سيُحذف هذا التسجيل من جهازك نهائيًا.', 'احذف', async () => { await IDB.del('recs', r.id); recsList(itemId, host, opts); }));
    const lbl = opts.showItem && r.item !== 'free' && ITEM(r.item) ? itemTitle(ITEM(r.item)) : '';
    host.append(h('div.recrow', null, playB, h('div.meta', null, h('b', { text: (lbl ? lbl + ' · ' : '') + fmtDate(r.date, true) }), h('div', { text: [mmss(r.dur || 0), r.title || ''].filter(Boolean).join(' · ') })), h('div.row', null, iconBtn('save', 'احفظ نسخة', () => saveFile(`fasaha-${r.item}-${dayStr(new Date(r.date))}.${/mp4|aac|m4a/.test(r.blob.type) ? 'm4a' : /wav/.test(r.blob.type) ? 'wav' : 'webm'}`, r.blob, r.blob.type)), del)));
  });
}

/* ---- the component ---- */
function Studio(opts = {}) {
  const item = opts.item || null, maxSecs = opts.maxSecs || (item && item.secs ? Math.max(30, item.secs * 2.2) : item && item.t === 'improv' ? 180 : 120);
  const wantsText = item ? ['read', 'improv'].includes(item.t) : true;
  const S = { take: null, destroyed: false, heard: '', coachCtl: null, frozen: false };
  // meters
  const fv = h('span.v', { text: '—' }), fw = h('span.w'), dv = h('span.v', { text: '—' }), dw = h('span.w'), vol = h('i');
  const timer = h('span.timer', { text: mmss(0), 'aria-live': 'off' });
  const meters = h('div.meters', null, h('div.meter', null, h('span.k', { text: 'النبرة', title: 'طبقة الصوت' }), fv, fw), h('div.meter', null, h('span.k', { text: 'القوة' }), dv, h('div.vol', { 'aria-hidden': 'true' }, vol), dw), timer);
  const cv = h('canvas.pitchcv', { role: 'img', 'aria-label': 'رسم حيّ لطبقة صوتك وقوته' }), chip = h('span.feedback', { 'aria-live': 'polite' }), cvlabel = h('span.cvlabel', { text: 'مباشر · آخر ٨ ثوانٍ' });
  const scope = h('canvas.scopecv', { 'aria-hidden': 'true' });
  const status = statusLine();
  const recB = h('button.recbig', { type: 'button', 'aria-label': 'ابدأ التسجيل' }, icon('mic'));
  const liveHeard = h('div.heard', { hidden: true });
  const sttT = h('label.toggle', null, h('input', { type: 'checkbox', checked: Prefs.stt ? true : null, onchange: e => { Prefs.stt = e.target.checked; savePrefs(); } }), 'حوّل كلامي إلى نص أثناء التسجيل');
  const monT = h('label.toggle', null, h('input', { type: 'checkbox', checked: Prefs.monitor ? true : null, onchange: e => { setMonitor(e.target.checked); if (e.target.checked) toast('استعمل سماعات الرأس حتى لا يحدث صفير.'); } }), 'اسمع صوتي مباشرة (بالسماعات)');
  const boost = h('label.boost', null, icon('ear'), 'قوة الاستماع', h('input', { type: 'range', min: '1', max: '3', step: '0.1', value: String(Prefs.boost), 'aria-label': 'قوة صوت الاستماع', oninput: e => setBoost(+e.target.value) }));
  const file = h('input', { type: 'file', accept: 'audio/*,video/*', hidden: true });
  const upload = h('div.upload', null, btn('ghost small', 'upload', 'ارفع تسجيلًا', () => file.click()), h('span.note', { text: 'أو سجّل بتطبيق الجهاز ثم ارفعه هنا.' }), file);
  const results = h('div.stack', { 'aria-live': 'polite' });
  const notice = h('div');
  const el = h('div.studio', null,
    notice, meters,
    h('div.cvwrap', null, cv, cvlabel, chip), scope,
    h('div.studioctl', null, h('div.row', null, recB, h('div.stack', { style: 'gap:2px' }, h('b', { text: opts.label || 'اضغط وسجّل' }), status)), h('div.stack', { style: 'gap:0' }, monT, boost, wantsText && Listener.kind() && !hasClaude ? sttT : null)),
    liveHeard, upload, results);
  const showNotice = () => { notice.replaceChildren(); const n = micNotice(); if (n) notice.append(n); };
  showNotice();
  const offMic = Bus.on('mic', showNotice);

  // live view
  let lastUi = 0;
  const view = {
    tick(now, db, f) {
      if (S.destroyed) return;
      if (!S.frozen) drawLive(cv, now, item);
      drawScope(scope);
      if (now - lastUi < 0.12) return; lastUi = now;
      fv.replaceChildren(f ? nf(Math.round(f)) : '—', h('small', { text: f ? 'هرتز' : '' }));
      fw.textContent = f ? (zoneWordF(f) ? 'طبقة ' + zoneWordF(f) : '') : (db > -50 ? 'صوت بلا نغمة (همس أو حرف مهموس)' : 'صامت');
      const r = relDb(db);
      dv.replaceChildren(r != null ? (r >= 0 ? '+' : '−') + nf(Math.abs(r), 0) : nf(Math.round(db)), h('small', { text: r != null ? 'عن العادي' : 'ديسيبل' }));
      dw.textContent = db > -55 && r != null ? loudWord(r) : '';
      vol.style.width = clamp((db + 60) / 55, 0, 1) * 100 + '%';
      if (Eng.recording) timer.textContent = mmss(Rec.elapsed());
      // sustain lock + live chip
      let msg = '';
      if (item && item.t === 'sustain' && Eng.recording) {
        if (!Eng.lock) { const vs = Eng.frames.filter(x => x.f0 && x.t > 0.2); if (vs.length > 18) Eng.lock = median(vs.slice(0, 18).map(x => x.f0)); }
        else if (f) msg = Math.abs(st12(f, Eng.lock)) <= 0.8 ? 'ثابت ✓' : 'عُد إلى الشريط الذهبي';
      } else if (item && item.t === 'zone' && db > -55) {
        if (LOUD_ZONES.includes(item.zone)) msg = r != null ? 'قوتك: ' + loudWord(r) : '';
        else if (f && baseF0()) { const z = zoneOfSt(st12(f, baseF0())); msg = (item.zone === 'ladder' ? 'طبقتك: ' : (z === item.zone ? '✓ ' : '')) + ZONE_WORD[z]; }
      }
      chip.textContent = msg;
    }
  };
  Eng.views.add(view);
  if (Eng.micState === 'off' && opts.autoMic !== false) openMic(); // live waves before the first recording

  const setRec = on => { recB.classList.toggle('on', on); recB.replaceChildren(icon(on ? 'stop' : 'mic')); recB.setAttribute('aria-label', on ? 'أوقف التسجيل' : 'ابدأ التسجيل'); timer.classList.toggle('on', on); };
  let sttText = '';
  async function start() {
    Speaker.stop(); Play.stop(); results.replaceChildren(); S.take = null; S.heard = ''; sttText = ''; S.frozen = false;
    // speech-to-text must start synchronously inside the click
    const useStt = wantsText && Prefs.stt && Listener.kind() === 'web' && !hasClaude;
    if (useStt) { liveHeard.hidden = false; liveHeard.replaceChildren(h('i', { text: 'يستمع...' })); Listener.start({ onPartial: p => { liveHeard.textContent = (sttText + ' ' + p).trim(); }, onFinal: t => { sttText += t; liveHeard.textContent = sttText.trim(); }, onEnd: r => { const m = listenErr(r); if (m && r !== 'stopped' && r !== 'no-speech') status.textContent = m; } }); }
    const ok = await Rec.start(maxSecs);
    if (!ok) { if (useStt) Listener.stop(); liveHeard.hidden = true; status.textContent = 'تعذّر تشغيل الميكروفون.'; showNotice(); return; }
    cvlabel.textContent = 'يسجّل الآن'; setRec(true); status.textContent = item && item.t === 'sustain' ? 'ابدأ الصوت، وسيثبت الشريط الذهبي على طبقتك.' : 'تكلّم الآن... اضغط مرة أخرى للإيقاف.';
    if (opts.onStart) opts.onStart();
  }
  async function stop() {
    const r = await Rec.stop(); setRec(false); cvlabel.textContent = 'مباشر · آخر ٨ ثوانٍ';
    if (Listener.active) { Listener.stop(); await wait(500).catch(() => {}); }
    if (!r) return;
    await assess(r.frames, r.blob, r.dur, sttText.trim());
  }
  recB.onclick = () => { if (Eng.recording) stop(); else start(); };
  file.onchange = async () => {
    const f = file.files && file.files[0]; file.value = ''; if (!f) return;
    if (f.size > 60e6) { status.textContent = 'الملف كبير جدًا. اختر مقطعًا أقصر من خمس دقائق.'; return; }
    status.replaceChildren(h('span.spin'), ' يحلّل التسجيل...');
    try { const audio = await decodeFile(f); const fr = framesFromBuffer(audio, 300); await assess(fr, f, audio.duration, ''); }
    catch { status.textContent = 'تعذّر قراءة هذا الملف. جرّب تسجيلًا بصيغة m4a أو mp3 أو wav.'; }
  };

  async function assess(frames, blob, dur, heard) {
    const a = analyzeFrames(frames);
    if (!a || a.empty) { status.textContent = 'لم يُلتقط صوت كافٍ. اقترب من الميكروفون وتكلّم بوضوح.'; return; }
    const words = heard ? normAr(heard).split(' ').filter(Boolean).length : 0;
    const met = takeMetrics(item, a, item && item.t === 'read' ? 0 : words);
    const v = item ? verdict(item, a) : null;
    S.take = { a, blob, dur, v, met, heard };
    status.textContent = '';
    // progress + history
    const id = item && item.id ? item.id : (opts.histId || 'free');
    Prog.hist.push({ id, d: todayStr(), t: Date.now(), m: met.nums, v: v ? v[0] : null }); if (Prog.hist.length > 200) Prog.hist.splice(0, Prog.hist.length - 200);
    Prog.secs += Math.round(dur || a.total);
    if (!Prog.baseF0 && a.medianF0 && (!item || item.t === 'read' || item.t === 'improv')) Prog.baseF0 = Math.round(a.medianF0);
    if (item && item.id && !opts.noMark && (!v || v[0] !== 'retry')) { if (markDone(item.id)) toast('أحسنت! أُضيف التمرين إلى إنجازك.'); }
    else { bump(1); saveProg(); }
    const recId = await saveTake(id, blob, dur || a.total, v);
    if (S.destroyed) return;
    drawTakeWithPlay();
    renderResults(recId);
    if (opts.onResult) opts.onResult(S.take);
  }
  function drawTakeWithPlay() { if (S.take) { S.frozen = true; cvlabel.textContent = 'محاولتك: الخط نبرتك، والمثلثات الذهبية مواضع الضغط'; drawTake(cv, S.take.a); } }
  function renderResults() {
    const T = S.take; results.replaceChildren();
    const playB = btn('soft', 'play', 'اسمع تسجيلك', null);
    playB.onclick = () => {
      if (!T.blob) return;
      if (Play.playing()) { Play.stop(); return; }
      S.frozen = true; playB.replaceChildren(icon('stop'), 'إيقاف');
      Play.blob(T.blob, { onTime: t => drawTake(cv, T.a, t), onEnd: () => { playB.replaceChildren(icon('play'), 'اسمع تسجيلك'); if (!S.destroyed && S.frozen) drawTake(cv, T.a); } });
    };
    const liveB = btn('ghost', 'wave', 'عُد للرسم المباشر', () => { Play.stop(); S.frozen = false; cvlabel.textContent = 'مباشر · آخر ٨ ثوانٍ'; if (Eng.micState !== 'on') openMic(); });
    if (T.v) results.append(verdictCard(T.v));
    results.append(h('div.metrics', null, ...T.met.list.map(metricCard)));
    if (item) { const sv = stressView(item, T.a); if (sv) results.append(sv); }
    if (T.heard) { if (item && item.t === 'read') results.append(readCheckView(item, T.heard).el); const fl = fillersView(T.heard); if (fl) results.append(fl); }
    results.append(h('div.actions', null, T.blob ? playB : null, liveB));
    results.append(coachBlock());
    if (opts.afterResults) add(results, [opts.afterResults(T)]);
    stagger(results);
  }
  function coachBlock() {
    const out = h('div.stack'), st = statusLine();
    const m = AI.mode();
    if (m === 'none') { out.append(h('div.card.stack', null, h('b', { text: 'رأي المدرّب الذكي' }), h('p.note', { text: 'أضف مفتاح Gemini (مجاني من Google AI Studio) ليستمع المدرّب إلى تسجيلك ويعطيك ملاحظات على النطق والنبرة.' }), aiChip())); return out; }
    const go = btn('gold', 'ai', AI.canHear() ? 'رأي المدرّب (يستمع لتسجيلك)' : 'رأي المدرّب', null), stopB = btn('ghost small', 'stop', 'إيقاف', () => S.coachCtl && S.coachCtl.abort(), { hidden: true });
    const body = h('div');
    go.onclick = async () => {
      const T = S.take; if (!T) return;
      go.disabled = true; stopB.hidden = false; st.replaceChildren(h('span.spin'), AI.canHear() ? ' يستمع المدرّب إلى تسجيلك...' : ' يتأمّل المدرّب قياساتك...');
      S.coachCtl = new AbortController();
      const prev = Prog.hist.filter(x => x.id === (item && item.id ? item.id : (opts.histId || 'free'))).slice(-5, -1).map(x => x.m);
      try {
        const r = await AI.ask({ system: SYS_COACH, prompt: P_coach({ item, metrics: T.met.nums, heard: T.heard, prev, hasAudio: AI.canHear() && !!T.blob }), schema: SC_COACH, audio: AI.canHear() && T.blob ? [T.blob] : [], signal: S.coachCtl.signal });
        if (S.destroyed) return;
        st.textContent = '';
        body.replaceChildren(h('div.card.stack', null, h('div.between.row', null, h('b', { text: 'رأي المدرّب' }), h('span.tag.ink', { text: AI.label() })), coachView(r)));
        if (r.heard && !T.heard) { T.heard = r.heard; if (item && item.t === 'read') body.append(readCheckView(item, r.heard).el); const fl = fillersView(r.heard); if (fl) body.append(fl); }
        bump(1); saveProg();
      } catch (e) { if (!S.destroyed) { st.textContent = AI.errText(e); st.classList.toggle('err', e.code !== 'cancelled'); } }
      finally { go.disabled = false; stopB.hidden = true; }
    };
    out.append(h('div.row', null, go, stopB), st, body);
    return out;
  }
  return {
    el, view,
    get take() { return S.take; },
    async record() { if (!Eng.recording) await start(); },
    async stop() { if (Eng.recording) await stop(); },
    destroy() { S.destroyed = true; Eng.views.delete(view); offMic(); if (S.coachCtl) S.coachCtl.abort(); if (Eng.recording) Rec.stop(); if (Listener.active) Listener.stop(); }
  };
}
