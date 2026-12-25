// Śledzenie głosu: znajduje w tekście miejsce, w którym jest czytający.
import { fold } from './numbers.js';

const KEEP = 8;          // tyle ostatnich słów porównujemy z tekstem
const BACK = 45, AHEAD = 90; // okno szukania, w słowach

const weight = w => w.length <= 2 ? 0.3 : w.length === 3 ? 0.5 : w.length === 4 ? 0.8 : w.length < 8 ? 1 : 1.2;

function similar(a, b) {
  if (a === b) return 1;
  const n = Math.min(a.length, b.length), m = Math.max(a.length, b.length);
  if (n < 4) return 0;
  let k = 0;
  while (k < n && a[k] === b[k]) k++;
  if (k >= 4 && m - k <= 3) return 0.75; // ta sama końcówka z inną odmianą
  if (m - n > 2 || m < 5) return 0;
  const d = Array.from({ length: n + 1 }, (_, i) => i), [s, l] = a.length <= b.length ? [a, b] : [b, a];
  for (let j = 1; j <= m; j++) { let p = d[0]; d[0] = j; for (let i = 1; i <= n; i++) { const t = d[i]; d[i] = Math.min(d[i] + 1, d[i - 1] + 1, p + (s[i - 1] === l[j - 1] ? 0 : 1)); p = t; } }
  return d[n] / m <= 0.25 ? 0.6 : 0;
}

export class Follower {
  constructor(script) {
    this.tok = script.spoken;
    this.n = this.tok.length;
    // gdzie na osi czytania kończy się każde wymawiane słowo
    this.end = new Float64Array(this.n); this.start = new Float64Array(this.n);
    for (let k = 0; k < this.n;) {
      const i = this.tok[k].i; let m = k;
      while (m < this.n && this.tok[m].i === i) m++;
      const w = script.words[i], a = script.P[i], len = script.P[i + 1] - a - w.pause;
      for (let q = k; q < m; q++) { this.start[q] = a + len * (q - k) / (m - k); this.end[q] = a + len * (q - k + 1) / (m - k); }
      k = m;
    }
    this.cache = new Map();
    this.reset(0);
  }

  // Ustawia miejsce w tekście (po przewinięciu, poleceniu, starcie).
  reset(wordIndex, heardSoFar = 0) {
    let k = 0;
    while (k < this.n && this.tok[k].i < wordIndex) k++;
    this.cur = k - 1; this.tail = []; this.skip = heardSoFar; this.miss = 0; this.count = 0;
  }

  sim(h, t) {
    let row = this.cache.get(h);
    if (!row) { if (this.cache.size > 400) this.cache.clear(); this.cache.set(h, row = new Map()); }
    let v = row.get(t);
    if (v === undefined) row.set(t, v = similar(h, t));
    return v;
  }

  best(heard, a, b) {
    const m = heard.length, W = b - a, M = [], N = [];
    let top = null, second = 0;
    for (let r = 0; r < m; r++) {
      const row = new Float32Array(W).fill(-9), cnt = new Uint8Array(W);
      for (let c = 0; c < W; c++) {
        const s = this.sim(heard[r], this.tok[a + c].w);
        if (!s) continue;
        let prev = 0, n = 0;
        for (let dr = 1; dr <= 3 && dr <= r; dr++) for (let dc = 1; dc <= 4 && dc <= c; dc++) {
          const v = M[r - dr][c - dc] - 0.3 * (dr - 1) - 0.2 * (dc - 1);
          if (v > prev) { prev = v; n = N[r - dr][c - dc]; }
        }
        row[c] = s * weight(this.tok[a + c].w) + prev; cnt[c] = n + 1;
      }
      M.push(row); N.push(cnt);
    }
    for (let r = Math.max(0, m - 3); r < m; r++) for (let c = 0; c < W; c++) {
      if (M[r][c] <= 0) continue;
      const d = a + c - this.cur;
      const score = M[r][c] - 0.35 * (m - 1 - r) - (d > 6 ? Math.min(1.2, 0.03 * (d - 6)) : d < 0 ? 0.15 + Math.min(1.2, 0.04 * -d) : 0);
      if (!top || score > top.score) { if (top && Math.abs(top.k - a - c) > 3) second = Math.max(second, top.score); top = { k: a + c, score, n: N[r][c], raw: M[r][c], d }; } else if (Math.abs(top.k - a - c) > 3) second = Math.max(second, score);
    }
    if (top) top.margin = top.score - second;
    return top;
  }

  /**
   * words: wszystkie słowa bieżącej wypowiedzi (bez poleceń).
   * Zwraca { p, word, jump } gdy wiadomo, gdzie jest czytający, inaczej null.
   */
  hear(words, final) {
    if (!this.n) return null;
    const fresh = words.slice(this.skip).map(fold).filter(w => w !== '[unk]');
    const heard = this.tail.concat(fresh).slice(-KEEP);
    const total = fresh.length;
    let hit = null;
    if (fresh.length) {
      const t = this.best(heard, Math.max(0, this.cur - BACK), Math.min(this.n, this.cur + AHEAD));
      if (t && this.sure(t)) hit = t;
      else if (this.miss >= 6 && heard.length >= 5) { // zgubiony: szukaj w całym tekście
        const g = this.best(heard, 0, this.n);
        if (g && g.raw >= 3.6 && g.n >= 4 && g.margin > 0.5) hit = g;
      }
    }
    if (total !== this.count) { this.miss = hit ? 0 : this.miss + Math.max(0, total - this.count); this.count = total; }
    if (final) { this.tail = heard; this.skip = 0; this.count = 0; }
    if (!hit) return null;
    const jump = hit.d < -2 || hit.d > 25;
    this.cur = hit.k;
    return { p: this.end[hit.k], word: this.tok[hit.k].i, jump, moved: hit.d !== 0 };
  }

  sure({ d, score, n }) {
    if (d === 0) return true;
    if (d >= -2 && d <= 8) return score >= (d > 0 && d <= 3 ? 0.45 : 0.9);
    if (d > 8 && d <= 20) return score >= 1.9 && n >= 2;
    if (d > 20) return score >= 2.4 && n >= 3;
    return score >= 2.1 && n >= 3;
  }
}

// Płynny ruch za głosem: przewiduje tempo mówiącego i staje, gdy on staje.
export class Chaser {
  constructor(speed) { this.reset(0, speed, 0); }

  reset(p, speed, now) { this.v = this.base = speed; this.anchor = { p, t: now }; this.trail = []; this.quiet = true; }

  hit(p, now, jump) {
    if (jump) this.trail = [];
    this.trail.push({ p, t: now });
    while (this.trail.length > 2 && now - this.trail[0].t > 5000) this.trail.shift();
    const a = this.trail[0], dt = (now - a.t) / 1000;
    if (dt > 1.2) this.v += 0.35 * (Math.min(2.2, Math.max(0.45, (p - a.p) / dt / this.base)) * this.base - this.v);
    this.anchor = { p, t: now }; this.quiet = false;
  }

  // Zwraca nową pozycję po czasie dt (w sekundach).
  step(p, dt, now) {
    const age = (now - this.anchor.t) / 1000;
    const goal = this.anchor.p + (this.quiet ? 0 : this.v * (0.25 + Math.min(age, 0.8))); // 0,25 s to opóźnienie rozpoznawania
    const gap = goal - p, run = this.quiet || age > 0.8 ? 0 : this.v;
    const v = run + gap * (gap > 0 ? 1.8 : 2.5);
    return p + Math.min(this.base * 4, Math.max(0, v)) * dt;
  }
}
