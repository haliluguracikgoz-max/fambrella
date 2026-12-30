"""Gives the four static Figtree files their own names.

The files were cut from the variable font, whose default is Light, so all of them called
themselves "Figtree Light". Systems that register fonts by name (iOS, macOS, Windows) then
keep only one of the four. Glyphs and metrics are not touched. Safe to run again.

    python name_figtree.py
"""
from pathlib import Path

from fontTools.ttLib import TTFont

HERE = Path(__file__).parent
WEIGHTS = {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700}

for style, weight in WEIGHTS.items():
    path = HERE / f"Figtree-{style}.ttf"
    font = TTFont(path, recalcTimestamp=False)
    # Regular and Bold form the classic style-linked pair, the others are families of their own.
    linked = style in ("Regular", "Bold")
    names = {
        1: "Figtree" if linked else f"Figtree {style}",
        2: style if linked else "Regular",
        3: f"Figtree {style}; static",
        4: f"Figtree {style}",
        6: f"Figtree-{style}",
        16: None if linked else "Figtree",
        17: None if linked else style,
        25: None,
    }
    table = font["name"]
    for name_id, text in names.items():
        table.removeNames(nameID=name_id)
        if text:
            table.setName(text, name_id, 3, 1, 0x409)
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    # bit 5 is bold, bit 6 is regular
    os2.fsSelection = (os2.fsSelection & ~0b1100000) | (0b0100000 if style == "Bold" else 0b1000000)
    font["head"].macStyle = 1 if style == "Bold" else 0
    font.save(path)
    print(f"{path.name}: {names[4]}, {weight}")
