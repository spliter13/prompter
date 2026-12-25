// Teksty i ustawienia. Zapis w telefonie, a po otwarciu z konta Claude także na tym koncie,
// więc tekst napisany na komputerze pojawia się w telefonie.
export const DEFAULTS = {
  mode: 'voice', wpm: 130, countdown: 3, loop: false, resume: true,
  voice: true, wake: 'operator', engine: 'offline', bare: false, denoise: false,
  font: 'atkinson', size: 46, weight: 500, line: 1.3, margin: 7, align: 'left', caps: false, theme: 'white', dim: true, read: true,
  cue: 34, win: 100, arrow: true, mirrorX: false, mirrorY: false, rotate: 0, light: 100, hud: true,
  cam: false, facing: 'user', quality: 1080, shade: 55, recStart: false, recEnd: false, keys: {},
};

// Trzy najczęstsze ustawienia telefonu.
export const PRESETS = {
  phone: { name: 'Nagrywam tym telefonem', note: 'Wąskie okno tekstu tuż przy obiektywie, podgląd kamery pod tekstem', set: { cam: true, facing: 'user', win: 46, cue: 40, size: 34, margin: 10, mirrorX: false, mirrorY: false, rotate: 0, shade: 55 } },
  beside: { name: 'Telefon stoi obok kamery', note: 'Duże litery na całym ekranie', set: { cam: false, win: 100, cue: 34, size: 56, margin: 6, mirrorX: false, mirrorY: false, rotate: 0 } },
  glass: { name: 'Szyba przed obiektywem', note: 'Obraz w lustrze, do odbicia w szybie promptera', set: { cam: false, win: 100, cue: 45, size: 60, margin: 6, mirrorX: true, mirrorY: false } },
};

export const COLORS = ['white', 'yellow', 'pink', 'sky', 'orange'];
const K = { texts: 'prompter.teksty', set: 'prompter.ustawienia' };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export class Store {
  constructor(on = {}) {
    this.on = on;
    this.settings = { ...DEFAULTS, ...read(K.set, {}) };
    this.all = read(K.texts, []).filter(t => t && t.id);
    this.synced = false; this.timers = new Map();
  }

  // ---- ustawienia
  set(patch) { Object.assign(this.settings, patch); const s = {}; for (const k in DEFAULTS) if (JSON.stringify(this.settings[k]) !== JSON.stringify(DEFAULTS[k])) s[k] = this.settings[k]; write(K.set, s); }
  reset() { for (const k in DEFAULTS) this.settings[k] = DEFAULTS[k]; write(K.set, {}); }

  // ---- teksty
  get texts() { return this.all.filter(t => !t.deleted).sort((a, b) => (b.used || b.updated) - (a.used || a.updated)); }
  get(i) { return this.all.find(t => t.id === i && !t.deleted); }
  save() { if (!write(K.texts, this.all)) this.on.full?.(); }
  add({ title = '', text = '', color = 'white' }) { const now = Date.now(), t = { id: id(), title, text, color, created: now, updated: now, used: now }; this.all.push(t); this.save(); this.push(t); return t; }
  update(i, patch, touch = true) { const t = this.all.find(x => x.id === i); if (!t) return null; Object.assign(t, patch); if (touch) t.updated = Date.now(); this.save(); this.push(t); return t; }
  remove(i) { return this.update(i, { deleted: true }); }
  restore(i) { return this.update(i, { deleted: false }); }
  title(t) { return t.title || (t.text.replace(/^\s*#+\s*/, '').split('\n')[0].replace(/[*[\]=]/g, '').trim().slice(0, 60)) || 'Bez tytułu'; }

  backup() { return JSON.stringify({ app: 'prompter', version: 1, saved: new Date().toISOString(), texts: this.texts.map(({ id: i, title, text, color, created, updated }) => ({ id: i, title, text, color, created, updated })), settings: this.settings }, null, 1); }
  loadBackup(json) {
    const d = JSON.parse(json);
    if (d.app !== 'prompter' || !Array.isArray(d.texts)) throw new Error('To nie jest kopia zapasowa promptera.');
    let n = 0;
    for (const t of d.texts) {
      if (typeof t.text !== 'string') continue;
      const mine = this.all.find(x => x.id === t.id), next = { id: String(t.id || id()), title: String(t.title || ''), text: t.text, color: COLORS.includes(t.color) ? t.color : 'white', created: +t.created || Date.now(), updated: +t.updated || Date.now() };
      if (!mine) { this.all.push(next); this.push(next); n++; } else if (mine.deleted || next.updated > mine.updated) { Object.assign(mine, next, { deleted: false }); this.push(mine); n++; }
    }
    this.save();
    return n;
  }

  // ---- konto Claude (gdy prompter otwarto stamtąd)
  async connect() {
    if (!window.claude || !window.claude.use) return;
    try {
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      const me = db && user && await user.id();
      if (!me) return;
      this.col = db.collection(`data/users/${me}`);
      this.col.onSnapshot(s => this.pull(s), () => this.on.sync?.(false));
    } catch { this.on.sync?.(false); }
  }

  pull(snap) {
    const fresh = !(snap.metadata && snap.metadata.fromCache), seen = new Set();
    let change = false;
    for (const d of snap.docs) {
      const r = d.data();
      if (!r || typeof r.text !== 'string' || !r.id) continue;
      seen.add(r.id);
      const mine = this.all.find(t => t.id === r.id);
      if (!mine) { if (!r.deleted) { this.all.push({ ...r }); change = true; } } else if (r.updated > mine.updated) { Object.assign(mine, r); change = true; }
    }
    if (change) this.save();
    if (fresh && !this.synced) {
      this.synced = true;
      // to, co powstało w telefonie przed połączeniem albo bez sieci
      const byId = new Map(snap.docs.map(d => [d.data()?.id, d.data()]));
      for (const t of this.all) if (!t.deleted || seen.has(t.id)) { const r = byId.get(t.id); if (!r || t.updated > r.updated) this.push(t); }
    }
    this.on.sync?.(true, change);
  }

  push(t) {
    if (!this.synced || !this.col) return;
    clearTimeout(this.timers.get(t.id));
    this.timers.set(t.id, setTimeout(async () => {
      const { id: i, title, text, color, created, updated, used = 0, deleted = false } = t;
      try { await this.col.doc(i).set({ id: i, title, text, color, created, updated, used, deleted }); } catch { this.on.sync?.(false); }
    }, 900));
  }
}
