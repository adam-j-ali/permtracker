#!/usr/bin/env python3
"""The diff that decides `perm_live_recent`'s nightly write cost.

WHY THIS FILE EXISTS. `perm_live_recent` holds every live case the published
disclosure files do not, which is ~137k rows. Rebuilt wholesale each night that
is ~4.1M writes a month against a 10M plan, to express the few hundred facts
that actually changed. So the writer diffs - and a diff that silently never
matches is not a slow diff, it is NO diff, while still logging "ok".

That is exactly what shipped for one run: libSQL returns integers as STRINGS to
protect precision, so a stored `is_final` came back as '0' and the freshly built
row held int 0. Every row compared unequal and all 136,886 were rewritten on a
night when nothing had changed. Caught by reading the log line - "136,886
written" on a second identical run - not by the code looking correct.

    python3 scripts/test_live_recent.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from build_entity_detail import (  # noqa: E402
    LIVE_COLS, busiest_employers, decided_seen_days, employer_waits, et_date, live_norm, live_only_rows, pending_diff,
    pending_norm, wait_summary, late_bar)
import build_entity_detail  # noqa: E402

FAILURES: list[str] = []


def check(name: str, got, want) -> None:
    if got == want:
        print(f"  ok   {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name}\n         got  {got!r}\n         want {want!r}")


def libsql_row(case: str, filing: str, status: str, is_final: int,
               emp: str, slug: str, title: str, seen: str | None = None) -> list[dict]:
    """A row shaped the way libSQL actually returns one: integers as strings."""
    return [
        {"type": "text", "value": case},
        {"type": "text", "value": filing},
        {"type": "text", "value": status},
        {"type": "integer", "value": str(is_final)},
        {"type": "text", "value": emp},
        {"type": "text", "value": slug},
        {"type": "text", "value": title},
        {"type": "null"} if seen is None else {"type": "text", "value": seen},
    ]


def built_row(case: str, filing: str, status: str, is_final: int,
              emp: str, slug: str, title: str, seen: str | None = None) -> dict:
    """A row shaped the way `build_live_recent` produces one."""
    return {
        "case_number": case, "filing_date": filing, "status": status,
        "is_final": is_final, "employer_name": emp,
        "employer_slug": slug, "job_title": title, "decided_seen": seen,
    }


ARGS = ("G-100-26077-713598", "2026-03-09", "ANALYST REVIEW", 0,
        "Syracuse University", "syracuse-university", "Lecturer")


def check_live_only_rows() -> None:
    """The sitemap's live-only family: published slugs excluded, ranks dense,
    ordered by first filing then slug, name by majority spelling."""
    live = [
        {"employer_slug": "acme-llc", "employer_name": "ACME LLC", "filing_date": "2026-05-02", "changed_on": "2026-09-20"},
        {"employer_slug": "acme-llc", "employer_name": "Acme LLC", "filing_date": "2026-04-30", "changed_on": "2026-08-27"},
        {"employer_slug": "acme-llc", "employer_name": "ACME LLC", "filing_date": "2026-06-01", "changed_on": None},
        {"employer_slug": "big-published-co", "employer_name": "Big Published Co", "filing_date": "2026-01-01"},
        {"employer_slug": "zeta-inc", "employer_name": "Zeta Inc", "filing_date": "2026-04-30"},
        {"employer_slug": "", "employer_name": "no slug", "filing_date": "2026-01-01"},
    ]
    rows = live_only_rows(live, {"big-published-co"})
    check("published employers are excluded, no-slug rows dropped", [r[0] for r in rows], ["acme-llc", "zeta-inc"])
    check("ranks dense from 1, by first filing then slug", [(r[0], r[4]) for r in rows], [("acme-llc", 1), ("zeta-inc", 2)])
    check("cases counted", rows[0][2], 3)
    check("majority spelling kept", rows[0][1], "ACME LLC")
    check("first filing kept", rows[0][3], "2026-04-30")
    # The sitemap's lastmod: the newest day any case changed, per employer.
    check("last_changed is the newest change among the employer's cases", rows[0][5], "2026-09-20")
    check("a case with no change stamp falls back to its filing date", rows[1][5], "2026-04-30")
    # The published employers' own day, by the same rule (their page and their sitemap entry read it together).
    got = build_entity_detail.published_last_changed(
        live + [{"employer_slug": "big-published-co", "filing_date": "2026-03-01", "changed_on": "2026-12-18"}],
        {"big-published-co"})
    check("a published employer's newest live change, and only published employers", got, {"big-published-co": "2026-12-18"})
    got = build_entity_detail.published_last_changed(
        [{"employer_slug": "a-co", "changed_on": "2026-10-08"}, {"employer_slug": "b-co", "changed_on": "2026-12-20"}],
        {"a-co", "b-co", "c-co"}, {"a-co": "2026-12-22", "b-co": "2026-12-01", "c-co": "2026-11-02", "unlisted-co": "2026-12-22"})
    check("its newest wage request moves the day too, never back, and never for an employer with no page",
          got, {"a-co": "2026-12-22", "b-co": "2026-12-20", "c-co": "2026-11-02"})


def check_et_date() -> None:
    """fetched_at is epoch milliseconds, dated on the site's Eastern clock."""
    import datetime as dt
    late = int(dt.datetime(2026, 9, 24, 3, 30, tzinfo=dt.timezone.utc).timestamp() * 1000)
    check("11:30 PM Eastern stays on the Eastern date, not UTC's tomorrow", et_date(late), "2026-09-23")
    check("seconds are tolerated", et_date(late // 1000), "2026-09-23")
    check("an absent stamp is None", (et_date(None), et_date("")), (None, None))


def pending_row(slug: str, tracked: int, pending: int, stages: str,
                oldest: str | None = "2025-07-02") -> list[dict]:
    """A stored perm_entity_pending row, integers as strings as libSQL returns them."""
    return [
        {"type": "text", "value": "employer"},
        {"type": "text", "value": slug},
        {"type": "integer", "value": str(tracked)},
        {"type": "integer", "value": str(pending)},
        {"type": "text", "value": stages},
        {"type": "null"} if oldest is None else {"type": "text", "value": oldest},
    ]


def check_wait_summary() -> None:
    import datetime as _dt
    # 2026-09-01 12:00 Eastern, in milliseconds; filings 300 to 319 days before.
    noon = int(_dt.datetime(2026, 9, 1, 16, 0, tzinfo=_dt.timezone.utc).timestamp() * 1000)
    pairs = [((_dt.date(2026, 9, 1) - _dt.timedelta(days=300 + k)).isoformat(), noon) for k in range(20)]
    s = wait_summary(pairs)
    check("the median of 300..319 is 310", s and s["p50"], 310)
    check("n counts every usable decision", s and s["n"], 20)
    check("under 20 decisions is no summary", wait_summary(pairs[:19]), None)
    # 1 AM UTC on Sep 2 is still Sep 1 in the East: the day comes from Eastern time.
    late = int(_dt.datetime(2026, 9, 2, 1, 0, tzinfo=_dt.timezone.utc).timestamp() * 1000)
    check("the decision day is Eastern", wait_summary([("2025-11-05", late)] * 20)["p50"], 300)
    # The late bar: first decisions alone, and only over enough of them. The appeals here would double it.
    many = [(f, t, "ANALYST REVIEW") for f, t in pairs * 60] + [("2024-01-01", noon, st) for st in ("NORD ISSUED", "RECONSIDERATION APPEALS")] * 300
    check("the bar is the 95th percentile of first decisions, appeals left out", late_bar(many), {"days": 319, "n": 1200})
    check("too few decisions make no bar", late_bar(many[:900]), None)
    fast = [((_dt.date(2026, 9, 1) - _dt.timedelta(days=280)).isoformat(), noon)] * 25
    slow = [((_dt.date(2026, 9, 1) - _dt.timedelta(days=400)).isoformat(), noon)] * 25
    few = [((_dt.date(2026, 9, 1) - _dt.timedelta(days=100)).isoformat(), noon)] * 5
    ranked = employer_waits({"s": slow, "f": fast, "x": few}, {"f": "Fast Co", "s": "Slow Co"})
    check("employers under the minimum are not ranked", [r["slug"] for r in ranked], ["f", "s"])
    check("fastest first, with its median", (ranked[0]["name"], ranked[0]["p50"]), ("Fast Co", 280))


def check_pending_diff() -> None:
    """The queue band's table, refreshed nightly since 2026-09-26."""
    print("perm_entity_pending diff")
    stored = [
        pending_row("adobe-inc", 968, 199, '{"ANALYST REVIEW":197,"RFI ISSUED":2}'),
        pending_row("steady-co", 10, 3, '{"ANALYST REVIEW":3}'),
        pending_row("gone-co", 4, 1, '{"ANALYST REVIEW":1}'),
    ]
    built = [
        # Adobe on Sep 26: 216 went on hold.
        {"kind": "employer", "slug": "adobe-inc", "tracked": 987, "pending": 218,
         "stages": '{"APPLICATION ON HOLD":216,"ANALYST REVIEW":2}', "oldest": "2025-07-02"},
        # The same facts as stored, built as ints with the JSON keys reordered:
        # must NOT read as a change, or every row is rewritten every night.
        {"kind": "employer", "slug": "steady-co", "tracked": 10, "pending": 3,
         "stages": '{"ANALYST REVIEW": 3}', "oldest": "2025-07-02"},
        {"kind": "employer", "slug": "new-co", "tracked": 2, "pending": 2,
         "stages": '{"ANALYST REVIEW":2}', "oldest": "2026-09-20"},
    ]
    changed, gone, moved = pending_diff(stored, built)
    check("only the rows that moved are written",
          sorted(r["slug"] for r in changed), ["adobe-inc", "new-co"])
    check("an employer no longer in the mirror is deleted", gone, [("employer", "gone-co")])
    check("every page whose band moved is expired",
          sorted(moved), ["adobe-inc", "gone-co", "new-co"])
    check("the big move outranks the small ones",
          max(moved, key=moved.get), "adobe-inc")
    check("string integers and reordered JSON normalise alike",
          pending_norm(stored[1]), pending_norm(built[1]))
    check("a null oldest agrees with None",
          pending_norm(pending_row("x", 1, 0, "{}", None)),
          pending_norm({"kind": "employer", "slug": "x", "tracked": 1, "pending": 0,
                        "stages": "{}", "oldest": None}))


def check_decided_seen_days() -> None:
    """The live list dates a watched decision by the case index's one rule (lib_case_index.first_final_day)."""
    import datetime as _dt
    ms = lambda y, mo, d, h, mi: int(_dt.datetime(y, mo, d, h, mi, tzinfo=_dt.timezone.utc).timestamp() * 1000)  # noqa: E731
    watched = ms(2026, 8, 30, 4, 0)
    events = [
        # Certified at 10:30 PM Eastern on Nov 19, which is already Nov 20 in UTC.
        {"case_number": "G-100-26001-000001", "changed_at": ms(2026, 11, 20, 3, 30), "from_status": "IN PROCESS",
         "to_status": "CERTIFIED", "to_final": 1},
        # The catch-up read every case anew on Aug 28: a first sighting, not a decision we watched.
        {"case_number": "G-100-26001-000002", "changed_at": ms(2026, 8, 28, 15, 0), "from_status": "ANALYST REVIEW",
         "to_status": "CERTIFIED", "to_final": 1},
        # Two moves into a final status: the first one we watched counts.
        {"case_number": "G-100-26001-000003", "changed_at": ms(2026, 10, 5, 16, 0), "from_status": "ANALYST REVIEW",
         "to_status": "DENIED", "to_final": 1},
        {"case_number": "G-100-26001-000003", "changed_at": ms(2026, 11, 2, 16, 0), "from_status": "RECONSIDERATION",
         "to_status": "DENIED", "to_final": 1},
        # From no status at all: the first word read for it, not a move.
        {"case_number": "G-100-26001-000004", "changed_at": ms(2026, 11, 3, 16, 0), "from_status": "",
         "to_status": "WITHDRAWN", "to_final": 1},
    ]
    check("a watched decision is dated by its Eastern day, catch-up sightings and first reads left out",
          decided_seen_days(events, watched),
          {"G-100-26001-000001": "2026-11-19", "G-100-26001-000003": "2026-10-05"})


def check_busiest_expire_nightly() -> None:
    """The busiest employers' pages are expired every night, a case of theirs moved or not: each prints the sweep's day
    beside its statuses, and check_page_dates read Google's a day behind on Dec 5 and Dec 7 2026, the nights none of its
    cases moved. They go first (the pages read most), the moved ones after, each once, within the cap."""
    import json
    import os
    import tempfile
    live = ([{"employer_slug": "big"}] * 5 + [{"employer_slug": "mid"}] * 3 + [{"employer_slug": "small"}]
            + [{"employer_slug": None}] * 4)
    check("busiest employers by live cases, most first, none unnamed", busiest_employers(live, 2), ["big", "mid"])
    with tempfile.TemporaryDirectory() as d:
        was = os.getcwd()
        os.chdir(d)
        try:
            build_entity_detail.write_changed_slugs([{"employer_slug": "moved"}, {"employer_slug": "big"}], [], {},
                                                    busiest=["big", "mid"])
            got = json.load(open(build_entity_detail.CHANGED_SLUGS_PATH))["slugs"]
            check("the busiest first, then what moved, each once", got, ["big", "mid", "moved"])
            cap = build_entity_detail.MAX_CHANGED_SLUGS
            many = [{"employer_slug": f"e{i:04d}"} for i in range(cap + 50)]
            build_entity_detail.write_changed_slugs(many, [], {}, busiest=["big"])
            got = json.load(open(build_entity_detail.CHANGED_SLUGS_PATH))["slugs"]
            check("within the endpoint's cap, the busiest kept", (len(got), got[0]), (cap, "big"))
        finally:
            os.chdir(was)


class Lite:
    """Database.execute and scalar over SQLite, in the shape rows_of and raw_rows read, so the writer runs real SQL."""

    def __init__(self) -> None:
        import sqlite3
        self.c = sqlite3.connect(":memory:")

    def execute(self, sql, args=()):
        cur = self.c.execute(sql, list(args or []))
        data = cur.fetchall()
        return {"response": {"result": {
            "cols": [{"name": d[0]} for d in (cur.description or [])],
            "rows": [[{"type": "null"} if v is None else {"type": "text", "value": str(v)} for v in r] for r in data]}}}

    def scalar(self, sql, args=None):
        row = self.c.execute(sql, list(args or [])).fetchone()
        return row[0] if row else None


def check_head_expires_nightly() -> None:
    """The pages the build prerenders (the employer head by rank) are expired every night too. Google's page printed
    DOL's Dec 10 date until Dec 13 6:56 PM EST: it ranks 17th of the head but had 33 live cases, so it was never among
    the busiest by live cases, none of its cases moved, and a prerendered page keeps the build's render for its 30 days.
    """
    import json
    import os
    import re
    import tempfile
    db = Lite()
    db.c.executescript("""
        CREATE TABLE perm_entities (kind TEXT, slug TEXT, rank INTEGER, PRIMARY KEY (kind, slug));
        INSERT INTO perm_entities VALUES ('employer', 'google-llc', 2), ('employer', 'microsoft-corporation', 1),
          ('employer', 'tail-employer', 3), ('attorney', 'a-firm', 1);
    """)
    check("the employer head by rank, firms left out", build_entity_detail.employer_head(db, 2),
          ["microsoft-corporation", "google-llc"])

    # The whole writer, so the head is wired into what it expires and not only computed.
    db.c.executescript("""
        CREATE TABLE perm_live_recent (case_number TEXT PRIMARY KEY, filing_date TEXT, status TEXT, is_final INTEGER,
          employer_name TEXT, employer_slug TEXT, job_title TEXT, decided_seen TEXT);
    """)
    live = [{"case_number": f"G-{i}", "filing_date": "2026-12-01", "status": "Analyst Review", "is_final": 0,
             "employer_name": "Busy", "employer_slug": "busy-employer", "job_title": "Engineer", "decided_seen": None}
            for i in range(3)]
    for row in live:
        db.c.execute("INSERT INTO perm_live_recent VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [row[c] for c in LIVE_COLS])
    was_write, was_cwd = build_entity_detail.write_rows, os.getcwd()
    build_entity_detail.write_rows = lambda *a, **k: None
    with tempfile.TemporaryDirectory() as d:
        os.chdir(d)
        try:
            ok = build_entity_detail.write_live_recent(db, live)
            got = json.load(open(build_entity_detail.CHANGED_SLUGS_PATH))["slugs"]
        finally:
            os.chdir(was_cwd)
            build_entity_detail.write_rows = was_write
    check("the writer's run is ok", ok, True)
    check("a head employer none of whose cases moved still expires, the head first, then the busiest",
          got[:4], ["microsoft-corporation", "google-llc", "tail-employer", "busy-employer"])

    # A head that can't be read costs neither the live remainder nor the busiest pages' refresh, and ends the run red.
    db.c.execute("DROP TABLE perm_entities")
    build_entity_detail.write_rows = lambda *a, **k: None
    with tempfile.TemporaryDirectory() as d:
        os.chdir(d)
        try:
            ok = build_entity_detail.write_live_recent(db, live)
            got = json.load(open(build_entity_detail.CHANGED_SLUGS_PATH))["slugs"]
        finally:
            os.chdir(was_cwd)
            build_entity_detail.write_rows = was_write
    check("an unreadable head: the busiest still expire, and the run ends red", (got, ok), (["busy-employer"], False))

    # One number: the head the build prerenders is the head the sweep expires.
    ts = (pathlib.Path(__file__).resolve().parent.parent / "src" / "lib" / "db" / "entities.ts").read_text()
    m = re.search(r"export const PRERENDERED_ENTITY_HEAD = (\d+);", ts)
    check("the sweep's head is the build's prerendered head (PRERENDERED_ENTITY_HEAD)",
          build_entity_detail.PRERENDERED_HEAD, int(m.group(1)) if m else None)


def main() -> int:
    print("live_recent diff normaliser")
    check_decided_seen_days()
    check_busiest_expire_nightly()
    check_head_expires_nightly()

    # THE REGRESSION. These two describe the same row and must compare equal;
    # they did not, and that was the whole bug.
    check("a stored row equals the identical built row",
          live_norm(libsql_row(*ARGS)), live_norm(built_row(*ARGS)))

    # is_final specifically: the column whose type differs across the two
    # sources, and therefore the one the bug lived in.
    check("is_final normalises to an int from both sides",
          (live_norm(libsql_row(*ARGS))[3], live_norm(built_row(*ARGS))[3]),
          (0, 0))

    # A real change must still be seen, or the diff is cheap and useless.
    moved = list(ARGS)
    moved[2] = "CERTIFIED"
    moved[3] = 1
    check("a status change is detected",
          live_norm(libsql_row(*ARGS)) != live_norm(libsql_row(*moved)), True)

    renamed = list(ARGS)
    renamed[4] = "Syracuse University, Inc."
    check("an employer rename is detected",
          live_norm(libsql_row(*ARGS)) != live_norm(libsql_row(*renamed)), True)

    # NULL is not the string "None". A job title arriving null on one side and
    # empty on the other must not read as a change every single night.
    null_title = libsql_row(*ARGS[:6], "")
    null_title[6] = {"type": "null"}
    check("a null and an empty string agree",
          live_norm(null_title), live_norm(built_row(*ARGS[:6], "")))

    check("the tuple covers every stored column",
          len(live_norm(libsql_row(*ARGS))), len(LIVE_COLS))

    # decided_seen: a null on the stored side and None on the built side must
    # agree (every pending row, every night), and a date appearing must read
    # as a change exactly once.
    check("a null decided_seen agrees with None",
          live_norm(libsql_row(*ARGS)), live_norm(built_row(*ARGS, None)))
    decided = list(ARGS)
    decided[2], decided[3] = "CERTIFIED", 1
    check("a decision date appearing is a change",
          live_norm(libsql_row(*decided)) != live_norm(libsql_row(*decided, "2026-09-01")), True)
    check("the same decision date on both sides is not a change",
          live_norm(libsql_row(*decided, "2026-09-01")),
          live_norm(built_row(*decided, "2026-09-01")))

    # Every group runs BEFORE the verdict. These three used to run after it,
    # so a failure in them printed FAIL and still exited 0.
    check_live_only_rows()
    check_et_date()
    check_pending_diff()
    check_wait_summary()

    print()
    if FAILURES:
        print(f"{len(FAILURES)} failure(s): {', '.join(FAILURES)}")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
