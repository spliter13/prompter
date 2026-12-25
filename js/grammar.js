// Składa listę fraz dla silnika offline: komendy, zdania z tekstu i zwykłe słowa.
import { commandPhrases, WAKE_WORDS } from './commands.js';

const WEIGHT = 3; // powtórzenie frazy podnosi jej prawdopodobieństwo

/**
 * script: wynik parseScript, fillers: lista częstych słów,
 * bare: czy przyjmować też komendy bez słowa wywołania (gdy tekst stoi).
 */
export function buildPhrases({ wake, script, fillers = [], bare = false, weight = WEIGHT }) {
  const key = wake.toLowerCase().trim(), out = [];
  const commands = commandPhrases();
  for (let k = 0; k < weight; k++) {
    out.push(key);
    for (const c of commands) out.push(`${key} ${c}`);
    if (bare) out.push(...commands);
  }
  const lines = scriptLines(script);
  for (let k = 0; k < WEIGHT; k++) out.push(...lines);
  // Inne słowa wywołania nie mogą kusić silnika, gdy nie są używane.
  const skip = new Set([...WAKE_WORDS, ...key.split(' ')]);
  for (const w of fillers) if (!skip.has(w)) out.push(w);
  out.push('[unk]');
  return out;
}

// Zdania tak, jak się je wymawia: "50%" jako "pięćdziesiąt procent".
export function scriptLines(script) {
  const lines = [];
  let line = [], last = null;
  for (const w of script ? script.words : []) {
    if (last !== null && w.sentence !== last && line.length) { lines.push(line.join(' ')); line = []; }
    line.push(...w.forms.map(f => f.toLowerCase()));
    last = w.sentence;
  }
  if (line.length) lines.push(line.join(' '));
  return lines;
}
