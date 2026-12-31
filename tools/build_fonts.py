#!/usr/bin/env python3
"""画面に出る固定の言葉だけを含む、小さな書体ファイルを作る。

    python3 tools/build_fonts.py      （要: pip install fonttools brotli）

入力は @fontsource の分割済み woff2（SIL Open Font License 1.1）。
src/copy.ts の文言を変えたら実行し直すこと。
"""
import io
import re
from pathlib import Path

from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
PKG = ROOT / 'node_modules/@fontsource'
OUT = ROOT / 'src/assets/fonts'


def wanted() -> set[str]:
    text = (ROOT / 'src/copy.ts').read_text(encoding='utf-8')
    text = re.sub(r'^\s*//.*$', '', text, flags=re.M)
    chars = {c for c in text if ord(c) > 0x20}
    return chars | set(' 　。、・ー「」？！：0123456789さんへ様くん君ちゃん殿まで文字')


def ranges(css: str):
    for block in re.findall(r'@font-face\s*{(.*?)}', css, flags=re.S):
        url = re.search(r'url\(\./(files/[^)]+\.woff2)\)', block)
        rng = re.search(r'unicode-range:\s*([^;]+);', block)
        if not url:
            continue
        codes = set()
        for part in (rng.group(1) if rng else 'U+0-10FFFF').split(','):
            a, _, b = part.strip().removeprefix('U+').partition('-')
            codes.update(range(int(a, 16), int(b or a, 16) + 1))
        yield url.group(1), codes


def build(package: str, weight: int, chars: set[str], out: str, features=('*',), rename: str | None = None):
    base = PKG / package
    css = (base / f'{weight}.css').read_text()
    left = {ord(c) for c in chars}
    parts = []
    for file, codes in ranges(css):
        take = left & codes
        if not take:
            continue
        font = TTFont(base / file)
        take &= set(font.getBestCmap())
        if not take:
            continue
        options = subset.Options()
        options.layout_features = list(features)
        options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
        options.notdef_outline = True
        options.hinting = False
        s = subset.Subsetter(options)
        s.populate(unicodes=take)
        s.subset(font)
        font.flavor = None
        buf = io.BytesIO()
        font.save(buf)
        parts.append(buf)
        left -= take
    if len(parts) == 1:
        parts[0].seek(0)
        font = TTFont(parts[0])
    else:
        import tempfile, os
        files = []
        for p in parts:
            f = tempfile.NamedTemporaryFile(suffix='.ttf', delete=False)
            f.write(p.getvalue())
            f.close()
            files.append(f.name)
        font = Merger().merge(files)
        for n in files:
            os.unlink(n)
    names = font['name']
    if rename:
        # 元の名前が予約されている書体（Reserved Font Name）は、文字を絞った版に同じ名前を付けられない
        for name_id, text in {1: rename, 3: f'{rename} 1.0', 4: rename, 6: rename.replace(' ', '') + '-Regular'}.items():
            names.removeNames(nameID=name_id)
            names.setName(text, name_id, 3, 1, 0x409)
    names.setName('This Font Software is licensed under the SIL Open Font License, Version 1.1.', 13, 3, 1, 0x409)
    names.setName('https://openfontlicense.org', 14, 3, 1, 0x409)
    font.flavor = 'woff2'
    OUT.mkdir(parents=True, exist_ok=True)
    font.save(OUT / out)
    missing = ''.join(sorted(chr(c) for c in left if chr(c).strip()))
    print(f'{out}: {(OUT / out).stat().st_size / 1024:.1f} KB, {len(font.getBestCmap())} 字' + (f', 収録なし: {missing}' if missing else ''))


if __name__ == '__main__':
    chars = wanted()
    build('shippori-mincho', 500, chars, 'mincho-500.woff2')
    build('shippori-mincho', 600, chars, 'mincho-600.woff2')
    latin = {c for c in chars if ord(c) < 0x100} | set('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
    build('marcellus', 400, latin, 'latin.woff2', features=('kern',), rename='NY Latin')
