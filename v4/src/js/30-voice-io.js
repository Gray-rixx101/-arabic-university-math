/* ================= Claude capabilities (only when framed by Claude) ================= */
const hasClaude = !!(window.claude && typeof window.claude.use === 'function');
const cap = { sample: null, tts: null, dictation: null, downloads: null };
const capLoad = n => hasClaude ? window.claude.use(n).then(v => { cap[n] = v || null; return cap[n]; }).catch(() => null) : Promise.resolve(null);
const capsReady = Promise.all(['sample', 'tts', 'dictation', 'downloads'].map(capLoad)).then(() => Bus.emit('ai'));
const claudeErr = c => ({
  not_granted: 'لم يُسمح بالتواصل مع Claude. يمكنك السماح من قائمة الأذونات ثم المحاولة.',
  rate_limited: 'طلبات كثيرة في وقت قصير. انتظر دقيقة ثم أعد المحاولة.',
  prompt_too_large: 'النص طويل جدًا. اختصره ثم أعد المحاولة.',
  invalid_json: 'وصل الرد بصيغة غير مكتملة. أعد المحاولة.',
  refused: 'تعذّر الرد على هذا النص. جرّب صياغة أخرى.',
  sampling_disabled: 'خدمة المدرّب غير مفعلة في هذا الحساب.',
  session_expired: 'انتهت الجلسة. أعد تحميل الصفحة.',
  cancelled: 'أُوقف الطلب.'
}[c] || 'تعذّر الوصول إلى المدرّب الآن. أعد المحاولة بعد قليل.');

/* ================= text to speech: Gemini voice → Claude voice → device voice ================= */
const Speaker = {
  busy: false, onChange: null, off: false, token: 0, src: null,
  browserVoice() { try { return ('speechSynthesis' in window) ? speechSynthesis.getVoices().find(v => /^ar/i.test(v.lang)) || null : null; } catch { return null; } },
  can() { return !!(AI.ttsReady() || (cap.tts && !this.off) || this.browserVoice()); },
  async speak(text, opts = {}) {
    const say = m => { if (opts.status) opts.status.textContent = m; };
    this.stop(); const my = ++this.token; this.set(true);
    getCtx(); // unlock audio inside the click
    const clean = String(text).replace(/\s*\|\|?\s*/g, '، ').replace(/[\[\]]/g, '').trim();
    try {
      if (AI.ttsReady() && opts.engine !== 'device') {
        say('يُجهَّز الصوت...');
        try {
          const wav = await AI.speechWav(String(text), opts.voice, { style: opts.style || 'calm', slow: (opts.rate || Prefs.rate) < 0.85 });
          if (my !== this.token) return;
          say('');
          await Play.blobBuffer(wav, { onStart: s => { this.src = s; } });
          if (my === this.token) this.set(false);
          return;
        } catch (e) { if (my !== this.token) return; if (e && e.code === 'cancelled') { this.set(false); return; } say((AI.errText(e) || '') + ' سأقرأ بصوت الجهاز.'); }
      }
      if (cap.tts && !this.off) {
        try { await cap.tts.speak(clean, { rate: Prefs.rate, voice: Prefs.voice }); if (my === this.token) this.set(false); return; }
        catch (e) {
          if (my !== this.token) return;
          if (e && e.code === 'not_granted') { this.off = true; say('القراءة الصوتية متوقفة. يمكنك تفعيلها من قائمة الأذونات.'); }
          else if (e && e.code === 'busy') say('انتظر حتى تنتهي من التحدث، ثم استمع.');
          else if (e && e.code !== 'stopped') say('تعذّر تشغيل الصوت الآن.');
          this.set(false); return;
        }
      }
      const v = this.browserVoice();
      if (!v) { say('لا يتوفر صوت عربي على هذا الجهاز. أضف مفتاح جيميني في الإعدادات لتسمع صوتًا طبيعيًا.'); this.set(false); return; }
      await new Promise(res => {
        try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(clean); u.voice = v; u.lang = v.lang; u.rate = Prefs.rate; u.onend = u.onerror = res; speechSynthesis.speak(u); }
        catch { res(); }
      });
      if (my === this.token) this.set(false);
    } catch { if (my === this.token) this.set(false); }
  },
  stop() {
    this.token++;
    try { if (this.src) { this.src.stop(); this.src = null; } } catch {}
    try { if (cap.tts && cap.tts.active && cap.tts.active()) cap.tts.stop().catch(() => {}); } catch {}
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch {}
    AI.abortTts();
    if (this.busy) this.set(false);
  },
  set(b) { this.busy = b; if (this.onChange) try { this.onChange(b); } catch {} }
};
try { if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => Bus.emit('voices'); } catch {}

/* ================= speech to text ================= */
const Listener = {
  active: false, rec: null, onPartial: null, onFinal: null, onEnd: null, wired: false, lastErr: null,
  kind() { return cap.dictation ? 'claude' : (window.SpeechRecognition || window.webkitSpeechRecognition) ? 'web' : null; },
  wire() {
    if (this.wired || !cap.dictation) return; this.wired = true;
    cap.dictation.onPartial(({ text }) => this.onPartial && this.onPartial(text));
    cap.dictation.onFinal(({ text }) => this.onFinal && this.onFinal(text));
    cap.dictation.onState(({ state, reason }) => { if (state === 'idle') { this.active = false; this.onEnd && this.onEnd(reason); } });
  },
  start(hd) { // must run synchronously inside a click
    Object.assign(this, { onPartial: null, onFinal: null, onEnd: null }, hd);
    const k = this.kind();
    if (k === 'claude') {
      this.wire(); this.active = true;
      cap.dictation.start({ language: 'ar-SA' }).catch(e => { this.active = false; this.onEnd && this.onEnd(e && e.code || 'upstream_error'); });
      return true;
    }
    if (k === 'web') {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const r = new SR(); r.lang = 'ar-SA'; r.continuous = true; r.interimResults = true;
      r.onresult = ev => { let part = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const res = ev.results[i]; if (res.isFinal) this.onFinal && this.onFinal(' ' + res[0].transcript); else part += res[0].transcript; } this.onPartial && this.onPartial(part); };
      r.onerror = ev => { this.lastErr = ev.error; };
      r.onend = () => { this.active = false; const e = this.lastErr || 'stopped'; this.lastErr = null; this.onEnd && this.onEnd(e); };
      this.rec = r; this.active = true;
      try { r.start(); } catch { this.active = false; return false; }
      return true;
    }
    return false;
  },
  stop() { if (this.kind() === 'claude') cap.dictation.stop().catch(() => {}); else if (this.rec) try { this.rec.stop(); } catch {} }
};
const listenErr = r => ({ not_granted: 'لم يُسمح بالاستماع. يمكنك تفعيله من الأذونات.', 'not-allowed': 'لم يُسمح بالاستماع. اسمح بالميكروفون للموقع.', 'service-not-allowed': 'خدمة تحويل الكلام غير متاحة في هذا المتصفح.', unavailable: 'تحويل الكلام إلى نص غير متاح هنا.', 'no-speech': 'لم يُسمع كلام. اقترب من الميكروفون.', network: 'تحويل الكلام يحتاج اتصالًا بالإنترنت.' }[r] || '');
