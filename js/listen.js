// Z ciągu rozpoznanych słów wyławia: słowo wywołania, polecenie i zwykłe czytanie.
import { findWake, parseCommand, mayContinue, tokenize } from './commands.js';

const STABLE = 450;    // tyle ms bez zmian i pełne polecenie uznajemy za skończone
const OPEN = 1000;     // tyle, gdy może mieć ciąg dalszy: "przewiń wyżej" … "o pięć sekund"
const PATIENCE = 4500; // tyle ms czekamy na polecenie po samym słowie wywołania

export class Listener {
  /**
   * on.wake(): padło słowo wywołania (czas zatrzymać tekst)
   * on.command(actions, text, redo): zrozumiane polecenie; redo = poprawka poprzedniego
   *   (najpierw usłyszane "tempo sto", potem "tempo sto trzydzieści")
   * on.miss(text): było wywołanie, ale nie było zrozumiałego polecenia
   * on.speech(words, final): zwykła mowa, bez poleceń
   * silence(): od ilu ms jest cicho (0, gdy ktoś mówi albo nie wiadomo)
   */
  constructor({ wake, strict = false, on, bare = () => false, silence = () => 0 }) {
    Object.assign(this, { wake, strict, on, bare, silence });
    this.clear();
  }

  clear() { this.words = []; this.base = 0; this.changed = 0; this.idle(); }
  idle() { this.active = false; this.carry = false; this.seen = 0; this.done = 0; this.since = 0; this.sent = []; }

  feed(words, final, now) {
    const same = words.length === this.words.length && words.every((w, i) => w === this.words[i]);
    if (!same) { this.words = words; this.changed = now; }
    this.look(final, now, same);
    if (final) { this.words = []; this.base = 0; this.changed = now; }
  }

  tick(now) {
    if (this.active || this.bare()) this.look(false, now, true);
    if (this.active && !this.done && now - this.since > PATIENCE && now - this.changed > 1200) this.fail('');
  }

  fail(text) { this.idle(); this.on.miss(text); }

  look(final, now, same) {
    const live = this.words.slice(this.base);
    const at = findWake(live, this.wake, this.strict);
    if (at < 0 && !this.carry) {
      if (this.active && !this.done) { if (final || (!same && ++this.gone >= 2)) this.fail(''); } // zniknęło z wyniku: przesłyszenie
      if (this.active && final) this.idle();
      if (!this.active && live.length && this.bare() && (final || now - this.changed > STABLE + 200)) {
        const r = parseCommand(live);
        if (r.actions.length && r.used === r.total) { this.base = this.words.length; this.on.command(r.actions, live.join(' ')); return; }
      }
      if (!same || final) this.on.speech(live, final);
      return;
    }
    const wakeLen = tokenize(this.wake).length;
    if (at >= 0 && !same && !this.active) { const before = live.slice(0, at - wakeLen + 1); if (before.length) this.on.speech(before, final); }
    if (!this.active) {
      if (++this.seen < 2 && !final) return; // dopiero drugi raz z rzędu to pewne wywołanie
      this.active = true; this.since = now; this.done = 0; this.gone = 0;
      this.on.wake();
    }
    this.gone = 0;
    const said = live.slice(at + 1), r = parseCommand(said), rest = r.rest ? r.rest.split(' ').length : 0;
    const still = now - this.changed;
    const ended = final || rest >= 2 || (mayContinue(r) ? still > OPEN || (still > 350 && this.silence() > 650) : still > STABLE);
    if (ended && r.actions.length) {
      const was = this.sent, all = r.actions.map(a => JSON.stringify(a));
      const redo = this.done > 0 && was.some((a, i) => a !== all[i]);
      if (redo || r.actions.length > this.done) {
        const fresh = redo ? r.actions : r.actions.slice(this.done);
        this.done = r.actions.length; this.sent = all; this.carry = false;
        this.on.command(fresh, said.join(' '), redo);
      }
    }
    if (this.done && rest >= 2) { this.base = this.words.length - rest; this.idle(); if (!final) { this.on.speech(this.words.slice(this.base), final); return; } } // po poleceniu ktoś czyta dalej
    if (!final) return;
    if (this.done) this.idle();
    else if (!said.length) { this.carry = true; this.since = Math.max(this.since, now - PATIENCE + 3000); } // samo "operator", polecenie za chwilę
    else if (this.active) this.fail(said.join(' '));
  }
}
