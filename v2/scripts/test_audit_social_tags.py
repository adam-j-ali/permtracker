#!/usr/bin/env python3
"""audit_all_pages.py finds a page whose link preview would go out without a tag it needs: the Open Graph set and
X's card and picture.

    python3 scripts/test_audit_social_tags.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import audit_all_pages as ap  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, msg: str) -> None:
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok:
        FAILS.append(msg)


# The head Next.js writes: Open Graph tags by property, X's by name.
FULL = (
    '<meta property="og:title" content="PERM processing times"/>'
    '<meta property="og:description" content="How long DOL takes."/>'
    '<meta property="og:url" content="https://permtracker.app/perm-processing-times"/>'
    '<meta property="og:image" content="https://permtracker.app/og/perm-processing-times.jpg"/>'
    '<meta name="twitter:card" content="summary_large_image"/>'
    '<meta name="twitter:image" content="https://permtracker.app/og/perm-processing-times.jpg"/>'
)


def main() -> int:
    check(ap.missing_social_tags(FULL) == [], "a page with every tag passes")
    no_x_picture = FULL.replace('<meta name="twitter:image" content="https://permtracker.app/og/perm-processing-times.jpg"/>', "")
    check(ap.missing_social_tags(no_x_picture) == ["twitter:image"], "a page without X's picture is caught")
    empty = FULL.replace('og:image" content="https://permtracker.app/og/perm-processing-times.jpg"', 'og:image" content=""')
    check(ap.missing_social_tags(empty) == ["og:image"], "a tag sent empty counts as missing")
    check(len(ap.missing_social_tags("")) == len(ap.SOCIAL_TAGS), "a page with no head misses every tag")
    print(f"\n{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
