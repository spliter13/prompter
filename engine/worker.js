// Robotnik rozpoznawania mowy: ładuje model, przyjmuje dźwięk, oddaje słowa.
// Działa w całości w telefonie, dźwięk nigdzie nie jest wysyłany.
import LoadVosk from './vosk-core.js';

const CACHE = 'prompter-model-2';
let mod, model, vocab, rec = null, rate = 48000, buf = 0, bufLen = 0, next = null;

const say = (type, data = {}) => self.postMessage({ type, ...data });

// Zapamiętany plik zostaje w telefonie, więc drugie uruchomienie nie pobiera niczego.
async function fetchPack(base, p, onBytes) {
  const url = new URL(`model/${p.file}`, base).href, key = `${url}?v=${p.sha256.slice(0, 12)}`;
  let cache = null;
  try { cache = await caches.open(CACHE); } catch { /* tryb prywatny: bez pamięci podręcznej */ }
  const hit = cache && await cache.match(key).catch(() => null);
  if (hit) { const b = await hit.blob(); if (b.size === p.bytes) { onBytes(b.size); return b; } }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Nie udało się pobrać ${p.file} (${res.status})`);
  const parts = []; let n = 0;
  if (res.body && res.body.getReader) {
    const rd = res.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  } else { const b = new Uint8Array(await res.arrayBuffer()); parts.push(b); n = b.length; onBytes(n); }
  const blob = new Blob(parts);
  if (cache) await cache.put(key, new Response(blob)).catch(() => {});
  return blob;
}

const bytes = t => { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(t); const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i); return u; };

// Plik modelu to tablica JSON z jednym rekordem na linię: { plik, bajty, dane (base64), deflate? }.
// Czytamy ją linia po linii, żeby nie trzymać całości w pamięci telefonu.
async function unpack(blob) {
  let now = null, parts = [];
  const flush = async () => {
    if (!now) return;
    let data = new Blob(parts);
    if (now.deflate) {
      if (typeof DecompressionStream === 'undefined') throw new Error('Ta przeglądarka jest za stara (potrzebny iOS 16.4 albo nowszy Chrome).');
      data = await new Response(data.stream().pipeThrough(new DecompressionStream('deflate'))).blob();
    }
    if (data.size !== now.bajty) throw new Error(`Plik ${now.plik} jest niepełny.`);
    const full = `/m/${now.plik}`;
    mod.FS.mkdirTree(full.slice(0, full.lastIndexOf('/')));
    mod.FS.writeFile(full, new Uint8Array(await data.arrayBuffer()));
    parts = [];
  };
  const row = async line => {
    line = line.trim().replace(/,$/, '');
    if (line.length < 3) return;
    const r = JSON.parse(line);
    if (!now || now.plik !== r.plik) { await flush(); now = { plik: r.plik, bajty: r.bajty, deflate: r.deflate }; }
    parts.push(bytes(r.dane));
  };
  const dec = new TextDecoder(), rd = blob.stream().getReader(); let rest = [];
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    const t = dec.decode(value, { stream: true }).split('\n');
    rest.push(t[0]);
    for (let i = 1; i < t.length; i++) { await row(rest.join('')); rest = [t[i]]; }
  }
  await row(rest.join(''));
  await flush();
}

async function load(base) {
  mod = await LoadVosk({ locateFile: f => new URL(f, base).href });
  mod.SetLogLevel(-2);
  const man = await (await fetch(new URL('model/manifest.json', base))).json();
  const total = man.packs.reduce((s, p) => s + p.bytes, 0);
  let got = 0, last = 0;
  const onBytes = n => { got += n; if (got - last > 262144 || got >= total) { last = got; say('progress', { got: Math.min(got, total), total }); } };
  for (const p of man.packs) await unpack(await fetchPack(base, p, onBytes));
  say('stage', { name: 'start' });
  model = new mod.Model('/m');
  vocab = mod.FS.readFile('/m/graph/Gr.fst');
  // Model siedzi już w pamięci silnika, kopie plików można zwolnić.
  for (const d of ['am/final.mdl', 'ivector/final.ie', 'graph/HCLr.fst', 'graph/Gr.fst']) { try { mod.FS.unlink(`/m/${d}`); } catch { /* bez znaczenia */ } }
  say('ready');
}

// Które z podanych słów zna model? Tablica słów leży w pliku jako: długość (int32), tekst, numer (int64).
function known(words) {
  const enc = new TextEncoder(), want = new Map(words.map(w => [w, enc.encode(w)])), ok = [];
  for (const [w, b] of want) {
    const head = [b.length & 255, b.length >> 8, 0, 0, ...b];
    let at = -1;
    outer: while ((at = vocab.indexOf(head[4], at + 1)) >= 0) {
      for (let k = 0; k < head.length; k++) if (vocab[at - 4 + k] !== head[k]) continue outer;
      ok.push(w); break;
    }
  }
  return ok;
}

function make({ phrases, sampleRate }) {
  const r = new mod.Recognizer(model, sampleRate, JSON.stringify(phrases));
  r.SetWords(true);
  if (rec) rec.delete();
  rec = r; rate = sampleRate; next = null;
  say('grammar', { size: phrases.length });
}

function audio(data, stamp) {
  if (next && !rec) make(next);
  if (!rec) return;
  if (bufLen < data.length) { if (buf) mod._free(buf); buf = mod._malloc(data.length * 4); bufLen = data.length; }
  const h = mod.HEAPF32, o = buf >> 2;
  for (let i = 0; i < data.length; i++) h[o + i] = data[i] * 32768;
  const t0 = performance.now();
  const end = rec.AcceptWaveform(buf, data.length);
  // Wyniki częściowe bierzemy jako sam tekst: z czasami słów przychodzą o sekundę później.
  const out = JSON.parse(end ? rec.Result() : rec.PartialResult());
  say('words', { final: !!end, words: ((end ? out.text : out.partial) || '').split(' ').filter(Boolean), ms: performance.now() - t0, sec: data.length / rate, lag: stamp ? Date.now() - stamp : 0 });
  if (end && next) make(next); // nowy słownik podmieniamy tylko między wypowiedziami
}

self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'load') await load(m.base);
    else if (m.type === 'grammar') { next = m; if (!rec || m.now) make(next); }
    else if (m.type === 'audio') audio(m.data, m.stamp);
    else if (m.type === 'port') { m.port.onmessage = p => { try { audio(p.data.data, p.data.stamp); } catch (err) { say('error', { message: String(err && err.message || err) }); } }; }
    else if (m.type === 'check') say('check', { id: m.id, known: known(m.words) });
  } catch (err) {
    say('error', { message: String(err && err.message || err) });
  }
};
