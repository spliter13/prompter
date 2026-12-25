// Ekran promptera: łączy napęd, scenę, głos, kamerę i przyciski.
import { $, h, setIcon, toast } from './dom.js';
import { Player } from './player.js';
import { Stage } from './stage.js';
import { Voice, VOICE_HELP } from './voice.js';
import { Camera, cutList } from './camera.js';
import { parseScript, clock, readingSeconds } from './script.js';
import { describe, tokenize } from './commands.js';
import { keepAwake } from './awake.js';
import { actionFor } from './keys.js';
import { noDevices, refuse, APP_NOTE } from './where.js';

export class Prompter {
  /** app: { store, openHelp(), openSettings(), openTakes(), edit(id), leave() } */
  constructor(app) {
    this.app = app; this.s = app.store.settings; this.root = $('stage'); this.open = false; this.text = null;
    this.stage = new Stage({ root: this.root, win: $('win'), scroll: $('scroll'), cue: $('cue'), dim: $('dim') });
    this.camera = new Camera($('cam'));
    this.camera.onDone = r => { this.recUi(false); this.app.recorded(r); };
    this.player = new Player({ on: {
      state: st => this.onState(st), count: n => { $('count').textContent = n; }, pause: s => this.say(`Pauza ${s} s`, 1400),
      end: () => { this.say('Koniec', 1600); if (this.s.recEnd && this.camera.recording) setTimeout(() => this.record(false), 1500); },
    } });
    this.voice = new Voice({
      state: (st, info) => this.onVoice(st, info),
      level: v => { this.lv = Math.max(Math.min(1, Math.sqrt(v) * 2.6), (this.lv || 0) * 0.7); },
      wake: () => this.onWake(), miss: t => this.onMiss(t), command: (a, t, redo) => this.command(a, redo), speech: (w, f) => this.onSpeech(w, f),
    });
    this.voice.bare = () => this.s.bare && this.open && this.player.state === 'stopped';
    this.bind();
  }

  // ---- otwieranie
  show(text, at = 0) {
    this.text = text; this.open = true; this.root.hidden = false;
    this.script = parseScript(text.text);
    this.stage.style(this.s); this.stage.render(this.script);
    this.player.load(this.script); this.apply();
    this.stage.measure(this.player);
    if (at > 0 && at < this.player.total) { this.player.jump(at, true); this.stage.draw(at, true); }
    $('st-title').textContent = this.app.store.title(text);
    this.voice.setScript(this.script);
    this.onState('stopped'); this.onVoice(this.voice.state, {}); this.plain();
    keepAwake(true);
    cancelAnimationFrame(this.raf); this.loop();
    document.fonts?.ready.then(() => { if (this.open) this.stage.measure(this.player); });
    if (!text.sample && this.s.voice && !noDevices()) this.checkWake();
  }

  hide() {
    if (this.camera.recording) this.record(false);
    this.savePlace();
    this.open = false; this.root.hidden = true; cancelAnimationFrame(this.raf);
    this.player.stop(); this.voice.stop(); this.camera.close(); this.camView(false); keepAwake(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // Słowo wywołania w tekście uruchamiałoby komendy przy czytaniu.
  checkWake() { const w = tokenize(this.s.wake)[0]; if (w && this.script.spoken.some(x => x.w === w)) toast(`W tekście jest słowo „${this.s.wake}”. Czytane na głos wywoła prompter.`, 'Zmień słowo', () => this.app.openSettings('Głos'), 8000); }

  // Przenosi ustawienia do napędu i głosu.
  apply() {
    const s = this.s, p = this.player;
    p.mode = s.mode; p.loop = s.loop; p.afterMove = s.resume ? 1200 : 1e9; p.setWpm(s.wpm);
    this.voice.configure({ wake: s.wake, kind: s.engine, denoise: s.denoise, bare: s.bare });
    p.voiceReady = this.voice.state === 'ready' && s.voice;
    this.dials();
  }

  // Zmiana wyglądu bez gubienia miejsca.
  restyle() { this.stage.style(this.s); if (this.script) this.stage.measure(this.player); this.dials(); }
  change(patch, look = true) { this.app.store.set(patch); this.apply(); if (look && this.open) this.restyle(); }

  // ---- klatka
  loop() {
    this.raf = requestAnimationFrame(() => this.loop());
    const now = performance.now(), p = this.player.step(now);
    this.voice.tick(now);
    this.stage.draw(p);
    if (this.player.following && this.s.read) { if (this.player.state !== 'stopped' || this.player.seek) this.stage.read(this.player.p > 0 ? this.player.word : 0); } else if (this.stage.shown) this.stage.read(0);
    this.lv = (this.lv || 0) * 0.94;
    const lv = this.lv < 0.02 ? 0 : Math.round(this.lv * 25) / 25;
    if (lv !== this.lvShown) { this.lvShown = lv; $('cue').style.setProperty('--lv', lv); }
    if (now - (this.slow || 0) > 200) { this.slow = now; this.numbers(); }
  }

  numbers() {
    const p = this.player, left = clock(p.remaining), label = p.state !== 'stopped' ? 'Stop' : p.p > 1 && p.p < p.total - 1 ? 'Dalej' : 'Start';
    if (label !== this.label) { this.label = label; $('play').querySelector('span').textContent = label; }
    if (p.state === 'playing') $('hud-time').textContent = this.s.hud ? left : '';
    else { $('t-now').textContent = clock(p.elapsed); $('t-left').textContent = left; if (document.activeElement !== $('pos') || !this.scrubbing) $('pos').value = p.total ? p.p / p.total * 1000 : 0; }
    if (this.camera.recording) $('hud-rec').textContent = clock(this.camera.seconds);
    // w trybie za głosem ktoś mówi, a tekst nie rusza: podpowiedz, co zrobić
    if (p.state === 'playing' && p.following && !this.hinted && p.follower.miss > 25) { this.hinted = true; this.say(`Nie słyszę tekstu. „${this.s.wake}, stałe tempo” włączy równe przewijanie`, 5000); }
  }

  onState(st) {
    this.root.classList.toggle('paused', st === 'stopped'); this.root.classList.toggle('counting', st === 'counting');
    if (st !== 'counting') $('count').textContent = '';
    if (st === 'playing' && this.s.mode === 'voice' && !this.player.voiceReady && !noDevices()) this.say(this.voice.state === 'loading' || this.voice.state === 'asking' ? 'Rozpoznawanie mowy jeszcze się wczytuje. Jadę stałym tempem' : 'Mikrofon jest wyłączony. Jadę stałym tempem', 3000);
    setIcon($('play'), st === 'stopped' ? 'play' : 'stop');
    if (st === 'stopped') this.savePlace();
    this.numbers();
  }

  // Bez mikrofonu i kamery: zostają tempo, dotyk i pilot.
  plain() {
    const on = noDevices(); this.root.classList.toggle('plain', on);
    if (on) { $('voicebar').hidden = false; $('voice-text').textContent = APP_NOTE; }
  }

  savePlace() {
    if (!this.text || this.text.sample) return;
    const p = this.player, at = p.p >= p.total - 1 ? 0 : p.p;
    if (at !== (this.text.at || 0)) this.app.store.update(this.text.id, { at }, false);
  }

  // ---- głos
  onVoice(st, info = {}) {
    const bar = $('voicebar'), btn = $('voice-btn'), prog = $('voice-progress'), wake = this.s.wake;
    const on = st === 'ready', off = st === 'off' || st === 'error';
    this.player.voiceReady = on && this.s.voice;
    if (on) { this.player.sync(); if (this.player.state === 'playing' && this.s.mode === 'voice') this.say('Słucham. Tekst jedzie za głosem', 2200); }
    $('x-mic').setAttribute('aria-pressed', String(!off));
    $('cue').classList.toggle('off', off);
    prog.hidden = st !== 'loading' || !info.total; if (info.total) prog.value = info.got / info.total;
    const mb = n => Math.round(n / 1e6);
    const text = { off: `Mikrofon jest wyłączony. Włącz go, żeby sterować głosem.`, asking: 'Zezwól na mikrofon, żeby sterować głosem.', loading: info.total ? `Pobieram rozpoznawanie mowy: ${mb(info.got)} z ${mb(info.total)} MB. Tylko za pierwszym razem.` : 'Uruchamiam rozpoznawanie mowy…', ready: `Słucham. Powiedz „${wake}, start”.`, error: VOICE_HELP[info.code] || VOICE_HELP.engine }[st];
    $('voice-text').textContent = text;
    btn.hidden = !off; btn.textContent = st === 'error' ? 'Spróbuj ponownie' : 'Włącz mikrofon'; btn.onclick = () => this.listen(true);
    bar.hidden = false;
    if (st === 'error' && (info.code === 'not-allowed' || info.code === 'unsupported') && refuse()) this.plain();
    if (st === 'ready') { try { sessionStorage.removeItem('prompter.otwarty'); } catch { /* bez pamięci sesji */ } }
  }

  listen(on) {
    if (on) { this.app.store.set({ voice: true }); this.app.remember(this.text); return this.voice.start(); }
    this.voice.stop();
  }

  onWake() { this.player.freeze(); $('cue').classList.add('wake'); this.camera.mark('Polecenie głosem', 0.8); this.say('Słucham', 0); }

  onMiss(t) { this.calm(); this.player.unfreeze(); if (t) this.say(`Nie rozumiem: „${t.slice(0, 40)}”`, 2200); else this.say('', 1); }

  calm() { $('cue').classList.remove('wake'); }

  onSpeech(words, final) { this.player.hear(words, final); this.app.heard?.(words, final); }

  command(actions, redo) {
    this.calm();
    const p = this.player;
    if (redo) p.restore();
    if (!p.snap || !p.frozen) p.snap = { p: p.p, wpm: p.wpm, state: p.state };
    p.unfreeze();
    const said = [];
    let from = p.snap.p;
    for (const a of actions) { const t = this.act(a, from); from = p.seek ? p.seek.to : p.p; if (t !== '') said.push(t ?? describe(a)); }
    if (said.length) this.say(said.filter(Boolean).join(', '), 1700); else this.say('', 1);
    this.app.heardCommand?.(said.join(', '));
  }

  // Wykonuje jedno polecenie. Zwraca tekst do pokazania (undefined: opis domyślny, '': nic).
  act(a, from) {
    const p = this.player, s = this.s, app = this.app;
    switch (a.type) {
      case 'start': if (s.recStart && this.camera.on && !this.camera.recording) this.record(true); p.start(a.delay || 0); if (a.delay) return ''; break;
      case 'stop': p.stop(a); break;
      case 'move': p.move(a, from); break;
      case 'goto': if (!p.goto(a, from)) return `Nie ma sekcji ${a.n}`; if (a.play) p.start(); break;
      case 'find': if (!p.find(a.words)) return `Nie znalazłem: ${a.words.join(' ')}`; break;
      case 'speed': if (p.following && a.mode !== 'set') return 'Tempo nadajesz głosem'; p.changeSpeed(a); app.store.set({ wpm: p.wpm }); this.dials(); return `Tempo ${p.wpm}`;
      case 'fit': p.fit(a.seconds); app.store.set({ wpm: p.wpm, mode: 'auto' }); p.mode = 'auto'; this.dials(); return `${describe(a)}, tempo ${p.wpm}`;
      case 'scroll': this.change({ mode: a.mode }, false); break;
      case 'font': this.change({ size: Math.round(Math.min(160, Math.max(18, a.mode === 'set' ? a.value : s.size * a.value))) }); break;
      case 'mirror': this.change({ mirrorX: a.on === null ? !s.mirrorX : a.on }); break;
      case 'light': this.change({ light: Math.min(100, Math.max(30, s.light + a.dir * 15)) }); break;
      case 'record': this.record(a.on); if (!this.camera.on && a.on) return 'Najpierw włącz kamerę'; break;
      case 'camera': this.setCamera(a.mode === 'off' ? false : true, a.mode === 'flip' ? (s.facing === 'user' ? 'environment' : 'user') : a.mode === 'front' ? 'user' : a.mode === 'back' ? 'environment' : s.facing); break;
      case 'mark': if (!this.camera.recording) return 'Znaczniki działają przy nagrywaniu'; this.camera.mark(a.label); break;
      case 'script': return app.step(a.dir) ? '' : 'Nie ma innego tekstu';
      case 'mute': this.listen(false); break;
      case 'cancel': if (p.state === 'counting') p.stop(); p.stopAt = 0; break;
      case 'ui':
        if (a.what === 'time') return `Zostało ${clock(p.remaining)}`;
        if (a.what === 'help') { p.stop(); app.openHelp(); return ''; }
        if (a.what === 'show') { p.stop(); return ''; }
        if (a.what === 'close') { app.leave(); return ''; }
        return '';
      default:
    }
    return undefined;
  }

  say(text, ms = 1600) {
    const e = $('say'); clearTimeout(this.sayT);
    if (text) { e.textContent = text; e.classList.add('on'); }
    if (ms) this.sayT = setTimeout(() => e.classList.remove('on'), ms);
  }

  // ---- kamera
  camView(on) { $('cam').hidden = $('shade').hidden = !on; this.root.classList.toggle('cam-on', on); $('x-cam').setAttribute('aria-pressed', String(on)); $('x-rec').hidden = !on; }

  async setCamera(on, facing = this.s.facing) {
    if (this.camera.recording) { this.say('Najpierw zakończ nagranie'); return; }
    if (!on) { this.camera.close(); this.camView(false); this.app.store.set({ cam: false }); return; }
    this.app.remember(this.text);
    try {
      await this.camera.open({ facing, quality: this.s.quality });
      if (!this.open) { this.camera.close(); return; }
      this.app.store.set({ cam: true, facing }); this.camView(true);
    } catch (e) {
      this.camView(false); this.app.store.set({ cam: false });
      toast({ NotAllowedError: 'Przeglądarka nie dała dostępu do kamery. Zezwól na nią w ustawieniach strony.', NotFoundError: 'Nie widzę żadnej kamery.', NotReadableError: 'Kamera jest zajęta przez inną aplikację.' }[e.name] || 'Kamera nie jest tu dostępna. Otwórz prompter w Chrome albo Safari.');
    }
  }

  async record(on) {
    if (on === this.camera.recording) return;
    if (on) {
      if (!this.camera.on) return;
      try { await this.camera.start(this.voice.mic.track, this.app.store.title(this.text)); } catch { toast('Ta przeglądarka nie uruchomiła nagrywania. Zaktualizuj ją albo nagraj wideo zwykłym aparatem na drugim telefonie.', null, null, 9000); return; }
      if (!this.voice.mic.track) toast('Nagrywam bez dźwięku, bo mikrofon jest wyłączony.', 'Włącz', () => { this.record(false); this.listen(true); }, 7000);
    } else this.camera.stop();
    this.recUi(this.camera.recording);
  }

  recUi(on) {
    $('hud-rec').hidden = !on; $('hud-rec').textContent = '0:00';
    $('x-rec').setAttribute('aria-pressed', String(on)); $('x-rec').lastChild.textContent = on ? 'Zakończ' : 'Nagraj';
  }

  // ---- przyciski
  dials() {
    const s = this.s, set = (id, on) => $(id).setAttribute('aria-checked', String(on));
    set('m-voice', s.mode === 'voice'); set('m-auto', s.mode === 'auto');
    $('wpm').textContent = `${s.wpm} sł./min`; $('size').textContent = `Litery ${s.size}`;
  }

  // Start z ekranu: odliczanie z ustawień, a przy okazji zgoda na mikrofon.
  press() {
    const p = this.player;
    keepAwake(true);
    if (p.state !== 'stopped') { p.stop(); return; }
    if (this.s.voice && !noDevices() && (this.voice.state === 'off' || this.voice.state === 'error') && !this.denied) { this.denied = true; this.listen(true); }
    if (this.s.recStart && this.camera.on && !this.camera.recording) this.record(true);
    p.start(this.s.countdown);
  }

  nudge(dir) { this.player.move({ dir, amount: 5, unit: 's' }); this.numbers(); }
  tempo(d) { const p = this.player; p.setWpm(p.wpm + d); this.app.store.set({ wpm: p.wpm }); this.dials(); this.numbers(); if (p.state !== 'stopped') this.say(`Tempo ${p.wpm}`, 900); }

  bind() {
    const on = (id, fn) => $(id).addEventListener('click', fn);
    on('play', () => this.press()); on('back5', () => this.nudge(-1)); on('fwd5', () => this.nudge(1));
    on('wpm-down', () => this.tempo(-5)); on('wpm-up', () => this.tempo(5));
    on('size-down', () => this.change({ size: Math.max(18, this.s.size - 2) })); on('size-up', () => this.change({ size: Math.min(160, this.s.size + 2) }));
    on('m-voice', () => { this.change({ mode: 'voice' }, false); if (this.voice.state === 'off' || this.voice.state === 'error') this.listen(true); }); on('m-auto', () => this.change({ mode: 'auto' }, false));
    on('x-mic', () => this.listen(this.voice.state === 'off' || this.voice.state === 'error')); on('x-cam', () => this.setCamera(!this.camera.on)); on('x-rec', () => this.record(!this.camera.recording));
    on('x-help', () => this.app.openHelp()); on('x-set', () => this.app.openSettings());
    on('st-close', () => this.app.leave()); on('st-edit', () => this.app.edit(this.text));
    on('st-full', () => { const d = document; if (d.fullscreenElement) d.exitFullscreen(); else (d.documentElement.requestFullscreen?.({ navigationUI: 'hide' }) || Promise.reject()).catch(() => toast(noDevices() ? 'Aplikacja Claude nie pozwala stronie zająć całego ekranu.' : 'Ta przeglądarka nie ma trybu pełnego ekranu.')); });
    const pos = $('pos');
    pos.addEventListener('input', () => { this.scrubbing = true; this.player.jump(pos.value / 1000 * this.player.total, true); this.numbers(); }); pos.addEventListener('change', () => { this.scrubbing = false; pos.blur(); });

    // dotyk: stuknięcie zatrzymuje i rusza, przeciągnięcie przewija, dwa palce zmieniają litery
    const glass = $('glass'), pts = new Map(); let g = null;
    const along = (dx, dy) => { const r = this.s.rotate * Math.PI / 180; return (-dx * Math.sin(r) + dy * Math.cos(r)) * (this.s.mirrorY ? -1 : 1); };
    glass.addEventListener('pointerdown', e => {
      glass.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      const p = this.player;
      if (pts.size === 1) g = { x: e.clientX, y: e.clientY, from: p.p, was: p.state, moved: false }; else if (pts.size === 2) { const [a, b] = [...pts.values()]; g = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, size: this.s.size, moved: true }; }
    });
    glass.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId) || !g) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (g.pinch) { if (pts.size < 2) return; const [a, b] = [...pts.values()], size = Math.round(Math.min(160, Math.max(18, g.size * Math.hypot(a[0] - b[0], a[1] - b[1]) / g.pinch))); if (size !== this.s.size) this.change({ size }); return; }
      const d = along(e.clientX - g.x, e.clientY - g.y);
      if (!g.moved && Math.abs(d) < 9) return;
      if (!g.moved) { g.moved = true; g.y0 = this.stage.map.y(g.from); if (g.was !== 'stopped') this.player.frozen = true; g.track = []; }
      this.player.jump(this.stage.map.p(g.y0 - d), true); this.player.frozen = g.was !== 'stopped';
      g.track.push([performance.now(), d]); if (g.track.length > 6) g.track.shift();
    });
    const up = e => {
      if (!pts.delete(e.pointerId) || !g || pts.size) return;
      const p = this.player, end = g; g = null;
      if (!end.moved) { if (e.type === 'pointerup') this.press(); return; }
      if (end.pinch) return;
      p.frozen = false;
      const [a, b] = [end.track[0], end.track[end.track.length - 1]], v = a && b && b[0] > a[0] && performance.now() - b[0] < 60 ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
      if (Math.abs(v) > 0.35) { const at = this.stage.map.p(this.stage.map.y(p.p) - v * 320); p.seek = { from: p.p, to: at, t: p.last, d: 520 }; p.sync(at); } // rzut palcem
      if (p.state === 'playing') p.holdUntil = p.last + 800;
    };
    glass.addEventListener('pointerup', up); glass.addEventListener('pointercancel', up);
    glass.addEventListener('wheel', e => { this.player.jump(this.stage.map.p(this.stage.map.y(this.player.p) + e.deltaY), true); }, { passive: true });

    addEventListener('keydown', e => {
      if (!this.open || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { if (this.player.state !== 'stopped') this.player.stop(); else this.app.leave(); return; }
      const a = actionFor(this.s.keys, e.key);
      if (!a || ((e.key === 'Enter' || e.key === ' ') && e.target.closest('button,input') && !this.s.keys[a]) || (e.target === pos && /Arrow|Page|Home/.test(e.key))) return;
      e.preventDefault();
      ({ toggle: () => { if (!e.repeat) this.press(); }, back: () => this.nudge(-1), forward: () => this.nudge(1), faster: () => this.tempo(5), slower: () => this.tempo(-5), begin: () => this.player.goto({ target: 'begin' }), record: () => { if (this.camera.on) this.record(!this.camera.recording); }, mark: () => this.camera.mark('Znacznik') })[a]();
    });
    let t; const again = () => { clearTimeout(t); t = setTimeout(() => { if (this.open) this.restyle(); }, 120); };
    addEventListener('resize', again); new ResizeObserver(again).observe(this.root);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.voice.mic.wakeUp(); else if (this.open) this.savePlace(); });
  }
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Skopiowane.'); } catch { const i = h('input', { type: 'text', value: text }); document.body.append(i); i.select(); const ok = document.execCommand('copy'); i.remove(); toast(ok ? 'Skopiowane.' : text, null, null, 9000); }
}
export { cutList, readingSeconds };
