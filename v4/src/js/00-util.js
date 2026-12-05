/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// h('div.card.stack', {attrs}, ...children) — children are nodes or text (always inserted as text, never parsed as HTML)
const add = (e, kids) => { kids.flat(9).forEach(k => { if (k == null || k === false) return; e.append(k.nodeType ? k : document.createTextNode(String(k))); }); return e; };
function h(tag, attrs, ...kids) {
  const [t, ...cls] = tag.split('.');
  const e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  if (attrs) for (const k in attrs) {
    const v = attrs[k]; if (v == null || v === false) continue;
    if (typeof v === 'function' && k.startsWith('on')) e[k] = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  return add(e, kids);
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const nf = (n, d = 0) => new Intl.NumberFormat('ar-EG', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(n);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
const dayStr = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const todayStr = () => dayStr(new Date());
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))]; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const std = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mmss = s => { s = Math.max(0, Math.floor(s)); return nf(Math.floor(s / 60)) + ':' + nf(s % 60).padStart(2, '٠'); };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const fmtDate = (t, withTime) => { const d = new Date(t); return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }) + (withTime ? ' ' + d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : ''); };
const reduceMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
// the native iPhone/iPad app (Xcode wrapper) sets window.fasahaNative before this script runs
const isNative = () => !!(window.fasahaNative && window.fasahaNative.platform);
const isStandalone = () => { if (isNative()) return true; try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { return false; } };
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const ICONS = {
  home: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>',
  path: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  lab: '<path d="M2.5 12h2.5l2-5 3 10 3-12 3 12 2-5h3.5"/>',
  chat: '<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4A8 8 0 1 1 20 11.5z"/>',
  more: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
  back: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  chev: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7.5 5h3.2v14H7.5zM13.3 5h3.2v14h-3.2z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" stroke="none"/>',
  ear: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  text: '<path d="M4 7h16M4 12h10M4 17h13"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',
  save: '<path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14"/>',
  wind: '<path d="M3 9h10a3 3 0 1 0-3-3M3 15h13a3 3 0 1 1-3 3M3 12h7"/>',
  wave: '<path d="M2.5 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>',
  letters: '<path d="M3.5 18 7.5 6l4 12M5 14h5M14.5 6v12h3a3 3 0 0 0 0-6h-3 2.5a3 3 0 0 0 0-6z"/>',
  book: '<path d="M12 7c-2-1.5-5-2-8-1.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5.5C17 5 14 5.5 12 7zM12 7v13.5"/>',
  trend: '<path d="M4 17l5-5 4 3 7-7M15 8h5v5"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  levels: '<path d="M5 19v-4M10 19V9M15 19v-6M20 19V5"/>',
  coffee: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M11.5 3.5v2.5"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.8a3 3 0 0 1 0 5.4M17.5 14.2a5.5 5.5 0 0 1 3 4.8"/>',
  briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5v-2h6v2M3.5 12.5h17"/>',
  scale: '<path d="M12 4v16M7.5 20h9M5 7h14M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  cap: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 11.5v4c3 2.5 8 2.5 11 0v-4M21.5 9.5v5"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18M12 9v11M12 9S10.5 4.5 8 5.5 9 9 12 9zM12 9s1.5-4.5 4-3.5S15 9 12 9z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  atom: '<circle cx="12" cy="12" r="1.6" fill="currentColor"/><ellipse cx="12" cy="12" rx="9" ry="3.8"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-60 12 12)"/>',
  chart: '<path d="M4 20V4M4 20h16M8.5 16v-4M12.5 16V8M16.5 16v-6"/>',
  pen: '<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16zM14 7l3 3"/>',
  bookmark: '<path d="M7 4h10v16l-5-3.5L7 20z"/>',
  tune: '<path d="M5 4v6M5 14v6M12 4v2M12 10v10M19 4v10M19 18v2"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="8" r="2"/><circle cx="19" cy="16" r="2"/>',
  flame: '<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-4 3.5-6 4-10 2.5 1.5 4 3.5 4 6 1-1 1.5-2 1.5-3 2 1.5 3.5 4 3.5 7 0 3.4-2.5 6-6.5 6z"/>',
  upload: '<path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15.5v4h14v-4"/>',
  ai: '<path d="M12 3.5l1.8 4.7 4.7 1.8-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.8zM18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8.5-8.5M16 7l2.5 2.5M13.8 9.2l2 2"/>',
  send: '<path d="M4 4l16.5 7-7 2.5L11 20.5z"/>',
  kbd: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M10 10h.01M13 10h.01M16 10h.01M8 14h8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M19 12a7 7 0 1 1-2.1-5M19 4v4h-4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  device: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  compare: '<path d="M4 8h12M12 4l4 4-4 4M20 16H8M12 12l-4 4 4 4"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
  slow: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'
};
function icon(n, cls) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.innerHTML = ICONS[n] || ''; // static, trusted markup from the table above
  return s;
}
const btn = (cls, ic, label, onclick, attrs = {}) => { const b = h('button.btn' + (cls && cls.trim() ? '.' + cls.trim().split(/\s+/).join('.') : ''), { type: 'button', ...attrs }); if (ic) b.append(icon(ic)); if (label) b.append(document.createTextNode(label)); if (onclick) b.onclick = onclick; return b; };
const iconBtn = (ic, label, onclick, cls = '') => { const b = h('button.iconbtn' + (cls ? '.' + cls : ''), { type: 'button', 'aria-label': label, title: label }); b.append(icon(ic)); if (onclick) b.onclick = onclick; return b; };
const CONTOUR_SVG = { rise: 'M2 11 L16 9 L26 2', fall: 'M2 4 L14 3 L26 12', expr: 'M2 10 L9 3 L16 9 L26 5', up: 'M2 12 L26 2', down: 'M2 2 L26 12', steps: 'M2 12 H9 V7 H17 V2 H26', flat: 'M2 7 H26' };
function contourIcon(k) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 28 14'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${Object.prototype.hasOwnProperty.call(CONTOUR_SVG, k) ? CONTOUR_SVG[k] : CONTOUR_SVG.flat}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" transform="scale(-1,1) translate(-28,0)"/>`; return s; }
function logoSvg(size = 40) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 48 48'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<rect width="48" height="48" rx="13" fill="var(--ink)"/><path d="M8 30c5 0 6-12 11-12s5 16 10 16 5-20 11-20" fill="none" stroke="var(--gold)" stroke-width="3.4" stroke-linecap="round"/>';
  return s;
}
function ringSvg(frac, label, sub, size = 118) {
  const r = 50, c = 2 * Math.PI * r;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 120 120'); s.setAttribute('class', 'ring'); s.style.width = s.style.height = size + 'px'; s.setAttribute('role', 'img'); s.setAttribute('aria-label', label + (sub ? ' ' + sub : ''));
  s.innerHTML = `<circle class="tr" cx="60" cy="60" r="${r}"/><circle class="fg" cx="60" cy="60" r="${r}" transform="rotate(-90 60 60)" stroke-dasharray="${c}" stroke-dashoffset="${c}"/><text x="60" y="${sub ? 60 : 66}" text-anchor="middle" font-size="24"></text><text x="60" y="80" text-anchor="middle" font-size="11" opacity=".8"></text>`;
  const t = s.querySelectorAll('text'); t[0].textContent = label; t[1].textContent = sub || '';
  requestAnimationFrame(() => requestAnimationFrame(() => { s.querySelector('.fg').style.strokeDashoffset = c * (1 - clamp(frac, 0, 1)); }));
  return s;
}
function gaugeSvg(score, label, main) {
  const r = 26, c = 2 * Math.PI * r, w = h('div.gauge' + (main ? '.main' : ''));
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 64 64'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${label}: ${score == null ? 'غير متاح' : Math.round(score)}`);
  s.innerHTML = `<circle class="tr" cx="32" cy="32" r="${r}"/><circle class="fg" cx="32" cy="32" r="${r}" transform="rotate(-90 32 32)" stroke-dasharray="${c}" stroke-dashoffset="${c}"/><text x="32" y="37" text-anchor="middle" font-size="15"></text>`;
  s.querySelector('text').textContent = score == null ? '—' : nf(Math.round(score));
  requestAnimationFrame(() => requestAnimationFrame(() => { s.querySelector('.fg').style.strokeDashoffset = c * (1 - clamp((score || 0) / 100, 0, 1)); }));
  w.append(s, h('span', null, label)); return w;
}
function sparkSvg(vals, colorVar, lo, hi) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 200 60'); s.setAttribute('preserveAspectRatio', 'none'); s.style.color = `var(${colorVar})`;
  const n = vals.length; if (n < 2) return s;
  const mn = lo ?? Math.min(...vals), mx = hi ?? Math.max(...vals), r = (mx - mn) || 1;
  const pts = vals.map((v, i) => [200 - (i / (n - 1)) * 196 - 2, 54 - ((v - mn) / r) * 48]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  s.innerHTML = `<path d="${d} L ${pts[n - 1][0].toFixed(1)} 60 L ${pts[0][0].toFixed(1)} 60 Z" fill="currentColor" opacity=".12"/><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/><circle cx="${pts[n - 1][0].toFixed(1)}" cy="${pts[n - 1][1].toFixed(1)}" r="3.5" fill="currentColor"/>`;
  return s;
}
function richText(text, target) {
  String(text).split(/(\|\||\||\[[^\]]+\])/).forEach(part => {
    if (!part) return;
    if (part === '||') target.append(el('span', 'pz', '//'));
    else if (part === '|') target.append(el('span', 'pz', '/'));
    else if (part[0] === '[') target.append(el('mark', 'emph', part.slice(1, -1)));
    else target.append(document.createTextNode(part));
  });
  return target;
}
let toastT = 0;
function toast(msg, ms = 2600) { const t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }
function stagger(root) { [...root.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 10))); root.classList.add('stagger'); return root; }
// download helper: Claude downloads capability when framed, a plain link otherwise
async function saveFile(name, data, mime) {
  if (cap.downloads) { try { await cap.downloads.save({ filename: name, data }); return true; } catch (e) { if (e && e.code !== 'declined') toast('تعذّر الحفظ هنا.'); return false; } }
  if (hasClaude) { toast('الحفظ غير متاح في هذه النافذة.'); return false; }
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); return true;
}
