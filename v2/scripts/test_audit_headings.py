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
static = ["/", "/uscis-receipt-blocks", "/perm-case-status", "/methodology"]
employers = [f"/perm-employers/e{n}" for n in range(30)]
locs = "".join(f"<loc>https://permtracker.app{p}</loc>" for p in static + blocks + employers)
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
    check(len(got) == len(static) + 3 * a.SAMPLE_PER_TEMPLATE, f"{len(got)} pages from {len(static) + len(blocks) + len(employers)} in the sitemap")
    print(f"\n{len(FAILS)} failure(s)")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
