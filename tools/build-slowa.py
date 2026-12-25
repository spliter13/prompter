#!/usr/bin/env python3
"""Lista najczęstszych polskich słów, które zna model mowy.

Silnik dostaje je obok komend i tekstu promptera. Dzięki nim zwykła mowa
"wpada" w zwykłe słowa, a nie w komendy, i prompter nie reaguje przypadkiem.

    pip install wordfreq
    python3 tools/build-slowa.py --out engine/slowa.txt
"""
import argparse, pathlib, re
from wordfreq import top_n_list

a = argparse.ArgumentParser()
a.add_argument('--vocab', default=str(pathlib.Path(__file__).with_name('slowa-modelu.txt')))
a.add_argument('--out', required=True)
a.add_argument('--n', type=int, default=8000)
a = a.parse_args()
known = set(pathlib.Path(a.vocab).read_text(encoding='utf8').split('\n'))
words = [w for w in top_n_list('pl', 40000) if w in known and re.fullmatch(r'[a-ząćęłńóśźż]+', w)][:a.n]
pathlib.Path(a.out).write_text('\n'.join(words) + '\n', encoding='utf8')
print(len(words), 'słów,', pathlib.Path(a.out).stat().st_size // 1024, 'KB, ostatnie:', words[-3:])
