import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../js/player.js';
import { parseScript } from '../js/script.js';
import { scrollMap } from '../js/scrollmap.js';

const T = '# Jeden\nTo jest pierwsze zdanie o świetle. Drugie zdanie mówi o dźwięku i jest trochę dłuższe od pierwszego.\n\n# Dwa\nTrzecie zdanie zaczyna nowy akapit. [pauza 2] Czwarte zdanie kończy ten krótki tekst próbny. [stop] Piąte zdanie jest po zatrzymaniu.';
const mk = (o = {}) => { const p = new Player({ wpm: 120, ...o }); p.load(parseScript(T)); p.step(1000); return p; };
const run = (p, s) => { const end = p.last + s * 1000; while (p.last < end - 1e-6) p.step(Math.min(end, p.last + 16)); return p; };
const sec = (p, a, b) => (b - a) / p.speed;

test('stałe tempo jest dokładne w sekundach', () => { const p = mk(); p.start(); run(p, 5); assert.ok(Math.abs(sec(p, 0, p.p) - 5) < 0.05); });
test('start z odliczaniem', () => { const n = [], p = mk({ on: { count: x => n.push(x) } }); p.start(5); run(p, 4.9); assert.equal(p.p, 0); assert.deepEqual(n, [5, 4, 3, 2, 1]); run(p, 1.1); assert.ok(p.p > 0); assert.equal(p.state, 'playing'); });
test('cofnij o 5 sekund cofa dokładnie o 5 sekund od słowa wywołania', () => {
  const p = mk(); p.start(); run(p, 8); const at8 = p.p;
  run(p, 0.7); p.freeze(700); run(p, 1); // "operator" trwa 0,7 s, tekst już stoi
  assert.ok(Math.abs(p.snap.p - at8) < 0.2);
  p.move({ dir: -1, amount: 5, unit: 's' }, p.snap.p); run(p, 0.6);
  assert.ok(Math.abs(sec(p, 0, p.p) - 3) < 0.05, `jest ${sec(p, 0, p.p)} s`);
  run(p, 1.5); assert.ok(p.p > 3 * p.speed, 'po chwili jedzie dalej');
});
test('gdy stoi, cofnięcie nie uruchamia tekstu', () => { const p = mk(); p.start(); run(p, 6); p.stop(); p.move({ dir: -1, amount: 2, unit: 's' }); run(p, 3); assert.equal(p.state, 'stopped'); assert.ok(Math.abs(sec(p, 0, p.p) - 4) < 0.1); });
test('zdania i akapity', () => {
  const p = mk(), P = p.P, w = p.script.words, at = t => P[w.findIndex(x => x.text === t)];
  p.jump(at('dźwięku'), true); assert.equal(p.target({ dir: -1, amount: 1, unit: 'sentence' }, p.p), at('Drugie'));
  assert.equal(p.target({ dir: -1, amount: 2, unit: 'sentence' }, p.p), at('To'));
  assert.equal(p.target({ dir: -1, amount: 1, unit: 'sentence' }, at('Drugie')), at('To'));
  assert.equal(p.target({ dir: 1, amount: 1, unit: 'para' }, p.p), at('Trzecie'));
  assert.equal(p.target({ dir: 1, amount: 3, unit: 'word' }, 0), at('zdanie'));
  p.goto({ target: 'section', n: 2 }); run(p, 1); assert.ok(Math.abs(p.p - at('Trzecie')) < 1e-6);
  assert.equal(p.goto({ target: 'section', n: 9 }), false);
  assert.ok(p.find(['czwarte'])); run(p, 1); assert.ok(Math.abs(p.p - at('Czwarte')) < 1e-6);
  assert.equal(p.find(['hipopotam']), false);
});
test('znaczniki pauzy i stopu', () => {
  const p = mk(), i = p.script.marks.map(m => p.P[m.word]); p.jump(i[0] - 1, true); p.start(); run(p, 1); assert.ok(Math.abs(p.p - i[0]) < 1e-6); run(p, 1.6); assert.ok(p.p > i[0]);
  run(p, 20); assert.equal(p.state, 'stopped'); assert.ok(Math.abs(p.p - i[1]) < 1e-6); p.start(); run(p, 1); assert.ok(p.p > i[1]);
});
test('koniec, pętla, dopasowanie do czasu', () => {
  let e = 0; const p = mk({ on: { end: () => e++ } }); p.fit(20); p.script.marks.length = 0; p.start(); run(p, 25); assert.equal(e, 1); assert.equal(p.state, 'stopped'); assert.ok(p.elapsed > 17 && p.elapsed < 21, String(p.elapsed));
  p.loop = true; p.start(); run(p, 25); assert.equal(e, 2); assert.equal(p.state, 'playing');
});
test('pauza na chwilę i stop za chwilę', () => { const p = mk(); p.start(); run(p, 2); p.stop({ hold: 3 }); const q = p.p; run(p, 2.9); assert.equal(p.p, q); run(p, 1); assert.ok(p.p > q); p.stop({ delay: 2 }); run(p, 1.9); assert.equal(p.state, 'playing'); run(p, .3); assert.equal(p.state, 'stopped'); });
test('poprawka polecenia liczy się od tego samego miejsca', () => { const p = mk(); p.start(); run(p, 9); p.freeze(0); const s = p.snap.p; p.move({ dir: -1 }, s); run(p, .5); p.restore(); p.move({ dir: -1, amount: 7, unit: 's' }, p.snap.p); run(p, .6); assert.ok(Math.abs(sec(p, p.p, s) - 7) < 0.05); });
test('mapa przewijania: rosnąca, odwracalna, płynna', () => {
  const lines = [], W = [12, 14, 13, 3, 0.01, 15, 12, 4, 14, 13]; let q = 0; W.forEach((w, i) => { lines.push({ p: q, y: i * 60 + (i > 3 ? 40 : 0) }); q += w; });
  const m = scrollMap(lines, q, 10 * 60 + 40, 8); let prev = -1, vmax = 0;
  for (let p = 0; p <= q; p += 0.25) { const y = m.y(p); assert.ok(y >= prev - 1e-9); vmax = Math.max(vmax, prev < 0 ? 0 : (y - prev) / 0.25); prev = y; assert.ok(Math.abs(m.p(y) - p) < 0.6 || m.y(p + 0.6) - y < 0.5, `${p} ${m.p(y)}`); }
  assert.ok(Math.abs(m.y(0)) < 1e-6); assert.ok(Math.abs(m.y(q) - 640) < 1e-6); assert.ok(vmax < 3 * 640 / q, `największa prędkość ${vmax}, średnia ${640 / q}`);
});
