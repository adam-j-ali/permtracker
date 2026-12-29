#!/usr/bin/env python3
"""Every badge on /badges carries a figure, but the ones whose publisher stopped printing it.

A badge whose read comes back empty still draws, saying it has no figure today, so nothing else goes red: 26 of 85 did
on the release that added them. The page's data carries each badge's figure as `spec`, null where there's none, and,
where the publisher stopped, `stopped` (src/app/(site)/(public)/badges/page.tsx); this names every one with a null
figure that isn't stopped.

    python3 scripts/audit_badges.py --base https://permtracker.app
"""
from __future__ import annotations

import argparse
import re
import sys

from audit_headings import fetch

MIN_BADGES = 40
# A badge's row starts here; its figure repeats "kind" with no "group" after it, so it never starts a row of its own.
ROW = re.compile(r'"kind":"([a-z0-9-]+)","group":')
SPEC = re.compile(r'"spec":(null|\{)')
STOPPED = re.compile(r'"stopped":(true|false)')


def problems(page: str) -> tuple[int, list[str]]:
    """How many badges the page lists, and the ones with no figure that should have one."""
    text = page.replace('\\"', '"')
    starts = list(ROW.finditer(text))
    read, empty = 0, []
    for m, after in zip(starts, [*(n.start() for n in starts[1:]), len(text)]):
        part = text[m.end():after]
        spec, stopped = SPEC.search(part), STOPPED.search(part)
        if not spec or not stopped:
            continue
        read += 1
        if spec.group(1) == "null" and stopped.group(1) == "false":
            empty.append(m.group(1))
    return read, sorted(empty)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="https://permtracker.app")
    base = ap.parse_args().base.rstrip("/")
    page = fetch(f"{base}/badges")
    if page is None:
        print("/badges: couldn't be read")
        return 1
    n, empty = problems(page)
    if n < MIN_BADGES:
        print(f"/badges: only {n} badges read, under {MIN_BADGES}: the page's data changed shape, or the page is broken")
        return 1
    for kind in empty:
        print(f"/badges: {kind} has no figure")
    print(f"{n} badges, {len(empty)} with no figure that should have one")
    return 1 if empty else 0


if __name__ == "__main__":
    sys.exit(main())
