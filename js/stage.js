// Tekst na scenie: układ, linie, płynne przesuwanie, wskaźnik czytania.
import { h } from './dom.js';
import { scrollMap } from './scrollmap.js';

export const FACES = {
  atkinson: ['Atkinson', '"Atkinson",system-ui,sans-serif'], lexend: ['Lexend', '"Lexend",system-ui,sans-serif'], slim: ['Sofia wąska', '"Sofia Sans Condensed",system-ui,sans-serif'],
  literata: ['Literata', '"Literata",Georgia,serif'], dyslexic: ['OpenDyslexic', '"OpenDyslexic",system-ui,sans-serif'], system: ['Systemowa', 'system-ui,-apple-system,Roboto,sans-serif'],
};
export const THEMES = { white: ['Biały na czarnym', '#000', '#fff', '#ffe14d'], yellow: ['Żółty na czarnym', '#000', '#ffe14d', '#fff'], green: ['Zielony na czarnym', '#000', '#7dff9b', '#fff'], paper: ['Czarny na białym', '#fff', '#000', '#0047bb'] };

export class Stage {
  constructor({ root, win, scroll, cue, dim }) { Object.assign(this, { root, win, scroll, cue, dim }); this.map = null; this.shown = 0; this.spans = []; }

  render(script) {
    this.script = script; this.spans = new Array(script.words.length); this.shown = 0;
    this.scroll.replaceChildren(...script.blocks.map(b => {
      if (b.type === 'section') return h('h3', {}, b.title);
      const p = h('p');
      for (const it of b.items) {
        if (it.type === 'word') { const s = h('span', { class: it.emph ? 'em' : '' }, it.text); this.spans[it.i] = s; p.append(s, ' '); }
        else if (it.type === 'br') p.append(h('br'));
        else if (it.type === 'pause') p.append(h('i', {}, `pauza\u00a0${String(it.seconds).replace('.', ',')}\u00a0s`), ' ');
        else if (it.type === 'stop') p.append(h('i', { class: 'halt' }, 'stop'), ' ');
        else p.append(it.plain ? it.text : h('i', {}, it.text), ' ');
      }
      return p;
    }));
  }

  style(s) {
    const r = this.root.style, [, bg, fg, em] = THEMES[s.theme] || THEMES.white, set = (k, v) => r.setProperty(k, v);
    set('--bg', bg); set('--fg', fg); set('--em', em); set('--face', (FACES[s.font] || FACES.atkinson)[1]); set('--size', `${s.size}px`); set('--weight', s.weight); set('--lh', s.line);
    set('--al', s.align); set('--caps', s.caps ? 'uppercase' : 'none'); set('--light', s.light / 100); set('--shade', s.shade / 100);
    set('--ml', `max(${s.arrow ? 30 : 10}px, ${s.margin}%)`); set('--mr', `max(10px, ${s.margin}%)`); set('--win', `${s.win}%`);
    set('--mx', s.mirrorX ? -1 : 1); set('--my', s.mirrorY ? -1 : 1); set('--turn', `${s.rotate}deg`);
    const g = this.root.querySelector('#glass').style, side = s.rotate % 180 !== 0, box = this.root.getBoundingClientRect();
    g.width = side ? `${box.height}px` : ''; g.height = side ? `${box.width}px` : '';
    this.cue.hidden = !s.arrow; this.s = s;
  }

  // Mierzy linie po zmianie tekstu, liter albo obrotu telefonu.
  measure(player) {
    const { P, total } = this.script, H = this.win.clientHeight, lh = this.s.size * this.s.line;
    this.cueY = Math.max(lh * 0.7, H * this.s.cue / 100);
    const lines = []; let top = null;
    this.spans.forEach((e, i) => { const t = e.offsetTop, y = t + e.offsetHeight / (e.getClientRects().length || 1) / 2; if (top === null || Math.abs(t - top) > lh * 0.5) { top = t; lines.push({ p: P[i], y, word: i }); } });
    this.lines = lines;
    const last = lines.length ? lines[lines.length - 1].y : 0;
    this.map = scrollMap(lines, total || 1, last + lh * 0.9, player.speed * 1.7);
    player.lines = lines; player.perScreen = Math.max(2, Math.round(H * 0.7 / lh));
    this.root.style.setProperty('--cue-y', `${this.cueY}px`);
    this.dim.style.setProperty('--dim', this.s.dim ? `${Math.max(0, this.cueY - lh * 0.62)}px` : '0px');
    // na niskim ekranie panel zasłoniłby czytaną linijkę: w przerwie tekst podjeżdża wyżej
    const panel = this.root.querySelector('#panel').getBoundingClientRect(), box = this.root.getBoundingClientRect(), free = panel.height < box.height * 0.95 && !this.s.rotate && !this.s.mirrorY ? box.height - panel.height : box.height;
    this.root.style.setProperty('--lift-up', `${-Math.max(0, Math.min(this.cueY - lh * 0.6 - 60, this.cueY + lh * 1.7 - free))}px`);
    this.draw(player.p, true);
  }

  draw(p, force) {
    if (!this.map) return;
    const y = Math.round((this.cueY - this.map.y(p)) * 4) / 4;
    if (y !== this.y || force) { this.y = y; this.scroll.style.transform = `translate3d(0,${y}px,0)`; }
  }

  // Przygasza słowa już przeczytane (przy śledzeniu głosu).
  read(word) {
    if (word === this.shown) return;
    const [a, b, on] = word > this.shown ? [this.shown, word, true] : [word, this.shown, false];
    for (let i = a; i < b; i++) this.spans[i]?.classList.toggle('r', on);
    this.shown = word;
  }

  pAt(dy) { return this.map.p(this.map.y(this.p0) - dy); }
}
