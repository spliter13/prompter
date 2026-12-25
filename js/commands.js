// Komendy głosowe: co można powiedzieć, jak to zrozumieć i jakie frazy podać silnikowi mowy.
// Wszystko działa na słowach bez polskich znaków (fold), więc "przewiń" i "przewin" to to samo.
import { fold, digitize, ordinal, numberToWords, plural } from './numbers.js';

export const WAKE_WORDS = ['operator', 'reżyser', 'komputer', 'kapitan', 'asystent'];

export const tokenize = text => fold(text).replace(/(\d)[.,](\d)/g, '$1.$2').replace(/[^a-z0-9.\s]|\.(?!\d)/g, ' ').split(/\s+/).filter(Boolean);

const SEC = '(?:sekund[aeyo]?|sek|s)';
const MIN = '(?:minut[aeyo]?|min)';
const UNIT = `(?:${SEC}|${MIN}|linij\\w+|lini[aei]?|wers\\w*|zdan\\w*|zda\\w*|akapit\\w*|slow[ao]?|wyraz\\w*|ekran\\w*|stron\\w*|sekcj\\w*|czesc\\w*)`;
const NUM = '(\\d+(?:\\.\\d+)?)';
const AMOUNT = `(?:(?:o |na )?(?:${NUM} )?(${UNIT})|(?:o |na )?${NUM})(?= |$)`;
const TIME = `(?:${NUM} ?(${SEC}|${MIN})?|(${MIN}|${SEC}|chwil\\w+|moment))(?= |$)`;

const unitOf = u => !u ? 's' : /^(sek|s$)/.test(u) && !/^sekcj/.test(u) ? 's' : /^min/.test(u) ? 'min' : /^(lini|linij|wers)/.test(u) ? 'line' : /^zda/.test(u) ? 'sentence'
  : /^akap/.test(u) ? 'para' : /^(slow|wyraz)/.test(u) ? 'word' : /^(ekran|stron)/.test(u) ? 'screen' : 'section';
const seconds = (n, u, alone) => alone ? (/^min/.test(alone) ? 60 : /^sek/.test(alone) ? 1 : 3) : +n * (u && /^min/.test(u) ? 60 : 1);

function move(dir, m, i) {
  const [n1, u, n2] = [m[i], m[i + 1], m[i + 2]];
  if (n1 === undefined && u === undefined && n2 === undefined) return { type: 'move', dir };
  let unit = unitOf(u), amount = +(n1 ?? n2 ?? 1);
  if (unit === 'min') { unit = 's'; amount *= 60; }
  return { type: 'move', dir, amount, unit };
}

const BACK = '(?:wyzej|do gory|w gore|na gore|wstecz|do tylu|z powrotem)';
const FWD = '(?:nizej|w dol|na dol|do dolu|do przodu|naprzod|dalej)';
const GO = '(?:start\\w*(?: i(?= za| od|$))?|rusz\\w*|jedz|jedziemy|zaczynaj\\w*|zacznij|zaczynamy|lec|graj|gramy|kontynu\\w*|wznow\\w*|znow|pusc|odtwarz\\w*|jazda|dawaj)';
const HALT = '(?:stop\\w*|stoj|pauz\\w*|zatrzym\\w*|czekaj|poczekaj|zaczekaj|wstrzym\\w*|przerw\\w*|chwil\\w+|moment)';
const SCROLL = '(?:przewin\\w*|przesun\\w*|skocz|przeskocz|idz|przejdz|jedz|cofn\\w*|cofaj)';

// Kolejność ma znaczenie: od najbardziej szczegółowych do ogólnych.
const RULES = [
  // nagrywanie i kamera
  [`(?:stop|koniec|zakoncz\\w*|zatrzym\\w*|wylacz\\w*|przerwij|skoncz) nagr\\w+(?: i)?`, () => ({ type: 'record', on: false })],
  [`(?:start|wlacz\\w*|zacznij|zaczynaj|rozpocznij|zaczynamy|startuj) nagr\\w+(?: i)?`, () => ({ type: 'record', on: true })],
  ['nagr(?:yw\\w*|aj)(?: i)?', () => ({ type: 'record', on: true })],
  ['(?:przelacz|zmien|odwroc|druga) kamer\\w*', () => ({ type: 'camera', mode: 'flip' })],
  ['(?:przednia kamera|kamera przednia|kamera przod|z przodu)', () => ({ type: 'camera', mode: 'front' })],
  ['(?:tylna kamera|kamera tylna|kamera tyl)', () => ({ type: 'camera', mode: 'back' })],
  ['(?:wylacz|zamknij|ukryj) kamer\\w*', () => ({ type: 'camera', mode: 'off' })],
  ['(?:wlacz |pokaz )?kamer\\w*', () => ({ type: 'camera', mode: 'on' })],

  // początek, koniec, powtórki
  [`(?:${GO} |${SCROLL} |wroc\\w* |jeszcze raz |powtorz\\w* )?od (?:poczatku|nowa|gory)`, (m, s) => ({ type: 'goto', target: 'begin', play: new RegExp(`^${GO}`).test(s) })],
  [`(?:${SCROLL} |wroc\\w* )?(?:na|do) (?:poczatek|poczatku)(?! \\w*(?:zda|akap|sekc))`, () => ({ type: 'goto', target: 'begin' })],
  [`(?:${SCROLL} )?(?:na|do) (?:koniec|konca)`, () => ({ type: 'goto', target: 'end' })],
  [`(?:(?:powtorz\\w*|jeszcze raz) (?:od )?|(?:${SCROLL} |wroc\\w* )?(?:na |do |od )?poczat(?:ek|ku) )(?:to |ten |te |ostatni\\w* |tego |tej )?(zda\\w*|akapit\\w*|sekcj\\w*|czesc\\w*)`, m => ({ type: 'goto', target: unitOf(m[1]) })],
  [`(?:powtorz\\w*|jeszcze raz)(?: o)?(?: ostatnie)? ${AMOUNT}`, m => move(-1, m, 1)],
  ['(?:powtorz\\w*|jeszcze raz)', () => ({ type: 'goto', target: 'sentence' })],
  ['(?:nastepn\\w+|kolejn\\w+) (zda\\w*|akapit\\w*|sekcj\\w*|czesc\\w*|linij\\w*)', m => ({ type: 'move', dir: 1, amount: 1, unit: unitOf(m[1]) })],
  ['(?:poprzedni\\w*|wczesniejsz\\w+) (zda\\w*|akapit\\w*|sekcj\\w*|czesc\\w*|linij\\w*)', m => ({ type: 'move', dir: -1, amount: 1, unit: unitOf(m[1]) })],
  ['(?:nastepny|kolejny) (?:tekst|skrypt)', () => ({ type: 'script', dir: 1 })],
  ['poprzedni (?:tekst|skrypt)', () => ({ type: 'script', dir: -1 })],
  [`(?:${SCROLL} )?(?:do )?(?:sekcj\\w+|czesc\\w*)(?: numer)? ([a-z0-9]+)`, m => { const n = /^\d+$/.test(m[1]) ? +m[1] : ordinal(m[1]); return n ? { type: 'goto', target: 'section', n } : null; }],
  [`(?:${SCROLL} )?(?:do )?([a-z]+) (?:sekcj\\w+|czesc\\w*)`, m => { const n = ordinal(m[1]); return n ? { type: 'goto', target: 'section', n } : null; }],

  // tryb przewijania
  ['(?:wylacz|zatrzymaj|przestan) sledz\\w*', () => ({ type: 'scroll', mode: 'auto' })],
  ['(?:nie sledz)(?: glosu| mnie)?', () => ({ type: 'scroll', mode: 'auto' })],
  ['(?:wlacz )?sledz\\w*(?: moj| mnie| glosu?| tekst)*', () => ({ type: 'scroll', mode: 'voice' })],
  ['(?:podazaj|idz|jedz)(?: tekstem)? za (?:mna|moim glosem|glosem)', () => ({ type: 'scroll', mode: 'voice' })],
  ['(?:stal[ae]|rown[ae]) (?:tempo|predkosc)', () => ({ type: 'scroll', mode: 'auto' })],
  ['(?:przewijaj sam\\w*|sam\\w* przewijaj|automatyczn\\w+)', () => ({ type: 'scroll', mode: 'auto' })],

  // tempo
  [`(?:zmiesc sie w|skoncz (?:za|w|w ciagu)|masz|zostal[oy]?) ${TIME}`, m => ({ type: 'fit', seconds: seconds(m[1], m[2], m[3]) })],
  [`(?:ustaw )?(?:tempo|predkosc|szybkosc)(?: na)? ${NUM}(?: slow\\w*)?(?: na minute)?`, m => ({ type: 'speed', mode: 'set', value: +m[1] })],
  ['(?:normaln[aey]|zwykl[aey]|domysln[aey]) (?:tempo|predkosc)', () => ({ type: 'speed', mode: 'reset' })],
  [`(?:szybc\\w+|przyspiesz\\w*) o ${NUM} procent\\w*`, m => ({ type: 'speed', mode: 'mul', value: 1 + m[1] / 100 })],
  [`(?:wolni\\w+|zwoln\\w+) o ${NUM} procent\\w*`, m => ({ type: 'speed', mode: 'mul', value: 1 - m[1] / 100 })],
  [`(?:szybc\\w+|przyspiesz\\w*) o ${NUM}(?: slow\\w*)?`, m => ({ type: 'speed', mode: 'add', value: +m[1] })],
  [`(?:wolni\\w+|zwoln\\w+) o ${NUM}(?: slow\\w*)?`, m => ({ type: 'speed', mode: 'add', value: -m[1] })],
  ['(trocheczke |troszke |troche |ciut |lekko |duzo |znacznie |o wiele |jeszcze )?(?:szybc\\w+|przyspiesz\\w*)( troche| duzo)?', m => ({ type: 'speed', mode: 'mul', value: 1 + degree(m[1] || m[2]) })],
  ['(trocheczke |troszke |troche |ciut |lekko |duzo |znacznie |o wiele |jeszcze )?(?:wolni\\w+|zwoln\\w+)( troche| duzo)?', m => ({ type: 'speed', mode: 'mul', value: 1 - degree(m[1] || m[2]) })],

  // wygląd
  [`(?:ustaw )?(?:czcionk\\w+|liter\\w+|rozmiar|tekst)(?: na)? ${NUM}`, m => ({ type: 'font', mode: 'set', value: +m[1] })],
  ['(?:wieksz\\w+|powieksz\\w*|duze|duza)(?: (?:tekst|liter\\w*|czcionk\\w*|rozmiar))?', () => ({ type: 'font', mode: 'mul', value: 1.12 })],
  ['(?:mniejsz\\w+|zmniejsz\\w*|pomniejsz\\w*|male|mala)(?: (?:tekst|liter\\w*|czcionk\\w*|rozmiar))?', () => ({ type: 'font', mode: 'mul', value: 1 / 1.12 })],
  ['(?:wylacz|bez) (?:lustr\\w*|odbici\\w*)', () => ({ type: 'mirror', on: false })],
  ['wlacz (?:lustr\\w*|odbici\\w*)', () => ({ type: 'mirror', on: true })],
  ['(?:lustr\\w*|odbici\\w*|odwroc (?:obraz|tekst))', () => ({ type: 'mirror', on: null })],
  ['jasniej', () => ({ type: 'light', dir: 1 })],
  ['ciemniej', () => ({ type: 'light', dir: -1 })],

  // znaczniki, panel, wyjście
  ['(?:zaznacz|znacznik|oznacz)(?: \\w+)?', () => ({ type: 'mark', label: 'Znacznik' })],
  ['(?:dubel|klaps)', () => ({ type: 'mark', label: 'Dubel' })],
  ['(?:dobre ujecie|dobre|to jest dobre)', () => ({ type: 'mark', label: 'Dobre ujęcie' })],
  ['(?:blad|pomylka|pomylilem sie|pomylilam sie)', () => ({ type: 'mark', label: 'Pomyłka' })],
  ['(?:ile (?:jeszcze |czasu |mi )*zostalo|pokaz czas|ktora minuta)', () => ({ type: 'ui', what: 'time' })],
  ['(?:pokaz komendy|pomoc|co moge powiedziec|jakie komendy|komendy)', () => ({ type: 'ui', what: 'help' })],
  ['(?:ukryj|schowaj)(?: panel| przyciski| wszystko)?', () => ({ type: 'ui', what: 'hide' })],
  ['pokaz (?:panel|przyciski)', () => ({ type: 'ui', what: 'show' })],
  ['(?:zamknij|wyjdz|wyjscie)(?: prompter\\w*| tekst)?', () => ({ type: 'ui', what: 'close' })],
  ['(?:nie sluchaj|przestan sluchac|wylacz mikrofon|wylacz glos)', () => ({ type: 'mute' })],
  ['(?:anuluj|niewazne|zapomnij|nic)', () => ({ type: 'cancel' })],

  // przewijanie o ile
  [`(?:pomin\\w*|przeskocz|opusc) (?:to |ten |te )?${AMOUNT}`, m => move(1, m, 1)],
  [`(?:pomin\\w*|przeskocz|opusc)`, () => ({ type: 'move', dir: 1, amount: 1, unit: 'sentence' })],
  [`(?:${SCROLL} )?${BACK} ${AMOUNT}`, m => move(-1, m, 1)],
  [`(?:${SCROLL} )?${FWD} ${AMOUNT}`, m => move(1, m, 1)],
  [`(?:przewin\\w*|przesun\\w*|skocz) ${AMOUNT} ${BACK}`, m => move(-1, m, 1)],
  [`(?:przewin\\w*|przesun\\w*|skocz) ${AMOUNT} ${FWD}`, m => move(1, m, 1)],
  [`(?:cofn\\w*|cofaj|wroc\\w*)(?: sie| mnie)?(?: ${BACK})? ${AMOUNT}`, m => move(-1, m, 1)],
  [`(?:przewin\\w*|przesun\\w*|skocz|idz|cofn\\w*) ${BACK}`, () => ({ type: 'move', dir: -1 })],
  [`(?:przewin\\w*|przesun\\w*|skocz|idz) ${FWD}`, () => ({ type: 'move', dir: 1 })],
  [`(?:cofn\\w*|cofaj|wroc\\w*)(?: sie)?`, () => ({ type: 'move', dir: -1 })],
  [BACK, () => ({ type: 'move', dir: -1 })],
  ['(?:nizej|w dol|na dol|do przodu|naprzod)', () => ({ type: 'move', dir: 1 })],
  ['(?:znajdz|szukaj|poszukaj|przejdz do|idz do|skocz do|wroc do|od slow\\w*)((?: [a-z0-9.]+){1,5})', m => ({ type: 'find', words: m[1].trim().split(' ') })],

  // stop i start na końcu, bo ich słowa bywają częścią dłuższych poleceń
  [`${HALT}(?: sie)?(?: tekst| prompter\\w*)? za ${TIME}`, m => ({ type: 'stop', delay: seconds(m[1], m[2], m[3]) })],
  [`za ${TIME} ${HALT}`, m => ({ type: 'stop', delay: seconds(m[1], m[2], m[3]) })],
  [`${HALT}(?: sie)?(?: tekst| prompter\\w*)?(?: na)? ${TIME}`, m => ({ type: 'stop', hold: seconds(m[1], m[2], m[3]) })],
  [`${HALT}(?: sie)?(?: tekst| prompter\\w*)?`, () => ({ type: 'stop' })],
  [`(?:${GO}|dalej)(?: tekst| prompter\\w*)? (?:za|po) ${TIME}`, m => ({ type: 'start', delay: seconds(m[1], m[2], m[3]) })],
  [`za ${TIME} ${GO}`, m => ({ type: 'start', delay: seconds(m[1], m[2], m[3]) })],
  [`(?:${GO}|dalej)(?: tekst| prompter\\w*| dalej)?`, () => ({ type: 'start' })],
].map(([src, make]) => [new RegExp(`^${src}(?= |$)`), make]);

function degree(w = '') {
  w = (w || '').trim();
  return /^(troch|trosz|ciut|lekko)/.test(w) ? 0.05 : /^(duzo|znacz|o wiele)/.test(w) ? 0.25 : 0.1;
}

// Z daleka silnik gubi początek krótkich słów. Te przypadki zmierzyłem na nagraniach w szumie.
function repair(s) {
  return s.replace(/^(?:100|stal|stok|stos|do|to|o|top)$/, 'stop')
    .replace(/^o (?:poczatku|poczatek)$/, 'od poczatku')
    .replace(/^koniec$/, 'na koniec')
    .replace(new RegExp(`^o (?=(?:\\d+(?:\\.\\d+)? )?${UNIT}$)`), 'cofnij o ');
}

// Czy po tym, co już padło, może być ciąg dalszy ("przewiń wyżej" … "o pięć sekund")?
export function mayContinue({ actions, rest }) {
  if (rest) return true;
  const a = actions[actions.length - 1];
  if (!a) return true;
  if (a.type === 'move') return a.amount === undefined || a.unit === 's';
  if (a.type === 'start' || a.type === 'stop') return !a.delay && !a.hold;
  if (a.type === 'speed') return a.mode === 'mul' || a.value % 10 === 0;
  return a.type === 'goto' || a.type === 'find' || a.type === 'fit' || a.type === 'font';
}

const SKIP = /^(?:prosze|teraz|no|wez|to|ok|dobra|i|a|oraz|potem|nastepnie|pozniej|po|tym|mi|sie|od razu|jeszcze(?= (?:nizej|wyzej|w |do ))|troche(?= (?:nizej|wyzej|w |do ))|troszke(?= (?:nizej|wyzej|w |do )))(?: |$)/;

/**
 * Rozumie polecenie (bez słowa wywołania).
 * Zwraca { actions, used, total }: used/total mówi, jaka część słów została zrozumiana.
 */
export function parseCommand(text) {
  const tokens = Array.isArray(text) ? text.flatMap(tokenize) : tokenize(text);
  let s = repair(digitize(tokens).join(' '));
  const total = s ? s.split(' ').length : 0, actions = [];
  let used = 0;
  while (s) {
    const skip = s.match(SKIP);
    if (skip) { used += skip[0].trim().split(' ').length; s = s.slice(skip[0].length); continue; }
    let hit = null;
    for (const [re, make] of RULES) {
      const m = s.match(re);
      if (!m) continue;
      const act = make(m, m[0]);
      if (act) { hit = [m[0], act]; break; }
    }
    if (!hit) break;
    used += hit[0].split(' ').length;
    actions.push(hit[1]);
    s = s.slice(hit[0].length).trim();
  }
  return { actions, used, total, rest: s };
}

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    let prev = d[0]; d[0] = j;
    for (let i = 1; i <= a.length; i++) { const t = d[i]; d[i] = Math.min(d[i] + 1, d[i - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[a.length];
}

// Szuka słowa wywołania. Silnik systemowy lubi je odmienić albo przekręcić, stąd lekka tolerancja.
export function findWake(words, wake, strict = false) {
  const parts = tokenize(wake);
  if (!parts.length) return -1;
  for (let i = words.length - parts.length; i >= 0; i--) {
    const ok = parts.every((p, k) => {
      const w = fold(words[i + k]).replace(/[^a-z0-9]/g, '');
      if (w === p) return true;
      if (strict || p.length < 5) return false;
      return w.slice(0, 3) === p.slice(0, 3) && distance(w, p) <= (p.length >= 7 ? 2 : 1);
    });
    if (ok) return i + parts.length - 1;
  }
  return -1;
}

const n2w = n => numberToWords(n).join(' ');
const fem = s => s.replace(/dwa$/, 'dwie').replace(/^jeden$/, 'jedną');

// Frazy dla silnika offline. Vosk robi z nich mały model języka, dlatego liczą się pary sąsiednich słów.
export function commandPhrases() {
  const p = new Set();
  const add = (...xs) => xs.forEach(x => p.add(x));
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 45, 50, 60, 90];
  const secs = nums.map(n => n === 1 ? 'sekundę' : `${fem(n2w(n))} ${plural(n, 'sekundę', 'sekundy', 'sekund')}`).concat('jedną sekundę', 'pół minuty', 'minutę');
  const lines = [1, 2, 3, 4, 5, 6, 7, 8, 10].flatMap(n => n === 1 ? ['linijkę', 'jedną linijkę', 'linię'] : [`${fem(n2w(n))} ${plural(n, 'linijkę', 'linijki', 'linijek')}`, `${fem(n2w(n))} ${plural(n, 'linię', 'linie', 'linii')}`]);
  const sent = ['zdanie', 'jedno zdanie', 'dwa zdania', 'trzy zdania', 'cztery zdania', 'pięć zdań'];
  const paras = ['akapit', 'jeden akapit', 'dwa akapity', 'trzy akapity'];
  const words = [5, 10, 15, 20].map(n => `${n2w(n)} słów`);
  const starts = ['start', 'startu i', 'startuje', 'ruszaj', 'rusz', 'zacznij', 'zaczynaj', 'zaczynamy', 'jedź', 'jedziemy', 'graj', 'kontynuuj', 'dalej', 'leć', 'znów'];
  add(...starts, ...['stop', 'stój', 'pauza', 'zatrzymaj', 'zatrzymaj się', 'czekaj', 'poczekaj', 'wstrzymaj', 'stop stop']);
  for (const t of secs) {
    add(`start za ${t}`, `startu i za ${t}`, `startuje za ${t}`, `ruszaj za ${t}`, `zacznij za ${t}`, `jedź za ${t}`, `dalej za ${t}`, `stop za ${t}`, `zatrzymaj za ${t}`, `pauza ${t}`, `pauza na ${t}`, `poczekaj ${t}`, `zatrzymaj na ${t}`);
    add(`przewiń wyżej o ${t}`, `przewiń niżej o ${t}`, `przewiń do góry o ${t}`, `przewiń w górę o ${t}`, `przewiń w dół o ${t}`, `przewiń do tyłu o ${t}`, `przewiń do przodu o ${t}`, `przewiń wstecz o ${t}`, `przewiń dalej o ${t}`, `cofnij o ${t}`, `cofnij się o ${t}`, `cofnij ${t}`, `wróć o ${t}`, `wyżej o ${t}`, `niżej o ${t}`);
    add(`cofnij o ${t} i start za trzy sekundy`, `przewiń wyżej o ${t} i start za pięć sekund`);
  }
  for (const t of [...lines, ...sent, ...paras, ...words]) add(`przewiń wyżej o ${t}`, `przewiń niżej o ${t}`, `cofnij o ${t}`, `wróć o ${t}`, `wyżej o ${t}`, `niżej o ${t}`);
  add('start za chwilę', 'przewiń wyżej', 'przewiń niżej', 'przewiń do góry', 'przewiń w dół', 'przewiń do tyłu', 'przewiń do przodu', 'cofnij', 'cofnij się', 'wróć', 'wyżej', 'niżej', 'do przodu', 'do tyłu', 'wstecz', 'pomiń', 'pomiń zdanie', 'pomiń akapit');
  add('od początku', 'start od początku', 'zacznij od początku', 'jeszcze raz od początku', 'na początek', 'wróć na początek', 'przewiń na początek', 'na koniec', 'przewiń na koniec', 'jeszcze raz', 'powtórz', 'powtórz zdanie', 'powtórz akapit', 'powtórz ostatnie zdanie', 'początek zdania', 'początek akapitu', 'następne zdanie', 'poprzednie zdanie', 'następny akapit', 'poprzedni akapit', 'następna sekcja', 'poprzednia sekcja', 'następna część', 'poprzednia część', 'następny tekst', 'poprzedni tekst');
  for (const o of ['pierwsza', 'druga', 'trzecia', 'czwarta', 'piąta', 'szósta']) add(`sekcja ${o}`, `część ${o}`);
  add('szybciej', 'wolniej', 'trochę szybciej', 'trochę wolniej', 'dużo szybciej', 'dużo wolniej', 'jeszcze szybciej', 'jeszcze wolniej', 'zwolnij', 'przyspieszy', 'normalne tempo', 'normalna prędkość', 'stałe tempo', 'szybciej o dziesięć', 'wolniej o dziesięć', 'szybciej o dwadzieścia', 'wolniej o dwadzieścia', 'szybciej o dziesięć procent', 'wolniej o dziesięć procent');
  for (let n = 60; n <= 240; n += 10) add(`tempo ${n2w(n)}`, `prędkość ${n2w(n)}`);
  for (let n = 1; n <= 10; n++) { const t = n === 1 ? 'minutę' : `${fem(n2w(n))} ${plural(n, 'minutę', 'minuty', 'minut')}`; add(`masz ${t}`, `skończ za ${t}`, `zmieść się w ${t}`); }
  add('masz trzydzieści sekund', 'masz sześćdziesiąt sekund', 'masz dziewięćdziesiąt sekund', 'masz czterdzieści pięć sekund');
  add('większe litery', 'mniejsze litery', 'większy tekst', 'mniejszy tekst', 'większa czcionka', 'mniejsza czcionka', 'zmniejsz tekst', 'zmniejsz litery', 'powiększy', 'powiększy tekst', 'pomniejszy', 'pomniejszy tekst', 'jaśniej', 'ciemniej');
  for (let n = 30; n <= 120; n += 10) add(`litery ${n2w(n)}`, `czcionka ${n2w(n)}`);
  add('śledź głos', 'śledź mnie', 'śledź mój głos', 'włącz śledzenie', 'wyłącz śledzenie', 'nie śledź', 'podążaj za mną', 'lustro', 'włącz lustro', 'wyłącz lustro');
  add('nagrywa i', 'nagrywać', 'nagrywanie', 'zacznij nagrywać', 'zacznij nagrywanie', 'start nagrywania', 'włącz nagrywanie', 'stop nagrywania', 'stop nagrywanie', 'koniec nagrywania', 'koniec nagrania', 'zakończ nagrywanie', 'zatrzymaj nagrywanie', 'wyłącz nagrywanie', 'włącz kamerę', 'wyłącz kamerę', 'przełącz kamerę', 'przednia kamera', 'tylna kamera');
  add('zaznacz', 'znacznik', 'dubel', 'klaps', 'dobre ujęcie', 'błąd', 'pomyłka', 'ile zostało', 'ile czasu zostało', 'pokaż czas', 'pokaż komendy', 'pomoc', 'ukryj panel', 'pokaż panel', 'zamknij', 'wyjdź', 'nie słuchaj', 'przestań słuchać', 'wyłącz mikrofon', 'anuluj', 'nieważne', 'znajdź', 'przejdź do');
  return [...p];
}

// Ściąga dla człowieka: grupy pokazywane w aplikacji.
export const HELP = [
  { title: 'Start i stop', items: [['start', 'rusza od razu'], ['start za 5 sekund', 'odlicza i rusza'], ['stop', 'zatrzymuje'], ['pauza 10 sekund', 'zatrzymuje i sam wraca'], ['anuluj', 'przerywa odliczanie']] },
  { title: 'Przewijanie', items: [['przewiń wyżej o 5 sekund', 'też: cofnij o 5 sekund'], ['przewiń niżej o 3 linijki', 'sekundy, linijki, słowa, zdania, akapity'], ['powtórz zdanie', 'początek bieżącego zdania'], ['powtórz akapit', 'początek akapitu'], ['pomiń zdanie', 'przeskakuje dalej'], ['od początku', 'wraca na górę'], ['sekcja druga', 'skacze do nagłówka'], ['znajdź przebieg', 'skacze do słowa w tekście']] },
  { title: 'Łączenie poleceń', items: [['cofnij o 10 sekund i start za 3 sekundy', 'dwa polecenia naraz']] },
  { title: 'Tempo', items: [['szybciej', 'o 10%'], ['trochę wolniej', 'o 5%'], ['tempo 130', 'słów na minutę'], ['masz 2 minuty', 'dopasowuje tempo do czasu'], ['śledź głos', 'tekst jedzie za Twoim czytaniem'], ['stałe tempo', 'wraca do równego przewijania']] },
  { title: 'Wygląd', items: [['większe litery', 'też: mniejsze litery'], ['litery 60', 'dokładny rozmiar'], ['jaśniej', 'też: ciemniej'], ['lustro', 'odbicie do szyby']] },
  { title: 'Nagrywanie', items: [['nagrywaj', 'włącza nagrywanie kamerą'], ['stop nagrywania', 'kończy i zapisuje'], ['przełącz kamerę', 'przód albo tył'], ['dubel', 'stawia znacznik w nagraniu']] },
  { title: 'Reszta', items: [['ile zostało', 'pokazuje czas do końca'], ['następny tekst', 'przechodzi do kolejnego'], ['pokaż komendy', 'otwiera tę listę'], ['nie słuchaj', 'wyłącza mikrofon'], ['zamknij', 'wraca do listy']] },
];

// Krótki opis wykonanej akcji, wyświetlany dużymi literami.
export function describe(a) {
  const num = n => String(n).replace('.', ',');
  const units = { s: ['s', 's', 's'], line: ['linijkę', 'linijki', 'linijek'], sentence: ['zdanie', 'zdania', 'zdań'], para: ['akapit', 'akapity', 'akapitów'], word: ['słowo', 'słowa', 'słów'], screen: ['ekran', 'ekrany', 'ekranów'], section: ['sekcję', 'sekcje', 'sekcji'] };
  switch (a.type) {
    case 'start': return a.delay ? `Start za ${num(a.delay)} s` : 'Start';
    case 'stop': return a.delay ? `Stop za ${num(a.delay)} s` : a.hold ? `Pauza ${num(a.hold)} s` : 'Stop';
    case 'move': { const amt = a.amount ?? 5, u = units[a.unit ?? 's']; return `${a.dir < 0 ? 'Cofam o' : 'Przewijam o'} ${num(amt)} ${plural(amt, ...u)}`; }
    case 'goto': return a.target === 'begin' ? 'Od początku' : a.target === 'end' ? 'Koniec tekstu' : a.n ? `Sekcja ${a.n}` : { sentence: 'Od początku zdania', para: 'Od początku akapitu', section: 'Od początku sekcji' }[a.target];
    case 'find': return `Szukam: ${a.words.join(' ')}`;
    case 'speed': return a.mode === 'set' ? `Tempo ${num(a.value)}` : a.mode === 'reset' ? 'Zwykłe tempo' : (a.mode === 'mul' ? a.value > 1 : a.value > 0) ? 'Szybciej' : 'Wolniej';
    case 'fit': return `Dopasowuję do ${a.seconds >= 60 ? `${num(+(a.seconds / 60).toFixed(1))} min` : `${num(a.seconds)} s`}`;
    case 'font': return a.mode === 'set' ? `Litery ${a.value}` : a.value > 1 ? 'Większe litery' : 'Mniejsze litery';
    case 'scroll': return a.mode === 'voice' ? 'Śledzę głos' : 'Stałe tempo';
    case 'mirror': return a.on === false ? 'Bez lustra' : 'Lustro';
    case 'light': return a.dir > 0 ? 'Jaśniej' : 'Ciemniej';
    case 'record': return a.on ? 'Nagrywam' : 'Koniec nagrania';
    case 'camera': return { flip: 'Zmieniam kamerę', front: 'Przednia kamera', back: 'Tylna kamera', on: 'Kamera włączona', off: 'Kamera wyłączona' }[a.mode];
    case 'mark': return a.label;
    case 'script': return a.dir > 0 ? 'Następny tekst' : 'Poprzedni tekst';
    case 'mute': return 'Mikrofon wyłączony';
    case 'cancel': return 'Anulowane';
    case 'ui': return { time: '', help: 'Komendy', hide: '', show: '', close: 'Zamykam' }[a.what];
    default: return '';
  }
}
