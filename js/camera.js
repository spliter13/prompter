// Kamera i nagrywanie. Nagranie trafia kawałek po kawałku do pamięci telefonu,
// więc przeżyje zamknięcie karty albo rozładowaną baterię.
const DB = 'prompter-nagrania';
let opened;
const open = () => opened ||= new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('takes', { keyPath: 'id' }); r.result.createObjectStore('parts', { keyPath: ['take', 'n'] }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (store, mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); }); };

export const takes = {
  async list() { try { return (await run('takes', 'readonly', s => s.getAll())).sort((a, b) => b.id - a.id); } catch { return []; } },
  // Kawałek po kawałku, żeby długie nagranie nie musiało zmieścić się naraz w pamięci.
  async blob(take, extra = new Map()) {
    const db = await open().catch(() => null), found = new Map(extra);
    if (db) await new Promise((ok, no) => {
      const q = db.transaction('parts', 'readonly').objectStore('parts').openCursor(IDBKeyRange.bound([take.id, 0], [take.id, 1e9]));
      q.onsuccess = () => { const c = q.result; if (!c) { ok(); return; } if (!found.has(c.value.n)) found.set(c.value.n, c.value.data instanceof Blob ? c.value.data : new Blob([c.value.data])); c.continue(); };
      q.onerror = () => no(q.error);
    });
    return new Blob([...found].sort((a, b) => a[0] - b[0]).map(x => x[1]), { type: take.type });
  },
  async remove(id) { await run('parts', 'readwrite', s => { s.delete(IDBKeyRange.bound([id, 0], [id, 1e9])); }); await run('takes', 'readwrite', s => { s.delete(id); }); },
};

// Formaty od najlepszego. Poziom H.264 musi pasować do rozdzielczości, inaczej koder oddaje pusty plik.
export const formats = h => [...(h >= 2000 ? ['avc1.640033', 'avc1.4d0033'] : ['avc1.4d0028', 'avc1.640028', 'avc1.42E028']).map(c => `video/mp4;codecs=${c},mp4a.40.2`), 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

const EMPTY = 3000; // tyle bajtów ma sam nagłówek pliku, bez obrazu

export class Camera {
  constructor(video) { this.video = video; this.formats = formats; this.known = new Map(); }

  get on() { return !!this.stream; }
  get recording() { return !!this.rec && this.rec.state === 'recording'; }
  get seconds() { return this.recording ? (performance.now() - this.t0) / 1000 : 0; }

  // Wołać z dotknięcia.
  async open({ facing = 'user', quality = 1080 } = {}) {
    this.close();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('brak'), { name: 'NotSupportedError' });
    const [w, h] = { 720: [1280, 720], 1080: [1920, 1080], 2160: [3840, 2160] }[quality] || [1920, 1080];
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } } });
    const s = this.stream.getVideoTracks()[0].getSettings();
    this.facing = s.facingMode || facing;
    this.video.srcObject = this.stream;
    this.video.classList.toggle('selfie', this.facing !== 'environment');
    await this.video.play().catch(() => {});
    this.format = this.pickFormat(); // w tle, żeby nagrywanie ruszało od razu
    return s;
  }

  close() { if (this.recording) return; this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.video.srcObject = null; }

  // Telefon potrafi zgłosić format, a potem oddać pusty plik. Dlatego przed nagraniem robimy krótką próbę.
  async pickFormat() {
    if (typeof MediaRecorder === 'undefined') return '';
    const stream = this.stream, track = stream.getVideoTracks()[0], { width = 1920, height = 1080 } = track.getSettings(), h = Math.min(width, height);
    if (this.known.has(h)) return this.known.get(h);
    const types = this.formats(h).filter(t => MediaRecorder.isTypeSupported(t));
    for (const type of types) {
      if (this.stream !== stream) return types[0] || '';
      const size = await new Promise(ok => {
        let n = 0;
        try {
          const r = new MediaRecorder(new MediaStream([track]), { mimeType: type, videoBitsPerSecond: 5e6 });
          r.ondataavailable = e => { n += e.data.size; }; r.onstop = () => ok(n); r.onerror = () => ok(0);
          r.start(); setTimeout(() => { try { r.stop(); } catch { ok(n); } setTimeout(() => ok(n), 1500); }, 700);
        } catch { ok(0); }
      });
      if (size > EMPTY) { this.known.set(h, type); return type; }
    }
    return types[0] || '';
  }

  async start(audioTrack, title) {
    if (!this.stream || this.recording || this.starting) return;
    if (typeof MediaRecorder === 'undefined') throw new Error('Ta przeglądarka nie umie nagrywać wideo.');
    this.starting = true;
    const type = await this.format.catch(() => '').finally(() => { this.starting = false; });
    if (!this.stream) return;
    const { width = 1920, height = 1080 } = this.stream.getVideoTracks()[0].getSettings(), h = Math.min(width, height);
    const tracks = [...this.stream.getVideoTracks()];
    if (audioTrack) tracks.push(audioTrack.clone());
    const rec = this.rec = new MediaRecorder(new MediaStream(tracks), { ...(type && { mimeType: type }), videoBitsPerSecond: h >= 2000 ? 28e6 : h >= 1000 ? 10e6 : 5e6, audioBitsPerSecond: 160000 });
    const take = this.take = { id: Date.now(), title, type: (rec.mimeType || type || 'video/webm').split(';')[0], seconds: 0, marks: [], done: false };
    const loose = new Map(); // kawałki, których nie udało się zapisać na stałe
    let n = 0, size = 0, raw = false;
    const put = part => run('parts', 'readwrite', s => { s.put(part); }).then(() => true, () => false);
    this.stored = run('takes', 'readwrite', s => { s.put(take); }).then(() => true, () => false);
    rec.ondataavailable = e => {
      if (!e.data.size) return;
      const part = { take: take.id, n: n++, data: e.data };
      size += e.data.size; loose.set(part.n, e.data);
      this.stored = this.stored.then(async ok => {
        if (!ok) return false;
        let done = !raw && await put(part);
        // Safari w trybie prywatnym nie zapisuje plików, ale zwykłe bajty już tak
        if (!done) { done = await put({ ...part, data: await part.data.arrayBuffer() }); raw ||= done; }
        if (done) loose.delete(part.n);
        return done;
      });
    };
    rec.onerror = () => { if (rec.state !== 'inactive') this.stop(); };
    this.finish = new Promise(ok => { rec.onstop = async () => {
      if (audioTrack) tracks[tracks.length - 1].stop();
      if (!take.seconds) take.seconds = (performance.now() - this.t0) / 1000;
      take.done = true;
      const kept = await this.stored; // brak miejsca: reszta nagrania zostaje tylko w pamięci karty
      if (size <= EMPTY) { await takes.remove(take.id).catch(() => {}); ok({ take, empty: true }); return; }
      if (kept) await run('takes', 'readwrite', s => { s.put(take); }).catch(() => {});
      ok({ take, blob: () => takes.blob(take, loose), kept });
    }; });
    this.finish.then(r => this.onDone?.(r));
    this.stream.getVideoTracks()[0].addEventListener('ended', () => { if (this.rec === rec && rec.state !== 'inactive') this.stop(); }, { once: true });
    rec.start(1000);
    this.t0 = performance.now();
  }

  // Znacznik na osi nagrania: do listy cięć.
  mark(label, back = 0) { if (this.recording) this.take.marks.push({ t: Math.max(0, this.seconds - back), label }); }

  stop() {
    if (!this.recording) return this.finish;
    this.take.seconds = this.seconds;
    this.rec.stop();
    return this.finish;
  }
}

const tc = s => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;
export const cutList = take => [`Lista cięć: ${take.title || 'nagranie'}`, `Długość ${tc(take.seconds)}`, '', ...take.marks.map(m => `${tc(m.t)}  ${m.label}`)].join('\n');

export function takeName(take, ext = take.type.includes('mp4') ? 'mp4' : 'webm') {
  const d = new Date(take.id), p = x => String(x).padStart(2, '0');
  const t = (take.title || 'nagranie').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return `${t || 'nagranie'}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
}

// Zapis pliku: konto Claude, arkusz udostępniania w telefonie albo zwykłe pobranie.
export async function saveFile(filename, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'text/plain;charset=utf-8' });
  if (window.claude && window.claude.use) {
    const d = await Promise.race([window.claude.use('downloads'), new Promise(ok => setTimeout(ok, 8000, null))]);
    if (d) { try { await d.save({ filename, data: blob }); return 'saved'; } catch (e) { return e && e.code === 'declined' ? 'declined' : `error:${e && e.code || ''}`; } }
    return 'error:unavailable';
  }
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/.test(navigator.userAgent)) { try { await navigator.share({ files: [file] }); return 'saved'; } catch (e) { if (e.name === 'AbortError') return 'declined'; } }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'saved';
}
