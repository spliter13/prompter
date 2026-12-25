// Początek: lista tekstów, edytor, import, nagrania, pomoc.
import { $, h, icon, toast, ask } from './dom.js';
import { Store, COLORS } from './store.js';
import { Prompter } from './prompter.js';
import { Settings } from './settings.js';
import { importFile, tidy, ACCEPT } from './importers.js';
import { takes, takeName, cutList, saveFile } from './camera.js';
import { parseScript, readingSeconds, clock } from './script.js';
import { HELP } from './commands.js';
import { noDevices, APP_NOTE } from './where.js';
import { setup } from './install.js';

// Wbudowany tekst na start. Nie zapisuje się na liście.
const SAMPLE = { id: 'probny', sample: true, title: 'Tekst próbny', color: 'white', text: `# Czytanie za głosem

Dzień dobry. Czytaj ten tekst na głos, w swoim tempie. Prompter słucha i przesuwa linijki razem z tobą.

Możesz zwolnić, zrobić przerwę albo nabrać powietrza. Tekst poczeka, a potem ruszy dalej.

# Komendy

Teraz spróbuj wydać polecenie. [powiedz: operator, cofnij o pięć sekund] Tekst wrócił kawałek wyżej i możesz czytać to miejsce jeszcze raz.

Polecenia da się łączyć. [powiedz: operator, od początku i start za trzy sekundy] Zobaczysz duże odliczanie, a potem tekst ruszy sam.

# Znaczniki

Słowa *najważniejsze* możesz wyróżnić. Wskazówki w nawiasach widzisz na ekranie, ale prompter ich nie liczy. [uśmiech]

To wszystko. Wróć do listy i dodaj własny tekst.` };
const PLAIN = `# Stałe tempo

Dzień dobry. Dotknij Start i czytaj, a tekst będzie jechał sam. Tempo zmienisz przyciskami minus i plus.

Stuknij w ekran, żeby zatrzymać tekst, i stuknij jeszcze raz, żeby ruszył. Przeciągnij palcem, żeby wrócić do poprzedniego zdania.

# Znaczniki

Słowa *najważniejsze* możesz wyróżnić. Wskazówki w nawiasach widzisz na ekranie, ale prompter ich nie liczy. [uśmiech]

To wszystko. Wróć do listy i dodaj własny tekst.`;
if (noDevices()) SAMPLE.text = PLAIN;

const count = (n, one, few, many) => `${n} ${n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many}`;
const ago = t => { const d = (Date.now() - t) / 864e5, day = x => new Date(x).toDateString(); return day(t) === day(Date.now()) ? 'dzisiaj' : day(t) === day(Date.now() - 864e5) ? 'wczoraj' : d < 300 ? new Date(t).toLocaleDateString('pl', { day: 'numeric', month: 'long' }) : new Date(t).toLocaleDateString('pl'); };

class App {
  constructor() {
    this.store = new Store({ full: () => toast('Pamięć przeglądarki jest pełna. Zapisz kopię tekstów w ustawieniach.', null, null, 9000), sync: (ok, change) => { this.synced = ok; if (change) this.refresh(); this.syncNote(); } });
    this.prompter = new Prompter(this); this.settings = new Settings(this); this.memo = new Map();
    this.bind(); this.refresh();
  }

  info(t) { const k = `${t.id}|${t.updated}|${t.text.length}`; let i = this.memo.get(k); if (!i) { const s = parseScript(t.text); i = { script: s, words: s.words.length }; this.memo.set(k, i); if (this.memo.size > 300) this.memo.delete(this.memo.keys().next().value); } return i; }
  time(t) { return clock(readingSeconds(this.info(t).script, this.store.settings.wpm)); }
  sampleScript() { return parseScript(SAMPLE.text); }

  // ---- lista
  refresh() {
    const all = this.store.texts, q = $('q').value.trim().toLowerCase(), hit = q ? all.filter(t => `${this.store.title(t)} ${t.text}`.toLowerCase().includes(q)) : all;
    $('list').replaceChildren(...hit.map(t => {
      const i = this.info(t), title = this.store.title(t);
      return h('li', { class: `tape ${t.color}` },
        h('button', { class: 'read', 'aria-label': `Czytaj: ${title}`, onclick: () => this.read(t) }, h('b', {}, title), h('small', {}, `${count(i.words, 'słowo', 'słowa', 'słów')}, ${ago(t.updated)}`), h('time', {}, this.time(t))),
        h('button', { class: 'edit', 'aria-label': `Edytuj: ${title}`, onclick: () => this.edit(t) }, icon('pen')));
    }));
    const e = $('empty'); e.hidden = hit.length > 0;
    e.textContent = q ? 'Żaden tekst nie zawiera tych słów.' : 'Nie masz jeszcze tekstów. Napisz pierwszy, zaimportuj plik albo wypróbuj prompter na tekście próbnym powyżej.';
    $('search').hidden = all.length < 2 && !q;
    this.last = all[0] || SAMPLE;
    $('peek-title').textContent = all.length ? this.store.title(this.last) : 'Prompter sterowany głosem';
    $('peek-meta').textContent = all.length ? `Czytanie zajmie ${this.time(this.last)}` : noDevices() ? 'Tekst jedzie sam, w Twoim tempie' : 'Tekst jedzie za twoim głosem';
    $('peek-open').textContent = all.length ? 'Czytaj' : 'Wypróbuj';
    $('peek-text').replaceChildren(...this.info(this.last).script.blocks.filter(b => b.type === 'para').slice(0, 4).map(b => h('p', {}, b.items.filter(x => x.type === 'word').slice(0, 40).map(x => x.text).join(' '))));
  }

  syncNote() { const s = $('sync'); s.hidden = !window.claude || this.synced === undefined; s.textContent = this.synced ? 'Teksty zapisują się na twoim koncie Claude i widać je na innych urządzeniach.' : 'Teksty zapisują się tylko w tej przeglądarce.'; }

  read(t) {
    if (!t.sample) { this.store.update(t.id, { used: Date.now() }, false); if (!this.info(t).words) { toast('Ten tekst jest pusty.'); this.edit(t); return; } }
    $('home').hidden = true;
    this.prompter.show(t, t.at || 0);
    if (!history.state?.screen) history.pushState({ screen: 'stage' }, ''); else history.replaceState({ screen: 'stage' }, '');
  }

  // Zapamiętuje otwarty tekst: po zgodzie na mikrofon strona może się przeładować.
  remember(t) { try { sessionStorage.setItem('prompter.otwarty', JSON.stringify({ id: t.id, t: Date.now() })); } catch { /* bez pamięci sesji */ } }
  resume() { try { const r = JSON.parse(sessionStorage.getItem('prompter.otwarty')); sessionStorage.removeItem('prompter.otwarty'); if (r && Date.now() - r.t < 120000) { const t = r.id === SAMPLE.id ? SAMPLE : this.store.get(r.id); if (t) { this.read(t); toast('Gotowe. Dotknij jeszcze raz „Włącz mikrofon” albo Start.'); } } } catch { /* nic do wznowienia */ } }

  // Sąsiedni tekst z listy (komenda „następny tekst”).
  step(dir) { const all = this.order ||= this.store.texts.map(t => t.id), i = all.indexOf(this.prompter.text.id), t = this.store.get(all[i + dir]); if (i < 0 || !t) return false; this.prompter.player.stop(); this.prompter.show(t, 0); this.prompter.say(this.store.title(t), 2000); return true; }

  leave() { if (history.state?.screen) history.back(); else this.home(); }
  home() {
    if (this.prompter.open) this.prompter.hide();
    if (!$('editor').hidden) this.closeEditor();
    this.order = null; $('home').hidden = false; this.refresh();
  }

  // ---- edytor
  edit(t) {
    if (this.prompter.open) this.prompter.hide();
    if (t && t.sample) t = this.store.add({ title: 'Tekst próbny, moja wersja', text: t.text });
    this.draft = t || null; this.color = t ? t.color : 'white';
    $('ed-title').value = t ? t.title : ''; $('ed-text').value = t ? t.text : '';
    $('editor').hidden = false; $('home').hidden = true; this.stats(); this.colors();
    if (!history.state?.screen) history.pushState({ screen: 'editor' }, ''); else history.replaceState({ screen: 'editor' }, '');
    if (!t) $('ed-text').focus(); else $('ed-text').scrollTop = 0;
  }

  keep() {
    const title = $('ed-title').value.trim(), text = $('ed-text').value;
    if (!this.draft) { if (!title && !text.trim()) return; this.draft = this.store.add({ title, text, color: this.color }); return; }
    if (this.draft.title !== title || this.draft.text !== text || this.draft.color !== this.color) this.store.update(this.draft.id, { title, text, color: this.color, ...(this.draft.text !== text && { at: 0 }) });
  }

  closeEditor() { this.keep(); if (this.draft && !this.draft.title && !this.draft.text.trim()) this.store.remove(this.draft.id); $('editor').hidden = true; $('home').hidden = false; this.draft = null; }
  stats() { const s = parseScript($('ed-text').value), n = s.words.length; $('ed-stats').textContent = n ? `${count(n, 'słowo', 'słowa', 'słów')}, czytanie ${clock(readingSeconds(s, this.store.settings.wpm))}` : 'Pusty tekst'; }
  colors() { const names = { white: 'Biały', yellow: 'Żółty', pink: 'Różowy', sky: 'Niebieski', orange: 'Pomarańczowy' }; $('ed-colors').replaceChildren(...COLORS.map(c => h('button', { role: 'radio', 'aria-checked': String(c === this.color), 'aria-label': `Pasek: ${names[c]}`, title: names[c], style: `--c:var(--${c})`, onclick: () => { this.color = c; this.colors(); this.keep(); } }))); }

  insert(text, wrap) {
    const a = $('ed-text'), [s, e] = [a.selectionStart, a.selectionEnd], sel = a.value.slice(s, e);
    a.focus();
    if (wrap) { const [l, r] = wrap === '[]' ? ['[', ']'] : [wrap, wrap]; a.setRangeText(l + (sel || (wrap === '[]' ? 'wskazówka' : 'ważne')) + r, s, e, 'end'); if (!sel) a.setSelectionRange(s + 1, a.selectionEnd - 1); } else if (text === '# ') { const at = a.value.lastIndexOf('\n', s - 1) + 1; a.setRangeText('# ', at, at, 'end'); a.setSelectionRange(s + 2, e + 2); } else a.setRangeText(`${s && !/\s$/.test(a.value.slice(0, s)) ? ' ' : ''}${text} `, s, e, 'end');
    a.dispatchEvent(new Event('input'));
  }

  async more() {
    this.keep();
    const t = this.draft;
    if (!t) { toast('Najpierw wpisz tekst.'); return; }
    const what = await ask(this.store.title(t), [['Duplikuj', 'copy'], ['Zapisz jako plik', 'file'], ['Czytaj od początku', 'begin'], ['Usuń tekst', 'del']]);
    if (what === 'copy') { const c = this.store.add({ title: `${this.store.title(t)}, kopia`, text: t.text, color: t.color }); this.edit(c); toast('To jest kopia.'); }
    if (what === 'file') { const r = await saveFile(takeName({ id: Date.now(), title: this.store.title(t), type: '' }, 'txt'), t.text); if (r.startsWith('error')) toast('Tu nie mogę zapisać pliku.'); }
    if (what === 'begin') { this.store.update(t.id, { at: 0 }, false); this.go(); }
    if (what === 'del') { this.store.remove(t.id); this.draft = null; $('ed-title').value = $('ed-text').value = ''; this.leave(); toast('Tekst usunięty.', 'Cofnij', () => { this.store.restore(t.id); this.refresh(); }, 8000); }
  }

  go() { this.keep(); const t = this.draft; if (!t || !this.info(t).words) { toast('Najpierw wpisz tekst.'); return; } $('editor').hidden = true; this.draft = null; this.read(t); }

  async bring(files) {
    let last, n = 0;
    for (const f of files) {
      if (f.name.endsWith('.json')) { try { n += this.store.loadBackup(await f.text()); } catch { toast(`${f.name}: to nie jest kopia zapasowa promptera.`); } continue; }
      if (f.size > 5e6) toast('Wczytuję plik…', null, null, 20000);
      try { last = this.store.add(await importFile(f)); n++; } catch (e) { console.warn(e); toast(`${f.name}: ${e.message && /[ąćęłńóśźż ]/.test(e.message) && !/[a-z]+Error/.test(e.message) ? e.message : 'nie umiem odczytać tego pliku.'}`, null, null, 7000); }
    }
    if (!n) return;
    this.refresh();
    if (n === 1 && last) { this.edit(last); toast('Wczytane. Sprawdź podział na akapity.'); } else toast(`Dodane teksty: ${n}.`);
  }

  // ---- okna
  openSettings(group) { this.settings.open(group); }
  openHelp() {
    const w = this.store.settings.wake, plain = noDevices();
    $('help-h').textContent = plain ? 'Obsługa' : 'Komendy';
    $('help-body').replaceChildren(h('p', { class: 'lead' }, plain ? APP_NOTE : `Zacznij od słowa „${w}”, a potem powiedz polecenie, na przykład „${w}, start za pięć sekund”. Nie musisz robić między nimi przerwy.`),
      ...(plain ? [] : HELP).flatMap(g => [h('h3', {}, g.title), h('ul', {}, g.items.map(([c, d]) => h('li', {}, h('b', {}, c), h('span', {}, d))))]),
      h('h3', {}, 'Dotyk'), h('ul', {}, [['Stuknięcie w tekst', 'start i stop'], ['Przeciągnięcie', 'przewija'], ['Dwa palce', 'zmieniają rozmiar liter']].map(([c, d]) => h('li', {}, h('b', {}, c), h('span', {}, d)))));
    $('help').showModal(); $('help').scrollTop = 0;
  }

  // Koniec nagrania: od razu propozycja zapisu.
  async recorded({ take, blob, kept, empty }) {
    if (empty) { toast('Nagranie się nie udało: przeglądarka nie oddała obrazu. Spróbuj jeszcze raz albo zmniejsz jakość w ustawieniach.', null, null, 9000); return; }
    this.fresh = { take, blob };
    if (kept) toast(`Nagranie ${clock(take.seconds)} gotowe.`, 'Pokaż', () => this.openTakes(), 9000); else { toast('Brak miejsca na kopię w telefonie. Zapisz nagranie, zanim zamkniesz stronę.', null, null, 9000); this.openTakes(); }
  }

  async openTakes() {
    const list = await takes.list(), body = $('takes-body'), urls = [];
    if (this.fresh) { const i = list.findIndex(t => t.id === this.fresh.take.id); if (i < 0) list.unshift(this.fresh.take); else list[i] = this.fresh.take; }
    const blob = t => this.fresh && this.fresh.take.id === t.id ? this.fresh.blob() : takes.blob(t);
    body.replaceChildren(...(list.length ? list.map(t => {
      const box = h('div', { class: 'take' }, h('b', {}, t.title || 'Nagranie'), h('p', { class: 'note' }, `${new Date(t.id).toLocaleString('pl', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${t.done ? `, ${clock(t.seconds)}` : ', przerwane, zapisane do ostatniej sekundy'}`));
      box.append(h('div', { class: 'chips' },
        h('button', { class: 'main', onclick: async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Przygotowuję'; const r = await saveFile(takeName(t), await blob(t)); b.disabled = false; b.textContent = 'Zapisz wideo'; if (r.startsWith('error')) toast(r.includes('too_large') ? 'Nagranie jest za duże dla aplikacji Claude. Otwórz prompter w Chrome albo Safari.' : 'Zapis się nie udał. Nagranie dalej tu jest.'); } }, 'Zapisz wideo'),
        h('button', { onclick: async e => { const v = box.querySelector('video'); if (v) { v.remove(); return; } const u = URL.createObjectURL(await blob(t)); urls.push(u); box.querySelector('.chips').before(h('video', { src: u, controls: true, playsinline: '' })); e.target.blur(); } }, 'Obejrzyj'),
        t.marks.length ? h('button', { onclick: () => saveFile(takeName(t, 'txt'), cutList(t)) }, `Lista cięć (${t.marks.length})`) : null,
        h('button', { onclick: async () => { if (await ask('Usunąć to nagranie? Nie da się go potem odzyskać.', [['Usuń', true], ['Zostaw', false, true]])) { await takes.remove(t.id); if (this.fresh?.take.id === t.id) this.fresh = null; box.remove(); } } }, 'Usuń')));
      return box;
    }) : [h('p', { class: 'note' }, 'Nie masz jeszcze nagrań. Otwórz tekst, włącz kamerę i dotknij Nagraj. Nagrania zostają w tym telefonie, dopóki ich nie zapiszesz albo nie usuniesz.')]));
    const d = $('takes'); if (!d.open) d.showModal();
    d.addEventListener('close', () => { body.querySelectorAll('video').forEach(v => v.remove()); urls.forEach(u => URL.revokeObjectURL(u)); }, { once: true });
  }

  bind() {
    const on = (id, fn, ev = 'click') => $(id).addEventListener(ev, fn), file = $('file');
    file.accept = ACCEPT;
    if (noDevices()) { $('takes-btn').hidden = true; for (const [id, i, t] of [['help-btn', 'help', 'Obsługa'], ['x-help', 'help', 'Obsługa']]) $(id).replaceChildren(icon(i), t); }
    on('peek-open', () => this.read(this.last)); on('new-text', () => this.edit()); on('import-btn', () => file.click()); on('takes-btn', () => this.openTakes()); on('help-btn', () => this.openHelp()); on('home-settings', () => this.openSettings());
    on('q', () => this.refresh(), 'input'); on('file', () => { this.bring([...file.files]); file.value = ''; }, 'change');
    on('ed-back', () => this.leave()); on('ed-read', () => this.go()); on('ed-more', () => this.more());
    let t; const typed = () => { clearTimeout(t); t = setTimeout(() => { if (!$('editor').hidden) { this.stats(); this.keep(); } }, 350); };
    on('ed-text', typed, 'input'); on('ed-title', typed, 'input');
    $('ed-text').addEventListener('paste', e => { const x = e.clipboardData?.getData('text/plain'); if (!x || tidy(x) === x) return; e.preventDefault(); const a = $('ed-text'); a.setRangeText(tidy(x), a.selectionStart, a.selectionEnd, 'end'); typed(); });
    $('ed-tools').addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.insert(b.dataset.ins, b.dataset.wrap); });
    addEventListener('popstate', () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); this.home(); });
    addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer?.files.length && !this.prompter.open) this.bring([...e.dataTransfer.files]); });
    addEventListener('pagehide', () => { if (!$('editor').hidden) this.keep(); });
  }
}

const start = data => {
  if (history.state?.screen) history.replaceState(null, '');
  const app = window.prompter = new App();
  window.claude?.hot?.snapshot?.(() => ({ open: app.prompter.open ? app.prompter.text.id : null }));
  app.store.connect();
  setup(() => app.prompter.open || !$('editor').hidden || !!document.querySelector('dialog[open]'));
  if (data && data.open) { const t = app.store.get(data.open); if (t) app.read(t); } else app.resume();
};
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
