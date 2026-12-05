/* ================= start ================= */
(function start() {
  document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl';
  Play.init();
  applyTheme();
  buildShell();
  // Safari keeps audio suspended until a tap: resume on any touch, before the tap's own handler runs
  document.addEventListener('pointerdown', () => { if (Eng.ctx && Eng.ctx.state === 'suspended') Eng.ctx.resume().catch(() => {}); }, { capture: true, passive: true });
  // open where the user left off (any level, session or screen)
  const h0 = location.hash;
  if (!h0 || h0 === '#' || h0 === '#/') { const r = store.get('fasaha.route', ''); if (typeof r === 'string' && /^#\/[\w\-./]{0,80}$/.test(r)) history.replaceState(null, '', r); }
  render({ dir: 'none' });
  // inside Claude the coach becomes available a moment later: refresh what is on screen once
  if (hasClaude) capsReady.then(() => { if (!Eng.recording && !Listener.active) render({ dir: 'none' }); });
  // offline shell for the installed app (the standalone build ships a manifest and sw.js)
  if (!hasClaude && 'serviceWorker' in navigator && document.querySelector('link[rel="manifest"]') && window.isSecureContext) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  window.addEventListener('online', () => Bus.emit('ai'));
})();
