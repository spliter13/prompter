// Polskie liczebniki: ze słów na liczby i z liczb na słowa.

const FOLD = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
export const fold = s => s.toLowerCase().replace(/[ąćęłńóśźż]/g, c => FOLD[c]);

const VALUE = {};
const put = (n, forms) => forms.split(' ').forEach(f => { VALUE[f] = n; });
put(0, 'zero');
put(1, 'jeden jedna jedno jednej jednego jednym');
put(2, 'dwa dwie dwoch dwom dwiema');
put(3, 'trzy trzech trzem');
put(4, 'cztery czterech czterem');
put(5, 'piec pieciu');
put(6, 'szesc szesciu');
put(7, 'siedem siedmiu');
put(8, 'osiem osmiu');
put(9, 'dziewiec dziewieciu');
put(10, 'dziesiec dziesieciu');
put(11, 'jedenascie jedenastu');
put(12, 'dwanascie dwunastu');
put(13, 'trzynascie trzynastu');
put(14, 'czternascie czternastu');
put(15, 'pietnascie pietnastu');
put(16, 'szesnascie szesnastu');
put(17, 'siedemnascie siedemnastu');
put(18, 'osiemnascie osiemnastu');
put(19, 'dziewietnascie dziewietnastu');
put(20, 'dwadziescia dwudziestu');
put(30, 'trzydziesci trzydziestu');
put(40, 'czterdziesci czterdziestu');
put(50, 'piecdziesiat piecdziesieciu');
put(60, 'szescdziesiat szescdziesieciu');
put(70, 'siedemdziesiat siedemdziesieciu');
put(80, 'osiemdziesiat osiemdziesieciu');
put(90, 'dziewiecdziesiat dziewiecdziesieciu');
put(100, 'sto stu');
put(200, 'dwiescie dwustu');
put(300, 'trzysta trzystu');
put(400, 'czterysta czterystu');
put(500, 'piecset pieciuset');
put(600, 'szescset szesciuset');
put(700, 'siedemset siedmiuset');
put(800, 'osiemset osmiuset');
put(900, 'dziewiecset dziewieciuset');

const SPECIAL = { pol: 0.5, poltora: 1.5, poltorej: 1.5, kilka: 3, pare: 3 };
const ORDINAL = [
  [1, /^pierwsz(y|a|e|ej|ego|ym)$/], [2, /^drug(i|a|ie|iej|iego|im)$/], [3, /^trzeci(a|e|ej|ego|m)?$/],
  [4, /^czwart(y|a|e|ej|ego|ym)$/], [5, /^piat(y|a|e|ej|ego|ym)$/], [6, /^szost(y|a|e|ej|ego|ym)$/],
  [7, /^siodm(y|a|e|ej|ego|ym)$/], [8, /^osm(y|a|e|ej|ego|ym)$/], [9, /^dziewiat(y|a|e|ej|ego|ym)$/],
  [10, /^dziesiat(y|a|e|ej|ego|ym)$/],
];
export const ordinal = w => (ORDINAL.find(([, re]) => re.test(w)) || [])[0];

// Zamienia liczebniki w ciągu słów (bez polskich znaków) na cyfry: "piec sekund" -> "5 sekund".
export function digitize(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length;) {
    const t = tokens[i];
    if (/^\d+([.,]\d+)?$/.test(t)) { out.push(t.replace(',', '.')); i++; continue; }
    if (t in SPECIAL) { out.push(String(SPECIAL[t])); i++; continue; }
    if (!(t in VALUE)) { out.push(t); i++; continue; }
    let sum = 0, last = Infinity, j = i;
    while (j < tokens.length && tokens[j] in VALUE) {
      const v = VALUE[tokens[j]], size = v >= 100 ? 3 : v >= 20 ? 2 : 1;
      if (size >= last) break; // "piec trzy" to dwie osobne liczby
      sum += v; last = v >= 10 && v < 20 ? 0 : size; j++;
    }
    if (tokens[j] === 'i' && tokens[j + 1] === 'pol') { sum += 0.5; j += 2; } // "dwie i pół minuty"
    out.push(String(sum)); i = j;
  }
  return out;
}

const ONES = ['zero', 'jeden', 'dwa', 'trzy', 'cztery', 'pięć', 'sześć', 'siedem', 'osiem', 'dziewięć', 'dziesięć', 'jedenaście', 'dwanaście', 'trzynaście', 'czternaście', 'piętnaście', 'szesnaście', 'siedemnaście', 'osiemnaście', 'dziewiętnaście'];
const TENS = ['', '', 'dwadzieścia', 'trzydzieści', 'czterdzieści', 'pięćdziesiąt', 'sześćdziesiąt', 'siedemdziesiąt', 'osiemdziesiąt', 'dziewięćdziesiąt'];
const HUND = ['', 'sto', 'dwieście', 'trzysta', 'czterysta', 'pięćset', 'sześćset', 'siedemset', 'osiemset', 'dziewięćset'];

// Odmiana przez liczbę: plural(5, 'sekunda', 'sekundy', 'sekund')
export function plural(n, one, few, many) {
  if (n === 1) return one;
  if (!Number.isInteger(n)) return few;
  const d = n % 10, h = n % 100;
  return d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? few : many;
}

function below1000(n) {
  const w = [];
  if (n >= 100) { w.push(HUND[Math.floor(n / 100)]); n %= 100; }
  if (n >= 20) { w.push(TENS[Math.floor(n / 10)]); n %= 10; }
  if (n > 0) w.push(ONES[n]);
  return w;
}

export function numberToWords(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return ['zero'];
  const w = [], groups = [[1e9, 'miliard', 'miliardy', 'miliardów'], [1e6, 'milion', 'miliony', 'milionów'], [1000, 'tysiąc', 'tysiące', 'tysięcy']];
  for (const [size, ...forms] of groups) {
    const g = Math.floor(n / size);
    if (g) { if (g > 1) w.push(...below1000(g % 1000)); w.push(plural(g, ...forms)); n %= size; }
  }
  return w.concat(below1000(n));
}

const ORD_ONES = ['', 'pierwszego', 'drugiego', 'trzeciego', 'czwartego', 'piątego', 'szóstego', 'siódmego', 'ósmego', 'dziewiątego', 'dziesiątego', 'jedenastego', 'dwunastego', 'trzynastego', 'czternastego', 'piętnastego', 'szesnastego', 'siedemnastego', 'osiemnastego', 'dziewiętnastego'];
const ORD_TENS = ['', '', 'dwudziestego', 'trzydziestego', 'czterdziestego', 'pięćdziesiątego', 'sześćdziesiątego', 'siedemdziesiątego', 'osiemdziesiątego', 'dziewięćdziesiątego'];

// "2026" czytane jako rok: dwa tysiące dwudziestego szóstego
export function yearToWords(n) {
  const rest = n % 100, base = n - rest;
  if (!rest) return numberToWords(n);
  const tail = rest < 20 ? [ORD_ONES[rest]] : [ORD_TENS[Math.floor(rest / 10)], ORD_ONES[rest % 10]].filter(Boolean);
  return numberToWords(base).concat(tail);
}
