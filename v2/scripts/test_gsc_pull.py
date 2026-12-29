"""Tests for gsc_pull.py: which days are read, how rows are kept (pages and queries),
and the weekly read of lost and gained pages and queries and of first-page pages few people click."""
from __future__ import annotations

import datetime as dt
import os
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gsc_pull as g  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


def pulls() -> None:
    asked: list[tuple] = []

    def fetch(start: str, end: str, dims: list[str], scope: str | None = None) -> list[dict]:
        if start == end:
            asked.append(tuple(dims))
        return []
    rc = g.main(["--days", "1", "--dry-run"], fetch=fetch)
    check(rc == 0 and sorted(asked) == [("page",), ("query",)], f"each day asks for pages and queries: {asked}")


def ai_answers() -> None:
    def fetch(start: str, end: str, dims: list[str], scope: str | None = None) -> list[dict]:
        def row(key: str, clicks: int, shown: int) -> dict:
            return {"keys": [key], "clicks": clicks, "impressions": shown}
        if dims == ["date"]:
            days = [("2026-12-05", 2, 20), ("2026-12-18", 3, 30)] if scope else [("2026-12-05", 10, 100), ("2026-12-11", 7, 70), ("2026-12-18", 12, 120)]
            return [row(*d) for d in days]
        return [row("/a", 1, 9), row("/b", 2, 5)] if end == "2026-12-18" else [row("/a", 4, 40)]
    ai = g.ai_answers(fetch, "2026-12-18")
    check(ai["days"] == [["2026-12-05", 10, 100, 2, 20], ["2026-12-11", 7, 70, 0, 0], ["2026-12-18", 12, 120, 3, 30]],
          f"sets the AI answers' figures beside every search's, zero on a day they sent nobody: {ai['days']}")
    check([(p["page"], p["clicks"], p["before"]) for p in ai["pages"]] == [("/b", 2, 0), ("/a", 1, 4)], f"names the pages they sent the most people to: {ai['pages']}")
    check(g.ai_week(ai["days"], "2026-12-18") == {"clicks": [2, 3], "impressions": [20, 30], "allClicks": [17, 12]}, "adds up the week and the one before it")


class Held:
    """gsc_pull's database, in memory."""
    def __init__(self) -> None:
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        for ddl in g.DDL:
            self.db.execute(ddl)

    def execute(self, sql: str, args: list | None = None):
        return self.db.execute(sql, args or [])


def totals() -> None:
    held = Held()
    held.db.executemany("INSERT INTO gsc_pages VALUES (?, ?, ?, ?, 1.0)",
                        [("2026-12-18", "/a", 3, 40), ("2026-12-18", "/b", 1, 10), ("2026-12-10", "/a", 2, 20)])
    was = g.query_dicts
    g.query_dicts = lambda db, sql, args=(): [dict(r) for r in db.execute(sql, list(args)).fetchall()]
    try:
        g.store_totals(held, ["2026-12-18"])
    finally:
        g.query_dicts = was
    got = [tuple(r) for r in held.db.execute("SELECT * FROM gsc_days ORDER BY day")]
    check(got == [("2026-12-10", 2, 20), ("2026-12-18", 4, 50)], f"adds up the day just read and an older one with no total, and no day it never held: {got}")


def week() -> None:
    def day(n: int) -> str:
        return (dt.date(2026, 12, 18) - dt.timedelta(days=n)).isoformat()
    pages = ([{"day": day(n), "page": "/a", "clicks": 5, "impressions": 100} for n in range(7, 14)]
             + [{"day": day(n), "page": "/a", "clicks": 1, "impressions": 20} for n in range(0, 7)]
             + [{"day": day(n), "page": "/b", "clicks": 0, "impressions": 50} for n in range(0, 7)]
             + [{"day": day(n), "page": "/tiny", "clicks": 0, "impressions": 5} for n in range(0, 14)])
    w = g.weekly(pages, "2026-12-18")
    check(w["week"] == ["2026-12-12", "2026-12-18"] and w["weekBefore"] == ["2026-12-05", "2026-12-11"], f"names both weeks: {w['week']} {w['weekBefore']}")
    check(w["lost"][0] == {"page": "/a", "before": 700, "after": 140, "change": -560, "clicksBefore": 35, "clicksAfter": 7}, f"names the page that lost: {w['lost']}")
    check([m["page"] for m in w["gained"]] == ["/b"], f"names the page that gained: {w['gained']}")
    check(all(m["page"] != "/tiny" for m in w["lost"] + w["gained"]), "leaves out a page under the floor")
    check(w["queriesLost"] == [] and w["lowClickThrough"] == [], "no queries given, no query or click-through lines")

    queries = ([{"day": day(n), "query": "perm processing time", "clicks": 9, "impressions": 300} for n in range(7, 14)]
               + [{"day": day(n), "query": "perm processing time", "clicks": 4, "impressions": 120} for n in range(0, 7)]
               + [{"day": day(n), "query": "perm tracker", "clicks": 30, "impressions": 90} for n in range(0, 14)])
    w = g.weekly(pages, "2026-12-18", queries)
    check(w["queriesLost"] == [{"query": "perm processing time", "before": 2100, "after": 840, "change": -1260,
                                "clicksBefore": 63, "clicksAfter": 28}], f"names the query that lost impressions: {w['queriesLost']}")

    # Six pages near position 3 this week, 200 impressions a day: five are clicked about 10% of the time, one 1%.
    # Day-weighted position: 2.6 and 3.4 on alternate days still read as position 3.
    near = []
    for i, rate in enumerate([0.10, 0.09, 0.11, 0.10, 0.12, 0.01]):
        for n in range(0, 7):
            near.append({"day": day(n), "page": f"/p{i}", "clicks": round(200 * rate), "impressions": 200,
                         "position": 2.6 if n % 2 else 3.4})
    far = [{"day": day(n), "page": "/deep", "clicks": 0, "impressions": 400, "position": 14.0} for n in range(0, 7)]
    w = g.weekly(near + far, "2026-12-18")
    low = w["lowClickThrough"]
    check([m["page"] for m in low] == ["/p5"], f"names the first-page page clicked far less than its peers: {low}")
    check(low and low[0]["position"] == 3.1 and low[0]["typicalCtr"] == 0.1 and low[0]["missedClicks"] == 126,
          f"gives its position, the typical click-through there and the clicks it missed: {low}")
    w = g.weekly([r for r in near if r["page"] in ("/p0", "/p1", "/p5")], "2026-12-18")
    check(w["lowClickThrough"] == [], "too few pages at a position to say what's typical: no verdict")


def intents() -> None:
    asked = {"perm tracker": "our name", "priority date calculator": "a calculator", "visa bulletin january": "a date in the bulletin",
             "how long does perm take": "how long it takes", "perm case status": "my case's status",
             "how to file perm": "how to", "acme llc perm": "an employer's record", "green card": g.OTHER_INTENT}
    got = {q: g.intent_of(q) for q in asked}
    check(got == asked, f"groups a search by what the person wants: {got}")

    def row(day: str, query: str, clicks: int, impressions: int, position: float) -> dict:
        return {"day": day, "query": query, "clicks": clicks, "impressions": impressions, "position": position}
    queries = [row("2026-12-08", "perm case status", 2, 100, 5.0), row("2026-12-18", "perm case status", 3, 100, 4.0),
               row("2026-12-18", "check my perm status", 1, 300, 8.0)]
    w = g.weekly([], "2026-12-18", queries)
    check(w["intents"] == [{"intent": "my case's status", "impressions": [100, 400], "clicks": [2, 4], "position": [5.0, 7.0]}],
          f"sums a group over both weeks, position averaged over impressions: {w['intents']}")

    near = [row("2026-12-18", "i140 tracker", 9, 200, 10.0), row("2026-12-18", "perm status check", 400, 4000, 3.9),
            row("2026-12-18", "cspa calculator", 1, 150, 8.7), row("2026-12-18", "perm tracker", 5, 500, 6.0),
            row("2026-12-18", "eb2 company list", 0, 900, 7.0), row("2026-12-18", "lca status", 0, 99, 6.0)]
    got = [q["query"] for q in g.weekly([], "2026-12-18", near)["nearWins"]]
    check(got == ["i140 tracker", "cspa calculator"],
          f"names searches ready to use the site ranked 4th to 15th, leaving out the top, our name, thin ones and lookups: {got}")

    ranked = [row("2026-12-08", "perm tracker", 5, 100, 1.0), row("2026-12-18", "perm tracker", 5, 100, 3.0),
              row("2026-12-18", "perm status check", 9, 500, 2.1), row("2026-12-18", "perm times", 9, 500, 3.1),
              row("2026-12-18", "seen too little", 9, 99, 1.0)]
    got = g.weekly([], "2026-12-18", ranked)["topThree"]
    check(got == [1, 2], f"counts the searches ranked third or better, each seen enough to say: {got}")


def our_name() -> None:
    ours = ["perm tracker", "PermTracker", "permtracker.app", "perm tracker app", "perm-tracker", "prem tracker", "perm traker",
            "perm tracker uscis"]
    rest = ["perm track", "perm tracking", "perm timeline tracker", "i140 tracker", "perm case tracker", "track perm status", "permanent tracker"]
    check([q for q in ours if not g.is_ours(q)] == [] and [q for q in rest if g.is_ours(q)] == [],
          "our name in the spellings people type, and no search that only sounds like it")
    check(g.intent_of("prem tracker") == "our name", "the morning report's groups use the same rule")


def search_part() -> None:
    def row(day: str, query: str, clicks: int, impressions: int, position: float) -> dict:
        return {"day": day, "query": query, "clicks": clicks, "impressions": impressions, "position": position}
    rows = [row("2026-12-11", "perm tracker", 4, 10, 1.0), row("2026-12-12", "perm tracker", 6, 20, 1.0),
            row("2026-12-11", "climbs", 0, 10, 9.0), row("2026-12-18", "climbs", 1, 10, 3.0),
            row("2026-12-11", "falls", 0, 10, 4.0), row("2026-12-18", "falls", 0, 10, 10.0),
            row("2026-12-11", "thin before", 0, 9, 9.0), row("2026-12-18", "thin before", 2, 10, 3.1),
            row("2026-12-18", "thin now", 0, 9, 1.0), row("2026-12-18", "far", 0, 50, 10.1),
            row("2026-12-04", "too old", 9, 90, 1.0)]
    w = g.search_week(rows, "2026-12-18")
    check(w["ours"] == {"clicks": [4, 6], "impressions": [10, 20]} and w["rest"] == {"clicks": [0, 3], "impressions": [29, 89]},
          f"splits both weeks, the 7 days to the end and the 7 before: {w['ours']} {w['rest']}")
    check(w["topThree"] == [1, 2] and w["restOfPageOne"] == [2, 2],
          f"counts places 1 to 3 and past 3 to 10, each shown ten times that week: {w['topThree']} {w['restOfPageOne']}")
    check([m["query"] for m in w["up"]] == ["climbs"] and [m["query"] for m in w["down"]] == ["falls"],
          f"names a move only when both weeks had a place: {w['up']} {w['down']}")
    check(w["daysRead"] == [1, 2], f"says how many days of each week were read: {w['daysRead']}")

    db = Held()
    was = g.query_dicts
    g.query_dicts = lambda db, sql, args=(): [dict(r) for r in db.execute(sql, list(args)).fetchall()]
    for day, query in (("2026-12-17", "perm tracker"), ("2026-12-17", "perm times"), ("2026-12-18", "perm times")):
        db.execute("INSERT INTO gsc_queries VALUES (?, ?, 1, 5, 2.0)", [day, query])
    first = g.split_days(db, None, ["2026-12-18"])
    held = {"rule": g.OUR_NAME, "days": [["2026-12-17", 7, 7, 7, 7], ["2026-12-18", 7, 7, 7, 7]]}
    kept = g.split_days(db, held, ["2026-12-18"])
    changed = g.split_days(db, {**held, "rule": "older"}, ["2026-12-18"])
    g.query_dicts = was
    check(first == [["2026-12-17", 1, 5, 1, 5], ["2026-12-18", 0, 0, 1, 5]], f"a day we never read is left out, never a zero: {first}")
    check(kept == [["2026-12-17", 7, 7, 7, 7], first[1]], "a held day is kept and a day just pulled is read again")
    check(changed == first, "a changed rule reads every day again")


def main() -> int:
    check(g.settled_days(dt.date(2026, 12, 21), 2) == ["2026-12-17", "2026-12-18"], "reads the newest settled days, oldest first")
    rows = g.as_rows("2026-12-18", [{"keys": ["https://permtracker.app/"], "clicks": 7.0, "impressions": 90, "position": 2.345}])
    check(rows == [("2026-12-18", "https://permtracker.app/", 7, 90, 2.35)], f"keeps a row's figures as numbers: {rows}")
    pulls()
    ai_answers()
    totals()
    week()
    intents()
    our_name()
    search_part()
    print(f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
