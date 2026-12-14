#!/usr/bin/env python3
"""audit_headings samples each templated family, so its run stays inside the deploy's 600 s limit. On Nov 30 2026 the
sitemap's 954 receipt-block pages were scanned one by one (1,464 pages, 569 to 584 s on passing builds, and a build
failed at 600 s): a block page comes from one template, online or paper, like an employer page.

    python3 scripts/test_audit_headings.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import audit_headings as a  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, msg: str) -> None:
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok:
        FAILS.append(msg)


BASE = "http://127.0.0.1:3000"
blocks = [f"/uscis-receipt-blocks/IOE09{n:03d}" for n in range(400)] + [f"/uscis-receipt-blocks/EAC26{n:04d}" for n in range(554)]
# Fixed pages, two of them under a [param] route's folder: a page.tsx of its own is read, never sampled.
static = ["/", "/uscis-receipt-blocks", "/perm-case-status", "/methodology", "/tools/pwd-calculator",
          "/visa-bulletin/categories"]
employers = [f"/perm-employers/e{n}" for n in range(30)]
# Dec 14 2026: a family no list names (the judges shipped Dec 8) is sampled through its [param] route.
judges = [f"/immigration-judges/j{n}" for n in range(1030)]
locs = "".join(f"<loc>https://permtracker.app{p}</loc>" for p in static + blocks + employers + judges)
pages = {f"{BASE}/sitemap.xml": "<loc>https://permtracker.app/sitemap/0.xml</loc>", f"{BASE}/sitemap/0.xml": locs}
a.fetch = lambda url: pages.get(url)


def main() -> int:
    got = a.page_paths(BASE)
    online = [p for p in got if p.startswith("/uscis-receipt-blocks/IOE")]
    paper = [p for p in got if p.startswith("/uscis-receipt-blocks/") and not p.startswith("/uscis-receipt-blocks/IOE")]
    check(len(online) == a.SAMPLE_PER_TEMPLATE and len(paper) == a.SAMPLE_PER_TEMPLATE,
          f"online and paper block pages each sampled to {a.SAMPLE_PER_TEMPLATE}: {len(online)} online, {len(paper)} paper")
    check(all(p in got for p in static), "every static page is kept, the blocks index included")
    check(len([p for p in got if p.startswith("/perm-employers/")]) == a.SAMPLE_PER_TEMPLATE, "the older families still sample")
    check(len([p for p in got if p.startswith("/immigration-judges/")]) == a.SAMPLE_PER_TEMPLATE,
          "a [param] route no list names is sampled as its route")
    check(len(got) == len(static) + 4 * a.SAMPLE_PER_TEMPLATE,
          f"{len(got)} pages from {len(static) + len(blocks) + len(employers) + len(judges)} in the sitemap")
    # The opening line under the H1: 25 words at most (docs/DESIGN_SYSTEM.md, "One page shape"), the pages long on
    # Dec 1 2026 held to their own length until they're cut (scripts/data/long_ledes.json).
    page = "<h1>Title</h1><div><p>One two three four five.</p></div><p>Later words.</p>"
    check(a.lede_words(page) == 5, "the opening line is the first paragraph after the H1")
    check(a.lede_words("<h1>Title</h1><div>no paragraph</div>") is None, "a page with no paragraph after its H1 has no opening line")
    check(a.lede_finding("/new-page", 26, {}) is not None and a.lede_finding("/new-page", 25, {}) is None,
          "a page not on the list holds 25 words")
    check(a.lede_finding("/long", 40, {"/long": 40}) is None and "grew" in (a.lede_finding("/long", 41, {"/long": 40}) or ""),
          "a listed page may not grow past its length")
    check("take" in (a.lede_finding("/long", 20, {"/long": 40}) or ""), "a listed page cut to 25 or fewer comes off the list")
    check(all(isinstance(n, int) and n > 25 for n in a.LONG_LEDES.values()), "the list holds only pages over 25 words")
    print(f"\n{len(FAILS)} failure(s)")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
