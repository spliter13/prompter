// Dwa silniki mowy o tym samym kształcie.
// Offline: działa w telefonie, bez internetu i bez dźwięków. Systemowy: ten wbudowany w przeglądarkę.
export class OfflineEngine {
  /** on: { progress(got, total), ready(), words(list, final), lag(ms), error(message) } */
  constructor(on) { this.on = on; this.ready = false; this.asks = new Map(); }

  load() {
    return this.loading ||= new Promise((ok, no) => {
      const base = new URL('../engine/', import.meta.url).href;
      try { this.worker = new Worker(new URL('worker.js', base), { type: 'module' }); } catch (e) { no(e); return; }
      this.worker.onerror = e => { const err = new Error(e.message || 'silnik mowy nie wystartował'); no(err); this.on.error(err.message); };
      this.worker.onmessage = ({ data: m }) => {
        if (m.type === 'words') { this.on.words(m.words, m.final); if (m.lag > 0) this.on.lag?.(m.lag); }
        else if (m.type === 'progress') this.on.progress(m.got, m.total);
        else if (m.type === 'ready') { this.ready = true; if (this.gram) this.worker.postMessage(this.gram); this.on.ready(); ok(); }
        else if (m.type === 'check') { this.asks.get(m.id)?.(new Set(m.known)); this.asks.delete(m.id); }
        else if (m.type === 'error') { no(new Error(m.message)); this.on.error(m.message); }
      };
      this.worker.postMessage({ type: 'load', base });
    });
  }

  phrases(list, sampleRate, now) { this.gram = { type: 'grammar', phrases: list, sampleRate, now }; if (this.ready) this.worker.postMessage(this.gram); }

  // Które słowa zna model?
  check(words) { const id = Math.random(); return new Promise(ok => { this.asks.set(id, ok); this.worker.postMessage({ type: 'check', id, words }); }); }

  drop() { this.worker?.terminate(); this.worker = null; this.loading = null; this.ready = false; }
}

export class SystemEngine {
  constructor(on) { this.on = on; this.want = false; }

  static get available() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }

  start() {
    if (this.want) return;
    this.want = true; this.fails = 0; this.spin();
  }

  spin() {
    if (!this.want) return;
    const R = window.SpeechRecognition || window.webkitSpeechRecognition, r = this.r = new R();
    r.lang = 'pl-PL'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onstart = () => this.on.ready();
    r.onresult = e => {
      this.fails = 0;
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i], text = x[0].transcript;
        // Chrome na Androidzie oznacza wyniki tymczasowe jako końcowe, z pewnością 0
        if (x.isFinal && x[0].confidence !== 0) { this.on.words(split(text), true); live = ''; } else live += ` ${text}`;
      }
      if (live.trim()) this.on.words(split(live), false);
    };
    r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.want = false; this.on.error('not-allowed'); } else if (e.error === 'network') this.fails += 2; };
    r.onend = () => { if (!this.want) return; if (++this.fails > 25) { this.want = false; this.on.error('network'); return; } setTimeout(() => this.spin(), Math.min(2000, 80 * this.fails)); };
    try { r.start(); } catch { /* już działa */ }
  }

  stop() { this.want = false; try { this.r?.abort(); } catch { /* nie działał */ } }
}

const split = t => t.toLowerCase().split(/\s+/).filter(Boolean);
