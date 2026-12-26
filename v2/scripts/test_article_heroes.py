#!/usr/bin/env python3
"""The header builder's end rules, on drawn pictures (no capture needed).

    python3 scripts/test_article_heroes.py

drop_orphan_end takes off a stray section rule a capture caught under a wide gap, and must leave a
box's own bottom edge alone: on Nov 1 2026 it cut the frame off the Cloudera chart.
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw  # noqa: E402

import make_article_heroes as m  # noqa: E402

FAILS: list[str] = []


def check(cond: bool, what: str) -> None:
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        FAILS.append(what)


PAPER = (250, 250, 250)
INK = (20, 20, 20)

lone = Image.new("RGB", (800, 600), PAPER)
d = ImageDraw.Draw(lone)
d.rectangle((40, 40, 760, 440), fill=(30, 30, 30))
d.rectangle((40, 520, 760, 522), fill=INK)
check(m.drop_orphan_end(lone).height < 520, "a lone rule under a wide gap is taken off")

# Shaped like the capture that lost its edge: a wide box whose 2px sides leave its inside rows reading
# blank, the chart well above a white band, and the bottom edge alone at the foot.
framed = Image.new("RGB", (1872, 600), PAPER)
d = ImageDraw.Draw(framed)
d.rectangle((60, 40, 1810, 560), fill=(255, 255, 255), outline=INK, width=2)
d.rectangle((100, 80, 1700, 440), fill=(30, 30, 30))
check(m.drop_orphan_end(framed).height == 600, "a framed box keeps its bottom edge")

# A table whose rows have only a bottom border (no side edges): each border hugs its row, so the last one is
# the table's own edge, never a section rule caught under a wide gap (Dec 13 2026: a changelog header lost its
# table's last row and border).
table = Image.new("RGB", (1600, 530), PAPER)
d = ImageDraw.Draw(table)
d.rectangle((40, 40, 900, 90), fill=INK)
for i in range(5):
    top = 150 + i * 80
    d.rectangle((40, top, 640, top + 20), fill=INK)
    d.rectangle((40, top + 46, 1560, top + 48), fill=INK)
check(m.drop_orphan_end(table).height == 530, "a table keeps its last row and its bottom border")

# Every header that is neither a photograph of a place nor a drawing made for its frame (a capture, a form, an app screen) is shown whole, so it's on the
# list the guide cards read. A run made with --only once left the list as it was, and 17 changelog headers were
# cropped on their cards (Dec 13 2026).
import json  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = json.loads(open(os.path.join(ROOT, "scripts", "article-heroes.json")).read())
listed = set(json.loads(open(os.path.join(ROOT, "src", "lib", "content", "whole-heroes.json")).read()))
missing = sorted(k for k, s in spec.items() if "photo" not in s and "drawing" not in s and f"/images/content/heroes/{k}.webp" not in listed)
check(not missing, f"every capture and form is listed as whole ({len(missing)} missing: {missing[:3]})")

print(f"\n{len(FAILS)} failed")
sys.exit(1 if FAILS else 0)
