/* ================= shell: router, navigation, transitions, sheet ================= */
const NAV = [
  { r: 'home', ic: 'home', t: 'الرئيسية' },
  { r: 'journey', ic: 'path', t: 'الرحلة' },
  { r: 'studio', ic: 'mic', t: 'الاستوديو' },
  { r: 'lab', ic: 'lab', t: 'المختبر' },
  { r: 'talk', ic: 'chat', t: 'السوالف' }
];
const MORE = [
  { r: 'boot', ic: 'flame', t: 'برنامج الساعتين' },
  { r: 'polish', ic: 'pen', t: 'صقل العبارة' },
  { r: 'library', ic: 'bookmark', t: 'خزانة العبارات' },
  { r: 'progress', ic: 'chart', t: 'تقدّمي' },
  { r: 'calib', ic: 'tune', t: 'معايرة صوتي' },
  { r: 'science', ic: 'atom', t: 'العلم وراء البرنامج' },
  { r: 'prefs', ic: 'gear', t: 'الإعدادات والذكاء' }
];
const Screens = {};   // name -> { title(params), render(view, params, ctx) -> cleanup?, tab?, group?, parent?(params) }
const screen = (name, def) => { Screens[name] = def; };
let cur = { name: null, params: [], cleanup: null, depth: 0 }, renderToken = 0;

function parseHash() {
  let raw = ''; try { raw = decodeURIComponent(location.hash.replace(/^#\/?/, '')); } catch {}
  const [name, ...params] = raw.split('/').filter(Boolean);
  return { name: Screens[name] ? name : 'home', params: Screens[name] ? params : [] };
}
const depthOf = (name, params) => (Screens[name] && Screens[name].tab ? 0 : 1) + params.length;
function go(path, opts = {}) {
  const hash = '#/' + path;
  if (opts.replace || location.hash === hash) { history.replaceState(null, '', hash); render(opts); }
  else location.hash = hash;
}
function goBack() {
  const S = Screens[cur.name]; const p = S && S.parent ? S.parent(cur.params) : (cur.params.length ? cur.name + '/' + cur.params.slice(0, -1).join('/') : (S && S.group) || 'home');
  go(p.replace(/\/$/, ''), { dir: 'back', replace: true });
}
function stopEverything() {
  try { if (Eng.recording) Rec.stop(); } catch {}
  try { Speaker.stop(); } catch {}
  try { Play.stop(); } catch {}
  try { if (Listener.active) Listener.stop(); } catch {}
  Eng.views.clear();
}
function render(opts = {}) {
  const { name, params } = parseHash();
  const S = Screens[name];
  const depth = depthOf(name, params);
  let dir = opts.dir;
  if (!dir) dir = cur.name == null ? 'none' : (S.tab && Screens[cur.name] && Screens[cur.name].tab && !params.length && !cur.params.length) ? 'tab' : depth >= cur.depth ? 'fwd' : 'back';
  if (cur.cleanup) { try { cur.cleanup(); } catch (e) { console.error(e); } }
  cur.cleanup = null;
  stopEverything();
  const wantsMic = typeof S.mic === 'function' ? !!S.mic(params) : S.mic === true;
  if (!wantsMic && Eng.micState === 'on') closeMic();
  const token = ++renderToken;
  const swap = () => {
    const view = $('#view');
    view.replaceChildren(); view.className = '';
    cur = { name, params, cleanup: null, depth };
    const ttl = typeof S.title === 'function' ? S.title(params) : S.title;
    $('#ttl').textContent = ttl || 'فصاحة';
    document.title = (ttl && name !== 'home' ? ttl + ' · ' : '') + 'فصاحة';
    $('#backBtn').hidden = !!(S.tab && !params.length);
    markNav(S.group || name);
    let cleanup = null;
    try { cleanup = S.render(view, params, { alive: () => token === renderToken }); }
    catch (e) { console.error(e); view.append(h('div.empty', null, icon('info'), h('p', { text: 'تعذّر فتح هذه الصفحة. ارجع وحاول مرة أخرى.' }), btn('soft', 'home', 'الرئيسية', () => go('home')))); }
    cur.cleanup = typeof cleanup === 'function' ? cleanup : null;
    stagger(view);
    window.scrollTo(0, 0);
    bigTitle(view);
    try { view.focus({ preventScroll: true }); } catch {}
  };
  const root = document.documentElement;
  if (document.startViewTransition && !reduceMotion() && dir !== 'none') {
    if (dir === 'tab') delete root.dataset.nav; else root.dataset.nav = dir;
    try { const vt = document.startViewTransition(swap); vt.finished.finally(() => { delete root.dataset.nav; }); }
    catch { swap(); }
  } else {
    swap();
    if (dir !== 'none' && !reduceMotion()) { const v = $('#view'); v.classList.remove('enter-fwd', 'enter-back', 'enter-tab'); void v.offsetWidth; v.classList.add('enter-' + dir); }
  }
  store.set('fasaha.route', location.hash);
}
// iOS-style large title: while the page's own heading is on screen the bar title stays hidden, then fades in
let titleIO = null;
function bigTitle(view) {
  const bar = $('#appbar');
  if (titleIO) { titleIO.disconnect(); titleIO = null; }
  bar.classList.remove('big', 'tshow');
  const lead = view.querySelector('.page > .lead:first-child h2');
  if (!lead || !('IntersectionObserver' in window)) return;
  bar.classList.add('big');
  const top = Math.round(bar.getBoundingClientRect().height) || 56;
  titleIO = new IntersectionObserver(([e]) => bar.classList.toggle('tshow', !e.isIntersecting), { rootMargin: `-${top}px 0px 0px 0px` });
  titleIO.observe(lead);
}
function markNav(group) {
  $$('[data-r]').forEach(a => { if (a.dataset.r === group) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}

/* ---- shell markup ---- */
function navLink(n, kind) {
  const a = h('a', { href: '#/' + n.r, 'data-r': n.r });
  if (kind === 'tab') a.append(h('span.pillbg', null, icon(n.ic)), h('span', { text: n.t }));
  else if (kind === 'grid') a.append(h('span.ic', null, icon(n.ic)), h('span', { text: n.t }));
  else a.append(icon(n.ic), h('span', { text: n.t }));
  return a;
}
function buildShell() {
  const tb = $('#tabbar'); tb.replaceChildren(...NAV.map(n => navLink(n, 'tab')));
  const rail = $('#rail');
  rail.replaceChildren(
    h('div.brand', null, logoSvg(38), h('div', null, h('b', { text: 'فصاحة' }), h('small', { text: 'مدرّبك في الإلقاء والحديث' }))),
    ...NAV.map(n => navLink(n, 'rail')), h('hr'), ...MORE.map(n => navLink(n, 'rail')),
    h('div.foot', null, h('span', { id: 'railAi' }), h('span', { text: 'نسخة ٤٫٣ · يحفظ تقدّمك تلقائيًا' }))
  );
  $('#backBtn').replaceChildren(icon('back')); $('#backBtn').onclick = goBack;
  $('#moreBtn').replaceChildren(icon('more')); $('#moreBtn').onclick = openMore;
  const sc = () => $('#appbar').classList.toggle('scrolled', window.scrollY > 4);
  window.addEventListener('scroll', sc, { passive: true });
  window.addEventListener('hashchange', () => { Sheet.close(); render(); });
  const refresh = () => { const s = streak(), el = $('#streak'); el.hidden = !s; el.replaceChildren(icon('flame'), document.createTextNode(nf(s))); el.title = `سلسلة أيام التدريب: ${nf(s)}`; const ra = $('#railAi'); if (ra) ra.textContent = AI.mode() === 'none' ? 'المدرّب الذكي: غير مفعّل' : 'المدرّب الذكي: ' + AI.label(); };
  Bus.on('prog', refresh); Bus.on('ai', refresh); refresh();
}
function openMore() {
  const grid = h('div.grid', null, ...MORE.map(n => { const a = navLink(n, 'grid'); a.addEventListener('click', () => Sheet.close()); return a; }));
  Sheet.open('المزيد', grid);
}

/* ---- bottom sheet (native dialog: focus trap, Escape closes) ---- */
const Sheet = {
  open(title, body, { onClose } = {}) {
    const d = $('#sheet');
    d.replaceChildren(h('div.grab', { 'aria-hidden': 'true' }), h('div.sh', null, h('h3', { text: title }), iconBtn('close', 'إغلاق', () => Sheet.close())), h('div.sb', null, body));
    d.setAttribute('aria-label', title);
    d.onclick = e => { if (e.target === d) Sheet.close(); };
    d.onclose = () => { if (onClose) try { onClose(); } catch {} };
    if (!d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
  },
  close() { const d = $('#sheet'); if (d.open) { try { d.close(); } catch { d.removeAttribute('open'); } } }
};

/* ---- shared bits used by many screens ---- */
const page = (...kids) => h('div.page', null, ...kids);
const section = (title, ...kids) => h('section.stack', null, title ? h('h2.sec', { text: title }) : null, ...kids);
function aiChip(asStatus) {
  const m = AI.mode();
  const label = m === 'gemini' ? 'المدرّب الذكي: Gemini مفعّل' : m === 'claude' ? 'المدرّب الذكي: Claude' : asStatus ? 'غير مفعّل بعد' : 'فعّل المدرّب الذكي بمفتاح Gemini';
  return h((asStatus ? 'span' : 'a') + '.aistat.pill' + (m === 'none' ? '' : '.on'), asStatus ? { role: 'status' } : { href: '#/prefs' }, icon(m === 'none' ? 'key' : 'ai'), h('span', { text: label }));
}
function micNotice() {
  const st = Eng.micState;
  if (st === 'blocked') return h('div.nomic', null, icon('info'), h('div', null, h('b', { text: 'الميكروفون غير متاح داخل نافذة Claude.' }), h('p', { text: 'افتح التطبيق المستقل (من الإعدادات) لتسجّل مباشرة، أو ارفع تسجيلًا من جهازك وسنحلّله هنا.' })));
  if (st === 'denied') return h('div.nomic', null, icon('info'), h('div', null, h('b', { text: 'لم يُسمح باستخدام الميكروفون.' }), h('p', { text: isIOS() ? 'في الآيباد: الإعدادات ← Safari ← الميكروفون ← اسمح، ثم أعد تحميل الصفحة.' : 'اسمح للموقع باستخدام الميكروفون من شريط العنوان، ثم أعد المحاولة.' })));
  if (st === 'unavailable') return h('div.nomic', null, icon('info'), h('div', null, h('b', { text: 'لا يتوفر ميكروفون هنا.' }), h('p', { text: 'يحتاج التسجيل اتصالًا آمنًا (https) وميكروفونًا. يمكنك رفع تسجيل من جهازك.' })));
  return null;
}
function statusLine() { return h('p.status', { role: 'status', 'aria-live': 'polite' }); }
function confirmSheet(title, msg, okLabel, onOk) {
  const body = h('div.stack', null, h('p', { text: msg }), h('div.row', null, btn('', 'check', okLabel, () => { Sheet.close(); onOk(); }), btn('ghost', null, 'إلغاء', () => Sheet.close())));
  Sheet.open(title, body);
}
