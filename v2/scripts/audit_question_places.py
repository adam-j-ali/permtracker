#!/usr/bin/env python3
"""Every place inside a page that the site's own question list opens is still on that page.

The search answers "is USCIS approving more cases this week" by opening /uscis-decisions#this-week. A page rearranged
without that id still opens, at its top, and nothing else notices: the page has no error and the link works. Found
Dec 31 2026, while dozens of pages were being rearranged at once.

    python3 scripts/audit_question_places.py
    python3 scripts/audit_question_places.py --base http://localhost:3100
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

from audit_headings import fetch  # noqa: E402

QUESTIONS = pathlib.Path(__file__).resolve().parent / "data" / "question_map.json"
# Parts a page leaves out on purpose while their figures fail their own check against USCIS's published quarters
# (lib_weekly_waits.py): the question opens the page at its top until they're back.
HELD_BACK = {"/daca": {"approvals", "filed"}}


def places(text: str) -> dict[str, set[str]]:
    """Each page the list opens part way down, and the ids it opens there."""
    found: dict[str, set[str]] = {}
    for page, place in re.findall(r'"page": "([^"#?]+)#([^"]+)"', text):
        found.setdefault(page, set()).add(place)
    return found


def missing(html: str, wanted: set[str]) -> list[str]:
    return sorted(w for w in wanted if not re.search(rf'\sid="{re.escape(w)}"', html))


def control() -> None:
    assert places('{"page": "/a#one"}, {"page": "/a#two"}, {"page": "/b"}') == {"/a": {"one", "two"}}
    assert missing('<h2 id="one">', {"one", "two"}) == ["two"]
    assert missing('<h2 data-id="one">', {"one"}) == ["one"]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="https://permtracker.app")
    base = ap.parse_args().base.rstrip("/")
    control()
    json.loads(QUESTIONS.read_text())
    wanted, bad = places(QUESTIONS.read_text()), 0
    for page, ids in sorted(wanted.items()):
        html = fetch(base + page)
        if html is None:  # a page that can't be read is a finding, never a pass
            print(f"  {page}: couldn't be read")
            bad += 1
            continue
        gone = missing(html, ids)
        held = HELD_BACK.get(page, set()) & set(gone)
        if held:
            print(f"  note: {page} is holding back {', '.join(sorted(held))}")
        for place in sorted(set(gone) - held):
            print(f"  {page}: a question opens #{place}, and the page has no such place")
            bad += 1
    print(f"{sum(map(len, wanted.values()))} places on {len(wanted)} pages, {bad} missing")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
