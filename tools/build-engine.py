#!/usr/bin/env python3
"""Składa pliki silnika mowy dla aplikacji.

Wejście (pobrane osobno, licencja Apache-2.0):
  --vosk   dist/ z pakietu npm @lichess-org/vosk-browser@0.0.3 (WebAssembly Vosk)
  --model  rozpakowany vosk-model-small-pl-0.22

Wyjście: engine/vosk-core.js, engine/vosk.wasm, engine/model/*.json

Z modelu wycinamy duży ogólny model języka (Gr.fst, 39 MB). Aplikacja i tak podaje
własny słownik (komendy + tekst skryptu + popularne słowa), więc potrzebna jest
tylko tabela wyrazów, którą Vosk czyta z tego samego pliku.
"""
import argparse, base64, hashlib, json, os, re, shutil, struct, zlib

ap = argparse.ArgumentParser()
ap.add_argument('--vosk', required=True); ap.add_argument('--model', required=True); ap.add_argument('--out', required=True)
a = ap.parse_args()
os.makedirs(a.out + '/model', exist_ok=True)

# --- 1. rdzeń WebAssembly bez klasy robotnika z oryginalnego pakietu
src = open(a.vosk + '/vosk.worker.js', encoding='utf8').read()
start = src.index('// src/gen/vosk.js'); end = src.index('// src/vosk.interfaces.ts')
core = src[:start] + src[start:end]
name = re.search(r'var (vosk_default) = LoadVosk;', core).group(1)
open(a.out + '/vosk-core.js', 'w', encoding='utf8').write(
    '// Vosk (Apache-2.0) skompilowany do WebAssembly, z pakietu @lichess-org/vosk-browser 0.0.3.\n'
    '// Plik wygenerowany przez tools/build-engine.py, nie edytuj ręcznie.\n' + core + f'\nexport default {name};\n')
shutil.copy(a.vosk + '/vosk.wasm', a.out + '/vosk.wasm')

# --- 2. Gr.fst -> pusty automat z tabelą wyrazów
b = open(a.model + '/graph/Gr.fst', 'rb').read()
def rs(o):
    n = struct.unpack_from('<i', b, o)[0]; return b[o+4:o+4+n], o+4+n
o = 4; _, o = rs(o); _, o = rs(o); o += 8 + 32
def table(o):
    s = o; o += 4; _, o = rs(o); _, size = struct.unpack_from('<qq', b, o); o += 16; words = []
    for _ in range(size):
        w, o = rs(o); o += 8; words.append(w.decode('utf8'))
    return b[s:o], o, words
_, o, _ = table(o); osym, o, words = table(o)
st = lambda s: struct.pack('<i', len(s)) + s
gr = (struct.pack('<i', 2125659606) + st(b'vector') + st(b'standard') + struct.pack('<ii', 2, 2)
      + struct.pack('<Qqqq', 3, 0, 1, 0) + osym + struct.pack('<f', 0.0) + struct.pack('<q', 0))

# --- 3. pliki modelu jako JSON: tablica, jeden rekord na linię, dane w base64
#     (serwisy ze stronami podają JSON, a plików .bin często nie); grafy mają wiele powtórzeń, więc są też ścieśnione
packs = {
    'akustyka': ['am/final.mdl'],
    'glos': ['ivector/final.ie', 'ivector/final.dubm', 'ivector/final.mat', 'ivector/global_cmvn.stats', 'ivector/online_cmvn.conf', 'ivector/splice.conf', 'conf/model.conf', 'conf/mfcc.conf'],
    'wymowa': ['graph/HCLr.fst', 'graph/disambig_tid.int', 'graph/phones/word_boundary.int', 'graph/Gr.fst'],
}
STEP = 1572864  # podzielne przez 3: kawałki base64 bez dopełnienia
man = {'model': 'vosk-model-small-pl-0.22', 'licencja': 'Apache-2.0', 'packs': []}
for pname, files in packs.items():
    rows = []
    for f in files:
        d = gr if f == 'graph/Gr.fst' else open(f'{a.model}/{f}', 'rb').read()
        flat = f.endswith('.fst')
        z = zlib.compress(d, 9) if flat else d
        for o in range(0, max(1, len(z)), STEP):
            rows.append({'plik': f, 'bajty': len(d), **({'deflate': True} if flat else {}), 'dane': base64.b64encode(z[o:o + STEP]).decode()})
    out = ('[\n' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + '\n]\n').encode()
    fn = f'{pname}.json'
    open(f'{a.out}/model/{fn}', 'wb').write(out)
    man['packs'].append({'file': fn, 'bytes': len(out), 'sha256': hashlib.sha256(out).hexdigest()})
json.dump(man, open(a.out + '/model/manifest.json', 'w'), indent=1)
print(json.dumps(man, indent=1)); print('wyrazów:', len(words))
open(a.out + '/../tools/slowa-modelu.txt', 'w', encoding='utf8').write('\n'.join(sorted(words)))
