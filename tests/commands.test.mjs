import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseCommand, findWake, commandPhrases, describe, HELP, tokenize } from '../js/commands.js';
import { digitize, numberToWords, yearToWords } from '../js/numbers.js';

const one = t => { const r = parseCommand(t); return r.actions.length === 1 ? r.actions[0] : r.actions; };
const cases = [
  ['start za pięć sekund', { type: 'start', delay: 5 }],
  ['startuj za 5 sekund', { type: 'start', delay: 5 }],
  ['startu i za pięć sekund', { type: 'start', delay: 5 }],
  ['startuje za trzy sekundy', { type: 'start', delay: 3 }],
  ['start za chwilę', { type: 'start', delay: 3 }],
  ['start za pół minuty', { type: 'start', delay: 30 }],
  ['za dziesięć sekund start', { type: 'start', delay: 10 }],
  ['start', { type: 'start' }], ['dalej', { type: 'start' }], ['wznów', { type: 'start' }], ['zacznij', { type: 'start' }],
  ['stop', { type: 'stop' }], ['zatrzymaj się', { type: 'stop' }], ['pauza', { type: 'stop' }],
  ['pauza na dziesięć sekund', { type: 'stop', hold: 10 }], ['poczekaj 3 sekundy', { type: 'stop', hold: 3 }],
  ['stop za pięć sekund', { type: 'stop', delay: 5 }],
  ['przewiń wyżej o pięć sekund', { type: 'move', dir: -1, amount: 5, unit: 's' }],
  ['przewiń wyżej o 5 sekund', { type: 'move', dir: -1, amount: 5, unit: 's' }],
  ['przewiń do góry o dwadzieścia pięć sekund', { type: 'move', dir: -1, amount: 25, unit: 's' }],
  ['przewiń o pięć sekund do tyłu', { type: 'move', dir: -1, amount: 5, unit: 's' }],
  ['cofnij o dziesięć sekund', { type: 'move', dir: -1, amount: 10, unit: 's' }],
  ['cofnij się o minutę', { type: 'move', dir: -1, amount: 60, unit: 's' }],
  ['cofnij o dwie linijki', { type: 'move', dir: -1, amount: 2, unit: 'line' }],
  ['cofnij o zdanie', { type: 'move', dir: -1, amount: 1, unit: 'sentence' }],
  ['cofnij pięć', { type: 'move', dir: -1, amount: 5, unit: 's' }],
  ['przewiń niżej o trzy linijki', { type: 'move', dir: 1, amount: 3, unit: 'line' }],
  ['przewiń w dół o dwa akapity', { type: 'move', dir: 1, amount: 2, unit: 'para' }],
  ['przewiń dalej o pięć sekund', { type: 'move', dir: 1, amount: 5, unit: 's' }],
  ['pomiń zdanie', { type: 'move', dir: 1, amount: 1, unit: 'sentence' }],
  ['przewiń wyżej', { type: 'move', dir: -1 }], ['cofnij', { type: 'move', dir: -1 }], ['niżej', { type: 'move', dir: 1 }],
  ['od początku', { type: 'goto', target: 'begin', play: false }],
  ['zacznij od początku', { type: 'goto', target: 'begin', play: true }],
  ['wróć na początek', { type: 'goto', target: 'begin' }],
  ['powtórz zdanie', { type: 'goto', target: 'sentence' }], ['powtórz ostatnie zdanie', { type: 'goto', target: 'sentence' }], ['jeszcze raz', { type: 'goto', target: 'sentence' }],
  ['początek akapitu', { type: 'goto', target: 'para' }], ['powtórz ostatnie pięć sekund', { type: 'move', dir: -1, amount: 5, unit: 's' }],
  ['następny akapit', { type: 'move', dir: 1, amount: 1, unit: 'para' }], ['poprzednia sekcja', { type: 'move', dir: -1, amount: 1, unit: 'section' }],
  ['sekcja druga', { type: 'goto', target: 'section', n: 2 }], ['przejdź do sekcji trzeciej', { type: 'goto', target: 'section', n: 3 }], ['część 4', { type: 'goto', target: 'section', n: 4 }],
  ['szybciej', { type: 'speed', mode: 'mul', value: 1.1 }], ['trochę wolniej', { type: 'speed', mode: 'mul', value: 0.95 }], ['dużo szybciej', { type: 'speed', mode: 'mul', value: 1.25 }],
  ['tempo sto trzydzieści', { type: 'speed', mode: 'set', value: 130 }], ['szybciej o dziesięć', { type: 'speed', mode: 'add', value: 10 }], ['wolniej o dwadzieścia procent', { type: 'speed', mode: 'mul', value: 0.8 }],
  ['masz dwie minuty', { type: 'fit', seconds: 120 }], ['zmieść się w 90 sekund', { type: 'fit', seconds: 90 }],
  ['większe litery', { type: 'font', mode: 'mul', value: 1.12 }], ['litery sześćdziesiąt', { type: 'font', mode: 'set', value: 60 }],
  ['śledź głos', { type: 'scroll', mode: 'voice' }], ['wyłącz śledzenie', { type: 'scroll', mode: 'auto' }], ['stałe tempo', { type: 'scroll', mode: 'auto' }], ['podążaj za mną', { type: 'scroll', mode: 'voice' }],
  ['lustro', { type: 'mirror', on: null }], ['wyłącz lustro', { type: 'mirror', on: false }],
  ['nagrywaj', { type: 'record', on: true }], ['nagrywa i', { type: 'record', on: true }], ['stop nagrywania', { type: 'record', on: false }], ['zatrzymaj nagrywanie', { type: 'record', on: false }], ['przełącz kamerę', { type: 'camera', mode: 'flip' }],
  ['dubel', { type: 'mark', label: 'Dubel' }], ['ile zostało', { type: 'ui', what: 'time' }], ['pokaż komendy', { type: 'ui', what: 'help' }], ['nie słuchaj', { type: 'mute' }], ['anuluj', { type: 'cancel' }], ['następny tekst', { type: 'script', dir: 1 }],
  ['znajdź przebieg', { type: 'find', words: ['przebieg'] }], ['przejdź do jazda próbna', { type: 'find', words: ['jazda', 'probna'] }],
];
test('pojedyncze komendy', () => { for (const [t, want] of cases) assert.deepEqual(one(t), want, t); });
test('typowe przesłyszenia w szumie', () => {
  assert.deepEqual(one('sto'), { type: 'stop' }); assert.deepEqual(one('o początku'), { type: 'goto', target: 'begin', play: false });
  assert.deepEqual(one('o dziesięć sekund'), { type: 'move', dir: -1, amount: 10, unit: 's' }); assert.deepEqual(one('koniec'), { type: 'goto', target: 'end' });
  assert.deepEqual(one('koniec nagrywania'), { type: 'record', on: false });
});
test('łączone komendy', () => {
  assert.deepEqual(parseCommand('cofnij o dziesięć sekund i startuj za trzy sekundy').actions, [{ type: 'move', dir: -1, amount: 10, unit: 's' }, { type: 'start', delay: 3 }]);
  assert.deepEqual(parseCommand('od początku a potem start za pięć sekund').actions, [{ type: 'goto', target: 'begin', play: false }, { type: 'start', delay: 5 }]);
  assert.deepEqual(parseCommand('stop i większe litery').actions.map(a => a.type), ['stop', 'font']);
});
test('zwykła mowa nie jest komendą', () => { for (const t of ['w sklepie były trzy sztuki', 'sieci komórkowej podniósł ceny', 'dzwonił dzisiaj rano', 'jest bardzo miły']) assert.equal(parseCommand(t).actions.length, 0, t); });
test('słowo wywołania', () => {
  assert.equal(findWake(['Operator', 'stop'], 'operator'), 0);
  assert.equal(findWake(['no', 'operatorze', 'stop'], 'operator'), 1);
  assert.equal(findWake(['operacja', 'trwała'], 'operator'), -1);
  assert.equal(findWake(['operatorze'], 'operator', true), -1);
  assert.equal(findWake(['Promter,', 'stop'], 'prompter'), 0);
  assert.equal(findWake(['premier', 'powiedział'], 'prompter'), -1);
});
test('liczebniki', () => {
  const d = s => digitize(tokenize(s)).join(' ');
  assert.equal(d('dwadzieścia pięć sekund'), '25 sekund'); assert.equal(d('sto trzydzieści'), '130'); assert.equal(d('półtorej minuty'), '1.5 minuty'); assert.equal(d('dwie i pół minuty'), '2.5 minuty'); assert.equal(d('1,5 minuty'), '1.5 minuty');
  assert.equal(numberToWords(2026).join(' '), 'dwa tysiące dwadzieścia sześć'); assert.equal(yearToWords(2026).join(' '), 'dwa tysiące dwudziestego szóstego'); assert.equal(numberToWords(1000).join(' '), 'tysiąc'); assert.equal(numberToWords(125000).join(' '), 'sto dwadzieścia pięć tysięcy');
});
test('każda fraza dla silnika i każda pozycja ściągi jest rozumiana', () => {
  const bad = [];
  for (const p of commandPhrases()) { const r = parseCommand(p); if ((!r.actions.length || r.rest) && !['znajdź', 'przejdź do'].includes(p)) bad.push(p + ' -> ' + JSON.stringify(r)); }
  for (const g of HELP) for (const [p] of g.items) { const r = parseCommand(p); if (!r.actions.length || r.rest) bad.push('ściąga: ' + p); for (const a of r.actions) assert.equal(typeof describe(a), 'string'); }
  assert.deepEqual(bad, []);
});
const V = new URL('../tools/slowa-modelu.txt', import.meta.url);
test('silnik zna wszystkie słowa komend', { skip: !fs.existsSync(V) }, () => {
  const v = new Set(fs.readFileSync(V, 'utf8').split('\n'));
  assert.deepEqual([...new Set(commandPhrases().flatMap(p => p.split(' ')).filter(w => !v.has(w)))], []);
});
