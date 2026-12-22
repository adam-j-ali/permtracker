#!/usr/bin/env python3
"""A new policy item's own figure: what's matched, and what's left alone.

    python3 scripts/test_policy_figures.py
"""
from __future__ import annotations

import sys

import lib_policy_figures as pf

FAILS: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        FAILS.append(name)


FORMS = {"N-400", "I-485", "I-589", "I-765", "I-821"}
for title, want in (
    ("Naturalization Application Fee Adjustments", "N-400"),
    ("Participation of Organizations at Administrative Naturalization Ceremonies", None),
    ("Revocation of Naturalization Referrals", "N-400"),
    ("Affirmative Asylum Referrals Without Interview", "I-589"),
    ("Changes to Form I-485, Application To Register Permanent Residence", "I-485"),
    ("Termination of the Designation of Sudan for Temporary Protected Status", "I-821"),
    ("Labor Certification Process for Permanent Employment", "perm"),
    ("Office of Foreign Labor Certification Announces H-2A Labor Supply States", None),
    ("Visas: Visa Bond Program", None),
):
    got = pf.subject_of(title, FORMS)
    check(f"{title[:50]}", got == want, f"{got}")

row = {"fy": 2026, "quarter": 4, "pending": 1000, "median_months": 6.0}
one = pf.form_sentence("I-90", [row], {"i-90"}) or ""
check("one line gives its count and its median", "1,000 I-90s" in one and "6 months" in one, one)
two = pf.form_sentence("I-765", [row, {**row, "pending": 500}], set()) or ""
check("several lines are added up, with no median of one of them", "1,500 I-765s" in two and "months" not in two and "http" not in two, two)
check("the forms with a page are read from the site", {"n-400", "i-485"} <= pf.form_pages())
check("a line USCIS leaves blank gives no count", pf.form_sentence("I-765", [row, {**row, "pending": None}], set()) is None)

items = [
    {"title": "Naturalization Application Fee Adjustments", "publication_date": "2026-12-20", "source": "federal-register"},
    {"title": "Naturalization Application Fee Adjustments", "publication_date": "2026-12-19", "source": "public-inspection"},
    {"title": "Naturalization Guidance for Service Members", "publication_date": "2025-09-26", "source": "uscis-policy-manual"},
    {"title": "Naturalization oath", "publication_date": "2026-12-20", "source": "embassies"},
    {"title": "Visas: Visa Bond Program", "publication_date": "2026-12-20", "source": "federal-register"},
]
got = pf.matches(items, {"N-400": "5 are waiting"}, "2026-12-22")
check("a new item with a figure is listed once; an old, foreign or unanswered one isn't", len(got) == 1 and "5 are waiting" in got[0], str(got))
check("no figure, no line", pf.matches(items, {}, "2026-12-22") == [])

print(f"\n{len(FAILS)} failure(s)")
sys.exit(1 if FAILS else 0)
