"""Tests for gsc_inspect.py: which pages are inspected each day, how a result is kept, and what the summary names."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gsc_inspect as g  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


def main() -> int:
    home = "https://permtracker.app/"
    queue = "https://permtracker.app/perm-queue"
    emp = "https://permtracker.app/perm-employers/acme"
    got = g.candidates(["/", "/perm-queue"], [queue, emp, "https://elsewhere.example/x"])
    check(got == [home, queue, emp], f"our own pages first, then Google's busiest, each once, nothing off the site: {got}")

    last = {home: "2026-12-20", queue: "2026-12-10"}
    check(g.due([home, queue, emp], last, "2026-12-21", budget=5) == [emp, queue],
          "a page never inspected goes first, then one older than a week; one read yesterday waits")
    check(g.due([home, queue, emp], {}, "2026-12-21", budget=2) == [home, queue], "never more than the day's budget")

    result = {"indexStatusResult": {"verdict": "NEUTRAL", "coverageState": "Crawled - currently not indexed",
                                    "indexingState": "INDEXING_ALLOWED", "robotsTxtState": "ALLOWED",
                                    "pageFetchState": "SUCCESSFUL", "lastCrawlTime": "2026-12-19T08:00:00Z",
                                    "googleCanonical": home, "userCanonical": queue, "crawledAs": "MOBILE"}}
    rec = g.as_record(queue, "2026-12-21", result)
    check(rec["verdict"] == "NEUTRAL" and rec["coverage"] == "Crawled - currently not indexed"
          and rec["last_crawl"] == "2026-12-19T08:00:00Z", f"keeps the verdict, coverage and last crawl: {rec}")
    check(g.as_record(home, "2026-12-21", {})["verdict"] == "UNKNOWN", "an empty answer is kept as unknown, never a pass")

    rows = [
        {"url": home, "day": "2026-12-21", "verdict": "PASS", "prev_verdict": "PASS", "coverage": "Submitted and indexed",
         "google_canonical": home, "user_canonical": home},
        {"url": queue, "day": "2026-12-21", "verdict": "NEUTRAL", "prev_verdict": "PASS",
         "coverage": "Crawled - currently not indexed", "google_canonical": home, "user_canonical": queue},
        {"url": emp, "day": "2026-12-21", "verdict": "NEUTRAL", "prev_verdict": None,
         "coverage": "Discovered - currently not indexed", "google_canonical": None, "user_canonical": None},
    ]
    s = g.summary(rows, [home, queue], "2026-12-21")
    check(s["routes"] == {"inspected": 2, "indexed": 1}, f"counts our own pages indexed: {s['routes']}")
    check([d["url"] for d in s["dropped"]] == [queue], f"names a page that left the index today: {s['dropped']}")
    check([d["url"] for d in s["canonical"]] == [queue], f"names a page Google files under another address: {s['canonical']}")
    check([d["url"] for d in s["notIndexed"]] == [queue], f"lists only our own pages that aren't indexed: {s['notIndexed']}")
    print(f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
