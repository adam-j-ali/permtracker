#!/usr/bin/env python3
"""The rendered-text audit: the garbled sentences it must report, and the text it must leave alone.

Run:  python3 scripts/test_audit_glued_text.py
"""
from __future__ import annotations

import sys

import audit_glued_text as a

failed = 0


def check(name: str, got: object, want: object) -> None:
    global failed
    ok = got == want
    failed += 0 if ok else 1
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f"\n       got  {got!r}\n       want {want!r}"))


def count(markup: str) -> int:
    return len(a.garbled_phrases(markup))


print("a row label dropped into a sentence is reported")
# The exact sentence the I-765 page served on Nov 28 2026.
check(
    "the I-765 page's sentence",
    count("<p>USCIS decided half its with a pending i-485 I-765s within 6.4 months in FY2026 Q3</p>") > 0,
    True,
)
check("a lowercased form name alone", count("<p>File the i-765 with it.</p>"), 1)
check("a lowercased N-400", count("<p>Most n-400s are decided in a year.</p>"), 1)
check("its before a label", count("<p>USCIS decided half its every other basis I-485s.</p>"), 1)

print("ordinary text and addresses pass")
check(
    "the fixed sentence",
    count("<p>USCIS decided half its I-765s filed with a pending I-485 within 6.4 months in FY2026 Q3, its median.</p>"),
    0,
)
check("employment-based I-485s", count("<p>USCIS decided half its employment-based I-485s within 9 months.</p>"), 0)
check("an address in a link", count('<a href="/uscis-processing-times/i-485">The I-485 page</a>'), 0)
check("an address printed as text", count("<p>permtracker.app/uscis-processing-times/i-765</p>"), 0)
check("an anchor", count("<p>See #i-485 below.</p>"), 0)
check("a word ending in i or n", count("<p>A mini-100 and an in-200 are not forms.</p>"), 0)
check("the form written properly", count("<p>The I-485, the I-765 and the N-400.</p>"), 0)

print("a value that never reached the page is reported")
check("NaN days", count("<p>Decided in NaN days.</p>"), 1)
check("Infinity days", count("<p>Decided in Infinity days.</p>"), 1)
check("Infinity alone beside a capitalised label", count("<p><b>Infinity</b> Median days</p>"), 1)
check("a company named Infinity", count("<ul><li>AC Infinity Construction LLC</li> <li>Infinity Labs</li> <li>B&amp;B Infinity LLC</li></ul>"), 0)
check("an object printed whole", count("<p>Filed [object Object].</p>"), 1)
check("undefined", count("<p>Employer: undefined</p>"), 1)
check("a failed read is not a garbled phrase", count("<p>The queue couldn\u2019t be read just now.</p>"), 0)
check("a failed read is counted apart", a.failed_reads("<p>The queue couldn\u2019t be read just now.</p>"), 1)
check("ordinary words around them pass", count("<p>Undefinedness aside, a nanny and an infinite list.</p>"), 0)

print("the glued-pair check still finds glue")
check("two paragraphs touching", len(a.glued_pairs("<p>Blog</p><p>Tutorials</p>")), 1)

if failed:
    print(f"\n{failed} FAILED")
    sys.exit(1)
print("\nall passed")
