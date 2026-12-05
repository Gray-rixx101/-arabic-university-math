/* ================= on-device storage for audio (IndexedDB, memory fallback) ================= */
const IDB = {
  db: null, failed: false, mem: { recs: [], refs: [], tts: [] }, opening: null,
  open() {
    if (this.db || this.failed) return Promise.resolve(this.db);
    if (this.opening) return this.opening;
    this.opening = new Promise(res => {
      try {
        const r = indexedDB.open('fasaha', 2);
        r.onupgradeneeded = () => { const d = r.result; ['recs', 'refs'].forEach(s => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id', autoIncrement: true }); }); if (!d.objectStoreNames.contains('tts')) d.createObjectStore('tts', { keyPath: 'k' }); };
        r.onsuccess = () => { this.db = r.result; res(this.db); };
        r.onerror = r.onblocked = () => { this.failed = true; res(null); };
      } catch { this.failed = true; res(null); }
    });
    return this.opening;
  },
  async tx(store, mode, fn) {
    const db = await this.open();
    if (!db) return fn(null);
    return new Promise(res => { try { const t = db.transaction(store, mode); const s = t.objectStore(store); const q = fn(s); t.oncomplete = () => res(q && 'result' in q ? q.result : undefined); t.onerror = t.onabort = () => res(null); } catch { res(null); } });
  },
  async add(store, obj) { const db = await this.open(); if (!db) { obj.id = obj.id || Date.now() + Math.random(); this.mem[store].push(obj); return obj.id; } return this.tx(store, 'readwrite', s => s.add(obj)); },
  async put(store, obj) { const db = await this.open(); if (!db) { const key = store === 'tts' ? 'k' : 'id'; this.mem[store] = this.mem[store].filter(o => o[key] !== obj[key]); this.mem[store].push(obj); return obj[key]; } return this.tx(store, 'readwrite', s => s.put(obj)); },
  async get(store, key) { const db = await this.open(); if (!db) return this.mem[store].find(o => (o.id ?? o.k) === key) || null; return this.tx(store, 'readonly', s => s.get(key)); },
  async all(store) { const db = await this.open(); if (!db) return this.mem[store].slice(); return (await this.tx(store, 'readonly', s => s.getAll())) || []; },
  async del(store, key) { const db = await this.open(); if (!db) { this.mem[store] = this.mem[store].filter(o => (o.id ?? o.k) !== key); return; } return this.tx(store, 'readwrite', s => s.delete(key)); },
  async prune(store, max, field = 'date') { const all = await this.all(store); if (all.length <= max) return; for (const r of all.sort((a, b) => (a[field] || 0) - (b[field] || 0)).slice(0, all.length - max)) await this.del(store, r.id ?? r.k); }
};
