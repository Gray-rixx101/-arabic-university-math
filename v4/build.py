#!/usr/bin/env python3
"""Build فصاحة v4 from src/ into:
  ../fasaha.html          the Claude artifact page (no doctype; <title> first)
  ../fasaha-app.html      one self-contained standalone page (opens anywhere, no install)
  ../site/fasaha/         the installable web app (index.html, manifest, service worker, icons)
  ../fasaha-pwa.zip       the same folder zipped, ready to host on any https site
"""
import base64, glob, hashlib, json, os, re, shutil, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(HERE)
SRC = os.path.join(HERE, 'src')
VERSION = 'fasaha-v4.3'

def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()

def write(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        f.write(s)

css = read(os.path.join(SRC, 'styles.css')) + read(os.path.join(SRC, 'additions.css'))
mods = sorted(glob.glob(os.path.join(SRC, 'js', '*.js')))
js = "(() => {\n'use strict';\n" + "\n".join(read(m) for m in mods) + "\n})();\n"
for bad in ('</script', '<!--'):
    if bad in js.lower():
        sys.exit('unsafe sequence in JS: ' + bad)

FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">\n'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
         '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@400;700'
         '&family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Noto+Naskh+Arabic:wght@400;600;700&display=swap">\n')
DESC = 'مدرّب عربي للإلقاء والصوت والسوالف: برنامج ساعتين، واستوديو يرسم نبرتك وقوة صوتك، ومختبر تقليد أي صوت، ومحادثات مع مدرّب ذكي.'
BODY = '''<div class="app">
  <nav class="rail" id="rail" aria-label="التنقل الرئيسي"></nav>
  <div class="shell">
    <header class="appbar" id="appbar">
      <button class="iconbtn" id="backBtn" type="button" aria-label="رجوع" hidden></button>
      <h1 class="ttl" id="ttl">فصاحة</h1>
      <span class="streak" id="streak" hidden></span>
      <button class="iconbtn more" id="moreBtn" type="button" aria-label="المزيد"></button>
    </header>
    <main id="view" tabindex="-1"></main>
  </div>
  <nav class="tabbar" id="tabbar" aria-label="الأقسام"></nav>
</div>
<dialog class="sheet" id="sheet"></dialog>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<audio id="player" hidden playsinline></audio>
<noscript><p style="padding:24px;font-family:sans-serif">يحتاج فصاحة إلى تفعيل JavaScript.</p></noscript>
'''
CONTENT = f'<style>\n{css}\n</style>\n{BODY}<script>\n{js}</script>\n'
# Content Security Policy for the standalone page and the installable app (not the Claude artifact, whose
# runtime adds its own code): only this exact inline script may run (hash), and the page may talk only to
# Google's Gemini endpoint. The hash covers the exact text between <script> and </script>.
SCRIPT_HASH = base64.b64encode(hashlib.sha256(('\n' + js).encode('utf-8')).digest()).decode()
CSP = ("default-src 'none'; "
       f"script-src 'sha256-{SCRIPT_HASH}'; "
       "style-src 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src https://fonts.gstatic.com; "
       "img-src 'self' data: blob:; media-src 'self' blob: data:; "
       "connect-src https://generativelanguage.googleapis.com; "
       "worker-src 'self'; child-src 'self'; manifest-src 'self'; "
       "base-uri 'none'; form-action 'none'; object-src 'none'")
FAVICON = ("data:image/svg+xml," +
           "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Crect width='48' height='48' rx='13' fill='%230E5C55'/%3E"
           "%3Cpath d='M8 30c5 0 6-12 11-12s5 16 10 16 5-20 11-20' fill='none' stroke='%23DDAE5C' stroke-width='3.4' stroke-linecap='round'/%3E%3C/svg%3E")

def head(manifest):
    links = ('<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="icon-192.png">\n'
             '<link rel="apple-touch-icon" href="apple-touch-icon.png">\n') if manifest else f'<link rel="icon" href="{FAVICON}">\n'
    return ('<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n<meta charset="utf-8">\n'
            f'<meta http-equiv="Content-Security-Policy" content="{CSP}">\n'
            # the browser sends only the site address to Google, so a key restricted to this website keeps working
            '<meta name="referrer" content="strict-origin-when-cross-origin">\n'
            '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
            f'<meta name="description" content="{DESC}">\n<meta name="theme-color" content="#0E5C55">\n'
            '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n'
            '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n<meta name="apple-mobile-web-app-title" content="فصاحة">\n'
            f'{links}<title>فصاحة</title>\n{FONTS}</head>\n<body>\n')

# 1. the Claude artifact page
artifact = f'<title>مدرّب فصاحة</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n{FONTS}{CONTENT}'
write(os.path.join(OUT, 'fasaha.html'), artifact)
# 2. one-file standalone
write(os.path.join(OUT, 'fasaha-app.html'), head(False) + CONTENT + '</body>\n</html>\n')
# 3. installable web app
site = os.path.join(OUT, 'site', 'fasaha')
os.makedirs(site, exist_ok=True)
write(os.path.join(site, 'index.html'), head(True) + CONTENT + '</body>\n</html>\n')
manifest = {
    'name': 'فصاحة: مدرّب الإلقاء والصوت', 'short_name': 'فصاحة', 'lang': 'ar', 'dir': 'rtl',
    'start_url': './', 'scope': './', 'display': 'standalone', 'orientation': 'any',
    'background_color': '#F2F5F4', 'theme_color': '#0E5C55', 'description': DESC,
    'icons': [{'src': 'icon-192.png', 'sizes': '192x192', 'type': 'image/png'},
              {'src': 'icon-512.png', 'sizes': '512x512', 'type': 'image/png'},
              {'src': 'icon-maskable.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}]
}
write(os.path.join(site, 'manifest.webmanifest'), json.dumps(manifest, ensure_ascii=False, indent=1))
sw = '''// Offline support: the app shell is cached; the page is fetched fresh when online.
// Requests to the AI service (Gemini) are never cached or touched.
const CACHE = '%s';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') {
    // keep the offline copy fresh, but only from the app page itself (never another page in this folder)
    e.respondWith(fetch(req).then(r => { if (r.ok && /\\/(index\\.html)?$/.test(url.pathname)) { const c = r.clone(); caches.open(CACHE).then(x => x.put('index.html', c)); } return r; }).catch(() => caches.match('index.html')));
    return;
  }
  if (url.origin === location.origin || /^fonts\\.(googleapis|gstatic)\\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })));
  }
});
''' % VERSION
write(os.path.join(site, 'sw.js'), sw)
for icon in ('icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'):
    if not os.path.exists(os.path.join(site, icon)):
        sys.exit('missing icon: ' + icon)
# 4. zip
zp = os.path.join(OUT, 'fasaha-pwa.zip')
with zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED) as z:
    for name in sorted(os.listdir(site)):
        z.write(os.path.join(site, name), 'fasaha/' + name)
print(json.dumps({k: os.path.getsize(os.path.join(OUT, k)) for k in ('fasaha.html', 'fasaha-app.html', 'fasaha-pwa.zip')}))
