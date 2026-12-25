// Prompter jako osobna aplikacja: ikona na ekranie telefonu, praca bez internetu, aktualizacje.
import { $ } from './dom.js';

const ua = navigator.userAgent || '';
const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
export const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

let prompt = null;
function hint() {
  const box = $('install'), show = !window.claude && !installed() && (apple || android);
  box.hidden = !show;
  if (!show) return;
  $('install-text').textContent = apple
    ? 'W Safari dotknij Udostępnij (w nowszym iOS jest pod trzema kropkami), a potem „Do ekranu początkowego”. Teksty dodawaj dopiero po otwarciu z ikony.'
    : prompt ? 'Będzie miał własną ikonę i otworzy się na pełnym ekranie.' : 'W Chrome otwórz menu z trzema kropkami i wybierz „Dodaj do ekranu głównego”.';
  $('install-btn').hidden = !prompt;
}

export function setup(busy) {
  document.documentElement.classList.toggle('installed', installed());
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; hint(); });
  addEventListener('appinstalled', () => { prompt = null; $('install').hidden = true; });
  $('install-btn').addEventListener('click', async () => { const p = prompt; prompt = null; await p?.prompt(); hint(); });
  hint();
  if (window.claude || !('serviceWorker' in navigator) || !isSecureContext) return;
  navigator.storage?.persist?.().catch(() => {}); // teksty mają nie zniknąć, gdy w telefonie zabraknie miejsca

  // Nowa wersja wchodzi tylko wtedy, gdy nikt nie czyta i nie pisze.
  const had = !!navigator.serviceWorker.controller; let reg = null, checked = Date.now();
  const swap = () => { if (reg?.waiting && !busy()) reg.waiting.postMessage('nowa'); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !busy()) location.reload(); });
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { updateViaCache: 'none' }).then(r => {
    reg = r; swap();
    r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', swap));
  }).catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !reg) return;
    swap(); if (Date.now() - checked > 36e5) { checked = Date.now(); reg.update().catch(() => {}); }
  });
}
