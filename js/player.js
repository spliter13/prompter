// Napęd promptera: pozycja, start, odliczanie, cofanie, pauzy, śledzenie głosu.
// Nie dotyka strony, więc da się go sprawdzić w testach.
import { unitsPerSecond, wordAt, wpmForSeconds } from './script.js';
import { Follower, Chaser } from './follow.js';
import { fold } from './numbers.js';

export const WPM_MIN = 40, WPM_MAX = 400;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Player {
  /** on: { state(), end(), count(n), pause(seconds) } */
  constructor({ on = {}, wpm = 130, mode = 'auto', loop = false, afterMove = 1200 } = {}) {
    Object.assign(this, { on, wpm, mode, loop, afterMove });
    this.lines = []; this.voiceReady = false;
    this.load({ words: [], blocks: [], marks: [], sections: [], spoken: [], P: new Float64Array(1), total: 0, pauses: 0 });
  }

  load(script) {
    this.script = script; this.P = script.P; this.total = script.total;
    this.p = 0; this.state = 'stopped'; this.elapsed = 0; this.last = 0;
    this.holdUntil = 0; this.countEnd = 0; this.stopAt = 0; this.seek = null; this.frozen = false; this.trace = []; this.snap = null;
    this.follower = new Follower(script); this.chaser = new Chaser(this.speed);
  }

  get speed() { return unitsPerSecond(this.wpm); }
  get following() { return this.mode === 'voice' && this.voiceReady; }
  // tempo, w jakim tekst naprawdę jedzie (przy śledzeniu: tempo mówiącego)
  get pace() { return this.following ? this.chaser.v : this.speed; }
  get word() { return Math.max(0, wordAt(this.P, this.p)); }
  get remaining() { const w = this.word; return (this.total - this.p) / this.pace + (this.following ? 0 : this.script.marks.reduce((s, m) => s + (m.word > w ? m.seconds || 0 : 0), 0)); }
  set(state) { if (state !== this.state) { this.state = state; this.on.state?.(state); } }

  // ---- start i stop
  start(delay = 0) {
    this.frozen = false; this.holdUntil = 0; this.stopAt = 0;
    if (!this.total) return;
    if (this.p >= this.total - 0.01) this.jump(0, true);
    if (delay > 0) { this.countEnd = this.last + delay * 1000; this.shown = null; this.set('counting'); return; }
    this.sync(); this.set('playing');
  }

  stop({ delay = 0, hold = 0 } = {}) {
    if (delay > 0 && this.state === 'playing') { this.frozen = false; this.stopAt = this.last + delay * 1000; return; }
    this.frozen = false; this.stopAt = 0;
    if (hold > 0) { this.countEnd = this.last + hold * 1000; this.shown = null; this.set('counting'); return; }
    this.set('stopped');
  }

  toggle(delay = 0) { if (this.state === 'stopped') this.start(delay); else this.stop(); }

  // ---- słowo wywołania: tekst zamiera, a polecenie liczy się od miejsca, w którym padło
  freeze(back = 700) {
    const t = this.last - back;
    let from = this.p;
    if (this.following && this.chaser.trail.length) from = Math.min(this.p, this.chaser.anchor.p);
    else for (let i = this.trace.length - 1; i >= 0; i--) if (this.trace[i][0] <= t) { from = this.trace[i][1]; break; }
    this.snap = { p: from, wpm: this.wpm, state: this.state };
    this.frozen = true; this.seek = null; this.heard = 0; // po poleceniu słowa liczą się od nowa
  }
  unfreeze() { this.frozen = false; }
  // Cofa skutek źle usłyszanego polecenia, zanim wykona się poprawione.
  restore() { if (!this.snap) return; this.p = this.snap.p; this.wpm = this.snap.wpm; this.seek = null; this.countEnd = 0; this.stopAt = 0; this.set(this.snap.state === 'counting' ? 'stopped' : this.snap.state); }

  // ---- przewijanie
  jump(p, now = false) {
    p = clamp(p, 0, this.total);
    if (now) { this.p = p; this.seek = null; } else this.seek = { from: this.p, to: p, t: this.last, d: Math.min(450, 180 + Math.abs(p - this.p) * 3) };
    this.trace = []; this.sync(p);
  }

  // Po ręcznej zmianie miejsca śledzenie zaczyna od nowa.
  sync(p = this.seek ? this.seek.to : this.p) {
    this.follower.reset(this.total ? wordAt(this.P, p + 0.01) : 0, this.heard || 0);
    this.chaser.reset(p, this.speed, this.last);
  }

  target({ dir, amount, unit }, from) {
    const { words, sections } = this.script, n = words.length;
    if (!n) return 0;
    amount ??= 5; unit ??= 's';
    if (unit === 's') return from + dir * amount * this.pace;
    const i = wordAt(this.P, from + 0.01), late = this.pace * 1; // "cofnij o zdanie" na samym początku zdania = poprzednie
    if (unit === 'word') return this.P[clamp(i + dir * amount, 0, n - 1)];
    let starts;
    if (unit === 'line') starts = this.lines.map(l => l.p);
    else if (unit === 'screen') { starts = this.lines.map(l => l.p); amount *= Math.max(1, this.perScreen || 6); }
    else if (unit === 'section') starts = sections.length ? sections.map(s => this.P[Math.min(s.word, n)]) : [0];
    else { const key = unit === 'para' ? 'para' : 'sentence'; starts = words.flatMap((w, k) => !k || w[key] !== words[k - 1][key] ? [this.P[k]] : []); }
    if (!starts.length) return from;
    let k = 0;
    while (k < starts.length - 1 && starts[k + 1] <= from + 0.01) k++;
    if (dir > 0) return k + amount >= starts.length ? this.total : starts[k + amount];
    const inside = unit !== 'line' && unit !== 'screen' && from - starts[k] > late;
    return starts[clamp(k - amount + (inside ? 1 : 0), 0, starts.length - 1)];
  }

  move(a, from = this.seek ? this.seek.to : this.p) {
    const to = clamp(this.target(a, from), 0, this.total);
    this.jump(to);
    this.settle(a.dir < 0);
    return to;
  }

  settle(back = true) { this.frozen = false; if (this.state === 'playing') this.holdUntil = this.last + (back ? this.afterMove : 300); }

  goto({ target, n }, from = this.p) {
    const { sections } = this.script;
    let to = null;
    if (target === 'begin') { to = 0; this.elapsed = 0; } else if (target === 'end') to = this.total;
    else if (target === 'section' && n) { if (sections[n - 1]) to = this.P[sections[n - 1].word]; } else to = this.target({ dir: -1, amount: 1, unit: target }, from);
    if (to === null) return false;
    this.jump(to); this.settle();
    return true;
  }

  // Szuka słów najpierw dalej w tekście, potem od początku.
  find(query) {
    const q = query.map(fold), { spoken, sections } = this.script;
    const hit = (w, x) => w === x || (x.length >= 4 && w.startsWith(x.slice(0, Math.max(4, x.length - 2))) && Math.abs(w.length - x.length) <= 3);
    const sec = sections.find(s => { const t = fold(s.title).split(/\s+/); return q.every((x, i) => t[i] && hit(t[i], x)); });
    if (sec) { this.jump(this.P[sec.word]); this.settle(); return true; }
    const here = this.word, ok = [];
    for (let k = 0; k + q.length <= spoken.length; k++) if (q.every((x, i) => hit(spoken[k + i].w, x))) ok.push(spoken[k].i);
    if (!ok.length) return false;
    this.jump(this.P[ok.find(i => i > here) ?? ok[0]]); this.settle();
    return true;
  }

  // ---- tempo
  setWpm(v) { this.wpm = Math.round(clamp(v, WPM_MIN, WPM_MAX)); this.chaser.base = this.speed; if (!this.following) this.chaser.v = this.speed; }
  changeSpeed({ mode, value }, normal = 130) { this.setWpm(mode === 'set' ? value : mode === 'add' ? this.wpm + value : mode === 'reset' ? normal : this.wpm * value); }
  fit(seconds) { const left = this.total - this.p > 1 ? this.total - this.p : this.total; this.setWpm(wpmForSeconds(left, seconds - this.script.pauses)); }

  // ---- głos: usłyszane słowa bieżącej wypowiedzi
  hear(words, final) {
    this.heard = final ? 0 : words.length;
    if (this.mode !== 'voice' || this.state !== 'playing' || this.frozen) return null;
    const h = this.follower.hear(words, final);
    if (!h || !h.moved) return h;
    const far = (h.p - this.p) / this.speed;
    const leap = h.jump || far > 2.5 || far < -2.5;
    this.chaser.hit(h.p, this.last, leap);
    if (leap && Math.abs(far) > 0.6) this.seek = { from: this.p, to: h.p, t: this.last, d: 380 };
    return h;
  }

  // ---- jedna klatka
  step(now) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    if (this.seek) {
      const { from, to, t, d } = this.seek, k = Math.min(1, (now - t) / d);
      this.p = from + (to - from) * (1 - (1 - k) ** 3);
      if (k >= 1) this.seek = null;
      return this.p;
    }
    if (this.state === 'counting') {
      const left = (this.countEnd - now) / 1000;
      if (left <= 0) { this.sync(); this.set('playing'); } else { const n = Math.ceil(left); if (n !== this.shown) { this.shown = n; this.on.count?.(n); } }
      return this.p;
    }
    if (this.state !== 'playing') return this.p;
    if (this.stopAt && now >= this.stopAt) { this.stop(); return this.p; }
    if (!this.frozen) this.elapsed += dt;
    if (this.frozen || now < this.holdUntil) return this.p;
    const was = this.p;
    let p = this.following ? this.chaser.step(was, dt, now) : was + this.speed * dt;
    for (const m of this.script.marks) {
      const at = this.P[m.word];
      if (!(was < at - 1e-6 && p >= at) || (m.type === 'pause' && this.following)) continue;
      p = at;
      if (m.type === 'pause') { this.holdUntil = now + m.seconds * 1000; this.on.pause?.(m.seconds); } else { this.p = p; this.stop(); return p; }
      break;
    }
    this.p = Math.min(this.total, p);
    this.trace.push([now, this.p]);
    if (this.trace.length > 400) this.trace.splice(0, 200);
    if (this.p >= this.total - (this.following ? this.speed * 0.15 : 1e-6)) {
      this.on.end?.();
      if (this.loop) { this.jump(0); this.holdUntil = now + 2000; } else this.stop();
    }
    return this.p;
  }
}
