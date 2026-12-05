/* ================= talk (السوالف): role-play conversations with the AI coach ================= */
const TALK_VOICE = { majlis: 'Algenib', colleague: 'Puck', interview: 'Kore', disagree: 'Zubenelgenubi', pitch: 'Orus', student: 'Achird', occasion: 'Sadaltager', free: 'Iapetus' };
const TALK_STYLE = { interview: 'calm', pitch: 'calm', majlis: 'story' };
const chatKey = id => 'fasaha.chat.' + id;
const loadChat = id => { const c = store.get(chatKey(id), null); return c && Array.isArray(c.msgs) ? { msgs: c.msgs.filter(m => m && (m.who === 'ai' || m.who === 'me') && typeof m.text === 'string').slice(-40), ended: !!c.ended, t: c.t || Date.now() } : null; };
const saveChat = (id, c) => store.set(chatKey(id), { msgs: c.msgs.slice(-40).map(m => ({ who: m.who, text: String(m.text).slice(0, 2000), fb: m.fb || null, flags: m.flags || null, err: !!m.err })), ended: c.ended, t: c.t });
const SCORE_NAME = { clarity: 'الوضوح', politeness: 'اللباقة', engagement: 'التفاعل', eloquence: 'الفصاحة' };
function scoreBars(sc) {
  const keys = Object.keys(SCORE_NAME).filter(k => sc && sc[k] != null); if (!keys.length) return null;
  return h('div.scorebars', null, ...keys.map(k => h('div.sb', null, h('span', { text: SCORE_NAME[k] }), h('div.bar', null, h('i', { style: `width:${clamp(sc[k], 0, 100)}%` })), h('b', { text: nf(Math.round(sc[k])) }))));
}

screen('talk', {
  tab: true, mic: p => p.length > 0,
  title: p => p.length ? ((SCEN_BY(p[0]) || {}).title || 'سولف') : 'السوالف',
  parent: p => p.length ? 'talk' : 'home',
  render(v, p) { return p.length ? talkRoom(v, SCEN_BY(p[0]) || SCEN[0]) : talkHome(v); }
});

function talkHome(v) {
  const m = AI.mode();
  const lvl = segCtl([[1, 'مبتدئ'], [2, 'متوسط'], [3, 'متقدم']], Prefs.level, x => { Prefs.level = x; savePrefs(); }, 'مستوى المحاور');
  const cards = h('div.scen', null, ...SCEN.map(s => { const c = loadChat(s.id); return h('a.scencard', { href: '#/talk/' + s.id }, h('span.ic', null, icon(s.icon)), h('b', { text: s.title }), h('span', { text: s.who }), c && c.msgs.length > 1 && !c.ended ? h('span.tag.ink', { text: 'محادثة لم تكتمل' }) : null); }));
  const past = Prog.talk.sessions.slice(-8).reverse();
  v.append(page(
    h('div.lead', null, h('h2', { text: 'السوالف' }), h('p', { text: 'حادث المدرّب في مواقف من حياتك. يردّ عليك بصوت طبيعي، ويهمس لك بعد كل ردّ: ما أحسنت فيه، وما تحسّنه، وكيف تقول كلامك بصيغة أرقى.' })),
    m === 'none' ? h('div.card.stack', null, h('b', { text: 'المحادثة تحتاج المدرّب الذكي' }), h('p.note', { text: 'أضف مفتاح Gemini المجاني من الإعدادات ليتحدث معك المدرّب صوتًا ونصًا. وحتى ذلك الحين تستطيع فتح أي موقف والتدرّب على الرد بصوتك.' }), aiChip()) : h('div.row.between', null, aiChip(), h('label.lbl.row', null, 'مستوى المحاور', lvl)),
    cards,
    past.length ? section('محادثاتك الأخيرة', h('div.list', null, ...past.map(x => { const s = SCEN_BY(x.scen) || SCEN[0], sc = x.scores ? Object.values(x.scores).filter(n => typeof n === 'number') : []; return rowLink('#/talk/' + s.id, s.icon, s.title, `${fmtDate(x.t)} · ${nf(x.turns || 0)} ردود`, sc.length ? h('span.pill.' + (mean(sc) >= 75 ? 'good' : 'warn'), { text: nf(Math.round(mean(sc))) }) : null); }))) : null,
    h('p.note', { text: 'من الدراسات: من يسأل أسئلة متابعة عمّا قاله محدّثه يكون أحبّ إليه، والناس يحبوننا بعد الحديث أكثر مما نظن.' })));
}

function talkRoom(v, sc) {
  const S = { chat: loadChat(sc.id) || { msgs: [{ who: 'ai', text: sc.open }], ended: false, t: Date.now() }, busy: false, ctl: null, dead: false, rec: false, sttText: '' };
  const mode = AI.mode(), voice = TALK_VOICE[sc.id] || Prefs.gVoice, style = TALK_STYLE[sc.id] || 'warm';
  const st = statusLine(), chat = h('div.chat', { 'aria-live': 'polite' }), report = h('div.stack');
  const say = (text, status) => { if (Prefs.aiVoice) Speaker.speak(text, { voice, style, status: status || st }); };

  // ---- without AI: practise the opener with the studio ----
  if (mode === 'none') {
    const it = { t: 'improv', x: `${sc.who} يقول لك: «${sc.open}» ردّ عليه بصوتك.`, secs: 40, id: 'talk.' + sc.id, tip: sc.tips.join(' · ') };
    const comp = Studio({ item: it, noMark: true, histId: 'talk.' + sc.id, label: 'سجّل ردّك' });
    v.append(page(h('div.lead', null, h('h2', { text: sc.title }), h('p', { text: 'الهدف: ' + sc.goal })), h('div.card.stack', null, h('b', { text: 'بدون المدرّب الذكي' }), h('p.note', { text: 'تدرّب على الرد بصوتك واسمع نفسك. أضف مفتاح Gemini ليحاورك المدرّب ويقيّم كلامك.' }), aiChip()),
      h('div.bub.ai', null, h('span.who', { text: sc.who }), h('p', { text: sc.open }), listenBtn('اسمعه', () => sc.open, { cls: 'ghost small', style })), comp.el));
    return () => comp.destroy();
  }

  // ---- chat rendering ----
  function bubble(m, i) {
    if (m.who === 'ai') return h('div.bub.ai', null, h('span.who', { text: sc.who }), h('p', { text: m.text }), h('div.row', null, iconBtn('ear', 'أعد سماع الرد', () => Speaker.speak(m.text, { voice, style, status: st }))));
    const b = h('div.bub.me' + (m.pending ? '.pending' : ''), null, h('span.who', { text: 'أنت' }), h('p', { text: m.text || (m.pending ? '...' : '') }));
    if (m.err) return [b, h('div.fb', null, h('span', { text: m.errText || 'لم يصل الرد.' }), h('div.row', null, btn('soft small', 'refresh', 'أعد الإرسال', () => retry(i))))];
    if (m.fb) {
      const f = m.fb, fl = m.flags || {};
      return [b, h('div.fb', null,
        f.good ? h('div', null, h('b', { text: 'أحسنت: ' }), f.good) : null,
        f.improve ? h('div', null, h('b', { text: 'حسّن: ' }), f.improve) : null,
        f.better ? h('div.better', null, h('b', { text: 'قلها هكذا: ' }), h('span', { text: f.better }), iconBtn('ear', 'اسمع الصيغة الأرقى', () => Speaker.speak(f.better, { style: 'warm', status: st }))) : null,
        h('div.flags', null, fl.asked_question ? h('span.pill.good', { text: 'سألت سؤال متابعة ✓' }) : h('span.pill.warn', { text: 'جرّب سؤال متابعة' }), fl.too_long ? h('span.pill.warn', { text: 'أطلت قليلًا' }) : null, fl.fillers > 0 ? h('span.pill.warn', { text: `حشو × ${nf(fl.fillers)}` }) : null))];
    }
    return b;
  }
  function draw(scroll = true) {
    chat.replaceChildren(...S.chat.msgs.flatMap((m, i) => bubble(m, i)));
    if (S.busy) chat.append(h('div.bub.ai.pending', null, h('span.who', { text: sc.who }), h('p', null, h('span.spin'), ' يفكّر...')));
    const turns = S.chat.msgs.filter(m => m.who === 'me' && !m.err).length;
    endB.disabled = S.busy || turns < 2;
    endNote.textContent = turns < 2 ? 'يظهر تقييمك بعد ردّين منك على الأقل.' : modeNote; // say why the button waits
    if (scroll) requestAnimationFrame(() => { const last = chat.lastElementChild; if (last) last.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' }); });
  }

  // ---- one turn ----
  async function send(text, blob) {
    if (S.busy || S.chat.ended) return;
    text = String(text || '').trim().slice(0, 1500);
    if (!text && !blob) return;
    Speaker.stop();
    const history = S.chat.msgs.filter(m => !m.err).map(m => ({ who: m.who, text: m.text }));
    const me = { who: 'me', text, pending: true, blob: blob || null };
    S.chat.msgs.push(me); S.busy = true; draw(); st.textContent = '';
    S.ctl = new AbortController();
    try {
      const r = await AI.ask({ system: SYS_COACH, prompt: P_turn({ scen: sc, history, userText: text, hasAudio: !!blob && AI.canHear(), level: Prefs.level }), schema: SC_TURN, audio: blob && AI.canHear() ? [blob] : [], fast: true, signal: S.ctl.signal });
      if (S.dead) return;
      me.pending = false; me.err = false; if (!me.text && r.heard) me.text = r.heard; if (!me.text) me.text = '(رسالة صوتية)';
      me.fb = r.feedback || null; me.flags = r.flags || null; me.blob = null;
      const reply = (r.reply || '').trim() || 'حدّثني أكثر.';
      S.chat.msgs.push({ who: 'ai', text: reply });
      S.busy = false; saveChat(sc.id, S.chat); draw();
      bump(1); saveProg();
      if (S.chat.msgs.filter(m => m.who === 'me' && !m.err).length >= 4) BootTask.done('talk:' + sc.id);
      say(reply);
    } catch (e) {
      if (S.dead) return;
      me.pending = false; me.err = true; me.errText = AI.errText(e); S.busy = false;
      if (!me.text) me.text = '(رسالة صوتية)';
      draw();
    }
  }
  function retry(i) { const m = S.chat.msgs[i]; if (!m) return; S.chat.msgs.splice(i, 1); send(m.text === '(رسالة صوتية)' ? '' : m.text, m.blob); }

  // ---- input bar: type, dictate or record ----
  const input = h('input', { type: 'text', 'aria-label': 'اكتب ردّك', placeholder: 'اكتب ردّك أو اضغط الميكروفون وتكلّم...', maxlength: '1500', value: Drafts.get('talk.' + sc.id), enterkeyhint: 'send' });
  input.oninput = () => Drafts.set('talk.' + sc.id, input.value);
  input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendB.click(); } };
  const sendB = iconBtn('send', 'أرسل', () => { const t = input.value; if (!t.trim()) return; input.value = ''; Drafts.set('talk.' + sc.id, ''); send(t); }, 'solid');
  const micB = h('button.iconbtn.solid.talkmic', { type: 'button', 'aria-label': 'تكلّم' }, icon('mic'));
  const canRecord = !hasClaude && AI.canHear();
  const setMic = on => { micB.classList.toggle('on', on); micB.replaceChildren(icon(on ? 'stop' : 'mic')); micB.setAttribute('aria-label', on ? 'أوقف وأرسل' : 'تكلّم'); };
  micB.onclick = async () => {
    if (S.busy) return;
    if (canRecord) { // Gemini hears the voice itself (tone and warmth too)
      if (Eng.recording) { const r = await Rec.stop(); setMic(false); if (Listener.active) Listener.stop(); if (!r || !r.blob || r.dur < 0.6) { st.textContent = 'التسجيل قصير جدًا.'; return; } const t = S.sttText.trim(); S.sttText = ''; input.value = ''; send(t, r.blob); return; }
      S.sttText = '';
      if (Prefs.stt && Listener.kind() === 'web') Listener.start({ onPartial: p => { input.value = (S.sttText + ' ' + p).trim(); }, onFinal: t => { S.sttText += t; input.value = S.sttText.trim(); } });
      const ok = await Rec.start(90); if (!ok) { if (Listener.active) Listener.stop(); st.textContent = 'تعذّر تشغيل الميكروفون.'; return; }
      Speaker.stop(); setMic(true); st.textContent = 'تكلّم... ثم اضغط مرة أخرى لإرسال صوتك.';
      return;
    }
    // Claude or device: speech to text into the box, then send
    if (Listener.active) { Listener.stop(); return; }
    let base = input.value ? input.value + ' ' : '';
    const ok = Listener.start({ onPartial: p => { input.value = (base + p).trim(); }, onFinal: t => { base += t + ' '; input.value = base.trim(); }, onEnd: r => { setMic(false); const m = listenErr(r); if (m && r !== 'stopped' && r !== 'viewer_stopped') st.textContent = m; } });
    if (ok) { setMic(true); st.textContent = 'أستمع... اضغط مرة أخرى للإيقاف، ثم أرسل.'; } else st.textContent = 'تحويل الكلام إلى نص غير متاح هنا. اكتب ردّك.';
  };
  const voiceT = iconBtn(Prefs.aiVoice ? 'ear' : 'close', 'صوت المحاور', null);
  voiceT.onclick = () => { Prefs.aiVoice = !Prefs.aiVoice; savePrefs(); voiceT.replaceChildren(icon(Prefs.aiVoice ? 'ear' : 'close')); voiceT.setAttribute('aria-pressed', String(Prefs.aiVoice)); toast(Prefs.aiVoice ? 'سيقرأ المحاور ردوده بصوت.' : 'ردود المحاور نصًا فقط.'); if (!Prefs.aiVoice) Speaker.stop(); };
  voiceT.setAttribute('aria-pressed', String(Prefs.aiVoice));
  const bar = h('div.talkbar', null, (canRecord || Listener.kind()) ? micB : null, input, sendB, voiceT);

  // ---- end and report ----
  const endB = btn('gold', 'target', 'أنهِ المحادثة وقيّمني', async () => {
    if (S.busy) return; Speaker.stop();
    endB.disabled = true; report.replaceChildren(h('p.status', null, h('span.spin'), ' يكتب المدرّب تقريرك...'));
    S.ctl = new AbortController();
    try {
      const msgs = S.chat.msgs.filter(m => !m.err).map(m => ({ who: m.who, text: m.text }));
      const r = await AI.ask({ system: SYS_COACH, prompt: P_report({ scen: sc, history: msgs }), schema: SC_REPORT, signal: S.ctl.signal });
      if (S.dead) return;
      S.chat.ended = true; saveChat(sc.id, S.chat);
      Prog.talk.sessions.push({ scen: sc.id, d: todayStr(), t: Date.now(), turns: msgs.filter(m => m.who === 'me').length, scores: r.scores || null });
      if (Prog.talk.sessions.length > 60) Prog.talk.sessions.splice(0, Prog.talk.sessions.length - 60);
      bump(2); saveProg(); BootTask.done('talk:' + sc.id);
      report.replaceChildren(h('div.card.stack.report', null, h('h3', { text: 'تقرير المحادثة' }), h('p', { text: r.summary }), scoreBars(r.scores),
        r.strengths && r.strengths.length ? h('div.ailist', null, ...r.strengths.filter(Boolean).map(x => h('div.it', null, h('b', { text: 'قوة' }), h('span', { text: x })))) : null,
        r.improve && r.improve.length ? h('div.ailist', null, ...r.improve.filter(Boolean).map(x => h('div.it.warn', null, h('b', { text: 'حسّن' }), h('span', { text: x })))) : null,
        r.phrases && r.phrases.length ? h('div.stack', null, h('b', { text: 'عبارات بصيغة أرقى' }), ...r.phrases.filter(x => x.from && x.to).map(x => h('div.chg', null, h('span.from', { text: x.from }), h('span.arr', { text: '←' }), h('span.to', { text: x.to })))) : null,
        r.next ? h('p.extip', { text: 'تمرينك القادم: ' + r.next }) : null,
        h('div.row', null, btn('', 'refresh', 'محادثة جديدة', restart), btn('ghost', 'chat', 'موقف آخر', () => go('talk', { dir: 'back' })))));
      stagger(report); draw(false); bar.hidden = true;
      requestAnimationFrame(() => report.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' }));
    } catch (e) { if (!S.dead) { report.replaceChildren(h('p.status.err', { text: AI.errText(e) })); endB.disabled = false; } }
  });
  const modeNote = mode === 'gemini' ? 'يسمع المدرّب نبرة صوتك أيضًا حين تتكلم.' : 'المحادثة نصية في هذه النافذة.';
  const endNote = h('span.note', { text: modeNote });
  function restart() { S.chat = { msgs: [{ who: 'ai', text: sc.open }], ended: false, t: Date.now() }; saveChat(sc.id, S.chat); report.replaceChildren(); bar.hidden = false; draw(); say(sc.open); }

  const tips = h('details.more', null, h('summary', { text: 'الهدف ونصائح الموقف' }), h('p', { text: 'الهدف: ' + sc.goal }), h('ul.howto', null, ...sc.tips.map(t => h('li', { text: t }))));
  v.append(page(
    h('div.exhead', null, h('div.row', null, h('span.ic.scenic', null, icon(sc.icon)), h('div.stack', { style: 'gap:0' }, h('b', { text: sc.title }), h('span.note', { text: sc.who }))), h('div.row', null, iconBtn('refresh', 'ابدأ من جديد', () => confirmSheet('محادثة جديدة', 'ستُمسح هذه المحادثة وتبدأ من أولها.', 'ابدأ من جديد', restart)))),
    tips, chat, report, st, h('div.row.between', null, endNote, endB), bar));
  if (S.chat.ended) bar.hidden = true;
  draw(false);
  if (S.chat.msgs.length === 1) setTimeout(() => { if (!S.dead && document.visibilityState === 'visible') say(sc.open); }, 400);
  return () => { S.dead = true; if (S.ctl) S.ctl.abort(); if (Eng.recording) Rec.stop(); if (Listener.active) Listener.stop(); if (!S.busy) saveChat(sc.id, S.chat); };
}
