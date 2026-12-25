#!/usr/bin/env python3
"""Tworzy sw.js: listę plików promptera i numer wersji z ich zawartości. Uruchom po każdej zmianie."""
import hashlib, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
files = ['index.html', 'manifest.webmanifest']
for d in ('css', 'js', 'fonts', 'icons', 'lib'):
    files += sorted(str(p.relative_to(root)) for p in (root / d).rglob('*') if p.is_file())
files += ['engine/slowa.txt', 'engine/vosk-core.js', 'engine/vosk.wasm', 'engine/worker.js', 'engine/model/manifest.json']
h = hashlib.sha256()
for f in files:
    h.update(f.encode()); h.update((root / f).read_bytes())
body = '''// Plik tworzy tools/build-sw.py. Dzięki niemu prompter działa bez internetu.
// Dużych plików modelu mowy tu nie ma: zapamiętuje je sam silnik (engine/worker.js).
const VERSION = '%s';
const CACHE = `prompter-pliki-${VERSION}`;
const FILES = %s;

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('prompter-pliki-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'nowa') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== location.origin || q.headers.has('range')) return;
  const home = new URL('index.html', self.registration.scope).href;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(q.mode === 'navigate' ? home : q, { ignoreSearch: true });
    return hit || fetch(q);
  })());
});
''' % (h.hexdigest()[:12], json.dumps(files, ensure_ascii=False, indent=1))
(root / 'sw.js').write_text(body)
print(h.hexdigest()[:12], len(files), 'plików')
