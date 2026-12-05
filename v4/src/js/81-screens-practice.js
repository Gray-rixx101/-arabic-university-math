/* ================= screens: studio, calibration, two-hour program ================= */
/* one studio at a time: a host that swaps components and destroys the old one */
function swapHost() {
  let comp = null; const el = h('div.stack');
  return { el, set(c) { if (comp && comp.destroy) comp.destroy(); comp = c; el.replaceChildren(); if (c) el.append(c.el); stagger(el); }, destroy() { if (comp && comp.destroy) comp.destroy(); comp = null; } };
}
const segCtl = (opts, val, onPick, label) => { const s = h('div.seg', { role: 'group', 'aria-label': label || '' }); opts.forEach(([v, t, dis]) => s.append(h('button', { type: 'button', 'aria-pressed': String(v === val), disabled: dis || null, onclick: e => { const me = e.currentTarget; $$('button', s).forEach(b => b.setAttribute('aria-pressed', String(b === me))); onPick(v); } }, t))); return s; };
const howToRead = () => h('details.more', null, h('summary', { text: 'كيف أقرأ الرسم؟' }), h('ul.howto', null,
  h('li', { text: 'الخط المتحرك نبرة صوتك (طبقته): يصعد حين ترفع النغمة، وينزل حين تخفضها. الزمن يجري من اليمين إلى اليسار، والنقطة على الحافة اليسرى صوتك الآن.' }),
  h('li', { text: 'الظلّ في أسفل الرسم قوة صوتك (الموجات): يطول حين يعلو صوتك، ويقصر حين يهدأ.' }),
  h('li', { text: 'بعد المعايرة: الشريط الذهبي العلوي منطقة الطبقة المرتفعة، والداكن السفلي المنخفضة، وبينهما طبقتك المريحة.' }),
  h('li', { text: 'بعد التسجيل: المثلثات الذهبية مواضع الضغط (النبر)، والمساحات الباهتة وقفاتك.' })));

/* ---------- studio ---------- */
screen('studio', {
  tab: true, mic: true, title: 'الاستوديو',
  render(v) {
    const host = swapHost();
    const ta = h('textarea', { rows: 4, 'aria-label': 'نص القراءة', placeholder: 'اكتب أو الصق نصًا تتدرّب على إلقائه: كلمة، خطبة، بيت شعر... ضع | للوقفة القصيرة و|| للطويلة، و[الكلمة] لموضع الضغط.', value: Drafts.get('free') });
    ta.oninput = () => Drafts.set('free', ta.value);
    const readBox = h('div.stack', { hidden: true }, ta, h('div.row', null, btn('', 'text', 'ثبّت النص وتدرّب عليه', () => {
      const x = ta.value.trim().slice(0, 3000); if (!x) { ta.focus(); return; }
      mount({ t: 'read', x, tip: 'سجّل قراءتك، ثم اسمعها وانظر سرعتك ووقفاتك وتلوين نبرتك.' });
    }), btn('ghost', 'pen', 'صُغه بلغة أرقى أولًا', () => { Drafts.set('polish', ta.value); go('polish'); })));
    const textCard = h('div');
    function mount(item) {
      textCard.replaceChildren();
      if (item) textCard.append(h('div.excard', null, h('div.between.row', null, h('span.tag.ink', null, icon('text'), 'نصك'), listenBtn('اسمعه', () => item.x, { cls: 'ghost small', style: styleFor(item) })), richText(item.x, h('div.extext' + (plain(item.x).length > 70 ? '.long' : '')))));
      host.set(Studio({ item, histId: item ? 'free.read' : 'free', noMark: true, label: item ? 'سجّل قراءتك' : 'سجّل أي كلام' }));
    }
    const seg = segCtl([['free', 'كلام حر'], ['read', 'اقرأ نصًا']], 'free', m => { readBox.hidden = m !== 'read'; if (m === 'free') mount(null); else if (ta.value.trim()) readBox.querySelector('.btn').click(); else ta.focus(); }, 'نوع التسجيل');
    const recHost = h('div.recs');
    v.append(page(
      h('div.lead', null, h('h2', { text: 'الاستوديو' }), h('p', { text: 'تكلّم وشاهد نبرتك وقوة صوتك تتحركان أمامك مباشرة، ثم سجّل واسمع نفسك بصوت عالٍ مع تحليل كامل.' })),
      h('div.row.between', null, seg, aiChip()), readBox, textCard, host.el, howToRead(),
      section('تسجيلاتك الأخيرة', recHost, h('p.note', { text: 'تُحفظ آخر ٤٠ محاولة على جهازك فقط.' }))));
    let oneShot = ''; try { oneShot = sessionStorage.getItem('fasaha.studio.text') || ''; sessionStorage.setItem('fasaha.studio.text', ''); } catch {}
    if (oneShot) { ta.value = oneShot; Drafts.set('free', oneShot); readBox.hidden = false; $$('button', seg).forEach((x, i) => x.setAttribute('aria-pressed', String(i === 1))); mount({ t: 'read', x: oneShot, tip: 'سجّل العبارة بنبرة دافئة واثقة، ثم اسمع نفسك.' }); }
    else mount(null);
    recsList(null, recHost, { max: 12, showItem: true });
    const off = Bus.on('prog', debounce(() => recsList(null, recHost, { max: 12, showItem: true }), 800));
    return () => { host.destroy(); off(); };
  }
});

/* ---------- calibration ---------- */
const CALIB_TEXT = 'السلام عليكم ورحمة الله، أنا بخير والحمد لله، وأتمنى لك يومًا جميلًا.';
function calibResult() {
  const c = Prog.cal; if (!c) return null;
  const list = [{ k: 'طبقتك المريحة', v: nf(c.f0), u: 'هرتز', r: ['none', 'محور الرسم'], hint: 'منها تنزل للحاسم الهادئ، وتصعد للحماسة.' }];
  if (c.db != null) list.push({ k: 'قوة صوتك العادي', v: nf(c.db, 1), u: 'ديسيبل', r: ['none', 'مرجع نسبي'], hint: 'تُقاس تمارين القوة نسبةً إليه.' });
  if (c.lo && c.hi) { const r = 12 * Math.log2(c.hi / c.lo); list.push({ k: 'مدى صوتك', v: nf(r, 1), u: 'نصف نغمة', r: [r >= 12 ? 'good' : 'warn', r >= 12 ? 'مدى واسع' : 'يتّسع بالتمرين'], hint: `من ${nf(Math.round(c.lo))} إلى ${nf(Math.round(c.hi))} هرتز` }); }
  return h('div.card.stack', null, h('div.between.row', null, h('b', { text: 'نتيجة معايرتك' }), c.d ? h('span.tag', { text: fmtDate(new Date(c.d).getTime()) }) : null),
    h('div.metrics', null, ...list.map(metricCard)),
    h('p.note', { text: 'من الآن تُرسم مناطق الطبقة المنخفضة والمرتفعة حول طبقتك، وتُقاس قوتك نسبةً إلى صوتك العادي. أعد المعايرة إذا تغيّر الميكروفون أو المكان.' }));
}
function calibBlock(onDone) {
  const host = swapHost(), res = h('div'), showRes = () => res.replaceChildren(calibResult() || '');
  const base = () => Studio({
    item: { t: 'read', x: CALIB_TEXT, id: 'calib', tip: 'اقرأها بصوتك الطبيعي المريح كأنك تحدّث صديقًا، دون تمثيل، وعلى بعد شبر من الجهاز.' }, noMark: true, histId: 'calib', label: 'اقرأ الجملة بصوتك العادي',
    onResult: T => {
      const a = T.a; if (!a.medianF0) { toast('لم تُلتقط نغمة كافية. أعد القراءة بصوت أوضح.'); return; }
      Prog.cal = Object.assign({}, Prog.cal || {}, { f0: Math.round(a.medianF0), db: a.voicedDb != null ? +a.voicedDb.toFixed(1) : null, d: todayStr() });
      Prog.baseF0 = Prog.cal.f0; saveProg(); showRes(); toast('حُفظت معايرتك ✓'); onDone && onDone();
    },
    afterResults: () => h('div.row', null, btn('soft', 'levels', 'التالي: اعرف مدى صوتك', () => pick('range')))
  });
  const range = () => Studio({
    item: { t: 'glide', x: 'آآآآآ', dir: 'up', id: 'calib.range', tip: 'ابدأ من أخفض نغمة مريحة، وانزلق ببطء إلى أعلى نغمة دون إجهاد أو صراخ.' }, noMark: true, histId: 'calib.range', label: 'انزلق من الأخفض إلى الأعلى',
    onResult: T => {
      const f = T.a.pts.map(p => p.f); if (f.length < 12 || !Prog.cal) return;
      Prog.cal.lo = Math.round(pct(f, 0.04)); Prog.cal.hi = Math.round(pct(f, 0.96)); saveProg(); showRes();
    }
  });
  const intro = h('div.excard', null, h('div.targets', null, h('span.target', null, icon('tune'), 'دقيقة واحدة')), h('div.extext', { text: CALIB_TEXT }), h('p.extip', { text: 'اقرأ الجملة بصوتك اليومي. نقيس طبقتك المريحة وقوة صوتك العادي، فتصبح كل القياسات بعدها نسبةً إليك أنت.' }));
  const seg = segCtl([['base', '١. طبقتك وقوتك'], ['range', '٢. مدى صوتك']], 'base', k => pick(k, true), 'خطوات المعايرة');
  function pick(k, fromSeg) {
    if (k === 'range' && !Prog.cal) { toast('ابدأ بالخطوة الأولى.'); return; }
    if (!fromSeg) $$('button', seg).forEach((b, i) => b.setAttribute('aria-pressed', String(i === (k === 'base' ? 0 : 1))));
    intro.hidden = k !== 'base'; host.set(k === 'base' ? base() : range());
  }
  showRes(); pick('base', true);
  return { el: h('div.stack', null, seg, intro, host.el, res), destroy: () => host.destroy() };
}
screen('calib', {
  mic: true, title: 'معايرة صوتي', parent: () => 'home',
  render(v) {
    const b = calibBlock();
    v.append(page(h('div.lead', null, h('h2', { text: 'معايرة صوتك' }), h('p', { text: 'كل صوت مختلف. نعرف طبقتك المريحة وقوتك العادية ومداك، لتُقاس تمارين الطبقات والقوة على صوتك أنت لا على صوت مثالي.' })), b.el));
    return () => b.destroy();
  }
});

/* ---------- the two-hour program ---------- */
const BootTask = { // lets the lab or a conversation complete the program step that opened it
  set(kind, key) { try { sessionStorage.setItem('fasaha.bt', JSON.stringify({ kind, key, t: Date.now() })); } catch {} },
  done(kind) {
    let o = null; try { o = JSON.parse(sessionStorage.getItem('fasaha.bt') || 'null'); } catch {}
    if (!o || o.kind !== kind || Date.now() - o.t > 4 * 3600e3 || typeof o.key !== 'string') return;
    try { sessionStorage.removeItem('fasaha.bt'); } catch {}
    if (markBootStep(o.key)) toast('أُنجزت خطوة في برنامج الساعتين ✓');
  }
};
function markBootStep(key) {
  if (!BOOT.some(s => s.steps.some(st => st.key === key))) return false;
  const first = !Prog.boot.done[key];
  if (first) { Prog.boot.done[key] = Date.now(); bump(1); }
  if (!Prog.boot.started) Prog.boot.started = Date.now();
  if (!bootNext() && !Prog.boot.finished) Prog.boot.finished = Date.now();
  saveProg(); return first;
}
const CMP_ROWS = [
  ['passage', 'wpm', 'سرعة القراءة', [85, 130]], ['passage', 'range', 'تلوين النبرة في القراءة', [4, 9]], ['passage', 'ppm', 'الوقفات في الدقيقة', [4, 16]],
  ['passage', 'loud', 'تفاوت القوة', [3, 8.5]], ['improv', 'range', 'تلوين النبرة في الارتجال', [4, 9]], ['improv', 'speech', 'مدة الكلام في ٣٠ ثانية', [24, 40]], ['improv', 'wpm', 'سرعة الارتجال', [85, 130]]
];
function cmpTable(base, fin) {
  const cells = ['المقياس', 'قبل', 'بعد', 'الحكم'].map(t => h('div', { text: t }));
  const fmt = v => v == null ? '—' : nf(v, 1), dist = ([lo, hi], v) => v < lo ? lo - v : v > hi ? v - hi : 0;
  let rows = 0;
  CMP_ROWS.forEach(([part, k, label, band]) => {
    const a = base && base[part] ? base[part][k] : null, b = fin && fin[part] ? fin[part][k] : null;
    if (a == null && b == null) return; rows++;
    let cls = '', txt = '—';
    if (a != null && b != null) { const da = dist(band, a), db = dist(band, b); if (db < da - 0.05) { cls = '.up'; txt = 'تحسّن ↑'; } else if (db > da + 0.05) { cls = '.down'; txt = 'يحتاج تمرينًا'; } else if (db === 0) { cls = '.up'; txt = 'في النطاق ✓'; } else txt = 'كما هو'; }
    else if (b != null) txt = dist(band, b) === 0 ? 'في النطاق ✓' : 'خارج النطاق';
    cells.push(h('div', { text: label }), h('div', { text: fmt(a) }), h('div', { text: fmt(b) }), h('div' + cls, { text: txt }));
  });
  return rows ? h('div.cmp', { role: 'table', 'aria-label': 'مقارنة القياس قبل البرنامج وبعده' }, ...cells) : h('p.note', { text: 'لا توجد قياسات بعد.' });
}
function measureBlock(phase, onDone) {
  const host = swapHost(), parts = [['passage', MEASURE.passage, '١. اقرأ الفقرة'], ['improv', MEASURE.improv, '٢. عرّف بنفسك']];
  const sum = h('div');
  const showSum = () => { const r = Prog.boot[phase]; sum.replaceChildren(); if (!r) return; sum.append(phase === 'final' && Prog.boot.base ? section('قبل البرنامج وبعده', cmpTable(Prog.boot.base, r)) : section('قياسك محفوظ', cmpTable(null, r))); };
  const seg = segCtl(parts.map(([k, , t]) => [k, t]), 'passage', k => show(k), 'جزءا القياس');
  function show(k) {
    const [key, it] = parts.find(p => p[0] === k);
    host.set(exerciseLike(it, key));
  }
  function exerciseLike(it, key) {
    const card = exCard(it), st = statusLine();
    const comp = Studio({
      item: it, noMark: true, label: key === 'passage' ? 'سجّل قراءتك للفقرة' : 'سجّل تعريفك بنفسك',
      onResult: T => { const r = Object.assign({}, Prog.boot[phase] || {}); r[key] = T.met.nums; r.d = todayStr(); Prog.boot[phase] = r; saveProg(); showSum(); if (r.passage && r.improv && onDone) onDone(); },
      afterResults: () => key === 'passage' ? h('div.row', null, btn('soft', 'chev', 'التالي: عرّف بنفسك', () => { $$('button', seg).forEach((b, i) => b.setAttribute('aria-pressed', String(i === 1))); show('improv'); })) : null
    });
    return { el: h('div.stack', null, card, it.t === 'read' ? h('div.actions', null, listenBtn('اسمع النموذج', () => speakable(it), { status: st, style: 'orator' }), voiceNote()) : null, st, comp.el), destroy: () => comp.destroy() };
  }
  showSum(); show('passage');
  return { el: h('div.stack', null, h('p.note', { text: phase === 'base' ? 'سجّل بصوتك المعتاد تمامًا، فالمطلوب صورة صادقة لا أفضل أداء.' : 'الفقرة نفسها والتعريف نفسه. طبّق كل ما تعلمته في الساعتين.' }), seg, host.el, sum), destroy: () => host.destroy() };
}
function bootReportBlock() {
  const base = Prog.boot.base, fin = Prog.boot.final, out = h('div.stack');
  if (!fin) out.append(h('div.card.stack', null, h('b', { text: 'أكمل القياس الأخير أولًا' }), h('p.note', { text: 'ستظهر هنا مقارنة صوتك قبل البرنامج وبعده.' }), btn('soft', 'chart', 'إلى القياس الأخير', () => go('boot/9/2'))));
  else out.append(section('صوتك قبل البرنامج وبعده', cmpTable(base, fin)));
  if (fin && AI.mode() !== 'none') {
    const st = statusLine(), body = h('div'), b = btn('gold', 'ai', 'قراءة المدرّب لتقدّمك', null); let ctl = null;
    b.onclick = async () => {
      b.disabled = true; st.replaceChildren(h('span.spin'), ' يقرأ المدرّب أرقامك...'); ctl = new AbortController();
      try {
        const r = await AI.ask({ system: SYS_COACH, prompt: P_bootReport({ base, final: fin }), schema: SC_BOOTREP, signal: ctl.signal });
        st.textContent = '';
        body.replaceChildren(h('div.card.stack', null, h('p', { text: r.summary }),
          r.wins && r.wins.length ? h('div.ailist', null, ...r.wins.filter(Boolean).map(w => h('div.it', null, h('b', { text: 'تحسّن' }), h('span', { text: w })))) : null,
          r.focus && r.focus.length ? h('div.ailist', null, ...r.focus.filter(f => f.skill).map(f => h('div.it.warn', null, h('b', { text: f.skill }), f.why ? h('span', { text: f.why }) : null, f.drill ? h('span', null, h('b', { text: 'تمرين يومي: ' }), f.drill) : null))) : null,
          r.habit ? h('p.extip', { text: 'عادة الغد: ' + r.habit }) : null));
      } catch (e) { st.textContent = AI.errText(e); } finally { b.disabled = false; }
    };
    out.append(h('div.row', null, b), st, body);
  }
  const startD = Prog.boot.finished || Date.now(), day = clamp(Math.floor((Date.now() - startD) / 864e5) + 1, 1, 21);
  out.append(section('خطتك لـ ٢١ يومًا', h('p.note', { text: 'عشر دقائق في اليوم تحوّل ما تعلمته إلى عادة. اختر من كل يوم ثلاثة بنود على الأقل.' }),
    h('div.plan', null, ...PLAN21.map(w => h('div.wk' + (day >= w.days[0] && day <= w.days[1] ? '.now' : ''), null, h('b', { text: `${w.title} (اليوم ${nf(w.days[0])}–${nf(w.days[1])})` }), h('ul', null, ...w.daily.map(d => h('li', { text: d }))))))));
  out.append(h('div.row', null, btn('', 'path', 'إلى رحلة المستويات', () => go('journey')), btn('ghost', 'chat', 'سولف مع المدرّب', () => go('talk'))));
  return { el: out, destroy: () => {} };
}

function bootOverview(v) {
  const mins = bootMinutesDone(), next = bootNext(), started = Object.keys(Prog.boot.done).length > 0;
  const hero = h('section.hero', null, waveDeco(), h('div.herogrid', null,
    h('div.stack', { style: 'gap:6px' }, h('span.k', { text: 'برنامج مكثّف مبني على الدراسات' }), h('h2', { text: 'ساعتان تغيّران طريقة كلامك' }),
      h('p', { text: 'تقيس صوتك أولًا، ثم تتدرّب على النفَس والطبقات والوضوح والنبر والوقفات والسوالف والإقناع، ثم تقيس مرة أخرى وترى الفرق بالأرقام.' }),
      h('div.row', { style: 'margin-top:8px' }, next ? btn('', 'play', started ? 'تابع من حيث توقفت' : 'ابدأ البرنامج', () => go(bootPath(next))) : btn('', 'target', 'تقريرك وخطتك', () => go('boot/9/3')))),
    h('div.ringwrap', null, ringSvg(mins / BOOT_TOTAL, nf(Math.round(mins)), 'من ' + nf(BOOT_TOTAL) + ' دقيقة'))));
  const cards = BOOT.map(s => { const d = s.steps.filter(st => Prog.boot.done[st.key]).length, all = d === s.steps.length; return h('a.lvcard', { href: '#/boot/' + s.n }, h('span.lvnum' + (all ? '.done' : ''), { text: all ? '✓' : nf(s.n) }), h('span.lvname', null, s.title, h('small', { text: s.goal })), h('span.lvcount', { text: nf(s.mins) + ' د' }), h('div.bar', null, h('i', { style: `width:${Math.round(100 * d / s.steps.length)}%` }))); });
  v.append(page(hero, h('p.note', { text: 'نصيحة: اشرب ماءً، واجلس معتدلًا، واستعمل سماعات إن أردت سماع نفسك مباشرة. يحفظ التطبيق كل خطوة تلقائيًا، فتستطيع التوقف والعودة متى شئت.' }), ...cards,
    Prog.boot.base ? section('قياسك', cmpTable(Prog.boot.base, Prog.boot.final)) : null,
    h('a.link', { href: '#/science' }, 'العلم وراء البرنامج ←')));
}
const STEP_SUB = { learn: 'درس قصير مع الدليل العلمي', item: 'تمرين مع تحليل فوري', measure: 'قراءة فقرة وتعريف بالنفس', calib: 'دقيقة واحدة', lab: 'محاكاة نموذج ومقارنة', talk: 'محادثة مع المدرّب الذكي', report: 'المقارنة والخطة' };
function bootSession(v, s) {
  const d = s.steps.filter(st => Prog.boot.done[st.key]).length, all = d === s.steps.length, nextS = BOOT[s.n];
  const firstOpen = s.steps.find(st => !Prog.boot.done[st.key]) || s.steps[0];
  v.append(page(
    h('div.lead', null, h('h2', { text: `الجلسة ${nf(s.n)}: ${s.title}` }), h('p', { text: `${s.goal} · ${nf(s.mins)} دقيقة` })),
    h('div.stepper', { 'aria-hidden': 'true' }, ...s.steps.map(st => h('i' + (Prog.boot.done[st.key] ? '.done' : '')))),
    all ? h('div.verdict.good', { role: 'status' }, h('span.badge', { text: '✓' }), h('b', { text: 'أتممت هذه الجلسة' }), h('span', { text: nextS ? 'أحسنت! خذ نفسًا وانتقل إلى الجلسة التالية.' : 'أتممت البرنامج كله. شاهد تقريرك وخطتك.' })) : null,
    h('div.list', null, h('h3', { text: 'الخطوات' }), ...s.steps.map(st => rowLink('#/' + bootPath(st.key), Prog.boot.done[st.key] ? 'check' : stepIcon(st), stepLabel(st), STEP_SUB[st.t] || '', null, Prog.boot.done[st.key] ? 'done' : ''))),
    h('div.row', null, all && nextS ? btn('', 'play', 'الجلسة التالية: ' + nextS.title, () => go('boot/' + nextS.n)) : btn('', 'play', d ? 'تابع' : 'ابدأ الجلسة', () => go(bootPath(firstOpen.key))), btn('ghost', 'flame', 'كل الجلسات', () => go('boot', { dir: 'back' })))));
}
function bootStep(v, s, st) {
  const idx = s.steps.indexOf(st), last = idx === s.steps.length - 1;
  if (!Prog.boot.started) Prog.boot.started = Date.now();
  Prog.boot.last = st.key; saveProg();
  let comp = null;
  const nextPath = last ? 'boot/' + s.n : bootPath(s.steps[idx + 1].key);
  const prevPath = idx > 0 ? bootPath(s.steps[idx - 1].key) : 'boot/' + s.n;
  const nextB = btn('', null, '', () => { if (st.t === 'learn') markBootStep(st.key); go(nextPath); });
  const setNext = () => { const done = !!Prog.boot.done[st.key]; nextB.replaceChildren(document.createTextNode(st.t === 'learn' ? (last ? 'فهمت، أنهِ الجلسة' : 'فهمت، التالي') : done ? (last ? 'أنهِ الجلسة' : 'التالي') : 'تخطَّ الآن'), icon('chev')); nextB.className = 'btn' + (done || st.t === 'learn' ? '' : ' ghost'); };
  const doneStep = () => { markBootStep(st.key); setNext(); };
  const body = h('div.stack');
  if (st.t === 'learn') {
    const status = statusLine();
    body.append(h('article.learn', null, h('h3', { text: st.title }), ...st.body.map(p => h('p', { text: p })),
      h('div.actions', null, listenBtn('استمع للدرس', () => st.body.join(' || '), { status, style: 'calm' }), voiceNote()), status,
      st.refs.length ? h('div.refs', null, h('b', { text: 'من الدراسات' }), ...st.refs.map(k => SCI[k]).filter(Boolean).map(r => h('div.ref', null, h('b', { text: r.who }), ' · ', h('span.src', { text: r.src }), h('div', { text: r.find })))) : null));
  } else if (st.t === 'item' && st.item) {
    let tries = 0;
    comp = exerciseBlock(st.item, { onResult: T => { tries++; if (!T || !T.v || T.v[0] !== 'retry' || tries >= 2) doneStep(); } });
    body.append(comp.el);
  } else if (st.t === 'measure') {
    comp = measureBlock(st.phase, doneStep); body.append(comp.el);
  } else if (st.t === 'calib') {
    comp = calibBlock(doneStep); body.append(comp.el);
  } else if (st.t === 'lab') {
    body.append(h('div.card.stack', null, h('span.tag.ink', null, icon('lab'), 'مختبر المحاكاة'), h('h3', { text: 'قلّد نموذجًا وقارن نبرتك بنبرته' }),
      h('p', { text: 'افتح المختبر، واختر جملة نموذجية بصوت طبيعي أو ارفع صوت متحدث تحبه، ثم قلّده جملةً جملة. سترى خط نبرتك فوق خط النموذج، ونسبة التشابه في التنغيم والضغط والإيقاع.' }),
      h('p.note', { text: 'التظليل (ترديد نموذج مسموع ومحاكاته) من الطرق المثبتة لتحسين التنغيم والطلاقة.' }),
      h('div.row', null, btn('', 'lab', 'افتح المختبر', () => { BootTask.set('lab', st.key); go('lab'); }), btn('ghost', 'check', 'أنجزتها', doneStep))));
  } else if (st.t === 'talk') {
    const sc = SCEN_BY(st.scen);
    body.append(h('div.card.stack', null, h('span.tag.ink', null, icon(sc.icon), 'محادثة حقيقية'), h('h3', { text: sc.title + ' · ' + sc.who }), h('p', { text: 'الهدف: ' + sc.goal }),
      h('ul.howto', null, ...sc.tips.map(t => h('li', { text: t }))),
      AI.mode() === 'none' ? h('div.stack', null, h('p.note', { text: 'المحادثة تحتاج المدرّب الذكي. أضف مفتاح Gemini من الإعدادات، أو تخطَّ هذه الخطوة الآن وعد إليها لاحقًا.' }), aiChip()) : null,
      h('div.row', null, AI.mode() !== 'none' ? btn('', 'chat', 'ابدأ المحادثة', () => { BootTask.set('talk:' + sc.id, st.key); go('talk/' + sc.id); }) : null, btn('ghost', 'check', 'أنجزتها', doneStep))));
  } else if (st.t === 'report') {
    comp = bootReportBlock(); body.append(comp.el);
    if (Prog.boot.final) markBootStep(st.key);
  }
  setNext();
  const offP = Bus.on('prog', setNext);
  v.append(page(
    h('div.exhead', null, h('div.crumb', null, `الجلسة ${nf(s.n)} من ${nf(BOOT.length)} · `, h('b', { text: s.title }), ` · الخطوة ${nf(idx + 1)} من ${nf(s.steps.length)}`)),
    h('div.stepper', { 'aria-hidden': 'true' }, ...s.steps.map((x, i) => h('i' + (i === idx ? '.cur' : Prog.boot.done[x.key] ? '.done' : '')))),
    body,
    h('nav.stepnav', { 'aria-label': 'التنقل بين الخطوات' }, btn('ghost', null, 'السابق', () => go(prevPath, { dir: 'back' })), h('span.note', { text: `${nf(idx + 1)} / ${nf(s.steps.length)}` }), nextB)));
  return () => { offP(); if (comp) comp.destroy(); };
}
screen('boot', {
  mic: p => p.length >= 2,
  title: p => !p.length ? 'برنامج الساعتين' : `الجلسة ${nf(clamp(+p[0] || 1, 1, BOOT.length))}`,
  parent: p => p.length >= 2 ? 'boot/' + p[0] : p.length === 1 ? 'boot' : 'home',
  render(v, p) {
    if (!p.length) return bootOverview(v);
    const s = BOOT[clamp((+p[0] || 1) - 1, 0, BOOT.length - 1)];
    if (p.length === 1) return bootSession(v, s);
    const st = s.steps[clamp((+p[1] || 1) - 1, 0, s.steps.length - 1)];
    return bootStep(v, s, st);
  }
});
