import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScript, spokenForms, syllables, readingSeconds, wordAt, clock, WORD_WEIGHT } from '../js/script.js';

test('znaczniki', () => {
  const s = parseScript('# Wstęp\nCześć! To jest *ważne* zdanie [uśmiech].\nDruga linia – z myślnikiem.\n\n[pauza 3]\nNowy akapit, 50% taniej.\n\n[stop]\n# Koniec\nPa.');
  assert.deepEqual(s.sections.map(x => x.title), ['Wstęp', 'Koniec']);
  assert.deepEqual(s.marks.map(m => [m.type, m.seconds]), [['pause', 3], ['stop', undefined]]);
  assert.equal(s.words.filter(w => w.emph).map(w => w.text).join(), 'ważne');
  assert.equal(s.words.find(w => w.text.startsWith('linia')).text, 'linia –');
  assert.ok(!s.words.some(w => /uśmiech/.test(w.text)));
  assert.deepEqual(s.words.find(w => w.text === '50%').forms, ['pięćdziesiąt', 'procent']);
  assert.equal(s.words[s.marks[1].word].text, 'Pa.');
});
test('wymowa liczb i skrótów', () => {
  assert.deepEqual(spokenForms('np.'), ['na', 'przykład']);
  assert.deepEqual(spokenForms('2026', 'roku'), ['dwa', 'tysiące', 'dwudziestego', 'szóstego']);
  assert.deepEqual(spokenForms('1500'), ['tysiąc', 'pięćset']);
  assert.deepEqual(spokenForms('3,5'), ['trzy', 'i', 'pół']);
  assert.deepEqual(spokenForms('biało-czerwony,'), ['biało', 'czerwony']);
  assert.deepEqual(spokenForms('„Cześć!”'), ['cześć']);
  assert.deepEqual(spokenForms('km/h'), ['kilometrów', 'na', 'godzinę']);
});
test('zdania i skróty', () => {
  const s = parseScript('Weźmy np. auto z 2015 r. i zobaczmy. Drugie zdanie? Tak!');
  assert.equal(new Set(s.words.map(w => w.sentence)).size, 3);
});
test('sylaby', () => { for (const [w, n] of [['nie', 1], ['auto', 2], ['historia', 3], ['samochodu', 4], ['w', 0.5], ['źdźbło', 1]]) assert.equal(syllables(w), n, w); });
test('czas czytania zgadza się z tempem dla zwykłego tekstu', () => {
  const t = 'Dobre wideo zaczyna się od światła. Stań przodem do okna, a nie tyłem, bo wtedy twarz będzie jasna i wyraźna. Drugi krok to dźwięk. Nawet najlepszy obraz nie pomoże, jeśli widz nie rozumie, co mówisz. Podepnij mały mikrofon albo podejdź bliżej do telefonu. Trzecia sprawa to kontakt wzrokowy. Patrz w obiektyw, nie w ekran, i mów tak, jakbyś opowiadał o tym znajomemu przy kawie. Na koniec zostaw widzowi jedną prostą rzecz do zrobienia, na przykład pytanie, na które może odpowiedzieć w komentarzu.';
  const s = parseScript(t), exp = s.words.length / 130 * 60, got = readingSeconds(s, 130);
  assert.ok(Math.abs(got / exp - 1) < 0.08, `${got.toFixed(1)} s zamiast ${exp.toFixed(1)} s, średnia waga ${(s.total / s.words.length).toFixed(2)} (stała ${WORD_WEIGHT})`);
});
test('pozycja i zegar', () => { const s = parseScript('raz dwa trzy cztery'); assert.equal(wordAt(s.P, 0), 0); assert.equal(wordAt(s.P, s.P[2]), 2); assert.equal(wordAt(s.P, 999), 3); assert.equal(clock(65), '1:05'); assert.equal(clock(3700), '1:01:40'); });
test('pusty tekst', () => { const s = parseScript(''); assert.equal(s.words.length, 0); assert.equal(s.total, 0); });
