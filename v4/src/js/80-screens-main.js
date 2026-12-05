/* ================= screens: home, journey, level, exercise ================= */
const styleFor = it => !it ? 'calm' : (it.t === 'read' && /\s\/\s/.test(it.x)) ? 'poetry' : (it.li === 5 && it.ui === 2) ? 'story' : (it.li === 5 || it.c === 'expr') ? 'warm' : it.pace ? 'orator' : 'calm';
function listenBtn(label, getText, opts = {}) {
  const ic = opts.icon || 'ear', b = btn(opts.cls || 'soft', ic, label, null);
  const show = busy => b.replaceChildren(icon(busy ? 'stop' : ic), busy ? 'إيقاف' : label);
  b.onclick = () => {
    if (Speaker.busy && Speaker.owner === b) { Speaker.stop(); return; }
    if (Speaker.owner && Speaker.owner !== b && Speaker.ownerShow) Speaker.ownerShow(false);
    Speaker.owner = b; Speaker.ownerShow = show;
    Speaker.onChange = busy => { if (Speaker.ownerShow) Speaker.ownerShow(busy); };
    Speaker.speak(getText(), { status: opts.status, style: opts.style, rate: Prefs.rate, voice: opts.voice });
  };
  return b;
}
const voiceNote = () => h('span.note', { text: AI.ttsReady() ? 'بصوت Gemini الطبيعي' : cap.tts ? 'بصوت Claude' : 'بصوت الجهاز' });
const rateSel = () => h('div.ratesel', { role: 'group', 'aria-label': 'سرعة النموذج' }, ...[[0.75, 'بطيء'], [0.9, 'متأنٍّ'], [1, 'عادي']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(Math.abs(Prefs.rate - v) < 0.01), onclick: e => { Prefs.rate = v; savePrefs(); $$('button', e.target.parentNode).forEach(b => b.setAttribute('aria-pressed', String(b === e.target))); } }, t)));
const stepIcon = st => ({ learn: 'cap', item: st.item ? TYPE_ICON[st.item.t] : 'mic', measure: 'chart', calib: 'tune', lab: 'lab', talk: 'chat', report: 'target' })[st.t] || 'check';
const stepLabel = st => ({ learn: st.title, item: st.item ? `${TYPE_NAME[st.item.t]}: ${itemTitle(st.item)}` : 'تمرين', measure: 'قياس صوتك', calib: 'معايرة طبقتك وقوتك', lab: 'مختبر المحاكاة', talk: 'محادثة: ' + ((SCEN_BY(st.scen) || {}).title || ''), report: 'تقريرك وخطة ٢١ يومًا' })[st.t] || '';
const bootPath = key => 'boot/' + key.replace('.', '/');
const waveDeco = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 300 120'); s.setAttribute('class', 'wave'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<path d="M0 60 C 25 10, 50 110, 75 60 S 125 10, 150 60 S 200 110, 225 60 S 275 10, 300 60" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M0 80 C 30 50, 60 110, 90 80 S 150 50, 180 80 S 240 110, 300 80" fill="none" stroke="currentColor" stroke-width="3" opacity=".6"/>'; return s; };
const rowLink = (href, ic, title, sub, end, icCls) => h('a.rowlink', { href }, h('span.ic' + (icCls ? '.' + icCls : ''), null, icon(ic)), h('span.tt', null, h('b', { text: title }), sub ? h('span', { text: sub }) : null), h('span.end', null, end || null, icon('chev', 'chev')));

/* ---------- home ---------- */
screen('home', {
  tab: true, title: 'فصاحة',
  render(v) {
    const hr = new Date().getHours(), next = bootNext(), mins = bootMinutesDone();
    const nextSt = next ? BOOT.flatMap(s => s.steps).find(s => s.key === next) : null;
    const started = Object.keys(Prog.boot.done).length > 0;
    const hero = h('section.hero', null, waveDeco(), h('div.herogrid', null,
      h('div.stack', { style: 'gap:6px' },
        h('span.k', { text: (hr < 12 ? 'صباح الخير' : 'مساء الخير') + (streak() ? ` · ${nf(streak())} أيام متتالية` : '') }),
        h('h2', { text: !next ? 'أتممت برنامج الساعتين' : started ? 'واصل برنامج الساعتين' : 'ساعتان تغيّران طريقة كلامك' }),
        h('p', { text: nextSt ? `التالي: ${stepLabel(nextSt)}` : 'ارجع إلى أي مستوى، أو حادث المدرّب في موقف جديد.' }),
        h('div.row', { style: 'margin-top:8px' }, next ? btn('', 'play', started ? 'تابع' : 'ابدأ الآن', () => go(bootPath(next))) : btn('', 'target', 'تقريرك وخطتك', () => go('boot/9/3')), btn('ghost', 'mic', 'الاستوديو', () => go('studio')))),
      h('div.ringwrap', null, ringSvg(mins / BOOT_TOTAL, nf(Math.round(mins)), 'من ' + nf(BOOT_TOTAL) + ' دقيقة'))));
    const doneN = ITEMS.filter(i => Prog.done[i.id]).length;
    const ranges = Prog.hist.filter(x => x.m && x.m.range != null).slice(-8).map(x => x.m.range);
    const stats = h('div.stats', null,
      h('div.stat', null, h('div.k', { text: 'أيام متتالية' }), h('div.v', { text: nf(streak()) }), h('div.s', { text: 'ثلاثة تمارين تكفي يومًا' })),
      h('div.stat', null, h('div.k', { text: 'تمارين منجزة' }), h('div.v', { text: nf(doneN) }), h('div.s', { text: 'من ' + nf(ITEMS.length) })),
      h('div.stat', null, h('div.k', { text: 'دقائق تسجيل' }), h('div.v', { text: nf(Math.round(Prog.secs / 60)) }), h('div.s', { text: 'صوتك يتمرّن' })),
      h('div.stat', null, h('div.k', { text: 'تلوين نبرتك' }), h('div.v', { text: ranges.length ? nf(median(ranges), 1) : '—' }), h('div.s', { text: 'الهدف ٤ إلى ٩ أنصاف نغمة' })));
    const ni = nextItem(), day = Math.floor(Date.now() / 864e5), sc = SCEN[day % (SCEN.length - 1)];
    const today = h('div.list.today', null, h('h3', { text: 'خطة اليوم' }),
      nextSt ? rowLink('#/' + bootPath(next), 'flame', 'برنامج الساعتين', stepLabel(nextSt), null, 'gold') : null,
      !Prog.cal ? rowLink('#/calib', 'tune', 'عايِر صوتك', 'دقيقة واحدة لتعرف طبقتك المريحة وقوتك العادية') : null,
      rowLink('#/ex/' + ni.id, TYPE_ICON[ni.t], 'تمرين اليوم: ' + itemTitle(ni), TYPE_NAME[ni.t] + ' · المستوى ' + nf(ni.li + 1)),
      rowLink('#/talk/' + sc.id, sc.icon, 'سالفة اليوم: ' + sc.title, sc.who));
    const tiles = h('div.tiles', null, ...[['studio', 'mic', 'الاستوديو', 'سجّل وشاهد نبرتك وقوتك مباشرة'], ['lab', 'lab', 'مختبر المحاكاة', 'ارفع أي صوت وقلّده وقارن'], ['talk', 'chat', 'سولف', 'حادث المدرّب في مواقف حقيقية'], ['polish', 'pen', 'صقل العبارة', 'حوّل كلامك إلى عبارة راقية']].map(([r, ic, b, s]) => h('a.tile', { href: '#/' + r }, h('span.ic', null, icon(ic)), h('b', { text: b }), h('span', { text: s }))));
    const ph = PHRASES[day % PHRASES.length], st = statusLine();
    const phrase = h('section.stack', null, h('div.between.row', null, h('h2.sec', { text: 'عبارة اليوم' }), listenBtn('اسمعها', () => ph[2], { cls: 'ghost small', status: st, style: 'warm' })),
      h('div.phrase', null, h('div.a', null, h('span.k', { text: 'بدل أن تقول' }), h('p', { text: ph[1] })), h('div.b', null, h('span.k', { text: 'قل · ' + ph[3] }), h('p', { text: ph[2] }))), st);
    v.append(page(hero, h('div.row.between', null, aiChip(), !isStandalone() && !hasClaude ? h('a.link', { href: '#/prefs' }, 'ثبّته على جهازك') : null), stats, today, tiles, phrase));
  }
});

/* ---------- journey ---------- */
screen('journey', {
  tab: true, title: 'الرحلة',
  render(v) {
    const mins = bootMinutesDone(), next = bootNext();
    const boot = h('a.card.bootcard', { href: '#/boot', style: 'text-decoration:none;color:inherit' },
      h('span.lvnum' + (!next ? '.done' : ''), null, icon('flame')),
      h('span.stack', { style: 'gap:2px' }, h('b.lvname', { text: 'برنامج الساعتين المكثّف' }), h('span.note', { text: `${nf(Math.round(mins))} من ${nf(BOOT_TOTAL)} دقيقة · تسع جلسات مبنية على الدراسات` })),
      h('span.end', null, icon('chev', 'chev')), h('div.bar', { style: 'grid-column:2/4' }, h('i', { style: `width:${Math.round(100 * mins / BOOT_TOTAL)}%` })));
    const cards = LEVELS.map((L, li) => { const s = levelStats(li); return h('a.lvcard', { href: '#/level/' + (li + 1) }, h('span.lvnum' + (s.frac >= 1 ? '.done' : ''), { text: nf(li + 1) }), h('span.lvname', null, L.name, h('small', { text: L.sub })), h('span.lvcount', { text: `${nf(s.d)}/${nf(s.n)}` }), h('div.bar', null, h('i', { style: `width:${Math.round(s.frac * 100)}%` }))); });
    v.append(page(h('div.lead', null, h('h2', { text: 'رحلة الفصاحة' }), h('p', { text: 'ستة مستويات من النَّفَس إلى السوالف والإقناع. ارجع إلى أي مستوى متى شئت، فتقدّمك محفوظ تلقائيًا.' })), boot, ...cards));
  }
});

/* ---------- level ---------- */
screen('level', {
  group: 'journey', parent: () => 'journey',
  title: p => (LEVELS[(+p[0] || 1) - 1] || LEVELS[0]).name,
  render(v, p) {
    const li = clamp((+p[0] || 1) - 1, 0, LEVELS.length - 1), L = LEVELS[li], s = levelStats(li);
    const units = L.units.map((U, ui) => h('section.stack', null,
      U.tip ? h('p.note', { text: U.tip }) : null,
      h('div.list', null, h('h3', { text: `${U.name}${U.sub ? ' · ' + U.sub : ''}` }),
        ...U.items.map(it => rowLink('#/ex/' + it.id, isDone(it.id) ? 'check' : TYPE_ICON[it.t], itemTitle(it), TYPE_NAME[it.t] + (it.secs ? ` · ${nf(it.secs)} ث` : ''), null, isDone(it.id) ? 'done' : '')))));
    v.append(page(h('div.lead', null, h('h2', { text: `المستوى ${nf(li + 1)}: ${L.name}` }), h('p', { text: `${L.sub} · أنجزت ${nf(s.d)} من ${nf(s.n)}` })), h('div.bar', null, h('i', { style: `width:${Math.round(s.frac * 100)}%` })), ...units));
  }
});

/* ---------- exercise ---------- */
function targetsOf(it) {
  const t = [];
  if (it.c) t.push(h('span.target', null, contourIcon(it.c === 'expr' ? 'expr' : it.c), { rise: 'نبرة صاعدة', fall: 'نبرة هابطة', expr: 'نبرة معبّرة' }[it.c]));
  if (it.secs && it.t !== 'improv') t.push(h('span.target', null, icon('wave'), `${nf(it.secs)} ثوانٍ`));
  if (it.t === 'improv') t.push(h('span.target', null, icon('spark'), `${nf(it.secs)} ثانية`));
  if (it.pace) t.push(h('span.target', null, icon('slow'), `${nf(it.pace[0])}–${nf(it.pace[1])} كلمة/دقيقة`));
  if (it.t === 'zone') t.push(h('span.target', null, icon('levels'), ZONE_NAME[it.zone]));
  if (it.t === 'glide') t.push(h('span.target', null, contourIcon(it.dir === 'up' ? 'up' : it.dir === 'down' ? 'down' : 'steps'), it.dir === 'up' ? 'من الأخفض إلى الأعلى' : it.dir === 'down' ? 'من الأعلى إلى الأخفض' : 'درجات'));
  if (/\[/.test(it.x)) t.push(h('span.target', null, icon('target'), 'اضغط على الكلمة المظلّلة'));
  return t;
}
function exCard(it) {
  const body = it.t === 'pair'
    ? [h('div.pairbig', null, it.a, h('em', { text: '/' }), it.b), it.where ? h('p.note', { style: 'text-align:center', text: it.where }) : null, h('div.extext', null, richText(it.x, h('span')))]
    : [richText(it.x, h('div.extext' + (plain(it.x).length > 70 || it.t === 'improv' ? '.long' : '')))];
  return h('div.excard', null,
    h('div.between.row', null, h('span.tag.ink', null, icon(TYPE_ICON[it.t]), TYPE_NAME[it.t]), isDone(it.id) ? h('span.pill.good', { text: 'أنجزته ✓' }) : null),
    h('div.targets', null, ...targetsOf(it)), ...body, it.tip ? h('p.extip', { text: it.tip }) : null);
}
function breathBox(onDone) {
  const orb = h('div.orb', null, h('span', null, h('b', { text: 'جاهز' }), h('small', { text: '٥ دورات' })));
  const st = statusLine(); let timer = 0, running = false;
  const startB = btn('big', 'play', 'ابدأ التنفّس', null);
  const phases = [['شهيق من الأنف', 4, 1], ['احبس بهدوء', 4, 1], ['زفير بطيء من الفم', 6, 0.55]];
  const stop = () => { running = false; clearTimeout(timer); orb.style.setProperty('--t', '.6s'); orb.style.setProperty('--s', '.55'); startB.replaceChildren(icon('play'), 'ابدأ التنفّس'); };
  const run = (cycle, ph, left) => {
    if (!running) return;
    const [name, secs, scale] = phases[ph];
    if (left === secs) { orb.style.setProperty('--t', secs + 's'); orb.style.setProperty('--s', String(scale)); }
    orb.replaceChildren(h('span', null, h('b', { text: name }), h('small', { text: nf(left) })));
    st.textContent = `الدورة ${nf(cycle + 1)} من ٥`;
    timer = setTimeout(() => {
      if (left > 1) return run(cycle, ph, left - 1);
      if (ph < 2) return run(cycle, ph + 1, phases[ph + 1][1]);
      if (cycle < 4) return run(cycle + 1, 0, 4);
      stop(); orb.replaceChildren(h('span', null, h('b', { text: 'أحسنت' }), h('small', { text: '✓' }))); st.textContent = 'أتممت خمس دورات. لاحظ هدوء صوتك الآن.'; onDone && onDone();
    }, 1000);
  };
  startB.onclick = () => { if (running) { stop(); return; } running = true; startB.replaceChildren(icon('stop'), 'أوقف'); run(0, 0, 4); };
  const el = h('div.card.breathbox', null, orb, h('div.stack', null, h('b', { text: 'تنفّس ٤-٤-٦ من البطن' }), h('p.note', { text: 'ضع يدك على بطنك: يتمدد مع الشهيق، ويرجع ببطء مع الزفير. الزفير الأطول يهدّئ الجسم ويثبّت الصوت.' }), startB, st));
  return { el, destroy: stop };
}
function exerciseBlock(it, { onResult, compact } = {}) {
  const st = statusLine();
  const parts = [exCard(it)];
  let comp = null;
  if (it.t !== 'improv' && it.t !== 'breath') parts.push(h('div.actions', null, listenBtn('اسمع النموذج', () => speakable(it), { status: st, style: styleFor(it) }), rateSel(), voiceNote()), st);
  if (it.t === 'breath') { comp = breathBox(() => { markDone(it.id); toast('أحسنت! أُضيف التمرين إلى إنجازك.'); onResult && onResult({ v: ['good'] }); }); parts.push(comp.el); }
  else { comp = Studio({ item: it, onResult, label: it.t === 'sustain' ? 'سجّل الصوت الممتد' : it.t === 'improv' ? 'سجّل كلامك' : 'سجّل قراءتك' }); parts.push(comp.el); }
  return { el: h('div.stack', null, ...parts), destroy: () => comp && comp.destroy() };
}
screen('ex', {
  group: 'journey', mic: true,
  parent: p => { const it = ITEM(p[0]); return it ? 'level/' + (it.li + 1) : 'journey'; },
  title: p => { const it = ITEM(p[0]); return it ? TYPE_NAME[it.t] : 'تمرين'; },
  render(v, p) {
    const it = ITEM(p[0]) || nextItem();
    const L = LEVELS[it.li], U = L.units[it.ui];
    const prev = ITEMS[it.idx - 1], next = ITEMS[it.idx + 1];
    const block = exerciseBlock(it, { onResult: () => { if (next) nextRow.hidden = false; } });
    const nextRow = h('div.row.between', { hidden: true }, h('span.note', { text: 'جاهز للتالي؟' }), next ? btn('', 'chev', 'التمرين التالي', () => go('ex/' + next.id)) : null);
    v.append(page(
      h('div.exhead', null, h('div.crumb', null, 'المستوى ' + nf(it.li + 1) + ' · ', h('b', { text: L.name }), ' · ' + U.name), h('div.row', null, prev ? btn('ghost small', null, 'السابق', () => go('ex/' + prev.id, { dir: 'back' })) : null, next ? btn('ghost small', null, 'التالي', () => go('ex/' + next.id)) : null)),
      block.el, nextRow));
    return () => block.destroy();
  }
});
