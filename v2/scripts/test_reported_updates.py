#!/usr/bin/env python3
"""Account updates (lib_reported_updates, lib_reported_summary.update_summaries): one silent update a day a person, what
came next from the case's own dates, the figures before an approval, and nothing shared on this site as a row or exact
in a small group."""
from __future__ import annotations

import datetime as dt
import sys

import lib_reported_cases as rc
import lib_reported_steps as st
import lib_reported_summary as rs
import lib_reported_updates as u

FAILED = []
TODAY = dt.date(2026, 12, 29)


def check(ok: bool, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILED.append(what)


def record(source: str, key: str, shows: bool = True, **over) -> dict:
    return {"source": source, "key": key, "shows": shows, "category": "EB-2", "office": "SFV", **over}


def built(records: list[dict], events: list[dict]) -> tuple[list[dict], list[dict]]:
    """(the people, the rows) for merge records and their events, as the build makes them."""
    cases = rc.merge(records)
    who = u.people(cases, u.events_by_person(events, cases), TODAY)
    return who, u.listed_rows(who)


def event(key: str, on: str, code: str | None = None, form: str = "I-485") -> dict:
    return {"key": key, "on": on, "form": form, "code": code, "filed": None}


dates = {"i485_receipt": "2026-01-05", "biometrics": "2026-02-02", "interview": "2026-05-04", "i485_decided": "2026-06-10",
         "i485_decision": "approved", "as_of": "2026-06-20"}
a = record("sheet-a", "1", **dates)
_, rows = built([a], [event("sheet-a:1", d) for d in ("2026-03-01", "2026-03-01", "2026-04-10", "2026-06-10", "2026-06-15")]
                + [event("sheet-a:1", "2026-04-10", "FTA0")])
silent = [r for r in rows if r["sort"] == "silent"]
check([r["on_day"] for r in silent] == ["2026-03-01", "2026-06-10", "2026-06-15"], "one silent update a day a person")
check([r["sort"] for r in rows if r["on_day"] == "2026-04-10"] == ["code"], "a day with a code wasn't a silent one")
check([(r["form"], r["nth"], r["gap"], r["days_in"]) for r in silent][:2] == [("I-485", 1, None, 55), ("I-485", 3, 61, 156)],
      f"its count, the days since the one before and since filing: {silent[:2]}")
first = silent[0]
check((first["stage"], first["next_step"], first["next_days"], first["to_approval"], first["next_code"], first["next_code_days"])
      == ("biometrics", "interview", 64, 101, "FTA0", 40), f"the stage it came in and what came next: {first}")
check((silent[1]["stage"], silent[1]["to_approval"]) == ("approved", 0), "the approval day itself")
late = silent[2]
check((late["stage"], late["next_step"], late["to_approval"]) == ("approved", None, None), f"one after the approval has nothing to come: {late}")

_, rows = built([record("sheet-a", "1", i485_receipt="2026-01-05", i485_decided="2026-05-01", i485_decision="denied")],
                [event("sheet-a:1", "2026-03-01")])
check(rows[0]["to_approval"] is None and rows[0]["next_step"] is None, "a denial is no approval")

_, rows = built([record("sheet-a", "1", biometrics="2026-02-02", as_of="2026-04-01")], [event("sheet-a:1", "2026-03-01")])
check(len(rows) == 1 and rows[0]["filed"] is None and rows[0]["days_in"] is None and rows[0]["stage"] == "biometrics",
      f"a case with no filing day is still a row: {rows}")

# Two sheets with the same person once.
two = [record("sheet-a", "1", **dates), record("sheet-b", "9", **dates)]
who, rows = built(two, [event("sheet-a:1", "2026-03-01"), event("sheet-b:9", "2026-03-01")])
check(len(who) == 1 and len(rows) == 1, f"one person, one update: {len(who)} people, {len(rows)} rows")

# A timeline shared here or a saved case is never a row, and never exact in a small group.
own = [record(source, f"{source}{i}", shows=True, i485_receipt=f"2026-01-{10 + 2 * i + n:02d}", office="HOU")
       for n, source in enumerate(("timeline", "app")) for i in range(3)]
mine = [event(f"{r['source']}:{r['key']}", "2026-03-01") for r in own]
who, rows = built(own, mine)
check(not rows and len(who) == 6, f"never a row: {len(rows)}")
view = rs.update_summaries(who, TODAY)["updates:office:HOU"]
check(view["people"] == 5 and view["updates"] == 5, f"six shared here count five: {view['people']}")
check("updates:office:HOU" not in rs.update_summaries(who[:4], TODAY), "under five people, no figure at all")


def crowd(n: int, **over) -> tuple[list[dict], list[dict]]:
    """`n` public posts, a day apart in filing so none reads as another's repeat."""
    recs = [record("sheet-a", str(i), i485_receipt=f"2026-01-{i + 1:02d}", biometrics=f"2026-03-{i + 1:02d}",
                   priority_date=f"2024-02-{i + 1:02d}", **over) for i in range(n)]
    return recs, [event(f"sheet-a:{i}", f"2026-04-{i + 1:02d}") for i in range(n)]


# Before an approval: the two weeks before, the approval day left out, approved 84 days or more after filing.
recs, evs = crowd(6, i485_decided="2026-06-10", i485_decision="approved")
who, _ = built(recs, evs + [event(f"sheet-a:{i}", "2026-06-10") for i in range(6)])
view = rs.update_summaries(who, TODAY)["updates:all"]
check(view["before"]["people"] == 6 and sum(view["before"]["updates"]) == 6 and view["before"]["updates"][-1] == 0
      and len(view["before"]["updates"]) == rs.BEFORE_SPANS, f"the approval day is in no span: {view['before']}")
# One we can't follow 30 days is left out of the share, never counted as a no.
recs, evs = crowd(6, as_of="2026-04-12")
who, _ = built(recs, evs)
view = rs.update_summaries(who, TODAY)["updates:all"]
check(view["after"] is None and all(r["followed"].days < 30 for p in who for r in p["rows"]), f"too new to say: {view['after']}")
recs, evs = crowd(6, as_of="2026-12-01")
who, _ = built(recs, evs)
after = rs.update_summaries(who, TODAY)["updates:all"]["after"]
check(after == {"days": 30, "of": 6, "approved": 0}, f"followed and not approved: {after}")

# Asylum stays out, and a repeat is the same person again.
who, _ = built([record("sheet-a", "1", **{**dates, "category": "Asylum"})], [event("sheet-a:1", "2026-03-01")])
check(who == [], "asylum stays out")

cols = u.case_columns(built([a], [event("sheet-a:1", "2026-03-01"), event("sheet-a:1", "2026-04-10", "FTA1")])[1])
check(cols == {"sheet-a:1": {"updates_n": 2, "silent_n": 1, "last_update": "2026-04-10"}}, f"the case's own counts: {cols}")
check(all(c in r for r in built([a], [event("sheet-a:1", "2026-03-01")])[1] for c in u.COLUMNS), "every column on every row")

stages = {name for track in u.TRACKS.values() for name, _ in track}
check(stages == set(st._WORDS["updateStages"]), f"every stage has its words for the search: {stages ^ set(st._WORDS['updateStages'])}")

if FAILED:
    sys.exit(f"{len(FAILED)} failed")
