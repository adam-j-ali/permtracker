"""Tests for gsc_inspect.py: which pages are inspected each day, how a result is kept, what the summary names, and
how a run of up to 1,900 calls keeps inside Google's quota and its own time."""
from __future__ import annotations

import io
import os
import re
import sys
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gsc_inspect as g  # noqa: E402
import lib_gsc  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


class Clock:
    """A clock that moves only when the run sleeps or a call takes time."""

    def __init__(self) -> None:
        self.t = 0.0

    def __call__(self) -> float:
        return self.t

    def sleep(self, s: float) -> None:
        self.t += s


def runs() -> None:
    clock = Clock()
    starts: list[float] = []

    def instant(url: str) -> dict:
        starts.append(clock())
        return {}
    kept: list[str] = []
    done, failed, stopped = g.run([f"u{i}" for i in range(5)], instant, lambda url, r: kept.append(url), clock, clock.sleep)
    gaps = [b - a for a, b in zip(starts, starts[1:])]
    check((done, failed, stopped) == (5, 0, "") and kept == [f"u{i}" for i in range(5)], f"inspects and keeps each page: {kept}")
    check(len(gaps) == 4 and min(gaps) >= g.PACE_S - 1e-9, f"calls start at least PACE_S apart, however fast Google answers: {gaps}")
    # Google's quota per property, read Dec 21 2026: 2,000 inspections a day and 600 a minute.
    check(g.BUDGET + 100 <= 2000 and 60 / g.PACE_S <= 600 * 2 / 3,
          f"a run leaves room under the day's quota and stays well under the minute's: {g.BUDGET}, {60 / g.PACE_S:.0f} a minute")

    clock = Clock()

    def slow(url: str) -> dict:
        clock.sleep(30)
        return {}
    done, failed, stopped = g.run([f"u{i}" for i in range(10)], slow, lambda url, r: None, clock, clock.sleep, max_s=100)
    check(done == 4 and "cap" in stopped, f"stops itself at its time cap and says so: {done} {stopped!r}")

    def http(code: int) -> urllib.error.HTTPError:
        return urllib.error.HTTPError("https://searchconsole.googleapis.com/", code, "x", {}, io.BytesIO(b""))
    calls = iter([{}, http(429), {}])

    def quota(url: str) -> dict:
        got = next(calls)
        if isinstance(got, Exception):
            raise got
        return got
    clock = Clock()
    done, failed, stopped = g.run(["a", "b", "c"], quota, lambda url, r: None, clock, clock.sleep)
    check((done, failed) == (1, 1) and "daily" in stopped, f"stops at Google's daily limit: {done} {failed} {stopped!r}")

    def down(url: str) -> dict:
        raise urllib.error.URLError("no route")
    clock = Clock()
    done, failed, stopped = g.run([f"u{i}" for i in range(9)], down, lambda url, r: None, clock, clock.sleep)
    check((done, failed) == (0, g.MAX_FAILS_IN_A_ROW) and "in a row" in stopped, f"stops after failed calls in a row: {failed} {stopped!r}")

    unit = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oracle", "systemd", "permtracker-gsc.service")
    with open(unit, encoding="utf-8") as f:
        limit = re.search(r"^TimeoutStartSec=(\d+)min$", f.read(), re.M)
    check(bool(limit) and int(limit.group(1)) >= g.RUN_MINUTES + 30,
          f"systemd's limit leaves the pull and the summary time after the run's own cap: {limit and limit.group(1)} min")


def tokens() -> None:
    clock = Clock()
    fetched: list[int] = []

    def fetch() -> str:
        fetched.append(1)
        return f"token{len(fetched)}"
    t = lib_gsc.Tokens(fetch, clock)
    first = t.get()
    clock.sleep(lib_gsc.TOKEN_REFRESH_S - 1)
    same = t.get()
    clock.sleep(1)
    check((first, same, t.get()) == ("token1", "token1", "token2"),
          "a token is reused inside its time and renewed before the hour it lives runs out")


def asks() -> None:
    """Which pages the Search Console round is handed: Google's gaps first, a page it read since its change never."""
    page = lambda path, day: f"<url><loc>https://permtracker.app{path}</loc><lastmod>{day}</lastmod></url>"  # noqa: E731
    codes = [page(f"/soc-codes/{i}", "2026-12-01") for i in range(g.BIG_FAMILY + 1)]
    xml = "<urlset>" + "".join([*codes, page("/tps", "2026-12-24"), page("/daca", "2026-12-24"), page("/h-4-visa", "2026-12-20"),
                                page("/ice-detention", "2026-12-24"), page("/visa-bulletin", "2026-12-24")]) + "</urlset>"
    listed = g.sitemap_list(lambda: xml)
    o = g.ORIGIN
    check(list(listed)[:2] == [o + "/tps", o + "/daca"] and len(listed) == g.BIG_FAMILY + 6, "every page, the big families last")

    def broken() -> str:
        raise urllib.error.URLError("down")
    check(g.sitemap_list(broken) == {}, "a sitemap that can't be read leaves the other two lists, and the run goes on")

    row = lambda path, verdict, crawl, coverage=None: {  # noqa: E731
        "url": o + path, "day": "2026-12-24", "verdict": verdict, "last_crawl": crawl, "coverage": coverage}
    got = g.to_request([
        row("/tps", "PASS", "2026-12-10T08:00:00Z"),            # changed after an old crawl
        row("/daca", "PASS", "2026-12-23T08:00:00Z"),           # changed, but Google comes back by itself
        row("/h-4-visa", "PASS", "2026-12-21T03:30:00Z"),       # read on its last day of change, Eastern
        row("/ice-detention", "NEUTRAL", None, "URL is unknown to Google"),
        row("/visa-bulletin", "NEUTRAL", "2026-12-20T08:00:00Z", "Crawled - currently not indexed"),
        row("/soc-codes/1", "NEUTRAL", None, "URL is unknown to Google"),
        row("/perm-employers/acme", "NEUTRAL", None, "URL is unknown to Google"),
    ], listed)
    check([d["url"][len(o):] for d in got] == ["/ice-detention", "/visa-bulletin", "/tps"],
          f"unknown pages first, then ones left out, then ones behind their change; no big family, nothing off the list: {got}")


def main() -> int:
    runs()
    tokens()
    asks()
    home = "https://permtracker.app/"
    queue = "https://permtracker.app/perm-queue"
    emp = "https://permtracker.app/perm-employers/acme"
    got = g.candidates(["/", "/perm-queue"], [queue, emp, "https://elsewhere.example/x"])
    check(got == [home, queue, emp], f"our own pages first, then Google's busiest, each once, nothing off the site: {got}")

    office = "https://permtracker.app/i485-by-field-office/newark"
    got = g.candidates(["/"], [queue + "#who-goes-first", queue], [home, office])
    check(got == [home, office, queue], f"the sitemap's pages before the busiest, and a link into a page is that page: {got}")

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
    # Dec 25 2026: five old addresses we redirect were reported as "X as X", each filed by Google under itself.
    old = {"url": "https://permtracker.app/perm-processing-times", "day": "2026-12-21", "verdict": "PASS", "prev_verdict": "PASS",
           "coverage": "Submitted and indexed", "google_canonical": "https://permtracker.app/perm-processing-times",
           "user_canonical": queue}
    check([d["url"] for d in g.summary([*rows, old], [home, queue], "2026-12-21")["canonical"]] == [queue],
          "leaves out an old address Google still lists under itself")
    check([d["url"] for d in s["notIndexed"]] == [queue], f"lists only our own pages that aren't indexed: {s['notIndexed']}")
    print(f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
