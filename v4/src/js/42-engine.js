/* ================= audio engine (one mic, many live views) ================= */
const Eng = {
  ctx: null, out: null, comp: null, playerSrc: null,
  stream: null, src: null, analyser: null, buf: null, ds: null, k: 1, fs: 12000, monGain: null,
  live: [], raf: 0, recording: false, recorder: null, chunks: [], frames: [], t0: 0, smooth: [], lock: null,
  micState: hasClaude ? 'blocked' : 'off', // off | starting | on | denied | unavailable | blocked (inside Claude)
  views: new Set(), maxSecs: 300, lastDb: -100, lastF: null
};
function getCtx() {
  if (!Eng.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { Eng.ctx = new AC(); } catch { return null; }
    Eng.comp = Eng.ctx.createDynamicsCompressor();
    Eng.comp.threshold.value = -18; Eng.comp.knee.value = 12; Eng.comp.ratio.value = 4;
    Eng.out = Eng.ctx.createGain(); Eng.out.gain.value = Prefs.boost;
    Eng.out.connect(Eng.comp); Eng.comp.connect(Eng.ctx.destination);
  }
  if (Eng.ctx.state === 'suspended') Eng.ctx.resume().catch(() => {});
  return Eng.ctx;
}
function setBoost(v) { Prefs.boost = v; savePrefs(); if (Eng.out) Eng.out.gain.value = v; }
async function openMic() {
  if (Eng.micState === 'on') return true;
  if (hasClaude) { Eng.micState = 'blocked'; Bus.emit('mic'); return false; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.isSecureContext) { Eng.micState = 'unavailable'; Bus.emit('mic'); return false; }
  const ctx = getCtx(); if (!ctx) { Eng.micState = 'unavailable'; Bus.emit('mic'); return false; }
  Eng.micState = 'starting'; Bus.emit('mic');
  try { Eng.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  catch (e) { Eng.micState = (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) ? 'denied' : 'unavailable'; Bus.emit('mic'); return false; }
  Eng.src = ctx.createMediaStreamSource(Eng.stream);
  Eng.analyser = ctx.createAnalyser(); Eng.analyser.fftSize = 2048;
  Eng.src.connect(Eng.analyser);
  Eng.monGain = ctx.createGain(); Eng.monGain.gain.value = Prefs.monitor ? 1.4 : 0; Eng.src.connect(Eng.monGain); Eng.monGain.connect(Eng.comp);
  Eng.buf = new Float32Array(Eng.analyser.fftSize);
  Eng.k = Math.max(1, Math.round(ctx.sampleRate / 12000)); Eng.fs = ctx.sampleRate / Eng.k;
  Eng.ds = new Float32Array(Math.floor(Eng.buf.length / Eng.k));
  Eng.micState = 'on'; Eng.live = []; cancelAnimationFrame(Eng.raf); Eng.raf = requestAnimationFrame(loop);
  askPersist();
  Bus.emit('mic'); return true;
}
function closeMic() {
  if (Eng.recording) Rec.stop();
  cancelAnimationFrame(Eng.raf);
  try { Eng.stream && Eng.stream.getTracks().forEach(t => t.stop()); } catch {}
  try { Eng.src && Eng.src.disconnect(); Eng.monGain && Eng.monGain.disconnect(); } catch {}
  Eng.stream = Eng.src = Eng.analyser = null; if (Eng.micState === 'on') Eng.micState = 'off';
  Bus.emit('mic');
}
function setMonitor(on) { Prefs.monitor = on; savePrefs(); if (Eng.monGain) Eng.monGain.gain.value = on ? 1.4 : 0; }
function loop() {
  Eng.raf = requestAnimationFrame(loop);
  if (!Eng.analyser) return;
  Eng.analyser.getFloatTimeDomainData(Eng.buf);
  const db = rmsDb(Eng.buf);
  let f0 = null;
  if (db > -58) { downsampleInto(Eng.buf, Eng.k, Eng.ds); const r = yin(Eng.ds, Eng.fs); if (r.conf > 0.82 && r.f0 > 60 && r.f0 < 520) f0 = r.f0; }
  const now = performance.now() / 1000;
  Eng.live.push({ t: now, db, f0 });
  while (Eng.live.length && now - Eng.live[0].t > 8.5) Eng.live.shift();
  if (Eng.recording) { const t = now - Eng.t0; Eng.frames.push({ t, db, f0 }); if (t > Eng.maxSecs) Rec.stop(); }
  if (f0) Eng.smooth.push({ t: now, f: f0 }); while (Eng.smooth.length && now - Eng.smooth[0].t > 0.15) Eng.smooth.shift();
  const sf = Eng.smooth.length ? median(Eng.smooth.map(s => s.f)) : null;
  Eng.lastDb = db; Eng.lastF = sf;
  Eng.views.forEach(v => { try { v.tick(now, db, sf); } catch (e) { console.error(e); } });
}
function pickMime() {
  if (!window.MediaRecorder) return null;
  for (const m of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch {} }
  return '';
}
const Rec = {
  pending: null,
  async start(maxSecs = 300) {
    if (Eng.recording) return true;
    getCtx(); // resume audio inside the tap (Safari keeps it suspended otherwise)
    if (Eng.micState !== 'on') { const ok = await openMic(); if (!ok) return false; }
    Speaker.stop(); Play.stop();
    const mime = pickMime();
    Eng.frames = []; Eng.lock = null; Eng.chunks = []; Eng.t0 = performance.now() / 1000; Eng.maxSecs = maxSecs;
    Eng.recorder = null;
    if (mime !== null) {
      try { Eng.recorder = new MediaRecorder(Eng.stream, mime ? { mimeType: mime } : undefined); } catch { Eng.recorder = null; }
      if (Eng.recorder) { Eng.recorder.ondataavailable = e => e.data && e.data.size && Eng.chunks.push(e.data); Eng.recorder.start(250); }
    }
    Eng.recording = true; Bus.emit('rec', true);
    return true;
  },
  stop() {
    if (!Eng.recording) return this.pending || Promise.resolve(null);
    Eng.recording = false;
    const frames = Eng.frames.slice(), dur = frames.length ? frames[frames.length - 1].t : 0;
    this.pending = new Promise(res => {
      const finish = blob => { this.pending = null; res({ frames, blob, dur }); };
      if (Eng.recorder && Eng.recorder.state !== 'inactive') {
        Eng.recorder.onstop = () => finish(Eng.chunks.length ? new Blob(Eng.chunks, { type: Eng.recorder.mimeType || 'audio/webm' }) : null);
        try { Eng.recorder.stop(); } catch { finish(null); }
      } else finish(null);
    });
    Bus.emit('rec', false);
    return this.pending;
  },
  elapsed() { return Eng.recording ? performance.now() / 1000 - Eng.t0 : 0; }
};

/* ---- playback: recordings (element, boosted) and buffers (lab, AI voice) ---- */
const Play = {
  el: null, wired: false, raf: 0, node: null, onTime: null, onEnd: null, url: null,
  init() {
    this.el = $('#player');
    this.el.addEventListener('play', () => { const tick = () => { if (this.onTime && this.el.duration) this.onTime(this.el.currentTime, this.el.duration); if (!this.el.paused) this.raf = requestAnimationFrame(tick); }; cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(tick); });
    this.el.addEventListener('pause', () => cancelAnimationFrame(this.raf));
    this.el.addEventListener('ended', () => { const f = this.onEnd; this.onEnd = null; if (f) f(); });
  },
  wire() { if (this.wired) return; const ctx = getCtx(); if (!ctx) return; try { Eng.playerSrc = ctx.createMediaElementSource(this.el); Eng.playerSrc.connect(Eng.out); this.wired = true; } catch {} },
  blob(blob, { onTime, onEnd, rate = 1 } = {}) {
    this.stop(); getCtx(); this.wire();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(blob); this.el.src = this.url;
    try { this.el.preservesPitch = true; this.el.webkitPreservesPitch = true; } catch {}
    this.el.defaultPlaybackRate = rate; this.el.playbackRate = rate; // slower without lowering the voice
    this.onTime = onTime || null; this.onEnd = onEnd || null;
    return this.el.play().catch(() => { const f = this.onEnd; this.onEnd = null; if (f) f(); });
  },
  // play part of a decoded AudioBuffer through the boost chain
  buffer(audio, from = 0, to = null, { onTime, onEnd, rate = 1, onStart } = {}) {
    this.stop(); const ctx = getCtx(); if (!ctx) return Promise.resolve();
    const node = ctx.createBufferSource(); node.buffer = audio; node.playbackRate.value = rate; node.connect(Eng.out);
    const end = to == null ? audio.duration : to, startAt = ctx.currentTime;
    this.node = node; if (onStart) onStart(node);
    return new Promise(res => {
      let done = false;
      const finish = () => { if (done) return; done = true; if (this.node === node) { this.node = null; this.nodeDone = null; cancelAnimationFrame(this.raf); } if (onEnd) onEnd(); res(); };
      this.nodeDone = finish; node.onended = finish;
      node.start(0, from, Math.max(0.05, end - from));
      if (onTime) { const tick = () => { if (this.node !== node) return; onTime(from + (ctx.currentTime - startAt) * rate); this.raf = requestAnimationFrame(tick); }; this.raf = requestAnimationFrame(tick); }
    });
  },
  async blobBuffer(blob, opts = {}) { const audio = await decodeFile(blob); return this.buffer(audio, 0, null, opts); },
  stop() {
    if (this.node) { const n = this.node, d = this.nodeDone; this.node = null; this.nodeDone = null; n.onended = null; try { n.stop(); } catch {} if (d) d(); }
    cancelAnimationFrame(this.raf);
    try { if (this.el && !this.el.paused) this.el.pause(); } catch {}
    const f = this.onEnd; this.onEnd = null; if (f) f();
  },
  playing() { return !!this.node || (this.el && !this.el.paused); }
};

/* ---- canvas helpers ---- */
function prepCanvas(cv) { const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return null; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); } const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); return { g, W, H }; }
function pitchRange() { const b = baseF0() || 140; return [b / 2.1, b * 2.1, b]; }
function yOf(f, lo, hi, H) { return H - 10 - (Math.log(f / lo) / Math.log(hi / lo)) * (H - 20); }
function drawGrid(g, W, H, lo, hi, base, zones) {
  g.font = '11px ' + css('--f-ui'); g.textAlign = 'left';
  if (zones) { // pitch zones around the comfort pitch
    [['high', 2, 9, '--gold'], ['low', -9, -2, '--ink']].forEach(([k, a, b, c]) => { const y1 = yOf(base * 2 ** (b / 12), lo, hi, H), y2 = yOf(base * 2 ** (a / 12), lo, hi, H); g.fillStyle = css(c); g.globalAlpha = .07; g.fillRect(0, y1, W, y2 - y1); g.globalAlpha = 1; });
    g.fillStyle = css('--muted'); g.textAlign = 'right';
    g.fillText('مرتفعة', W - 8, yOf(base * 2 ** (5 / 12), lo, hi, H)); g.fillText('منخفضة', W - 8, yOf(base * 2 ** (-5 / 12), lo, hi, H)); g.textAlign = 'left';
  }
  [-7, 7].forEach(s => { const y = yOf(base * 2 ** (s / 12), lo, hi, H); g.strokeStyle = css('--line'); g.lineWidth = 1; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); });
  g.setLineDash([6, 5]); g.strokeStyle = css('--gold'); g.globalAlpha = .75;
  const yb = yOf(base, lo, hi, H); g.beginPath(); g.moveTo(0, yb); g.lineTo(W, yb); g.stroke(); g.globalAlpha = 1; g.setLineDash([]);
  // labels sit on the right (the older side: the newest sound is drawn at the left edge), so they never hide the live dot
  g.fillStyle = css('--muted'); g.textAlign = 'right';
  g.fillText(nf(Math.round(base * 2 ** (7 / 12))) + ' هرتز', W - 8, yOf(base * 2 ** (7 / 12), lo, hi, H) - 4);
  g.fillText(nf(Math.round(base * 2 ** (-7 / 12))) + ' هرتز', W - 8, yOf(base * 2 ** (-7 / 12), lo, hi, H) + 13);
  g.fillStyle = css('--gold-ink'); g.fillText(baseF0() ? 'طبقتك المريحة' : 'طبقة مرجعية', W - 8, yb - 4);
  g.textAlign = 'left';
}
function drawScope(cv) {
  if (!cv || !cv.isConnected || !Eng.buf) return;
  const c = prepCanvas(cv); if (!c) return; const { g, W, H } = c;
  g.strokeStyle = Eng.recording ? css('--rec') : css('--ink'); g.lineWidth = 1.6; g.beginPath();
  const n = Eng.buf.length, step = Math.max(1, Math.floor(n / W));
  for (let i = 0, x = 0; i < n; i += step, x++) { const y = H / 2 - Eng.buf[i] * H * 1.6; if (i === 0) g.moveTo(W - x, y); else g.lineTo(W - x, y); }
  g.stroke();
}
