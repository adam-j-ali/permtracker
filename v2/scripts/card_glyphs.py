"""The outlines and widths of the card faces' printable ASCII, from public/fonts into src/lib/cardGlyphs.json.

A social card's name is drawn from these (src/lib/cardKit.tsx linePaths), so nothing looks for a font when a card is
asked for. Run by hand when a font file changes: python3 scripts/card_glyphs.py (needs fontTools).
"""

from __future__ import annotations

import json
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FACES = {"heading": "space-grotesk-700.ttf", "text": "inter-700.ttf"}
ASCII = range(0x20, 0x7F)


def face(file: str) -> dict:
    font = TTFont(ROOT / "public" / "fonts" / file)
    glyphs, cmap, hhea = font.getGlyphSet(), font.getBestCmap(), font["hhea"]

    def outline(code: int) -> str:
        pen = SVGPathPen(glyphs, ntos=lambda n: str(round(n)))
        glyphs[cmap[code]].draw(pen)
        return pen.getCommands()

    return {
        "unitsPerEm": font["head"].unitsPerEm,
        "ascent": hhea.ascent,
        "descent": hhea.descent,
        "advance": [glyphs[cmap[c]].width for c in ASCII],
        "path": [outline(c) for c in ASCII],
    }


if __name__ == "__main__":
    out = ROOT / "src" / "lib" / "cardGlyphs.json"
    out.write_text(json.dumps({name: face(file) for name, file in FACES.items()}, separators=(",", ":")) + "\n")
    print(f"{out.relative_to(ROOT)}: {out.stat().st_size:,} bytes")
