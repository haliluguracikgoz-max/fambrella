"""Makes the fonts in public/fonts:  python tool/fonts.py <folder with the TTF files> public/fonts

Needs fonttools and brotli. The folder holds Figtree.ttf (the variable file from Google Fonts), IBMPlexSansArabic-Regular.ttf
and IBMPlexSansArabic-SemiBold.ttf.

Figtree: one variable file, weight 400 to 700, Latin only.
IBM Plex Sans Arabic: two weights, Arabic letters and the punctuation used around them. Its licence reserves the name "Plex"
for the original, so the cut-down files carry another internal name.
"""

import io
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)

LATIN = list(range(0x20, 0x7F)) + list(range(0xA0, 0x180)) + [
    0x1E9E, 0x0218, 0x0219, 0x021A, 0x021B, 0x2009, 0x200A, 0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E,
    0x2022, 0x2026, 0x202F, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x00D7, 0xFFFD]
ARABIC = list(range(0x600, 0x700)) + list(range(0xFB50, 0xFE00)) + list(range(0xFE70, 0xFF00)) + [
    0x20, 0x21, 0x22, 0x25, 0x28, 0x29, 0x2A, 0x2B, 0x2C, 0x2D, 0x2E, 0x2F, 0x3A, 0x3B, 0x3F, 0x5B, 0x5D, 0xA0, 0xAB, 0xB7, 0xBB,
    0x2010, 0x2011, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2039, 0x203A, 0x200C, 0x200D, 0x200E, 0x200F]


def cut(font, codes, features, path, name=None):
    o = subset.Options()
    o.layout_features = features
    o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    o.notdef_outline = True
    o.hinting = False
    o.flavor = 'woff2'
    o.drop_tables += ['DSIG', 'MVAR'] if 'fvar' not in font else ['DSIG']
    s = subset.Subsetter(o)
    s.populate(unicodes=codes)
    s.subset(font)
    if name:
        n = font['name']
        for rec in list(n.names):
            if rec.nameID in (1, 3, 4, 6, 16, 17, 21, 22, 25):
                n.setName(name.replace(' ', '') if rec.nameID == 6 else name, rec.nameID, rec.platformID, rec.platEncID, rec.langID)
    font.flavor = 'woff2'
    font.save(path)
    print(os.path.basename(path), os.path.getsize(path), 'bytes', len(font.getGlyphOrder()), 'glyphs')


figtree = instancer.instantiateVariableFont(TTFont(os.path.join(src, 'Figtree.ttf')), {'wght': (400, 400, 700)})
buffer = io.BytesIO()
figtree.save(buffer)
buffer.seek(0)
cut(TTFont(buffer), LATIN, ['ccmp', 'kern', 'locl', 'mark', 'mkmk', 'tnum', 'pnum', 'case', 'rvrn'], os.path.join(out, 'figtree.woff2'))
for style, weight in (('Regular', 400), ('SemiBold', 600)):
    arabic = TTFont(os.path.join(src, f'IBMPlexSansArabic-{style}.ttf'))
    cut(arabic, ARABIC, ['ccmp', 'kern', 'locl', 'mark', 'mkmk', 'init', 'medi', 'fina', 'isol', 'rlig', 'liga', 'calt'], os.path.join(out, f'arabic-{weight}.woff2'), f'Fambrella Arabic {weight}')
