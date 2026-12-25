// Pilnuje, żeby ekran nie zgasł w trakcie czytania.
let lock = null, want = false, video = null;
// Do iOS 18.3 blokada wygaszania nie działała w aplikacjach dodanych do ekranu, choć telefon jej nie odmawiał.
const os = /OS (\d+)_(\d+)/.exec(navigator.userAgent), deaf = navigator.standalone === true && !!os && +os[1] * 100 + +os[2] < 1804;

// Bez blokady ekranu pomaga odtwarzany cichy film: dopóki gra, telefon nie gasi ekranu.
async function film() {
  if (!video) {
    video = document.createElement('video');
    video.setAttribute('playsinline', ''); video.setAttribute('aria-hidden', 'true'); video.loop = true;
    video.style.cssText = 'position:fixed;width:2px;height:2px;opacity:.01;pointer-events:none;left:0;top:0';
    video.addEventListener('timeupdate', () => { if (video.currentTime > 1) video.currentTime = Math.random() * 0.5; });
    video.src = URL.createObjectURL(await (await fetch(new URL('../icons/cisza.mp4', import.meta.url))).blob());
    document.body.append(video);
  }
  if (!want) return;
  try { video.muted = false; await video.play(); } catch { video.muted = true; video.play().catch(() => {}); }
}

async function grab() {
  if (!want || document.visibilityState !== 'visible') return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); if (!want) lock.release(); else if (deaf) film().catch(() => {}); } catch { film().catch(() => {}); }
}
document.addEventListener('visibilitychange', () => { if (want && !lock) grab(); });
export const keepAwake = on => { want = on; if (on) { if (!lock) grab(); } else { lock?.release().catch(() => {}); lock = null; video?.pause(); } };
