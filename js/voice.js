// Łączy mikrofon, silnik mowy i rozumienie poleceń w jedną całość.
import { Mic } from './mic.js';
import { OfflineEngine, SystemEngine } from './speech.js';
import { Listener } from './listen.js';
import { buildPhrases } from './grammar.js';

export class Voice {
  /**
   * state: 'off' | 'asking' | 'loading' | 'ready' | 'error'
   * on: { state(state, info), level(v), wake(), command(actions, text, redo), miss(text), speech(words, final) }
   */
  constructor(on) {
    this.on = on; this.state = 'off'; this.script = null; this.wake = 'operator'; this.kind = 'offline'; this.bare = () => false; this.lag = 0;
    this.mic = new Mic(v => on.level(v));
    this.mic.onEnded = () => { if (this.state !== 'off') this.fail('ended'); };
    const words = (w, final) => { if (this.state === 'ready') this.listener?.feed(w, final, performance.now()); };
    this.offline = new OfflineEngine({
      progress: (got, total) => { this.got = got / total; if (this.state === 'loading') on.state('loading', { got, total }); },
      ready: () => { if (this.state === 'loading') this.set('ready'); },
      words, error: m => { if (this.kind === 'offline' && this.state !== 'off') this.fail('engine', m); }, lag: ms => { this.lag = this.lag * 0.9 + ms * 0.1; },
    });
    this.system = new SystemEngine({ ready: () => { if (this.kind === 'system' && this.state === 'loading') this.set('ready'); }, words, error: m => { if (this.kind === 'system' && this.state !== 'off') this.fail(m); } });
    this.rebuild();
  }

  set(state, info) { this.state = state; this.on.state(state, info || {}); }
  fail(code, message = '') { this.mic.close(); this.system.stop(); this.set('error', { code, message }); }

  rebuild() {
    this.listener = new Listener({ wake: this.wake, strict: this.kind === 'offline', on: this.on, bare: () => this.bare(), silence: () => this.kind === 'offline' ? this.mic.silence() : 0 });
  }

  async fillers() { return this.common ||= (await (await fetch(new URL('../engine/slowa.txt', import.meta.url))).text()).trim().split('\n'); }

  // Nowy słownik: po zmianie tekstu albo słowa wywołania.
  async tune(now = true) {
    if (this.kind !== 'offline') return;
    const fillers = await this.fillers().catch(() => []);
    this.offline.phrases(buildPhrases({ wake: this.wake, script: this.script, fillers, bare: this.useBare }), this.mic.rate, now);
  }

  configure({ wake, kind, denoise, bare }) {
    const change = wake !== this.wake || kind !== this.kind || bare !== this.useBare, was = this.state;
    const restart = kind !== this.kind || (denoise !== this.denoise && this.mic.on);
    Object.assign(this, { wake, kind, denoise, useBare: bare });
    if (!change && !restart) return;
    this.rebuild();
    if (restart && was !== 'off' && was !== 'error') { this.stop(); return this.start(); }
    if (was === 'ready') this.tune();
  }

  setScript(script) { this.script = script; this.listener.clear(); if (this.state === 'ready' || this.state === 'loading') this.tune(); }

  // Wołać z dotknięcia.
  async start() {
    if (this.state === 'asking' || this.state === 'loading' || this.state === 'ready') return;
    this.set('asking');
    this.listener.clear();
    try {
      if (this.kind === 'system') {
        if (!SystemEngine.available) return this.fail('no-system');
        this.set('loading', {}); this.system.start(); return;
      }
      await this.mic.open({ denoise: this.denoise });
      if (this.state !== 'asking') { this.mic.close(); return; }
      if (!this.offline.ready) this.set('loading', { got: 0, total: 0 });
      await Promise.all([this.offline.load(), this.tune()]);
      if (this.state === 'off' || this.state === 'error') return;
      this.mic.pipe(this.offline.worker);
      if (this.state !== 'ready') this.set('ready');
    } catch (e) {
      if (this.state === 'error') return;
      const code = { NotAllowedError: 'not-allowed', SecurityError: 'not-allowed', NotFoundError: 'no-mic', NotReadableError: 'busy', NotSupportedError: 'unsupported' }[e.name] || 'engine';
      if (code === 'engine') this.offline.drop();
      this.fail(code, e.message);
    }
  }

  stop() { this.system.stop(); this.mic.close(); this.listener.clear(); if (this.state !== 'off') this.set('off'); }

  tick(now) { if (this.state === 'ready') this.listener.tick(now); }
}

export const VOICE_HELP = {
  'not-allowed': 'Przeglądarka nie dała dostępu do mikrofonu. Zezwól na mikrofon w ustawieniach strony i spróbuj jeszcze raz.',
  'no-mic': 'Nie widzę żadnego mikrofonu. Podłącz go i spróbuj jeszcze raz.',
  busy: 'Mikrofon jest zajęty przez inną aplikację. Zamknij ją i spróbuj jeszcze raz.',
  unsupported: 'Ta przeglądarka nie obsługuje mikrofonu na stronach. Otwórz prompter w Chrome albo Safari.',
  ended: 'Telefon odłączył mikrofon, na przykład przez rozmowę. Włącz go jeszcze raz.',
  'no-system': 'Ta przeglądarka nie ma wbudowanego rozpoznawania mowy. Wybierz silnik offline.',
  network: 'Rozpoznawanie systemowe potrzebuje internetu. Wybierz silnik offline albo sprawdź sieć.',
  engine: 'Rozpoznawanie mowy nie wystartowało. Sprawdź internet (za pierwszym razem trzeba pobrać 45 MB) i spróbuj jeszcze raz.',
};
