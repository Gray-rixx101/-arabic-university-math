/* ================= screens: polish, library, progress, science, settings ================= */
const practiseText = x => { try { sessionStorage.setItem('fasaha.studio.text', String(x).slice(0, 3000)); } catch {} go('studio'); };

/* ---------- polish: say it beautifully ---------- */
function polishView(r, onPractise) {
  const ver = (k, title, text, main) => text ? h('div.ver' + (main ? '.main' : ''), null, h('h3', { text: title }), h('p', { text }), h('div.row', null, listenBtn('اسمعها', () => text, { cls: 'ghost small', style: k === 'formal' ? 'orator' : 'warm' }), btn('soft small', 'mic', 'تدرّب عليها', () => onPractise(k === 'fusha' && r.paced ? r.paced : text)))) : null;
  return h('div.stack', null,
    h('div.versions', null, ver('white', 'عامية راقية', r.white), ver('fusha', 'فصحى سهلة', r.fusha, true), ver('formal', 'فصحى رسمية', r.formal)),
    r.changes && r.changes.length ? section('ما تغيّر ولماذا', ...r.changes.filter(c => c.from || c.to).map(c => h('div.chg', null, h('span.from', { text: c.from }), h('span.arr', { text: '←' }), h('span.to', { text: c.to }), c.why ? h('span.why', { text: c.why }) : null))) : null,
    r.delivery || r.paced ? h('div.delivery', null, h('h3', { text: 'كيف تلقيها' }), r.delivery ? h('p', { text: r.delivery }) : null, r.paced ? richText(r.paced, h('p.paced')) : null) : null);
}
screen('polish', {
  mic: true, title: 'صقل العبارة', parent: () => 'home',
  render(v) {
    const last = store.get('fasaha.polish.last', null);
    let ctx = last && CONTEXTS.includes(last.ctx) ? last.ctx : CONTEXTS[0], ctl = null;
    const chips = h('div.chips', { role: 'group', 'aria-label': 'المقام' }, ...CONTEXTS.map(c => h('button.chip', { type: 'button', 'aria-pressed': String(c === ctx), onclick: e => { ctx = c; $$('.chip', chips).forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, c)));
    const ta = h('textarea', { rows: 4, 'aria-label': 'ما تريد قوله', placeholder: 'اكتب ما تريد قوله بلهجتك، مثل: ابي منك تسوي لي الشغل بسرعة لأني مستعجل', maxlength: '1500', value: Drafts.get('polish') });
    ta.oninput = () => Drafts.set('polish', ta.value);
    const st = statusLine(), out = h('div.stack', { 'aria-live': 'polite' }), host = swapHost();
    const practise = text => { host.set(Studio({ item: { t: 'read', x: text, tip: 'قلها بنبرة دافئة، وتوقّف عند العلامات، واضغط على الكلمة المظلّلة.' }, noMark: true, histId: 'polish', label: 'سجّل العبارة بصوتك' })); requestAnimationFrame(() => host.el.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' })); };
    const goB = btn('', 'spark', 'اصقل العبارة', null), stopB = btn('ghost', 'stop', 'إيقاف', () => ctl && ctl.abort(), { hidden: true });
    goB.onclick = async () => {
      const text = ta.value.trim(); if (!text) { ta.focus(); return; }
      if (AI.mode() === 'none') { st.textContent = 'أضف مفتاح Gemini من الإعدادات لتصقل أي عبارة. هذا مثال جاهز:'; out.replaceChildren(polishView(EXAMPLE, practise)); return; }
      goB.disabled = true; stopB.hidden = false; st.replaceChildren(h('span.spin'), ' يصوغ المدرّب كلامك بثلاث صيغ...'); ctl = new AbortController();
      try {
        const r = await AI.ask({ system: SYS_COACH, prompt: P_polish(text, ctx), schema: SC_POLISH, signal: ctl.signal });
        st.textContent = ''; out.replaceChildren(polishView(r, practise)); stagger(out);
        store.set('fasaha.polish.last', { text: text.slice(0, 1500), ctx, r }); bump(1); saveProg();
      } catch (e) { st.textContent = AI.errText(e); } finally { goB.disabled = false; stopB.hidden = true; }
    };
    let micB = null;
    if (Listener.kind()) {
      micB = iconBtn('mic', 'قلها بصوتك بدل الكتابة', null, 'solid');
      micB.onclick = () => {
        if (Listener.active) { Listener.stop(); return; }
        let base = ta.value ? ta.value + ' ' : '';
        const ok = Listener.start({ onPartial: p => { ta.value = (base + p).trim(); }, onFinal: t => { base += t + ' '; ta.value = base.trim(); Drafts.set('polish', ta.value); }, onEnd: r => { micB.classList.remove('playing'); const m = listenErr(r); if (m && r !== 'stopped' && r !== 'viewer_stopped') st.textContent = m; } });
        if (ok) { micB.classList.add('playing'); st.textContent = 'أستمع... اضغط مرة أخرى للإيقاف.'; }
      };
    }
    if (last && last.r) out.append(h('p.note', { text: 'آخر عبارة صقلتها: «' + last.text.slice(0, 80) + '»' }), polishView(last.r, practise));
    else out.append(h('p.note', { text: 'مثال على النتيجة:' }), polishView(EXAMPLE, practise));
    v.append(page(
      h('div.lead', null, h('h2', { text: 'صقل العبارة' }), h('p', { text: 'اكتب ما تريد قوله بأي لهجة، فنحوّله إلى ثلاث صيغ لبقة راقية تحفظ معناك وموقفك، مع شرح التغييرات ونصيحة الإلقاء، ثم تتدرّب على قولها بصوتك.' })),
      h('label.lbl', null, 'المقام'), chips, micB ? h('div.row.tarow', null, ta, micB) : ta, h('div.row', null, goB, stopB, AI.mode() === 'none' ? aiChip() : null), st, out, host.el,
      h('a.link', { href: '#/library' }, 'خزانة العبارات الجاهزة (تعمل بلا إنترنت) ←')));
    return () => { if (ctl) ctl.abort(); host.destroy(); if (Listener.active) Listener.stop(); };
  }
});

/* ---------- library: ready refined phrases + rules ---------- */
screen('library', {
  title: 'خزانة العبارات', parent: () => 'home',
  render(v) {
    const cats = [...new Set(PHRASES.map(p => p[0]))];
    let cat = '', q = '';
    const list = h('div.stack'), st = statusLine();
    const search = h('input', { type: 'search', 'aria-label': 'ابحث في العبارات', placeholder: 'ابحث: شكر، اعتذار، طلب...' });
    const chips = h('div.chips', { role: 'group', 'aria-label': 'التصنيف' }, ...['', ...cats].map(c => h('button.chip', { type: 'button', 'aria-pressed': String(c === cat), onclick: e => { cat = c; $$('.chip', chips).forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); draw(); } }, c || 'الكل')));
    function draw() {
      const nq = normAr(q);
      const rows = PHRASES.filter(p => (!cat || p[0] === cat) && (!nq || normAr(p.join(' ')).includes(nq)));
      list.replaceChildren(...(rows.length ? rows.map(p => h('div.ph', null, h('span.from', { text: p[1] }), h('span.arr', { text: '←' }), h('span.to', { text: p[2] }), h('span.ctx', { text: p[0] + ' · ' + p[3] }), h('span.say', null, listenBtn('اسمع', () => p[2], { cls: 'ghost small', style: 'warm', status: st }), btn('ghost small', 'mic', 'تدرّب', () => practiseText(p[2]))))) : [h('p.empty', { text: 'لا نتائج. جرّب كلمة أخرى، أو اصقل عبارتك الخاصة.' })]));
    }
    search.oninput = debounce(() => { q = search.value.trim(); draw(); }, 150);
    draw();
    v.append(page(
      h('div.lead', null, h('h2', { text: 'خزانة العبارات' }), h('p', { text: 'بدائل راقية لعبارات يومية: بدل أن تقول... قل. استمع إليها، ثم تدرّب على قولها بصوتك. استعمل عبارة واحدة اليوم ثلاث مرات.' })),
      search, chips, st, list,
      section('مبادئ الرقي في الكلام', h('div.rules', null, ...RULES.map(([t, d]) => h('div.rule', null, h('b', { text: t }), h('span', { text: d })))))));
  }
});

/* ---------- progress ---------- */
function heatmap() {
  const days = 56, out = h('div.heat', { role: 'img', 'aria-label': 'نشاطك في آخر ثمانية أسابيع' }), d = new Date(); d.setDate(d.getDate() - days + 1);
  for (let i = 0; i < days; i++) { const k = dayStr(d), n = Prog.act[k] || 0; out.append(h('i' + (n >= 6 ? '.l3' : n >= 3 ? '.l2' : n >= 1 ? '.l1' : ''), { title: `${k}: ${nf(n)}` })); d.setDate(d.getDate() + 1); }
  return out;
}
function trendCard(title, key, unit, band, colorVar) {
  const vals = Prog.hist.map(x => x.m && x.m[key]).filter(v => typeof v === 'number').slice(-30);
  if (vals.length < 2) return null;
  const last = vals[vals.length - 1], inBand = last >= band[0] && last <= band[1];
  return h('div.card.stack.trend', null, h('div.between.row', null, h('b', { text: title }), h('span.pill.' + (inBand ? 'good' : 'warn'), { text: `${nf(last, 1)} ${unit}` })),
    h('div.spark', null, sparkSvg(vals, colorVar)), h('span.note', { text: `الهدف ${nf(band[0])}–${nf(band[1])} ${unit} · آخر ${nf(vals.length)} محاولة` }));
}
screen('progress', {
  title: 'تقدّمي', parent: () => 'home',
  render(v) {
    const doneN = ITEMS.filter(i => Prog.done[i.id]).length;
    const stats = h('div.stats', null,
      h('div.stat', null, h('div.k', { text: 'أيام متتالية' }), h('div.v', { text: nf(streak()) }), h('div.s', { text: 'مجموع أيام التدريب ' + nf(Prog.days.length) })),
      h('div.stat', null, h('div.k', { text: 'تمارين منجزة' }), h('div.v', { text: nf(doneN) }), h('div.s', { text: 'من ' + nf(ITEMS.length) })),
      h('div.stat', null, h('div.k', { text: 'برنامج الساعتين' }), h('div.v', { text: nf(Math.round(bootMinutesDone())) }), h('div.s', { text: 'من ' + nf(BOOT_TOTAL) + ' دقيقة' })),
      h('div.stat', null, h('div.k', { text: 'محادثات' }), h('div.v', { text: nf(Prog.talk.sessions.length) }), h('div.s', { text: nf(Math.round(Prog.secs / 60)) + ' دقيقة تسجيل' })));
    const levels = h('div.list', null, h('h3', { text: 'المستويات' }), ...LEVELS.map((L, li) => { const s = levelStats(li); return h('a.rowlink', { href: '#/level/' + (li + 1) }, h('span.ic' + (s.frac >= 1 ? '.done' : ''), { text: nf(li + 1) }), h('span.tt', null, h('b', { text: L.name }), h('div.bar', null, h('i', { style: `width:${Math.round(s.frac * 100)}%` }))), h('span.end', null, `${nf(s.d)}/${nf(s.n)}`, icon('chev', 'chev'))); }));
    const trends = [trendCard('تلوين النبرة', 'range', 'نصف نغمة', [4, 9], '--ink'), trendCard('السرعة', 'wpm', 'كلمة/د', [85, 130], '--gold'), trendCard('ثبات الصوت الممتد', 'steady', 'نصف نغمة', [0, 0.8], '--good'), trendCard('أطول صوت ممتد', 'longest', 'ثانية', [8, 30], '--ink')].filter(Boolean);
    const recHost = h('div.recs');
    const imp = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    imp.onchange = async () => { const f = imp.files && imp.files[0]; imp.value = ''; if (!f) return; const err = await importBackup(f); if (err) toast(err); else { toast('استُعيد تقدّمك ✓'); go('progress', { replace: true }); } };
    const persist = h('span.note');
    (async () => { try { persist.textContent = navigator.storage && navigator.storage.persisted && await navigator.storage.persisted() ? 'التخزين محمي من الحذف التلقائي ✓' : 'قد يحذف المتصفح البيانات إن امتلأت الذاكرة؛ صدّر نسخة احتياطية أحيانًا.'; } catch {} })();
    v.append(page(
      h('div.lead', null, h('h2', { text: 'تقدّمي' }), h('p', { text: 'كل محاولة تُحفظ تلقائيًا على جهازك. هنا ترى أين وصلت وكيف تتغيّر أرقام صوتك.' })),
      stats,
      Prog.boot.base ? section('برنامج الساعتين: قبل وبعد', cmpTable(Prog.boot.base, Prog.boot.final)) : null,
      trends.length ? section('اتجاه أرقامك', h('div.grid2', null, ...trends)) : h('p.note', { text: 'سجّل بعض التمارين لتظهر هنا منحنيات تقدّمك.' }),
      section('نشاطك في ثمانية أسابيع', heatmap(), h('div.row.legendrow', null, h('span.note', { text: 'أقل' }), h('i.l1'), h('i.l2'), h('i.l3'), h('span.note', { text: 'أكثر' }))),
      levels,
      section('كل تسجيلاتك', recHost),
      section('نسخة احتياطية',
        h('p.note', { text: 'انقل تقدّمك إلى جهاز آخر أو احفظه. لا تتضمن النسخة مفتاح Gemini ولا التسجيلات الصوتية.' }),
        h('div.row', null, btn('soft', 'save', 'صدّر نسخة', () => exportBackup()), btn('ghost', 'upload', 'استعد من نسخة', () => imp.click()), imp), persist),
      section('البدء من جديد', h('div.row', null, btn('ghost', 'trash', 'صفّر التقدّم', () => confirmSheet('تصفير التقدّم', 'سيُحذف تقدّمك في المستويات والبرنامج والمحادثات من هذا الجهاز. التسجيلات والمفتاح يبقيان. صدّر نسخة احتياطية أولًا إن أردت.', 'صفّر', () => { Prog = PROG_DEFAULT(); saveProgNow(); SCEN.forEach(s => store.del(chatKey(s.id))); Bus.emit('prog'); toast('بدأت صفحة جديدة.'); go('home', { replace: true }); })),
        btn('ghost', 'trash', 'احذف كل التسجيلات', () => confirmSheet('حذف التسجيلات', 'ستُحذف كل تسجيلاتك ونماذج المختبر من هذا الجهاز نهائيًا.', 'احذف', async () => { for (const r of await IDB.all('recs')) await IDB.del('recs', r.id); for (const r of await IDB.all('refs')) await IDB.del('refs', r.id); Lab.cache.clear(); recsList(null, recHost, { max: 30, showItem: true }); toast('حُذفت التسجيلات.'); }))))));
    recsList(null, recHost, { max: 30, showItem: true });
  }
});

/* ---------- the science ---------- */
screen('science', {
  title: 'العلم وراء البرنامج', parent: () => 'home',
  render(v) {
    const G = [['النفَس والصوت', ['zaccaro', 'hydration', 'titze', 'stemple', 'verdolini', 'fry']], ['النبرة والحضور', ['rosenberg', 'niebuhr', 'klofstad', 'smith']], ['كيف نتعلّم أسرع', ['ericsson', 'hardison', 'foote']], ['الحديث والسوالف والإقناع', ['huang', 'aron', 'boothby', 'clark', 'cowan', 'green', 'antonakis', 'brooks']]];
    v.append(page(
      h('div.lead', null, h('h2', { text: 'العلم وراء البرنامج' }), h('p', { text: 'كل تمرين هنا مبني على دراسة منشورة في مجلة محكّمة، ونذكر قوة الدليل بأمانة: بعضها مراجعات منهجية، وبعضها دراسات أولية.' })),
      ...G.map(([t, keys]) => section(t, h('div.refs', null, ...keys.map(k => SCI[k]).filter(Boolean).map(r => h('div.ref', null, h('b', { text: r.who }), ' · ', h('span.src', { text: r.src }), h('p', { text: r.find }), h('p.note', null, h('b', { text: 'في التطبيق: ' }), r.use)))))),
      h('div.card.stack', null, h('b', { text: 'تنبيه مهم' }), h('p.note', { text: 'هذا التطبيق للتدريب وليس للعلاج. إن كانت لديك بحّة تستمر أكثر من أسبوعين، أو ألم عند الكلام، أو تغيّر مفاجئ في صوتك، فراجع طبيب أنف وأذن وحنجرة أو أخصائي تخاطب.' }), h('p.note', { text: 'القياسات الآلية (النبرة والسرعة والضغط) تقريبية وتتأثر بالميكروفون والضجيج، فاستعملها للمقارنة بين محاولاتك لا كحكم مطلق.' }))));
  }
});

/* ---------- settings: the user's own Gemini key, voices, data ---------- */
screen('prefs', {
  title: 'الإعدادات والذكاء', parent: () => 'home',
  render(v) {
    let ctl = null;
    const st = statusLine(), aiBox = h('div.stack');
    function drawAi() {
      aiBox.replaceChildren();
      if (hasClaude) {
        aiBox.append(h('div.card.stack', null, h('div.row', null, aiChip()), h('p', { text: 'داخل Claude يعمل المدرّب الذكي بذكاء Claude تلقائيًا: يقيّم قياساتك ونصوصك ويحاورك. أما الاستماع لصوتك مباشرة وإلقاء النماذج بأصوات Gemini فيعملان في النسخة المستقلة بمفتاحك الخاص.' }),
          h('a.btn.soft', { href: 'fasaha-app.html', target: '_blank', rel: 'noopener' }, icon('device'), 'افتح النسخة المستقلة')));
        return;
      }
      const has = !!Key.get(), k = Key.get();
      const inp = h('input', { type: 'password', 'aria-label': 'مفتاح Gemini', placeholder: 'AQ.… / AIza…', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', dir: 'ltr', inputmode: 'text' });
      const eye = iconBtn('eye', 'أظهر المفتاح', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; });
      const rem = h('input', { type: 'checkbox', checked: has ? (Key.remembered() ? true : null) : true });
      const saveB = btn('', 'key', has ? 'استبدل المفتاح وجرّبه' : 'احفظ المفتاح وجرّبه', async () => {
        // copying on an Arabic keyboard can add invisible direction marks or quotes around the key
        const key = inp.value.replace(/[\s\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '').replace(/^["'«»]+|["'«»]+$/g, '').replace(/^(?:GEMINI_|GOOGLE_)?API_KEY[=:]/i, '');
        if (!Key.looksValid(key)) { st.textContent = 'هذا لا يشبه مفتاح Gemini. انسخه كاملًا من Google AI Studio.'; st.classList.add('err'); return; }
        Key.set(key, rem.checked); inp.value = ''; await testKey();
      });
      const testB = btn('ghost', 'refresh', 'اختبر الاتصال', () => testKey());
      const delB = btn('ghost', 'trash', 'احذف المفتاح', () => confirmSheet('حذف المفتاح', 'سيُحذف مفتاح Gemini من هذا الجهاز، ويتوقف المدرّب الذكي حتى تضيفه من جديد.', 'احذف', () => { Key.clear(); store.del('fasaha.gmodels'); Gemini.models = null; drawAi(); toast('حُذف المفتاح.'); }));
      aiBox.append(h('div.card.stack', null,
        h('div.between.row', null, h('b', { text: 'مفتاح Gemini الخاص بك' }), aiChip(true)),
        has ? h('p.keyinfo', null, icon('key'), h('span', { dir: 'ltr', text: '••••••••' + k.slice(-4) }), h('span.note', { text: Key.remembered() ? 'محفوظ على هذا الجهاز' : 'لهذه الجلسة فقط' })) : null,
        h('ol.howto', null, h('li', null, 'افتح ', h('a.link', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener noreferrer' }, 'Google AI Studio'), ' وسجّل الدخول بحساب Google.'), h('li', { text: 'اضغط «Create API key» ثم انسخ المفتاح كاملًا (الجديد يبدأ بـ AQ. والقديم بـ AIza، وكلاهما يعمل هنا).' }), h('li', { text: 'الصقه هنا واضغط «احفظ وجرّب». الاستعمال المجاني يكفي للتدريب اليومي في حدوده.' }),
          h('li', { text: 'على آيباد: إن ثبّتّ التطبيق على الشاشة الرئيسية فأضف المفتاح من داخل التطبيق المثبّت نفسه، فهو لا يشارك Safari بياناته.' })),
        h('span.lbl', { text: 'الصق المفتاح هنا كما نسخته (يبدأ بـ AQ. أو AIza)' }), h('div.keyrow', null, inp, eye), h('label.toggle', null, rem, 'احفظه على هذا الجهاز (وإلا يُنسى عند إغلاق التطبيق)'),
        h('div.row', null, saveB, has ? testB : null, has ? delB : null), st,
        h('details.more', null, h('summary', { text: 'الأمان والخصوصية' }), h('ul.howto', null,
          h('li', { text: 'يبقى المفتاح على جهازك فقط، ويُرسل مباشرة إلى خوادم Google، ولا يدخل في النسخ الاحتياطية.' }),
          h('li', { text: 'ما تسجّله وترسله للمدرّب يذهب إلى Google Gemini للتحليل. في الاستعمال المجاني قد تستعمل Google المحتوى لتحسين خدماتها وقد يطّلع عليه مراجعون، فلا ترسل معلومات حساسة. في الخطة المدفوعة لا يُستعمل لذلك.' }),
          h('li', { text: 'للأمان: من Google Cloud Console ← Credentials افتح المفتاح، وقيّده بموقع هذا التطبيق (Websites)، وبواجهة Generative Language API فقط.' }),
          h('li', { text: 'إن شككت أن مفتاحك انكشف، احذفه من AI Studio وأنشئ غيره.' })))));
      if (has) aiBox.append(modelsCard());
    }
    async function testKey() {
      if (ctl) ctl.abort(); ctl = new AbortController();
      st.classList.remove('err'); st.replaceChildren(h('span.spin'), ' يتصل بـ Gemini ويطلب ردًّا قصيرًا...');
      const detail = e => { const d = AI.errDetail(e); return d ? h('code.errdetail', { dir: 'ltr', text: d }) : null; };
      try {
        const r = await Gemini.test(ctl.signal);
        if (r.err) { // the key is fine, but generating failed: show exactly why
          st.replaceChildren(...[h('span', { text: `المفتاح مقبول ✓ (${nf(r.n)} ${r.n >= 3 && r.n <= 10 ? 'نماذج' : 'نموذجًا'})، لكن المدرّب لم يردّ: ${AI.errText(r.err)}` }), detail(r.err)].filter(Boolean));
          st.classList.add('err');
        } else st.textContent = `يعمل ✓ · ردّ المدرّب: «${r.reply || '...'}» · النموذج: ${r.text}${r.main && r.text !== r.main ? ' (الأساسي مزدحم الآن عند Google، فردّ هذا بدلًا منه)' : ''} · الصوت: ${r.tts}`;
        Bus.emit('ai'); drawAiKeepStatus();
      } catch (e) {
        if (e.code === 'cancelled') return;
        st.replaceChildren(...[h('span', { text: AI.errText(e) }), detail(e)].filter(Boolean)); st.classList.add('err');
        // a key Google rejects outright is never kept, so the app does not act as if the coach were on
        if (['bad_key', 'key_expired', 'key_type'].includes(e.code)) { Key.clear(); store.del('fasaha.gmodels'); Gemini.models = null; drawAiKeepStatus(); }
      }
    }
    function drawAiKeepStatus() { const kids = [...st.childNodes], c = st.className; drawAi(); st.replaceChildren(...kids); st.className = c; }
    function modelsCard() {
      const opt = (list, cur) => [h('option', { value: 'auto', selected: cur === 'auto' ? true : null }, 'تلقائي (الأحدث المناسب)'), ...list.map(id => h('option', { value: id, selected: id === cur ? true : null }, id))];
      const tm = h('select', { 'aria-label': 'نموذج المدرّب', onchange: e => { Prefs.gModel = e.target.value; savePrefs(); } }, ...opt(Gemini.textModels(), Prefs.gModel));
      const sm = h('select', { 'aria-label': 'نموذج الصوت', onchange: e => { Prefs.gTtsModel = e.target.value; savePrefs(); } }, ...opt(Gemini.ttsModels(), Prefs.gTtsModel));
      const vs = h('select', { 'aria-label': 'صوت المدرّب', onchange: e => { Prefs.gVoice = e.target.value; savePrefs(); } }, ...GEM_VOICES.map(([n, d]) => h('option', { value: n, selected: n === Prefs.gVoice ? true : null }, `${n} · ${d}`)));
      const vst = statusLine();
      const tryV = listenBtn('جرّب الصوت', () => 'أهلًا بك في فصاحة. الكلمة الطيبة مفتاح القلوب، والصوت الواثق يبدأ من نفَسٍ هادئ.', { cls: 'ghost small', status: vst, style: 'calm' });
      const aiv = h('input', { type: 'checkbox', checked: Prefs.aiVoice ? true : null, onchange: e => { Prefs.aiVoice = e.target.checked; savePrefs(); } });
      return h('div.card.stack', null, h('b', { text: 'النماذج والصوت' }),
        h('div.grid2', null, h('label.lbl', null, 'نموذج المدرّب', tm), h('label.lbl', null, 'نموذج الصوت', sm)),
        h('label.lbl', null, 'صوت القراءة والمحاور', vs), h('div.row', null, tryV), vst,
        h('label.toggle', null, aiv, 'اقرأ النماذج والردود بصوت Gemini الطبيعي (يستهلك من حصتك المجانية)'),
        h('p.note', { text: 'اترك «تلقائي» ليختار التطبيق أحدث نموذج متاح لمفتاحك. غيّره فقط إن ظهرت رسالة أن النموذج غير متاح.' }));
    }
    drawAi();
    // voice & recording
    const rate = segCtl([[0.75, 'بطيء'], [0.9, 'متأنٍّ'], [1, 'عادي']], [0.75, 0.9, 1].reduce((a, b) => Math.abs(b - Prefs.rate) < Math.abs(a - Prefs.rate) ? b : a), r => { Prefs.rate = r; savePrefs(); }, 'سرعة قراءة النماذج');
    const boost = h('input', { type: 'range', min: '1', max: '3', step: '0.1', value: String(Prefs.boost), 'aria-label': 'قوة صوت الاستماع', oninput: e => setBoost(+e.target.value) });
    const mon = h('input', { type: 'checkbox', checked: Prefs.monitor ? true : null, onchange: e => setMonitor(e.target.checked) });
    const stt = h('input', { type: 'checkbox', checked: Prefs.stt ? true : null, onchange: e => { Prefs.stt = e.target.checked; savePrefs(); } });
    const cvoice = cap.tts ? h('select', { 'aria-label': 'صوت Claude', onchange: e => { Prefs.voice = e.target.value; savePrefs(); } }, ...[['buttery', 'دافئ'], ['airy', 'خفيف'], ['glassy', 'صافٍ'], ['rounded', 'ممتلئ']].map(([k, t]) => h('option', { value: k, selected: k === Prefs.voice ? true : null }, t))) : null;
    const theme = hasClaude ? null : segCtl([['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']], Prefs.theme, t => { Prefs.theme = t; savePrefs(); applyTheme(); }, 'المظهر');
    const install = isStandalone() ? h('p.note', { text: 'التطبيق مثبّت على جهازك ✓ ويعمل حتى بلا إنترنت (عدا المدرّب الذكي).' })
      : h('ol.howto', null, h('li', { text: 'افتح التطبيق في Safari على الآيباد (من رابطه المستضاف).' }), h('li', { text: 'اضغط زر المشاركة ⬆︎ ثم «إضافة إلى الشاشة الرئيسية».' }), h('li', { text: 'افتحه من أيقونته: يعمل بملء الشاشة، ويحفظ تقدّمك، ويسمح بالميكروفون.' }), h('li', { text: 'عند أول تسجيل اسمح بالميكروفون. إن رفضته سابقًا: الإعدادات ← Safari ← الميكروفون.' }));
    v.append(page(
      h('div.lead', null, h('h2', { text: 'الإعدادات والذكاء' }), h('p', { text: 'كل شيء هنا يُحفظ تلقائيًا على جهازك.' })),
      section('المدرّب الذكي', aiBox),
      section('الصوت والتسجيل', h('div.card.stack', null,
        h('label.lbl', null, 'سرعة قراءة النماذج', rate),
        cvoice ? h('label.lbl', null, 'صوت Claude', cvoice) : null,
        h('label.boost', null, icon('ear'), 'قوة صوت الاستماع لتسجيلاتك', boost),
        hasClaude ? null : h('label.toggle', null, mon, 'اسمع صوتي مباشرة أثناء التسجيل (بالسماعات فقط)'),
        !hasClaude && Listener.kind() === 'web' ? h('label.toggle', null, stt, 'حوّل كلامي إلى نص أثناء التسجيل (لمطابقة القراءة وعدّ الحشو)') : null,
        h('a.link', { href: '#/calib' }, 'معايرة صوتي ←'))),
      theme ? section('المظهر', theme) : null,
      section('التثبيت على الآيباد', install),
      section('البيانات', h('div.row', null, btn('soft', 'save', 'صدّر نسخة احتياطية', () => exportBackup()), h('a.btn.ghost', { href: '#/progress' }, icon('chart'), 'التقدّم والاستعادة'))),
      section('حول فصاحة', h('p.note', { text: 'فصاحة ٤ · مدرّب عربي للإلقاء والصوت والسوالف. لا خوادم لنا: تقدّمك وتسجيلاتك على جهازك. ما تطلبه من المدرّب الذكي يُرسل إلى Google Gemini بمفتاحك، أو إلى Claude حين تفتحه داخل Claude.' }))));
    return () => { if (ctl) ctl.abort(); };
  }
});
