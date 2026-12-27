"""Which interviews count as a consulate interviewing again since the pause (lib_reported_summary.since_pause).

Run: python3 scripts/test_since_pause.py
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_reported_cases as build  # noqa: E402
import ingest_community_sheets as sheets  # noqa: E402
import lib_reported_summary as rs  # noqa: E402

TODAY = dt.date(2026, 12, 13)
# The record's days, and one consulate in the 75 countries, so each check reads the rule alone.
FACTS = {"since": "2026-08-25", "vacated": "2026-08-21", "posts75": frozenset({"bridgetown"})}


def report(**kw) -> dict:
    """A report sent on this site: an employment case at London, interviewed Nov 2 2026, saved Nov 5."""
    return {"post": "london", "category": "employment", "outcome": "issued", "interview": "2026-11-02",
            "saved": "2026-11-05", **kw}


def case(**kw) -> dict:
    """A community sheet's case: interviewed at London on Nov 2 2026, its row sent Nov 5."""
    return {"post": "london", "consular_interview": "2026-11-02", "as_of": "2026-11-05", "sources": ["nvc-case-dates"],
            **kw}


def counted(cases=(), reports=()) -> int:
    """How many of these count: each given three times, since a consulate shows from three."""
    got = rs.since_pause(list(cases) * 3, list(reports) * 3, TODAY, FACTS)["posts"]
    return sum(p["count"] for p in got) // 3


def main() -> int:
    failures = 0

    def check(ok: bool, what: str) -> None:
        nonlocal failures
        print(("  ok   " if ok else "  FAIL ") + what)
        failures += not ok

    # Held, an immigrant visa, after the pause began, told after it happened.
    check(counted(reports=[report()]) == 1, "an employment interview held since the pause counts")
    check(counted(reports=[report(category="family"), report(category="immediate")]) == 2,
          "family preference and immediate relative interviews count")
    check(counted(reports=[report(outcome="221g"), report(outcome="refused"), report(outcome="waiting")]) == 3,
          "an interview that ended in a 221(g), a refusal or no result yet was still held")
    check(counted(cases=[case()]) == 1, "a community sheet's interview counts")

    # Never another kind of visa, and never a drop box.
    check(counted(reports=[report(category=c) for c in ("h1b", "h4", "l1", "f1", "b1b2", "k1", "other")]) == 0,
          "a nonimmigrant visa, a K-1 or another visa never counts")
    check(counted(reports=[report(category="employment", mode="dropbox")]) == 0, "a drop box is no interview")

    # Dated by the interview itself.
    check(counted(reports=[report(interview="2026-08-10", outcome="221g", resolved="2026-11-01")]) == 0,
          "a 221(g) re-reviewed and cleared after the pause, from an interview before it, never counts")
    check(counted(reports=[report(interview="2026-08-10", approved="2026-10-01", resolved="2026-10-05")]) == 0,
          "a visa printed after the pause from an interview before it never counts")
    check(counted(reports=[report(interview=None, scheduled="2026-11-01", outcome="waiting")]) == 0,
          "an interview letter or an expedite with no interview day never counts")
    check(counted(reports=[report(interview="2026-08-24"), report(interview="2026-08-25")]) == 1,
          "the pause's first day counts, the day before it doesn't")
    check(counted(cases=[case(consular_interview="2026-11")]) == 0, "an interview month without its day never counts")
    check(counted(reports=[report(outcome="cancelled"), report(outcome="rescheduled")]) == 0,
          "a cancelled or moved appointment was never held")

    # Told after it happened.
    check(counted(reports=[report(interview="2026-12-20", saved="2026-12-13")]) == 0,
          "an appointment still ahead of today never counts")
    check(counted(reports=[report(interview="2026-12-10", saved="2026-12-01", outcome="waiting")]) == 0,
          "an interview after the day its report was saved was typed ahead, even once the day has passed")
    bridgetown = case(post="bridgetown", consular_interview="2026-12-10", as_of="2025-09-01", nvc_complete="2026-11-01")
    check(counted(cases=[bridgetown]) == 0,
          "a sheet row sent Sep 1 2025 reading 'interview Dec 10 2026' never counts")
    check(counted(cases=[case(as_of=None)]) == 0, "a record with no day it was made never counts")

    # Never a second interview: at a consulate in the 75 countries, only a case complete after that pause ended.
    at75 = lambda nvc: case(post="bridgetown", nvc_complete=nvc)  # noqa: E731
    check(counted(cases=[at75("2026-03-02"), at75("2026-08"), at75(None)]) == 0,
          "in the 75 countries, a case complete before that pause ended (or not saying) may be a re-interview")
    check(counted(cases=[at75("2026-08-21"), at75("2026-09")]) == 2,
          "in the 75 countries, a case complete from the day that pause was struck down counts")
    check(counted(reports=[report(post="bridgetown", nvc_month="2026-09")]) == 1
          and counted(reports=[report(post="bridgetown")]) == 0, "the same holds for a report sent on this site")
    facts = rs.pause_facts()
    check({"bridgetown", "kingston", "islamabad", "kuwait-city", "ulaanbaatar"} <= facts["posts75"] and not {"london", "mumbai"} & facts["posts75"],
          f"the record's 75 countries name their consulates ({len(facts['posts75'])})")
    check(facts["since"] == json.load(open(rs.FACTS_FILE))["pause"]["since"], "the pause's first day is the record's")

    # A case that holds a report sent here counts once, from the report, which knows it was cancelled.
    merged = case(sources=["consular-report"])
    check(counted(cases=[merged], reports=[report(outcome="cancelled")]) == 0
          and counted(cases=[merged], reports=[report()]) == 1, "a report merged into a case counts once, as a report")

    # Each consulate with three or more: how many, its first and newest; the newest month first. A day prints only when a
    # case the search lists has it; a report sent on this site gives its month.
    got = rs.since_pause([case(post="paris", consular_interview="2026-10-01"), case(post="paris"),
                          case(post="vienna", consular_interview="2026-09-15"), case(post="vienna", consular_interview="2026-10-20"),
                          case(post="vienna", consular_interview="2026-10-30")],
                         [report(post="seoul", interview="2026-12-01", saved="2026-12-02"), report(post="tokyo", outcome="cancelled"),
                          report(post="paris", interview="2026-11-04"), report(post="paris", interview="2026-10-01")],
                         TODAY, FACTS)
    check(got["posts"] == [{"post": "paris", "count": 4, "first": "2026-10-01", "newest": "2026-11"},
                           {"post": "vienna", "count": 3, "first": "2026-09-15", "newest": "2026-10-30"}]
          and got["since"] == "2026-08-25", f"nothing under three; a day only where it's public already: {got}")
    sent = rs.since_pause([], [report(interview=f"2026-11-0{d}", saved="2026-11-09") for d in (2, 3, 4)], TODAY, FACTS)["posts"]
    check(sent == [{"post": "london", "count": 3, "first": "2026-11", "newest": "2026-11"}], f"reports sent here never give a day: {sent}")

    # A consulate interviewing AGAIN, which people waiting on it are told of: five separate people, on three days, within
    # 45 days, after 30 days with no interview reported there. Its day prints as the others do: a report's as its month.
    def again(days, today=TODAY, cases=()) -> str | None:
        rows = [report(interview=d, saved=d) for d in days]
        return next((p.get("again") for p in rs.since_pause(cases, rows, today, FACTS)["posts"] if p["post"] == "london"), None)
    five = ["2026-11-02", "2026-11-09", "2026-11-09", "2026-11-20", "2026-12-01"]
    check(again(five) == "2026-11", "five people on four days, 69 days into the pause: again, from the first of them")
    check(again(five[:1]) is None and again(five[:4]) is None, "one report never says it, and neither do four")
    check(again(["2026-11-02"] * 5) is None and again(["2026-11-02"] * 4 + ["2026-11-03"]) is None,
          "five on one day, or on two, don't say it")
    check(again(["2026-09-20", "2026-09-24", *five[2:]]) is None,
          "only the last 45 days count, so three newer reports beside two older ones don't say it")
    check(again(["2026-08-28", "2026-09-20", "2026-10-15", *five]) is None,
          "a consulate whose interviews never stopped for 30 days isn't interviewing again")
    check(again(["2026-08-28", "2026-09-10", *five]) == "2026-11",
          "two early interviews, then 53 days with none: again from the first after them")
    check(again([d.replace("2026-11", "2026-09").replace("2026-12-01", "2026-09-28") for d in five], dt.date(2026, 9, 30)) is None,
          "interviews 8 days into the pause follow no 30 days of silence")
    check(again(["2026-09-24", "2026-09-28", "2026-09-28", "2026-10-02", "2026-10-06"], dt.date(2026, 10, 10)) == "2026-09",
          "the pause's first 30 days with none are the silence")
    check(again(five, dt.date(2027, 2, 1)) is None, "it stops being said once the interviews are more than 45 days old")
    check(again(five[:4], cases=[case(consular_interview="2026-11-20", as_of="2026-11-22")]) is None,
          "a sheet's interview on the day of a report sent here may be the same person's, so the two count once")
    check(again(five[:4], cases=[case(consular_interview="2026-11-23", as_of="2026-11-24")]) == "2026-11",
          "a sheet's interview on another day is another person's")
    # One interview is often posted again, by someone else or in another group: a day's posts count once.
    def told(day, *sources) -> dict:
        return case(consular_interview=day, as_of=day, sources=list(sources))
    chats = ("telegram", "whatsapp", "reddit", "facebook", "discord")
    check(again([], cases=[told(d, s) for d in (five[0], five[1], five[3]) for s in chats]) is None,
          "three interviews, each posted in five places, are three people")
    check(again([], cases=[told(d, "telegram") for d in five] + [told(five[0], "telegram")] * 4) is None,
          "five posts in one chat about one day are one, so four days of posts are four")
    check(again([], cases=[told(d, "telegram") for d in [*five, "2026-12-03"]]) == "2026-11-02",
          "posts about five different days are five")
    check(again(five[:4], cases=[told(five[3], "telegram", "nvc-case-dates")]) is None,
          "a case two sources hold is one person in each, never one more")
    check(again([], cases=[told(d, "nvc-case-dates") for d in five]) == "2026-11-02",
          "a sheet has one row a person, so two rows on one day are two")

    # Stored with the reports, and kept as it was when Convex didn't send them.
    check(rs.SINCE_PAUSE_KEY in rs.all_summaries([], TODAY, reports=[])
          and rs.SINCE_PAUSE_KEY not in rs.all_summaries([], TODAY, reports=None),
          "made only when the reports were read")
    body = {build.SINCE_PAUSE: json.dumps({"posts": [{"post": "seoul"}]})}
    check(build.refreshed_posts({build.SINCE_PAUSE}, body) == ["seoul"], "a consulate the list names is refreshed")

    # A consulate sheet sent through a form is as of the day each row was sent.
    csv_text = ("Timestamp,Visa category,U.S. Embassy or Consulate,Documentarily Qualified (DQ) date,Interview date\n"
                "9/1/2025 19:43:18,EB-2,Bridgetown,11/1/2026,12/10/2026\n")
    rows, _ = sheets.parse_tabs([("Form Responses 1", csv_text.encode())],
                                {"key": "nvc-case-dates", "required": ("post",), "min_rows": 1}, TODAY.isoformat())
    check(rows[0]["valid_as_of"] == "2025-09-01" and rows[0]["interview_date"] == "2026-12-10",
          f"a form's timestamp is the row's as-of day: {rows[0]['valid_as_of']}")

    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
