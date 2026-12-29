#!/usr/bin/env python3
"""audit_all_pages.py holds each page's day to its structured data, its page and its sitemap.

    python3 scripts/test_audit_dates.py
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


def ld(node: str) -> str:
    return f'<script type="application/ld+json">{node}</script>'


WEBPAGE = ld('{"@type":"WebPage","dateModified":"2026-10-16"}')
SHOWN = '<p>Updated <time dateTime="2026-10-16">October 16, 2026</time></p>'
DATASET_ONLY = ld('{"@type":"Dataset","dateModified":"2026-06-30"}')
ARTICLE = ld('{"@context":"https://schema.org","@graph":[{"@type":"Article","dateModified":"2026-10-12"}]}')
ARTICLE_SHOWN = '<time dateTime="2026-10-12">October 12, 2026</time>'


def main() -> int:
    check(ap.check_dates("/x", WEBPAGE + SHOWN, "2026-10-16") == [], "a page whose three dates agree passes")
    check(ap.check_dates("/x", WEBPAGE + SHOWN, "2026-10-17") == [], "a day either side of the sitemap passes")
    check(
        any("no dateModified" in f for f in ap.check_dates("/x", DATASET_ONLY + SHOWN, None)),
        "a Dataset's date isn't taken for the page's",
    )
    check(
        any("isn't shown" in f for f in ap.check_dates("/x", WEBPAGE, None)),
        "a structured date the page doesn't show is caught",
    )
    ran = WEBPAGE + SHOWN + "<p>Per-case statuses through Dec 22, 2026.</p>"
    check(any("figures run to" in f for f in ap.check_dates("/x", ran, None)), "figures newer than the page's day are reported")
    check(ap.check_dates("/perm-employers/acme", ran, None) == [], "an employer's page is dated by its own cases")
    check(any("figures run to" in f for f in ap.check_dates("/perm-employers/browse/a", ran, None)), "a list of employers isn't")
    day_on = WEBPAGE + SHOWN + "<p>Our sample through Oct 17, 2026.</p>"
    alone = sorted(ap.dated_by_code_alone())
    check(len(alone) > 50 and "/uscis-rfe-rates" not in alone and "/border-encounters" in alone, "the pages dated by their code alone are read")
    check(ap.check_dates("/border-encounters", day_on, None) == [], "a build a day behind a page's figures passes")
    check(any("figures run to" in f for f in ap.check_dates("/border-encounters", day_on, None, live=True)),
          "on the live site a page dated by its code alone may print no newer figure")
    check(ap.check_dates("/uscis-rfe-rates", day_on, None, live=True) == [], "a page dated by its source keeps the slack")
    check(ap.check_dates("/", WEBPAGE, None) == [], "the home page may carry its date in structured data alone")
    check(
        any("sitemap says" in f for f in ap.check_dates("/x", WEBPAGE + SHOWN, "2026-06-30")),
        "a page and a sitemap far apart are caught",
    )
    check(ap.check_dates("/guides/a", ARTICLE + ARTICLE_SHOWN, "2026-10-12") == [], "an article's own node counts")
    # schema.org's WebPage kinds are WebPage too: /about's page node is an AboutPage (Nov 21 2026).
    about = ld('{"@type":"AboutPage","@id":"https://permtracker.app/about#webpage","dateModified":"2026-11-12"}')
    shown = '<time dateTime="2026-11-12">November 12, 2026</time>'
    check(ap.check_dates("/about", about + shown, "2026-11-12") == [], "an AboutPage is the page's own node")
    for kind in ("CollectionPage", "ProfilePage", "ContactPage", "FAQPage", "ItemPage", "QAPage", "SearchResultsPage"):
        node = ld('{"@type":"%s","dateModified":"2026-11-12"}' % kind)
        check(ap.page_dates(node) == ["2026-11-12"], f"a {kind} is a WebPage too")
    # The page's day against the day its figures run to.
    stale = "<p>Source: DOL, data through <b>Oct 20, 2026</b></p>"
    check(any("figures run to 2026-10-20" in f for f in ap.check_dates("/x", WEBPAGE + SHOWN + stale, None)),
          "figures days newer than the page's own day are caught")
    check(ap.check_dates("/x", WEBPAGE + SHOWN + "<p>as of October 17, 2026</p>", None) == [], "a day newer passes")
    check(ap.check_dates("/x", WEBPAGE + SHOWN + "<p>valid through December 31, 2099</p>", None) == [], "a day still ahead isn't a figure's")
    check(ap.check_dates("/x", WEBPAGE + SHOWN + "<p>Filed on October 20, 2026</p>", None) == [], "a date that isn't a figure's own day passes")
    sm = "<urlset><url><loc>https://permtracker.app/a</loc><lastmod>2026-10-01</lastmod></url><url><loc>https://permtracker.app/</loc><lastmod>2026-10-02</lastmod></url></urlset>"
    check(ap.url_lastmods(sm) == {"/a": "2026-10-01", "/": "2026-10-02"}, "lastmods are read per URL path")
    print(f"\n{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
