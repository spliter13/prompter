// Tekst promptera: znaczniki, słowa, zdania i czas czytania.
//
//   # Nagłówek        sekcja (nie jest czytana)
//   *ważne*           wyróżnienie
//   [uśmiech]         wskazówka dla czytającego (nie liczy się do czasu)
//   [pauza 3]         prompter sam staje na 3 sekundy
//   [stop]            prompter staje i czeka na start
import { fold, numberToWords, yearToWords } from './numbers.js';

// Średnia waga słowa w typowym polskim tekście. Dzięki niej "130 słów na minutę"
// znaczy to samo dla tekstu z krótkimi i z długimi słowami.
export const WORD_WEIGHT = 2.53;

const ABBR = {
  'np.': 'na przykład', 'itd.': 'i tak dalej', 'itp.': 'i tym podobne', 'm.in.': 'między innymi', 'tzn.': 'to znaczy', 'tj.': 'to jest', 'tzw.': 'tak zwany', 'ok.': 'około',
  'nr': 'numer', 'ul.': 'ulica', 'al.': 'aleja', 'godz.': 'godzina', 'tel.': 'telefon', 'dr': 'doktor', 'mgr': 'magister', 'inż.': 'inżynier', 'prof.': 'profesor', 'św.': 'święty', 'ww.': 'wyżej wymieniony',
  'r.': 'roku', 'zł': 'złotych', 'pln': 'złotych', 'gr': 'groszy', '%': 'procent', '€': 'euro', '$': 'dolarów', 'km': 'kilometrów', 'kg': 'kilogramów', 'cm': 'centymetrów', 'mm': 'milimetrów', 'l': 'litrów',
  'km/h': 'kilometrów na godzinę', 'min': 'minut', 'min.': 'minut', 'sek.': 'sekund', 'tys.': 'tysięcy', 'mln': 'milionów', 'mld': 'miliardów', '&': 'i', '+': 'plus', '=': 'równa się', 'vs': 'kontra', 'wg': 'według', 'ds.': 'do spraw', 'nt.': 'na temat',
};
const LETTER = /[\p{L}\p{N}]/u;

// Jak to słowo brzmi: "50%" -> pięćdziesiąt procent, "np." -> na przykład.
export function spokenForms(raw, nextRaw = '') {
  const t = raw.toLowerCase().replace(/^[„"'(«»”\[]+|["'”»)\],;:!?…]+$/gu, '');
  if (ABBR[t]) return ABBR[t].split(' ');
  const bare = t.replace(/\.+$/, '');
  if (ABBR[bare] && !/\d/.test(bare)) return ABBR[bare].split(' ');
  const out = [];
  for (const part of bare.split(/[-–—/_]+/)) {
    const m = part.match(/^(\d{1,3}(?:[ .]\d{3})+|\d+)(?:[,.](\d+))?(\D*)$/);
    if (m) {
      const n = +m[1].replace(/[ .]/g, '');
      const year = n >= 1900 && n <= 2099 && !m[2] && /^(r\.?|rok|roku)$/i.test(nextRaw.trim());
      out.push(...(year ? yearToWords(n) : numberToWords(n)));
      if (m[2]) out.push(...(m[2] === '5' ? ['i', 'pół'] : ['przecinek', ...numberToWords(+m[2])]));
      if (m[3] && ABBR[m[3]]) out.push(...ABBR[m[3]].split(' '));
      continue;
    }
    const w = part.replace(/[^\p{L}\p{N}]/gu, '');
    if (w) out.push(w);
  }
  return out;
}

export function syllables(w) {
  const s = w.toLowerCase().replace(/i(?=[aeouąęó])/g, '').replace(/[ae]u/g, 'a');
  return Math.max(0.5, (s.match(/[aeiouyąęó]/g) || []).length);
}

const EMPH = /(\*\*|==|\*)(?=\S)(.+?)(?<=\S)\1/g;

function splitInline(line) {
  // Rozdziela wskazówki w nawiasach od tekstu.
  const out = [];
  let last = 0;
  for (const m of line.matchAll(/\[([^\[\]]{1,200})\]/g)) {
    if (m.index > last) out.push({ text: line.slice(last, m.index) });
    out.push({ cue: m[1].trim() });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last) });
  return out;
}

/**
 * Zamienia tekst na strukturę do wyświetlenia i odliczania:
 * blocks: akapity i nagłówki, words: wszystkie czytane słowa po kolei,
 * marks: pauzy i zatrzymania (przed którym słowem), spoken: wersja "ze słuchu" do śledzenia głosu.
 */
export function parseScript(text) {
  const blocks = [], words = [], marks = [], spoken = [], sections = [];
  let para = null, sentence = 0, lastInSentence = true;
  const closePara = () => {
    if (!para) return;
    if (para.last !== undefined) { words[para.last].pause += 1.2; words[para.last].eos = true; words[para.last].eop = true; }
    if (!lastInSentence) { sentence++; lastInSentence = true; }
    para = null;
  };
  const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n');
  for (const line of lines) {
    const head = line.match(/^\s*#{1,6}\s+(.+?)\s*#*\s*$/);
    if (head) {
      closePara();
      const title = head[1].replace(/[*=\[\]]/g, '');
      sections.push({ title, word: words.length, block: blocks.length });
      blocks.push({ type: 'section', title, word: words.length });
      continue;
    }
    if (!line.trim()) { closePara(); continue; }
    if (!para) { para = { type: 'para', items: [], first: words.length }; blocks.push(para); } else {
      para.items.push({ type: 'br' });
      if (para.last !== undefined && !words[para.last].pause) words[para.last].pause = 0.9;
    }
    for (const seg of splitInline(line)) {
      if (seg.cue !== undefined) {
        const p = fold(seg.cue).match(/^(?:pauza|przerwa|cisza)(?:\s+(\d+(?:[.,]\d+)?))?\s*(?:s|sek\w*)?$/);
        if (p) { const s = Math.min(120, +(p[1] || '2').replace(',', '.')); marks.push({ type: 'pause', seconds: s, word: words.length }); para.items.push({ type: 'pause', seconds: s }); } else if (/^stop$/i.test(seg.cue)) { marks.push({ type: 'stop', word: words.length }); para.items.push({ type: 'stop' }); } else para.items.push({ type: 'note', text: seg.cue });
        continue;
      }
      // zakresy wyróżnienia
      let clean = '', emph = [];
      let at = 0;
      for (const m of seg.text.matchAll(EMPH)) { clean += seg.text.slice(at, m.index); const a = clean.length; clean += m[2]; emph.push([a, clean.length]); at = m.index + m[0].length; }
      clean += seg.text.slice(at);
      const toks = [...clean.matchAll(/\S+/g)];
      toks.forEach((m, k) => {
        const raw = m[0], isWord = LETTER.test(raw) || /^[%€$&+=]$/.test(raw);
        if (!isWord) { // sam myślnik albo znak: dokleja się do poprzedniego słowa
          const prev = para.items[para.items.length - 1];
          if (prev && prev.type === 'word') { prev.text += ' ' + raw; const w = words[prev.i]; w.text = prev.text; w.pause = Math.max(w.pause, /[–—-]/.test(raw) ? 0.9 : 0.4); } else para.items.push({ type: 'note', text: raw, plain: true });
          return;
        }
        const i = words.length, forms = spokenForms(raw, toks[k + 1] ? toks[k + 1][0] : '');
        const next = toks[k + 1] ? toks[k + 1][0] : '';
        const newSentence = !next || /^["'„«(]*\p{Lu}/u.test(next); // po skrócie zdanie kończy się tylko przed wielką literą
        const abbr = ABBR[raw.toLowerCase()] && !(/^(r\.|itd\.|itp\.|min\.|sek\.|tys\.)$/i.test(raw) && newSentence);
        const eos = /[.!?…]["'”»)]*$/.test(raw) && !abbr && !(/^\d+\.$/.test(raw) && !newSentence) && !(/^\p{Lu}\.$/u.test(raw) && next);
        const pause = eos ? 2.2 : /[,;:)]["”]?$/.test(raw) ? 0.9 : 0;
        const syl = forms.reduce((s, f) => s + syllables(f), 0);
        words.push({ text: raw, forms, syl, pause, eos, sentence, para: blocks.length - 1, emph: emph.some(([a, b]) => m.index >= a && m.index < b) });
        for (const f of forms) spoken.push({ w: fold(f), i });
        para.items.push({ type: 'word', i, text: raw, emph: words[i].emph });
        para.last = i;
        lastInSentence = eos;
        if (eos) sentence++;
      });
    }
  }
  closePara();
  // P[i] = moment startu słowa i, w jednostkach sylab; P[n] = koniec tekstu
  const P = new Float64Array(words.length + 1);
  words.forEach((w, i) => { P[i + 1] = P[i] + w.syl + 0.35 * w.forms.length + w.pause; });
  return { blocks, words, marks, spoken, sections, P, total: P[words.length], pauses: marks.reduce((s, m) => s + (m.seconds || 0), 0) };
}

export const unitsPerSecond = wpm => wpm / 60 * WORD_WEIGHT;
export const readingSeconds = (script, wpm) => script.total / unitsPerSecond(wpm) + script.pauses;
export const wpmForSeconds = (units, seconds) => units / WORD_WEIGHT / Math.max(1, seconds) * 60;

export function clock(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}

// Najbliższe słowo dla pozycji p (jednostki sylab)
export function wordAt(P, p) {
  let a = 0, b = P.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (P[m] <= p + 1e-6) a = m; else b = m - 1; }
  return Math.min(a, P.length - 2);
}
