/* ================= signal analysis ================= */
function downsampleInto(src, k, out) { const n = out.length; for (let i = 0; i < n; i++) { let s = 0; const o = i * k; for (let j = 0; j < k; j++) s += src[o + j]; out[i] = s / k; } return out; }
// YIN pitch estimate on a short frame; returns {f0, conf}
function yin(x, fs, fmin = 65, fmax = 520) {
  const tauMin = Math.max(2, Math.floor(fs / fmax)); const tauMax = Math.min(Math.ceil(fs / fmin), Math.floor(x.length / 2)); const W = x.length - tauMax;
  if (W < 32) return { f0: 0, conf: 0 };
  const d = new Float32Array(tauMax + 1), c = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) { let s = 0; for (let i = 0; i < W; i++) { const v = x[i] - x[i + tau]; s += v * v; } d[tau] = s; }
  c[0] = 1; let run = 0; for (let tau = 1; tau <= tauMax; tau++) { run += d[tau]; c[tau] = run > 0 ? d[tau] * tau / run : 1; }
  let tau = -1; for (let t = tauMin; t <= tauMax; t++) { if (c[t] < 0.15) { while (t + 1 <= tauMax && c[t + 1] < c[t]) t++; tau = t; break; } }
  if (tau < 0) { let mn = 1, mt = -1; for (let t = tauMin; t <= tauMax; t++) if (c[t] < mn) { mn = c[t]; mt = t; } if (mn < 0.3) tau = mt; else return { f0: 0, conf: 0 }; }
  let bt = tau; if (tau > 1 && tau < tauMax) { const a = c[tau - 1], b = c[tau], g = c[tau + 1], den = a + g - 2 * b; if (den) bt = tau + (a - g) / (2 * den); }
  return { f0: fs / bt, conf: 1 - c[tau] };
}
const rmsDb = (x, o = 0, n = x.length) => { let s = 0; for (let i = o; i < o + n; i++) s += x[i] * x[i]; return 10 * Math.log10(s / n + 1e-12); };
const st12 = (f, ref) => 12 * Math.log2(f / ref);

// frames: [{t, db, f0}] -> analysis
function analyzeFrames(fr) {
  const n = fr.length; if (n < 25) return null;
  const dts = []; for (let i = 0; i < n - 1; i++) dts.push(fr[i + 1].t - fr[i].t);
  const mdt = median(dts) || 0.02;
  const dt = i => i < n - 1 ? Math.min(fr[i + 1].t - fr[i].t, 0.1) : mdt;
  const dbs = fr.map(f => f.db);
  const floor = pct(dbs, 0.1), peak = pct(dbs, 0.97);
  const thr = Math.min(floor + Math.max(8, (peak - floor) * 0.3), peak - 12);
  const voiced = dbs.map(d => d > thr);
  for (let i = 0; i < n;) { if (!voiced[i]) { let j = i; while (j < n && !voiced[j]) j++; if (i > 0 && j < n && fr[j].t - fr[i].t < 0.12) for (let q = i; q < j; q++) voiced[q] = true; i = j; } else i++; }
  const first = voiced.indexOf(true), last = voiced.lastIndexOf(true);
  const total = fr[n - 1].t - fr[0].t + mdt, t0 = fr[0].t;
  if (first < 0 || peak < -62) return { empty: true, total };
  const pauses = []; let longP = 0, pauseSum = 0;
  for (let i = first; i <= last;) { if (!voiced[i]) { let j = i; while (j <= last && !voiced[j]) j++; const d = fr[j].t - fr[i].t; if (d >= 0.25) { pauses.push([fr[i].t - t0, fr[j].t - t0]); pauseSum += d; if (d >= 1.5) longP++; } i = j; } else i++; }
  let speech = 0; for (let i = 0; i < n; i++) if (voiced[i]) speech += dt(i);
  const span = fr[last].t - fr[first].t + mdt;
  const raw = []; for (let i = 0; i < n; i++) if (voiced[i] && fr[i].f0) raw.push(fr[i].f0);
  const med = raw.length ? median(raw) : null;
  const pf = fr.map((f, i) => (voiced[i] && f.f0 && med && Math.abs(st12(f.f0, med)) <= 10) ? f.f0 : null);
  const pts = []; pf.forEach((f, i) => { if (f) pts.push({ t: fr[i].t - t0, f }); });
  let rangeSt = null, stdSt = null, endSlope = null, glide = null;
  if (pts.length >= 12) {
    const sts = pts.map(p => st12(p.f, med));
    rangeSt = pct(sts, 0.9) - pct(sts, 0.1); stdSt = std(sts);
    const m = pts.length;
    const endV = median(sts.slice(Math.floor(m * 0.85)));
    const refV = median(sts.slice(Math.floor(m * 0.45), Math.floor(m * 0.8)));
    endSlope = endV - refV;
    glide = median(sts.slice(Math.floor(m * 0.8))) - median(sts.slice(0, Math.max(1, Math.floor(m * 0.2))));
  }
  // longest continuous voiced run; steadiness from the pitched frames inside it
  let best = 0, bestStd = null;
  for (let i = 0; i < n;) {
    if (!voiced[i]) { i++; continue; }
    let j = i; while (j < n && voiced[j]) j++;
    const d = fr[j - 1].t - fr[i].t + mdt;
    if (d > best) {
      best = d; const sts = [];
      for (let q = i; q < j; q++) if (pf[q]) sts.push(st12(pf[q], med));
      if (sts.length >= 10) { const body = sts.slice(Math.floor(sts.length * 0.1)), m2 = median(body); bestStd = std(body.filter(v => Math.abs(v - m2) <= 3)); } else bestStd = null;
    }
    i = j;
  }
  const vd = []; for (let i = 0; i < n; i++) if (voiced[i]) vd.push({ t: fr[i].t - t0, db: dbs[i] });
  const loudStd = std(vd.map(v => v.db));
  // prominences (stress): energy peaks that stand out from their surroundings, boosted by a local pitch rise
  const stress = [];
  {
    const W = Math.max(2, Math.round(0.16 / mdt)), Lw = Math.max(4, Math.round(0.3 / mdt)), sm = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let q = Math.max(0, i - 2); q <= Math.min(n - 1, i + 2); q++) { s += dbs[q]; c++; } sm[i] = s / c; }
    for (let i = first; i <= last; i++) {
      if (!voiced[i]) continue;
      let isMax = true; for (let q = Math.max(0, i - W); q <= Math.min(n - 1, i + W); q++) if (sm[q] > sm[i]) { isMax = false; break; }
      if (!isMax) continue;
      let lo = Infinity; for (let q = Math.max(0, i - Lw); q <= Math.min(n - 1, i + Lw); q++) lo = Math.min(lo, sm[q]);
      let prom = sm[i] - lo;
      const near = []; for (let q = Math.max(0, i - 4); q <= Math.min(n - 1, i + 4); q++) if (pf[q]) near.push(st12(pf[q], med));
      if (near.length) prom += 0.6 * Math.max(0, median(near));
      if (prom >= 5) stress.push({ t: fr[i].t - t0, p: prom });
    }
    for (let i = stress.length - 1; i > 0; i--) if (stress[i].t - stress[i - 1].t < 0.22) { if (stress[i].p > stress[i - 1].p) stress.splice(i - 1, 1); else stress.splice(i, 1); }
  }
  const cols = Math.min(600, n), step = n / cols, env = [], pitch = [], ts = [];
  for (let c = 0; c < cols; c++) {
    const a0 = Math.floor(c * step), a1 = Math.max(a0 + 1, Math.floor((c + 1) * step));
    let mx = -Infinity; const ps = [];
    for (let i = a0; i < a1 && i < n; i++) { if (dbs[i] > mx) mx = dbs[i]; if (pf[i]) ps.push(pf[i]); }
    env.push(clamp((mx - floor) / (peak - floor + 1e-9), 0, 1));
    pitch.push(ps.length ? median(ps) : null); ts.push(fr[a0].t - t0);
  }
  return { total, speech, span, vt0: fr[first].t - t0, vt1: fr[last].t - t0 + mdt, pauses, pauseCount: pauses.length, longPauses: longP,
    avgPause: pauses.length ? pauseSum / pauses.length : 0, medianF0: med, rangeSt, stdSt, endSlope, glide, longest: best, longestStd: bestStd,
    loudStd, env, pitch, ts, peakDb: peak, pts, vd, stress, voicedDb: vd.length ? median(vd.map(v => v.db)) : null };
}
function framesFromBuffer(audio, maxSecs = 300, from = 0) {
  const sr = audio.sampleRate, k = Math.max(1, Math.round(sr / 12000)), fs = sr / k;
  const off = Math.floor(from * sr), len = Math.floor(Math.min(audio.length - off, sr * maxSecs) / k);
  if (len <= 0) return [];
  const ch0 = audio.getChannelData(0), ch1 = audio.numberOfChannels > 1 ? audio.getChannelData(1) : null;
  const x = new Float32Array(len);
  for (let i = 0; i < len; i++) { let s = 0; for (let j = 0; j < k; j++) { const p = off + i * k + j; s += ch1 ? (ch0[p] + ch1[p]) / 2 : ch0[p]; } x[i] = s / k; }
  const win = Math.round(fs * 0.043), hop = Math.round(fs * 0.02);
  const count = Math.max(0, Math.floor((len - win) / hop));
  const fr = new Array(count), dbs = new Float32Array(count);
  for (let f = 0; f < count; f++) dbs[f] = rmsDb(x, f * hop, win);
  const arr = Array.from(dbs), floor = count ? pct(arr, 0.1) : -90, peak = count ? pct(arr, 0.97) : -90;
  const thr = Math.min(floor + Math.max(8, (peak - floor) * 0.3), peak - 12);
  for (let f = 0; f < count; f++) {
    let f0 = null;
    if (dbs[f] > thr) { const r = yin(x.subarray(f * hop, f * hop + win), fs); if (r.conf > 0.8 && r.f0 > 60 && r.f0 < 520) f0 = r.f0; }
    fr[f] = { t: from + f * hop / fs, db: dbs[f], f0 };
  }
  return fr;
}
function decodeBlob(ctx, buf) { return new Promise((res, rej) => { const p = ctx.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); }); }
async function decodeFile(blob) { const ctx = getCtx(); if (!ctx) throw new Error('noaudio'); return decodeBlob(ctx, await blob.arrayBuffer()); }
async function analyzeBlob(blob) { try { const audio = await decodeFile(blob); return analyzeFrames(framesFromBuffer(audio)); } catch { return null; } }

/* ---- WAV: resample any audio to 16 kHz mono for the AI, and wrap raw PCM from Gemini TTS ---- */
function encodeWav(f32, sr) {
  const n = f32.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = clamp(f32[i], -1, 1); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}
function pcm16ToWav(bytes, sr) {
  const n = bytes.length >> 1, buf = new ArrayBuffer(44), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  return new Blob([buf, bytes.subarray(0, n * 2)], { type: 'audio/wav' });
}
async function toWav16k(src, from = 0, to = null, maxSecs = 90) {
  const audio = src instanceof Blob ? await decodeFile(src) : src;
  const s = Math.max(0, from), e = Math.min(audio.duration, to == null ? audio.duration : to, s + maxSecs);
  const sr = 16000, len = Math.max(1, Math.ceil((e - s) * sr));
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) throw new Error('nooffline');
  const off = new OAC(1, len, sr), node = off.createBufferSource(); node.buffer = audio; node.connect(off.destination); node.start(0, s, e - s);
  const out = await new Promise((res, rej) => { off.oncomplete = ev => res(ev.renderedBuffer); const p = off.startRendering(); if (p && p.then) p.then(res, rej); });
  return encodeWav(out.getChannelData(0), sr);
}
const blobToB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
const b64ToBytes = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

/* ---- phrases: split a reference recording at pauses ---- */
function segmentPhrases(fr, minGap = 0.3) {
  const n = fr.length; if (n < 10) return [];
  const dbs = fr.map(f => f.db), floor = pct(dbs, 0.1), peak = pct(dbs, 0.97);
  const thr = Math.min(floor + Math.max(8, (peak - floor) * 0.3), peak - 12);
  const runs = []; let s = -1;
  for (let i = 0; i < n; i++) { const v = dbs[i] > thr; if (v && s < 0) s = i; if ((!v || i === n - 1) && s >= 0) { runs.push([fr[s].t, fr[v ? i : i - 1].t + 0.02]); s = -1; } }
  const merged = [];
  runs.forEach(r => { const p = merged[merged.length - 1]; if (p && r[0] - p[1] < minGap) p[1] = r[1]; else merged.push(r.slice()); });
  const out = [];
  merged.filter(r => r[1] - r[0] >= 0.35).forEach(r => {
    if (r[1] - r[0] <= 9) { out.push(r); return; }
    // split long phrases at the quietest point near the middle, repeatedly
    const stack = [r];
    while (stack.length) {
      const q = stack.pop(); if (q[1] - q[0] <= 9) { out.push(q); continue; }
      let bi = -1, bv = Infinity;
      fr.forEach((f, i) => { if (f.t > q[0] + (q[1] - q[0]) * 0.3 && f.t < q[1] - (q[1] - q[0]) * 0.3 && f.db < bv) { bv = f.db; bi = i; } });
      if (bi < 0) { out.push(q); continue; }
      stack.push([fr[bi].t, q[1]], [q[0], fr[bi].t]);
    }
  });
  return out.sort((a, b) => a[0] - b[0]).map(([a, b]) => ({ s: Math.max(0, a - 0.08), e: b + 0.1 }));
}

/* ---- imitation: compare an attempt with a reference phrase ---- */
function contourFeat(fr, s, e, step = 0.04) {
  const sel = fr.filter(f => f.t >= s && f.t <= e); if (sel.length < 6) return null;
  const dbs = sel.map(f => f.db), floor = pct(dbs, 0.1), peak = pct(dbs, 0.97);
  const thr = Math.min(floor + Math.max(8, (peak - floor) * 0.3), peak - 12);
  const vs = sel.filter(f => f.db > thr); if (vs.length < 5) return null;
  const a = vs[0].t, b = vs[vs.length - 1].t + 0.02, n = Math.max(4, Math.round((b - a) / step));
  const f0s = sel.filter(f => f.f0 && f.db > thr).map(f => f.f0), med = f0s.length ? median(f0s) : null;
  const st = new Float32Array(n).fill(NaN), en = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t0 = a + i * step, t1 = t0 + step, ps = []; let mx = -120;
    while (j < sel.length && sel[j].t < t0) j++;
    for (let q = j; q < sel.length && sel[q].t < t1; q++) { if (sel[q].db > mx) mx = sel[q].db; if (sel[q].f0 && sel[q].db > thr && med && Math.abs(st12(sel[q].f0, med)) <= 10) ps.push(st12(sel[q].f0, med)); }
    en[i] = mx; if (ps.length) st[i] = median(ps);
  }
  const em = mean([...en]), es = std([...en]) || 1; for (let i = 0; i < n; i++) en[i] = (en[i] - em) / es;
  for (let i = 0; i < n; i++) if (isNaN(st[i])) { // bridge short pitch gaps (<= 3 cells) for smoother shapes
    let k = i; while (k < n && isNaN(st[k])) k++;
    if (i > 0 && k < n && k - i <= 3) for (let q = i; q < k; q++) st[q] = st[i - 1] + (st[k] - st[i - 1]) * (q - i + 1) / (k - i + 1);
    i = k;
  }
  return { st, en, med, n, dur: b - a, a, b, step };
}
function featPeaks(F) {
  const out = []; for (let i = 1; i < F.n - 1; i++) { const v = F.en[i] + (isNaN(F.st[i]) ? 0 : Math.max(0, F.st[i]) * 0.15); if (F.en[i] > 0.6 && F.en[i] >= F.en[i - 1] && F.en[i] >= F.en[i + 1]) { if (out.length && i - out[out.length - 1].i < 6) { if (v > out[out.length - 1].v) out[out.length - 1] = { i, v }; } else out.push({ i, v }); } }
  return out;
}
function dtw(A, B) {
  const n = A.n, m = B.n, INF = 1e9, D = new Float32Array((n + 1) * (m + 1)).fill(INF), idx = (i, j) => i * (m + 1) + j;
  D[0] = 0; const band = Math.max(6, Math.round(Math.max(n, m) * 0.3));
  for (let i = 1; i <= n; i++) {
    const jc = Math.round(i * m / n), j0 = Math.max(1, jc - band), j1 = Math.min(m, jc + band);
    for (let j = j0; j <= j1; j++) {
      const sa = A.st[i - 1], sb = B.st[j - 1];
      const cst = (!isNaN(sa) && !isNaN(sb)) ? Math.min(Math.abs(sa - sb), 6) / 3 : (isNaN(sa) !== isNaN(sb) ? 0.6 : 0);
      const c = cst + 0.5 * Math.abs(A.en[i - 1] - B.en[j - 1]);
      D[idx(i, j)] = c + Math.min(D[idx(i - 1, j)] + 0.15, D[idx(i, j - 1)] + 0.15, D[idx(i - 1, j - 1)]);
    }
  }
  const path = []; let i = n, j = m;
  if (D[idx(n, m)] >= INF) { for (let q = 0; q < n; q++) path.push([q, Math.min(m - 1, Math.round(q * m / n))]); return path; }
  while (i > 0 && j > 0) { path.push([i - 1, j - 1]); const a = D[idx(i - 1, j - 1)], b = D[idx(i - 1, j)], c = D[idx(i, j - 1)]; if (a <= b && a <= c) { i--; j--; } else if (b <= c) i--; else j--; }
  return path.reverse();
}
function compareImitation(A, B) {
  if (!A || !B) return null;
  const path = dtw(A, B);
  const xs = [], ys = [], onA = new Float32Array(A.n).fill(NaN), cnt = new Float32Array(A.n);
  path.forEach(([i, j]) => { const a = A.st[i], b = B.st[j]; if (!isNaN(a) && !isNaN(b)) { xs.push(a); ys.push(b); } if (!isNaN(b)) { onA[i] = (isNaN(onA[i]) ? 0 : onA[i]) + b; cnt[i]++; } });
  for (let i = 0; i < A.n; i++) if (cnt[i]) onA[i] /= cnt[i];
  let r = null, mae = null;
  if (xs.length >= 8) {
    const mx = mean(xs), my = mean(ys); let sxy = 0, sxx = 0, syy = 0;
    xs.forEach((x, k) => { sxy += (x - mx) * (ys[k] - my); sxx += (x - mx) ** 2; syy += (ys[k] - my) ** 2; });
    r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0; mae = mean(xs.map((x, k) => Math.abs(x - ys[k])));
  }
  const inton = r == null ? null : 100 * (0.7 * clamp((r - 0.1) / 0.75, 0, 1) + 0.3 * clamp(1 - mae / 4, 0, 1));
  const pa = featPeaks(A), pb = featPeaks(B);
  let stress = null;
  if (pa.length) {
    const mapB = pb.map(p => { const hit = path.filter(([, j]) => j === p.i); return hit.length ? hit[Math.floor(hit.length / 2)][0] : null; }).filter(v => v != null);
    let tp = 0; const used = new Set(); pa.forEach(p => { const k = mapB.findIndex((q, ix) => !used.has(ix) && Math.abs(q - p.i) <= 3); if (k >= 0) { tp++; used.add(k); } });
    const prec = mapB.length ? tp / mapB.length : 0, rec = tp / pa.length; stress = prec + rec ? 100 * 2 * prec * rec / (prec + rec) : 0;
  }
  const ratio = B.dur / A.dur, pace = 100 * clamp(1 - Math.abs(Math.log(ratio)) / Math.log(1.6), 0, 1);
  const rng = F => { const v = [...F.st].filter(x => !isNaN(x)); return v.length >= 6 ? pct(v, 0.9) - pct(v, 0.1) : null; };
  const rA = rng(A), rB = rng(B), range = rA == null || rB == null ? null : 100 * clamp(1 - Math.abs(rB - rA) / Math.max(3, rA), 0, 1);
  const parts = [[inton, 0.45], [stress, 0.2], [pace, 0.2], [range, 0.15]].filter(([v]) => v != null);
  const overall = parts.length ? parts.reduce((t, [v, w]) => t + v * w, 0) / parts.reduce((t, [, w]) => t + w, 0) : null;
  return { inton, stress, pace, range, overall, r, mae, ratio, rA, rB, onA, offset: A.med && B.med ? st12(B.med, A.med) : null, peaksA: pa.map(p => p.i) };
}
function imitationTips(c) {
  if (!c) return [];
  const t = [];
  if (c.inton != null && c.inton < 60) t.push(['شكل النبرة مختلف', 'استمع للنموذج مرة أخرى وراقب أين يصعد الخط الذهبي وأين يهبط، ثم ارسم بصوتك الحركة نفسها.']);
  if (c.stress != null && c.stress < 50) t.push(['مواضع الضغط مختلفة', 'النموذج يضغط على كلمات معيّنة بقوة أكبر. اعرف الكلمة المهمة وأعطها نفَسًا أقوى.']);
  if (c.ratio > 1.25) t.push(['أبطأ من النموذج', `محاولتك أطول بنسبة ${nf(Math.round((c.ratio - 1) * 100))}٪. صِل الكلمات داخل الجملة.`]);
  else if (c.ratio < 0.8) t.push(['أسرع من النموذج', `محاولتك أقصر بنسبة ${nf(Math.round((1 - c.ratio) * 100))}٪. تمهّل وامنح كل كلمة حقها.`]);
  if (c.rA != null && c.rB != null && c.rB < c.rA - 2) t.push(['تلوين أقل من النموذج', `مدى نبرة النموذج ${nf(c.rA, 1)} ونبرتك ${nf(c.rB, 1)} نصف نغمة. بالغ قليلًا في الصعود والهبوط.`]);
  else if (c.rA != null && c.rB != null && c.rB > c.rA + 3) t.push(['تلوين زائد', 'نبرتك تتحرك أكثر من النموذج. اجعل الحركة أهدأ ومقصودة.']);
  if (!t.length) t.push(['محاكاة قريبة جدًا', 'أحسنت. جرّب الجملة التالية، أو أعد هذه مع إغماض عينيك والإصغاء لنفسك.']);
  return t;
}

/* ================= feedback rules ================= */
function rate(kind, v) {
  if (v == null || isNaN(v)) return ['none', '—', ''];
  switch (kind) {
    case 'wpm': return v < 80 ? ['warn', 'بطيء', 'أسرِع قليلًا وصِل الكلمات داخل الجملة الواحدة.'] : v <= 135 ? ['good', 'سرعة مثالية', 'إيقاع مريح للسامع، حافظ عليه.'] : v <= 160 ? ['warn', 'سريع قليلًا', 'خفّف السرعة، وتوقّف عند كل علامة.'] : ['bad', 'سريع جدًا', 'السرعة تُضيّع الحروف. اقرأ بنصف سرعتك ثم زد تدريجيًا.'];
    case 'range': return v < 2.5 ? ['bad', 'نبرة رتيبة', 'ارفع صوتك على الكلمة المهمة، واخفضه في آخر الجملة.'] : v < 4 ? ['warn', 'تلوين محدود', 'جيد، ويمكن أن يكون أكثر حيوية على الكلمات المفتاحية.'] : v <= 9 ? ['good', 'نبرة حيّة', 'تلوين جميل يشدّ الانتباه.'] : ['warn', 'تذبذب زائد', 'نبرتك تقفز كثيرًا. اجعل التغيير مقصودًا.'];
    case 'ppm': return v < 4 ? ['warn', 'وقفات قليلة', 'الكلام متلاحق. خذ نفسًا عند الفواصل.'] : v <= 16 ? ['good', 'وقفات متوازنة', 'تقسيم مريح للكلام.'] : ['warn', 'كلام متقطع', 'اقرأ الجملة كاملة بنفَس واحد.'];
    case 'loud': return v < 3 ? ['warn', 'صوت مسطّح', 'أعطِ الكلمة المهمة طاقة أكبر.'] : v <= 8.5 ? ['good', 'صوت متزن', 'ثبات جيد مع حيوية.'] : ['warn', 'شدة متفاوتة', 'حافظ على النفَس حتى آخر الجملة.'];
  }
  return ['none', '—', ''];
}
const ZONE_ST = { low: [-10, -1.5], mid: [-2.5, 2.5], high: [2, 12] };
function zoneOfSt(s) { return s < -2 ? 'low' : s > 2 ? 'high' : 'mid'; }
const ZONE_WORD = { low: 'منخفضة', mid: 'متوسطة', high: 'مرتفعة' };
function baseF0() { return (Prog.cal && Prog.cal.f0) || Prog.baseF0 || null; }
function thirds(arr, key) { const n = arr.length; return [0, 1, 2].map(k => median(arr.slice(Math.floor(n * k / 3), Math.floor(n * (k + 1) / 3)).map(key))); }
function zoneVerdict(it, a) {
  const z = it.zone;
  if (z === 'low' || z === 'mid' || z === 'high' || z === 'ladder') {
    const base = baseF0();
    if (!base) return ['near', 'نحتاج طبقتك المريحة أولًا', 'افتح «معايرة صوتك» من الإعدادات أو من هذا التمرين مرة واحدة، ثم أعد المحاولة.'];
    if (a.pts.length < 10) return ['retry', 'لم تُلتقط نبرة كافية', 'قل الجملة بصوت أوضح وأقرب إلى الجهاز.'];
    const sts = a.pts.map(p => st12(p.f, base)), med = median(sts);
    if (z === 'ladder') {
      const [m1, m2, m3] = thirds(a.pts, p => st12(p.f, base));
      if (m2 - m1 >= 1.5 && m3 - m2 >= 1.5) return ['good', 'ثلاث درجات واضحة', `صعدت ${nf(m3 - m1, 1)} نصف نغمة من الأولى إلى الثالثة.`];
      if (m3 - m1 >= 2.5) return ['near', 'الدرجات صاعدة لكن متقاربة', 'باعِد بين الثلاث: الأولى أخفض والثالثة أعلى بوضوح.'];
      return ['retry', 'الدرجات لم تصعد', 'قل الأولى بطبقة منخفضة، والثانية بصوتك العادي، والثالثة بحماسة أعلى.'];
    }
    const [lo, hi] = ZONE_ST[z], share = sts.filter(s => s >= lo && s <= hi).length / sts.length;
    const where = ZONE_WORD[zoneOfSt(med)];
    if (share >= 0.6) return ['good', `أصبت الطبقة ال${ZONE_WORD[z]}`, `${nf(Math.round(share * 100))}٪ من كلامك داخل المنطقة المطلوبة.`];
    if (share >= 0.4) return ['near', `قريب من الطبقة ال${ZONE_WORD[z]}`, `${nf(Math.round(share * 100))}٪ داخل المنطقة. ${z === 'low' ? 'انزل قليلًا وأرخِ حلقك.' : z === 'high' ? 'ارفع طبقتك أكثر مع ابتسامة.' : 'عد إلى صوتك العادي المريح.'}`];
    return ['retry', `كانت طبقتك ${where}`, z === 'low' ? 'تكلّم كأنك تطمئن شخصًا: أبطأ وأعمق قليلًا.' : z === 'high' ? 'تكلّم كأنك تبشّر بخبر سعيد.' : 'تكلّم كأنك تحادث صديقًا بهدوء.'];
  }
  const ref = Prog.cal && Prog.cal.db;
  if (ref == null) return ['near', 'نحتاج قوة صوتك العادية أولًا', 'افتح «معايرة صوتك» مرة واحدة ليُقاس هذا التمرين بدقة.'];
  if (a.vd.length < 10) return ['retry', 'لم يُلتقط صوت كافٍ', 'قل الجملة كاملة بوضوح.'];
  const rel = a.vd.map(v => v.db - ref), med = median(rel);
  if (z === 'loudladder') {
    const [m1, m2, m3] = thirds(a.vd, v => v.db - ref);
    if (m2 - m1 >= 2.5 && m3 - m2 >= 2.5) return ['good', 'تدرّج واضح في القوة', `ارتفعت قوتك ${nf(m3 - m1, 1)} ديسيبل من الأولى إلى الثالثة.`];
    if (m3 - m1 >= 4) return ['near', 'القوة تزيد لكن بتدرّج ضعيف', 'اجعل الأولى أهدأ والثالثة أقوى بدفعة من البطن.'];
    return ['retry', 'القوة لم تتدرّج', 'الأولى هادئة، والثانية عادية، والثالثة كأنك تنادي آخر القاعة دون صراخ.'];
  }
  const sd = `${med >= 0 ? '+' : '−'}${nf(Math.abs(med), 1)} ديسيبل عن صوتك العادي`;
  if (z === 'soft') return med <= -4 ? (med < -22 ? ['near', 'هادئ جدًا', `(${sd}). لا تهمس: الحروف يجب أن تبقى واضحة.`] : ['good', 'صوت هادئ واضح', sd]) : med <= -2 ? ['near', 'أهدأ قليلًا من العادي', `${sd}. اخفض أكثر مع وضوح الحروف.`] : ['retry', 'الصوت ليس هادئًا', `${sd}. تكلّم كأن الشخص بجانبك تمامًا.`];
  if (z === 'normal') return Math.abs(med) <= 4 ? ['good', 'قوة عادية متزنة', sd] : ['near', med > 0 ? 'أقوى من العادي' : 'أهدأ من العادي', `${sd}. تكلّم بقوة حديث المجلس.`];
  return med >= 4 ? ['good', 'صوت مُسقَط ممتاز', `${sd}. صوت يملأ القاعة.`] : med >= 2 ? ['near', 'أقوى قليلًا فقط', `${sd}. افتح فمك أكثر وادفع من البطن.`] : ['retry', 'الصوت لم يُسقَط', `${sd}. تخيّل أنك تكلّم آخر شخص في القاعة.`];
}
function stressCheck(it, a) {
  if (!/\[/.test(it.x) || !a.stress || !a.stress.length) return null;
  const raw = it.x.replace(/\s*\|\|?\s*/g, ' ').split(/\s+/).filter(w => /[ء-ي]/.test(w));
  const k = raw.findIndex(w => w.includes('[')); if (k < 0) return null;
  const lens = raw.map(w => w.replace(/[^ء-ي]/g, '').length + 1), tot = lens.reduce((x, y) => x + y, 0);
  const span = a.vt1 - a.vt0, at = q => a.vt0 + span * lens.slice(0, q).reduce((x, y) => x + y, 0) / tot;
  const wordAt = t => { for (let q = 0; q < raw.length; q++) if (t < at(q + 1)) return q; return raw.length - 1; };
  const sorted = [...a.stress].sort((x, y) => y.p - x.p), pad = span * 0.08;
  const inWin = p => p.t >= at(k) - pad && p.t <= at(k + 1) + pad;
  const hit = wordAt(sorted[0].t), res = inWin(sorted[0]) ? 'good' : (sorted[1] && inWin(sorted[1])) ? 'near' : 'retry';
  return { k, hit, res, words: raw.map(w => w.replace(/[\[\]]/g, '')) };
}
function verdict(it, a) {
  if (!it || !a || a.empty) return null;
  const st = v => nf(v, 1);
  switch (it.t) {
    case 'sustain': {
      const s = a.longest, sd = a.longestStd;
      if (sd == null) return s >= it.secs ? ['good', `أمسكت الصوت ${nf(s, 1)} ثانية`, 'المدة ممتازة. ثبات النبرة لا يُقاس بدقة لهذا الصوت.'] : s >= it.secs * 0.65 ? ['near', `اقتربت: ${nf(s, 1)} من ${nf(it.secs)} ثوانٍ`, 'خذ نفسًا أعمق من البطن، وأطلق الهواء ببطء أشدّ.'] : ['retry', `استمر الصوت ${nf(s, 1)} ثانية`, 'خذ نفسًا من البطن، وابدأ بصوت هادئ حتى يكفيك النفَس.'];
      if (s >= it.secs && sd <= 0.8) return ['good', `أمسكت الصوت ${nf(s, 1)} ثانية بثبات ممتاز`, `التذبذب ${st(sd)} نصف نغمة فقط. جرّب في المرة القادمة أن تزيد ثانيتين.`];
      if (s >= it.secs) return ['near', `المدة ممتازة: ${nf(s, 1)} ثانية`, `لكن الصوت يتذبذب (${st(sd)} نصف نغمة). أطلقه بهدوء ودون دفع، وراقب الشريط الذهبي.`];
      if (s >= it.secs * 0.65) return ['near', `اقتربت: ${nf(s, 1)} من ${nf(it.secs)} ثوانٍ`, 'خذ نفسًا أعمق من البطن، وأطلق الهواء ببطء أشدّ.'];
      return ['retry', `استمر الصوت ${nf(s, 1)} ثانية`, 'خذ نفسًا من البطن لا من الصدر، وابدأ بصوت هادئ غير مرتفع حتى يكفيك النفَس.'];
    }
    case 'glide': {
      if (it.dir === 'steps') { const r = a.rangeSt ?? 0; return r >= 5 ? ['good', 'درجات واضحة', `مدى صوتك هنا ${st(r)} نصف نغمة. ممتاز.`] : r >= 3 ? ['near', 'الفرق بين الدرجات خفيف', 'باعِد أكثر بين المنخفضة والعالية.'] : ['retry', 'الدرجات متقاربة', 'اجعل الأولى منخفضة جدًا والثالثة عالية بوضوح.']; }
      const g = (a.glide ?? 0) * (it.dir === 'up' ? 1 : -1);
      return g >= 6 ? ['good', `انزلاق ممتاز: ${st(g)} نصف نغمة`, 'صوتك مرن. جرّب أن تجعل الانزلاق أبطأ وأنعم.'] : g >= 3 ? ['near', `انزلقت ${st(g)} نصف نغمة`, 'وسّع المدى: ابدأ أخفض وانتهِ أعلى دون إجهاد.'] : ['retry', 'الخط لم يتحرك بما يكفي', it.dir === 'up' ? 'ابدأ من أخفض صوت مريح واصعد ببطء كصفّارة.' : 'ابدأ من صوت عالٍ مريح وانزل ببطء.'];
    }
    case 'zone': return zoneVerdict(it, a);
    case 'improv': {
      const s = a.speech;
      return s >= it.secs * 0.75 ? ['good', `تحدّثت ${nf(Math.round(s))} ثانية`, 'أحسنت. حوّل كلامك إلى نص ليقيّم المدرّب صياغتك وحشوك.'] : ['near', `تحدّثت ${nf(Math.round(s))} ثانية فقط`, `الهدف ${nf(it.secs)} ثانية. استعمل الخطة: افتتاح، فكرة، مثال، ختام.`];
    }
    case 'read': {
      const sc = stressCheck(it, a);
      if (sc) {
        const w = sc.words[sc.k];
        if (sc.res === 'good') return ['good', `ضغطت على «${w}» كما ينبغي`, 'أقوى نبرة في كلامك جاءت على الكلمة المظلّلة. (القياس تقريبي)'];
        if (sc.res === 'near') return ['near', `«${w}» ظهرت، لكن ليست الأقوى`, `أقوى ضغط جاء على «${sc.words[sc.hit]}». ارفع صوتك وأطِل الكلمة المظلّلة قليلًا.`];
        return ['retry', `ضغطت على «${sc.words[sc.hit]}»`, `المطلوب الضغط على «${w}». قلها بقوة أكبر وطبقة أعلى، وخفّف ما حولها.`];
      }
      if (it.c === 'rise' || it.c === 'fall') {
        const e = a.endSlope; if (e == null) return ['near', 'لم تُلتقط نبرة كافية', 'اقترب من الميكروفون وقل الجملة بصوت أوضح.'];
        const ok = it.c === 'rise' ? e : -e, word = it.c === 'rise' ? 'صاعدة' : 'هابطة';
        return ok >= 1.8 ? ['good', `نبرة ${word} واضحة`, `تغيّرت نبرتك في الختام ${st(Math.abs(e))} نصف نغمة كما ينبغي.`] : ok >= 0.7 ? ['near', `النبرة ${word} لكن بخفوت`, `غيّرها أكثر في الكلمة الأخيرة (${st(Math.abs(e))} نصف نغمة الآن).`] : ['retry', `الختام لم يكن بنبرة ${word}`, it.c === 'rise' ? 'ارفع صوتك على آخر كلمة كأنك تنتظر جوابًا.' : 'اخفض صوتك في آخر كلمة بثقة، كأنك تضع نقطة.'];
      }
      if (it.c === 'expr') { const r = a.rangeSt ?? 0; return r >= 5 ? ['good', 'صوت حيّ ملوّن', `مدى نبرتك ${st(r)} نصف نغمة.`] : r >= 3.5 ? ['near', 'تلوين مقبول', `مدى نبرتك ${st(r)} نصف نغمة. بالغ قليلًا في الكلمة المهمة.`] : ['retry', 'النبرة رتيبة لهذا المقام', 'هذه جملة انفعالية: ارفع صوتك على الكلمة المهمة أو المنفعلة.']; }
      if (it.pace && a.wpm) {
        const [lo, hi] = it.pace, w = a.wpm, exp = pauseMarks(it.x), p = a.pauseCount;
        const paceOk = w >= lo && w <= hi, pauseOk = Math.abs(p - exp) <= Math.max(1, Math.round(exp * 0.4));
        if (paceOk && pauseOk) return ['good', `إيقاع ممتاز: ${nf(Math.round(w))} كلمة في الدقيقة`, `ووقفاتك ${nf(p)} والمتوقع ${nf(exp)}. قراءة متزنة.`];
        if (paceOk) return ['near', `السرعة ممتازة: ${nf(Math.round(w))} كلمة في الدقيقة`, p < exp ? `لكن وقفاتك ${nf(p)} والعلامات ${nf(exp)}. توقّف عند كل علامة.` : `لكن وقفاتك ${nf(p)} أكثر من العلامات (${nf(exp)}). صِل الكلام بين العلامات.`];
        return [Math.abs(w - (lo + hi) / 2) < 50 ? 'near' : 'retry', w < lo ? `بطيء قليلًا: ${nf(Math.round(w))} كلمة في الدقيقة` : `سريع: ${nf(Math.round(w))} كلمة في الدقيقة`, `الهدف بين ${nf(lo)} و${nf(hi)}. ${w > hi ? 'تمهّل وتوقّف عند العلامات.' : 'صِل الكلمات داخل كل مقطع.'}`];
      }
      return null;
    }
  }
  return null;
}

/* ---- read & check ---- */
const normAr = s => s.replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^ء-ي0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const curR = [i]; for (let j = 1; j <= n; j++) curR[j] = Math.min(prev[j] + 1, curR[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = curR; } return prev[n]; }
function sim(a, b) { if (a === b) return 2; const strip = w => w.replace(/^(و|ف)?(ب|ك|ل)?(ال|ل)(?=..)/, ''); if (strip(a) === strip(b) && strip(a).length >= 2) return 1; const d = lev(a, b); return (Math.max(a.length, b.length) >= 4 && d <= 1) || (Math.max(a.length, b.length) >= 6 && d <= 2) ? 1 : 0; }
function compareRead(targetText, heard) {
  const tw = arWords(targetText), tn = tw.map(normAr), hn = normAr(heard).split(' ').filter(Boolean);
  const m = tn.length, n = hn.length, S = Array.from({ length: m + 1 }, () => new Float32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) { const s = sim(tn[i], hn[j]); S[i][j] = Math.max(S[i + 1][j], S[i][j + 1], s ? S[i + 1][j + 1] + s : 0); }
  const marks = new Array(m).fill('miss'); let i = 0, j = 0;
  while (i < m && j < n) { const s = sim(tn[i], hn[j]); if (s && S[i][j] === S[i + 1][j + 1] + s) { marks[i] = s === 2 ? 'ok' : 'near'; i++; j++; } else if (S[i + 1][j] >= S[i][j + 1]) i++; else j++; }
  const score = m ? marks.reduce((t, k) => t + (k === 'ok' ? 1 : k === 'near' ? 0.6 : 0), 0) / m : 0;
  return { words: tw, marks, score };
}
function countFillers(text) {
  const toks = normAr(text).split(' ').filter(Boolean), out = {};
  toks.forEach(w => { const k = /^ا?م{2,}$/.test(w) ? 'إمم' : /^ا+ه+$/.test(w) ? 'آه' : ['يعني', 'صح', 'اوكي', 'طيب'].includes(w) ? w : null; if (k) out[k] = (out[k] || 0) + 1; });
  const joined = ' ' + toks.join(' ') + ' '; const z = joined.split(' زي ما قلت ').length - 1; if (z) out['زي ما قلت'] = z;
  return out;
}
