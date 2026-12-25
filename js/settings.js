// Okno ustawień. Każda pozycja to jedna linia opisu, resztę robi ten plik.
import { $, h, toast, ask } from './dom.js';
import { PRESETS } from './store.js';
import { FACES, THEMES } from './stage.js';
import { WAKE_WORDS } from './commands.js';
import { ACTIONS, keysFor, keyName } from './keys.js';
import { SystemEngine } from './speech.js';
import { saveFile } from './camera.js';
import { noDevices, APP_NOTE } from './where.js';

const n = (v, d = 0) => v.toFixed(d).replace('.', ',');
const GROUPS = [
  ['Głos', [
    { custom: 'wake' },
    { custom: 'test' },
    { k: 'bare', sw: 'Komendy bez słowa wywołania, gdy tekst stoi', note: 'Wystarczy „start” albo „cofnij o zdanie”' },
    { k: 'denoise', sw: 'Tłumienie szumu', note: 'Pomaga w głośnym miejscu, pogarsza dźwięk nagrania' },
    { k: 'engine', seg: [['offline', 'W telefonie'], ['system', 'Systemowe']], label: 'Rozpoznawanie mowy', note: 'W telefonie: nic nie wysyła, a po wczytaniu działa bez internetu. Systemowe: zna więcej słów, ale wymaga sieci i na Androidzie może wydawać dźwięk', skip: () => !SystemEngine.available },
  ]],
  ['Przewijanie', [
    { k: 'mode', seg: [['voice', 'Za głosem'], ['auto', 'Stałe tempo']], label: 'Tekst jedzie', skip: noDevices },
    { k: 'wpm', range: [40, 300, 5], label: 'Tempo', out: v => `${v} słów na minutę` },
    { k: 'countdown', seg: [[0, 'Bez'], [3, '3 s'], [5, '5 s'], [10, '10 s']], label: 'Odliczanie po dotknięciu Start' },
    { k: 'resume', sw: 'Po cofnięciu ruszaj sam', note: 'Tekst czeka chwilę i jedzie dalej' },
    { k: 'loop', sw: 'Od nowa po ostatnim słowie' },
  ]],
  ['Tekst', [
    { k: 'size', range: [18, 140, 1], label: 'Rozmiar liter', out: v => String(v) },
    { k: 'font', chips: Object.entries(FACES).map(([k, [name, css]]) => [k, name, `font-family:${css}`]), label: 'Krój' },
    { k: 'weight', seg: [[400, 'Zwykłe'], [500, 'Średnie'], [700, 'Grube']], label: 'Grubość' },
    { k: 'line', range: [1, 2, 0.05], label: 'Odstęp linii', out: v => n(v, 2) },
    { k: 'margin', range: [0, 30, 1], label: 'Marginesy', out: v => `${v}%` },
    { k: 'align', seg: [['left', 'Do lewej'], ['center', 'Środek']], label: 'Wyrównanie' },
    { k: 'caps', sw: 'Wielkie litery' },
    { k: 'theme', chips: Object.entries(THEMES).map(([k, [name]]) => [k, name]), label: 'Kolory' },
    { k: 'light', range: [30, 100, 5], label: 'Jasność tekstu', out: v => `${v}%` },
  ]],
  ['Ekran', [
    { k: 'cue', range: [10, 80, 1], label: 'Linia czytania', out: v => `${v}% od góry` },
    { k: 'win', range: [25, 100, 1], label: 'Wysokość okna z tekstem', out: v => v === 100 ? 'cały ekran' : `${v}%`, note: 'Niższe okno trzyma wzrok bliżej obiektywu' },
    { k: 'arrow', sw: 'Strzałka przy linii czytania' },
    { k: 'dim', sw: 'Przygaszaj linie powyżej' },
    { k: 'read', sw: 'Przygaszaj przeczytane słowa', note: 'Gdy tekst jedzie za głosem', skip: noDevices },
    { k: 'hud', sw: 'Pokazuj, ile czasu zostało' },
    { k: 'mirrorX', sw: 'Lustro w poziomie', note: 'Do szyby przed obiektywem' },
    { k: 'mirrorY', sw: 'Lustro w pionie' },
    { k: 'rotate', seg: [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']], label: 'Obrót tekstu' },
  ]],
  ['Kamera', [
    { k: 'facing', seg: [['user', 'Przednia'], ['environment', 'Tylna']], label: 'Kamera' },
    { k: 'quality', seg: [[720, '720p'], [1080, '1080p'], [2160, '4K']], label: 'Jakość nagrania', note: 'Telefon wybierze najbliższą, jaką umie' },
    { k: 'shade', range: [0, 90, 5], label: 'Przyciemnienie podglądu', out: v => `${v}%`, note: 'Nie zmienia nagrania' },
    { k: 'recStart', sw: 'Nagrywaj od razu po Start' },
    { k: 'recEnd', sw: 'Zakończ nagranie po ostatnim słowie' },
  ]],
  ['Pilot i klawiatura', [{ custom: 'keys' }]],
  ['Teksty i dane', [{ custom: 'data' }]],
];

export class Settings {
  constructor(app) { this.app = app; $('settings').addEventListener('close', () => { app.prompter.app.heard = app.prompter.app.heardCommand = null; this.learn = null; if (this.testing) { this.testing = false; if (!app.prompter.open) app.prompter.voice.stop(); } }); }

  open(group) {
    const d = $('settings');
    d.classList.toggle('low', this.app.prompter.open); // na scenie zostaje widoczny tekst
    this.draw(); d.showModal();
    const g = group && [...d.querySelectorAll('h3')].find(x => x.textContent === group);
    d.scrollTop = 0; g?.scrollIntoView();
  }

  set(patch) { this.app.prompter.change(patch); }

  draw() {
    const s = this.app.store.settings, top = h('div', { class: 'group' }, h('h3', {}, 'Jak ustawiasz telefon?'), ...Object.values(PRESETS).filter(p => !p.set.cam || !noDevices()).map(p => h('button', { class: 'preset', onclick: () => { const { cam, ...rest } = p.set; this.set(rest); this.app.prompter.open ? this.app.prompter.setCamera(cam) : this.app.store.set({ cam }); this.draw(); toast(`Ustawione: ${p.name.toLowerCase()}.`); } }, p.name, h('small', {}, p.note))));
    $('set-body').replaceChildren(top, ...GROUPS.filter(([title]) => !noDevices() || !/Głos|Kamera/.test(title)).map(([title, rows]) => h('div', { class: 'group' }, h('h3', {}, title), ...rows.filter(r => !r.skip?.()).map(r => r.custom ? this[r.custom](s) : this.row(r, s)))));
  }

  row(r, s) {
    const label = (t, id) => h(id ? 'label' : 'span', id ? { for: id } : {}, h('span', {}, t, r.note ? h('small', { class: 'note' }, r.note) : null)), v = s[r.k], id = `s-${r.k}`;
    if (r.sw) return h('div', { class: 'row' }, label(r.sw, id), h('input', { type: 'checkbox', class: 'switch', id, role: 'switch', checked: v, onchange: e => this.set({ [r.k]: e.target.checked }) }));
    if (r.range) {
      const out = h('output', {}, r.out(v)), [min, max, step] = r.range;
      return h('div', { class: 'row range' }, label(r.label, id), out, h('input', { type: 'range', id, min: String(min), max: String(max), step: String(step), value: String(v), oninput: e => { out.textContent = r.out(+e.target.value); this.set({ [r.k]: +e.target.value }); } }));
    }
    const opts = r.seg || r.chips, box = h('div', { class: r.seg ? 'seg' : 'chips', role: 'radiogroup', 'aria-label': r.label });
    box.append(...opts.map(([val, name, css]) => h('button', { role: 'radio', 'aria-checked': String(val === v), style: css, onclick: e => { for (const b of box.children) b.setAttribute('aria-checked', String(b === e.currentTarget)); if (r.k === 'facing' && this.app.prompter.camera.on) { this.app.prompter.setCamera(true, val); this.app.store.set({ facing: val }); } else this.set({ [r.k]: val }); } }, name)));
    return h('div', { class: 'row wide' }, label(r.label), box);
  }

  wake(s) {
    const own = !WAKE_WORDS.includes(s.wake), input = h('input', { type: 'text', id: 's-own', value: own ? s.wake : '', placeholder: 'Własne słowo', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'Własne słowo wywołania' });
    const box = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Słowo wywołania' }, WAKE_WORDS.map(w => h('button', { role: 'radio', 'aria-checked': String(w === s.wake), onclick: () => this.pick(w) }, w)));
    return h('div', { class: 'row wide' }, h('span', {}, 'Słowo wywołania', h('small', { class: 'note' }, 'Mów je przed każdym poleceniem. Najlepiej w testach wypadło „operator”.')), box,
      h('form', { class: 'row', onsubmit: e => { e.preventDefault(); this.pick(input.value.trim().toLowerCase()); } }, input, h('button', {}, 'Ustaw')));
  }

  async pick(w) {
    if (!w) return;
    const v = this.app.prompter.voice, parts = w.split(/\s+/);
    if (w.replace(/[^\p{L}]/gu, '').length < 4) { toast('Wybierz dłuższe słowo, krótkie myli się z innymi.'); return; }
    if (this.app.store.settings.engine === 'offline' && !WAKE_WORDS.includes(w)) {
      if (!v.offline.ready) { toast('Najpierw włącz mikrofon: sprawdzę wtedy, czy silnik zna to słowo.'); return; }
      const known = await v.offline.check(parts);
      if (parts.some(p => !known.has(p))) { toast(`Silnik nie zna słowa „${parts.find(p => !known.has(p))}”. Wybierz inne albo przełącz na rozpoznawanie systemowe.`, null, null, 7000); return; }
    }
    this.set({ wake: w }); this.draw(); toast(`Teraz mów „${w}, start”.`);
  }

  test() {
    const a = this.app.prompter, out = h('div', { class: 'heard', 'data-empty': 'Tu pojawi się to, co usłyszę' }), btn = h('button', { onclick: async () => { this.testing = true; btn.disabled = true; btn.textContent = 'Słucham'; if (!a.script) a.voice.setScript(this.app.sampleScript()); await a.voice.start(); if (a.voice.state !== 'ready') { btn.disabled = false; btn.textContent = 'Spróbuj ponownie'; out.textContent = $('voice-text').textContent; } } }, 'Sprawdź mikrofon');
    if (a.voice.state === 'ready') { btn.disabled = true; btn.textContent = 'Słucham'; }
    a.app.heard = w => { if (w.length) out.textContent = w.slice(-9).join(' '); };
    a.app.heardCommand = t => { if (t) out.textContent = `Polecenie: ${t}`; };
    return h('div', { class: 'row wide' }, out, btn);
  }

  keys(s) {
    const rows = ACTIONS.map(([a, name]) => {
      const now = () => keysFor(s.keys, a).slice(0, 2).map(keyName).join(', ') || 'brak', out = h('small', { class: 'note' }, now());
      const btn = h('button', { onclick: () => {
        this.learn?.(); btn.textContent = 'Naciśnij';
        const key = e => { e.preventDefault(); e.stopPropagation(); done(); if (e.key === 'Escape') return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, keys = { ...s.keys }; for (const x in keys) if (keys[x] === k) delete keys[x]; keys[a] = k; this.set({ keys }); this.draw(); };
        const done = () => { removeEventListener('keydown', key, true); btn.textContent = 'Zmień'; this.learn = null; };
        addEventListener('keydown', key, true); this.learn = done;
      } }, 'Zmień');
      return h('div', { class: 'row' }, h('span', {}, name, out), btn);
    });
    return h('div', {}, h('p', { class: 'note' }, 'Działa z pilotem Bluetooth, pedałem, klikaczem do slajdów i klawiaturą. Naciśnij Zmień, a potem przycisk na pilocie.'), rows, Object.keys(s.keys).length ? h('button', { onclick: () => { this.set({ keys: {} }); this.draw(); } }, 'Przywróć domyślne przyciski') : null);
  }

  data() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => { try { const c = this.app.store.loadBackup(await e.target.files[0].text()); this.app.refresh(); toast(c ? `Wczytane teksty: ${c}.` : 'Wszystkie teksty z kopii już tu są.'); } catch (x) { toast(x instanceof SyntaxError ? 'To nie jest kopia zapasowa promptera.' : x.message); } e.target.value = ''; } });
    return h('div', {}, h('p', { class: 'note' }, window.claude ? 'Teksty są zapisane w tej przeglądarce i na Twoim koncie Claude.' : 'Teksty są zapisane tylko w tym telefonie. Na drugi telefon przeniesiesz je kopią.'),
      h('div', { class: 'chips', style: 'margin-top:12px' }, h('button', { onclick: async () => { const r = await saveFile(`prompter-kopia-${new Date().toLocaleDateString('sv')}.json`, this.app.store.backup(), 'application/json'); if (r.startsWith('error')) toast('Tu nie mogę zapisać pliku.'); } }, 'Zapisz kopię'), h('button', { onclick: () => file.click() }, 'Wczytaj kopię'),
        h('button', { onclick: async () => { if (await ask('Przywrócić ustawienia domyślne? Teksty zostaną.', [['Przywróć', true, true], ['Anuluj', false]])) { this.app.store.reset(); this.app.prompter.apply(); if (this.app.prompter.open) this.app.prompter.restyle(); this.draw(); toast('Ustawienia przywrócone.'); } } }, 'Ustawienia domyślne'), file),
      h('p', { class: 'note', style: 'margin-top:16px' }, 'Rozpoznawanie mowy: Vosk i polski model Alpha Cephei (Apache 2.0). Lista częstych słów: wordfreq (CC BY-SA 4.0). Kroje pisma: licencja OFL. PDF: pdf.js (Apache 2.0).'));
  }
}
