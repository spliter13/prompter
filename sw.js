// Plik tworzy tools/build-sw.py. Dzięki niemu prompter działa bez internetu.
// Dużych plików modelu mowy tu nie ma: zapamiętuje je sam silnik (engine/worker.js).
const VERSION = 'ad63225f6740';
const CACHE = `prompter-pliki-${VERSION}`;
const FILES = [
 "index.html",
 "manifest.webmanifest",
 "css/app.css",
 "js/app.js",
 "js/awake.js",
 "js/camera.js",
 "js/commands.js",
 "js/dom.js",
 "js/follow.js",
 "js/grammar.js",
 "js/importers.js",
 "js/install.js",
 "js/keys.js",
 "js/listen.js",
 "js/mic-worklet.js",
 "js/mic.js",
 "js/numbers.js",
 "js/player.js",
 "js/prompter.js",
 "js/script.js",
 "js/scrollmap.js",
 "js/settings.js",
 "js/speech.js",
 "js/stage.js",
 "js/store.js",
 "js/voice.js",
 "js/where.js",
 "fonts/atkinson-hyperlegible-next-latin-ext-wght-normal.woff2",
 "fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2",
 "fonts/lexend-latin-ext-wght-normal.woff2",
 "fonts/lexend-latin-wght-normal.woff2",
 "fonts/literata-latin-ext-wght-normal.woff2",
 "fonts/literata-latin-wght-normal.woff2",
 "fonts/opendyslexic-latin-400-normal.woff2",
 "fonts/opendyslexic-latin-700-normal.woff2",
 "fonts/sofia-sans-condensed-latin-ext-wght-normal.woff2",
 "fonts/sofia-sans-condensed-latin-wght-normal.woff2",
 "fonts/sofia-sans-latin-ext-wght-normal.woff2",
 "fonts/sofia-sans-latin-wght-normal.woff2",
 "icons/cisza.mp4",
 "icons/ikona-180.png",
 "icons/ikona-192.png",
 "icons/ikona-512.png",
 "icons/ikona-pelna-512.png",
 "icons/ikona.svg",
 "lib/pdf.min.mjs",
 "lib/pdf.worker.min.mjs",
 "engine/slowa.txt",
 "engine/vosk-core.js",
 "engine/vosk.wasm",
 "engine/worker.js",
 "engine/model/manifest.json"
];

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
