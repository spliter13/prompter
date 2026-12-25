// Sprawdza śledzenie głosu na zapisanych wynikach prawdziwego silnika (tests/dane/czytanie.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseScript, unitsPerSecond } from '../js/script.js';
import { Player } from '../js/player.js';
import { Listener } from '../js/listen.js';

const dir = new URL('./dane/', import.meta.url);
const { scripts, runs } = JSON.parse(fs.readFileSync(new URL('czytanie.json', dir)));

export function simulate(run) {
  const s = parseScript(scripts[run.name]);
  const first = [...new Set(s.words.map(w => w.sentence))].map(k => { const i = s.words.findIndex(w => w.sentence === k); let j = i; while (j < s.words.length && s.words[j].sentence === k) j++; return [s.P[i], s.P[j] - s.words[j - 1].pause]; });
  const P = new Player({ wpm: 130, mode: 'voice', afterMove: 300 }), speed = unitsPerSecond(130);
  P.load(s); P.voiceReady = true; P.step(1); P.start();
  let e = 0, jumps = 0, p = 0, now = 0; const err = [], cmds = [], pos = [], wakes = [];
  const L = new Listener({ wake: 'operator', on: {
    wake: () => { P.freeze(); wakes.push(now / 1000); }, miss: () => { P.unfreeze(); cmds.push(['?', now / 1000]); },
    command: (a, t, redo) => { if (redo) { P.restore(); cmds.pop(); } P.unfreeze(); cmds.push([a, now / 1000]); for (const x of a) if (x.type === 'move') P.move(x, P.snap.p); },
    speech: (w, fin) => { const h = P.hear(w, fin); if (h && h.jump) jumps++; },
  } });
  const seg = run.seg.map(([type, i, a, b, text]) => ({ type, i, a, b, text }));
  let truth = 0;
  for (now = 0; now < run.dur * 1000; now += 1000 / 30) {
    while (e < run.ev.length && run.ev[e][0] * 1000 <= now) { const [, fin, w] = run.ev[e++]; L.feed(w.map(x => x[0]), !!fin, now); }
    L.tick(now);
    p = P.step(now + 1); if (P.state !== 'playing') P.start();
    const t = now / 1000, g = seg.find(x => t >= x.a && t < x.b);
    if (g && g.type === 'read') { truth = first[g.i][0] + (first[g.i][1] - first[g.i][0]) * (t - g.a) / (g.b - g.a); err.push([(p - truth) / speed, t]); }
    pos.push([t, p, truth]);
  }
  return { err, jumps, cmds, pos, wakes, seg, s, speed };
}
const q = (a, f) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor((b.length - 1) * f)]; };

for (const run of runs) test(`${run.kind}: ${run.name}, ${run.voice}, szum ${run.snr} dB`, () => {
  const r = simulate(run), abs = r.err.map(([x]) => Math.abs(x)), p50 = q(abs, .5), p90 = q(abs, .9);
  const line = `${run.kind.padEnd(9)} ${run.name} ${run.voice.padEnd(9)} ${String(run.snr).padStart(2)} dB  odchyłka: połowa ${p50.toFixed(2)} s, 90% ${p90.toFixed(2)} s, skoki ${r.jumps}` + (r.cmds.length ? `, polecenia: ${JSON.stringify(r.cmds.map(c => c[0]))}` : '');
  if (process.env.POKAZ) console.log(line);
  assert.ok(p50 < 1.2, line);
  assert.ok(p90 < 3.5, line);
  if (run.kind === 'prosto') { assert.equal(r.jumps, 0, line); assert.equal(r.cmds.length, 0, line); }
  if (run.kind === 'komendy') assert.deepEqual(r.cmds.map(c => c[0].map?.(a => a.type).join() ?? c[0]), ['move', 'stop', 'start', 'speed'], line);
  else assert.equal(r.wakes.length, 0, line);
});
