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


# What an account agreed to count, on a saved case: any form's track, never a row; a form with no track gives nothing.
sent = [{"id": "c1", "updates": [{"on": "2026-04-01", "form": "N-400"}, {"on": "2026-04-09", "form": "I-485", "code": "FTA0"},
                                 {"on": "2026-04-11", "form": "I-129"}]}, {"id": "c2"}]
evs, _ = u.events_of({"app": sent})
check([(e["key"], e["form"], e["code"]) for e in evs] == [("app:c1", "N-400", None), ("app:c1", "I-485", "FTA0")], f"a saved case's updates: {evs}")
who, rows = built([record("app", "c1", shows=False, n400_filed="2026-01-05", n400_interview="2026-06-01")], evs[:1])
check(not rows and who[0]["rows"][0]["next_step"] == "interview" and who[0]["rows"][0]["days_in"] == 86, f"counted on its own track: {who}")
check([u.form_name(f) for f in ("n400", "I-821D", "i485j", "I485", "O-1")] == ["N-400", "I-821D", "I-485J", "I-485", None], "either spelling")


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
# How many each noted from filing to the day before the approval: the approval day's update isn't one, and under five
# people there's no figure.
recs, _ = crowd(7, i485_decided="2026-06-10", i485_decision="approved")
evs = [event(f"sheet-a:{i}", f"2026-04-{d + 1:02d}") for i in range(7) for d in range(i + 1)]
who, _ = built(recs, evs + [event(f"sheet-a:{i}", "2026-06-10") for i in range(7)])
until = rs.update_summaries(who, TODAY)["updates:all"]["untilApproval"]
check(until == {"n": 7, "p25": 2, "median": 4, "p75": 6}, f"updates before the approval, a person: {until}")
check(rs.update_summaries(who[:4] + built(crowd(3)[0], crowd(3)[1])[0], TODAY)["updates:all"]["untilApproval"] is None,
      "four approved say nothing")
# One we can't follow 30 days counts until its record stops, never as a no.
recs, evs = crowd(6, as_of="2026-04-12")
who, _ = built(recs, evs)
view = rs.update_summaries(who, TODAY)["updates:all"]
check(view["after"] is None and all(r["followed"].days < 30 for p in who for r in p["rows"]), f"too new to say: {view['after']}")
recs, evs = crowd(6, as_of="2026-12-01")
who, _ = built(recs, evs)
after = rs.update_summaries(who, TODAY)["updates:all"]["after"]
check(after == {"days": 30, "of": 6, "share": 0.0}, f"followed and not approved: {after}")
# Six approved 40 days after their update, six last heard from 10 days after theirs, six approved 20 days after: by day
# 30, six of the twelve still counted on day 20, so half, where leaving the silent six out of a plain count says the same
# and counting them as a no says a third.
spans = [(40, True)] * 6 + [(10, False)] * 6 + [(20, True)] * 6
check(rs.share_by(spans, 30) == 0.5 and rs.share_by(spans, 9) == 0.0, f"each counts until last heard from: {rs.share_by(spans, 30)}")
mixed = [(5, "rfe")] * 5 + [(10, "approved")] * 5 + [(60, None)] * 10
check((rs.share_by(mixed, 30, "rfe"), rs.share_by(mixed, 30, "approved")) == (0.25, 0.25), "two outcomes share one whole")
check(rs.share_by(mixed[:4], 1) is None, "no share from four")

# The floor counts people, never updates: one shared timeline's many updates say nothing alone, in a group of any size.
recs, evs = crowd(6, as_of="2026-12-01")
alone = record("timeline", "tz", i485_receipt="2025-06-20", biometrics="2025-08-20", i485_rfe_issued="2025-12-20", as_of="2026-12-01")
many = [event("timeline:tz", f"2025-09-{d:02d}") for d in range(1, 29, 3)]
quiet, _ = built(recs, evs)
mixed_in, _ = built([*recs, alone], evs + many)
a_view, b_view = (rs.update_summaries(w, TODAY)["updates:all"] for w in (quiet, mixed_in))
check(len(mixed_in) == len(quiet) + 1 and {k: v for k, v in a_view.items()} == {k: v for k, v in b_view.items()},
      f"one shared timeline's ten updates change no figure: {[k for k in a_view if a_view[k] != b_view[k]]}")
one = [event("sheet-a:0", f"2026-05-{d:02d}") for d in range(1, 11)]
who, _ = built([{**r, "i485_rfe_issued": "2026-06-01"} if i == 0 else r for i, r in enumerate(recs)], evs + one)
check(all(n["step"] != "rfe" for n in rs.update_summaries(who, TODAY)["updates:all"]["next"]),
      "ten updates of one public person make no step's figure either")

recs, evs = crowd(6, as_of="2026-12-01")
who, _ = built(recs, evs + [event(f"sheet-a:{i}", f"2026-05-{i + 1:02d}", "FTA0") for i in range(6)])
figures = rs.update_summaries(who, TODAY)
check([(figures[f"updates:code:{c}"]["updates"], figures[f"updates:code:{c}"]["silent"]) for c in ("silent", "FTA0")] == [(6, 6), (6, 0)],
      "a silent update and each code have figures of their own")

# A day is kept from the case's filing day, or with none from UPDATES_FROM, to the day it was reported.
_, rows = built([record("sheet-a", "1", i485_receipt="2026-01-05", as_of="2026-12-01")],
                [event("sheet-a:1", d, "FTA0") for d in ("2006-06-22", "2026-01-04", "2026-01-05")]
                + [{**event("sheet-a:1", "2026-04-02"), "told": "2026-04-01"}])
check([r["on_day"] for r in rows] == ["2026-01-05"], f"no update before the filing or after its report: {rows}")
_, rows = built([record("sheet-a", "1", biometrics="2026-02-02")],
                [event("sheet-a:1", d) for d in ("2018-12-31", "2019-01-01")])
check([r["on_day"] for r in rows] == ["2019-01-01"], f"with no filing day, from the first day updates can be real: {rows}")

# Asylum stays out, and a repeat is the same person again.
who, _ = built([record("sheet-a", "1", **{**dates, "category": "Asylum"})], [event("sheet-a:1", "2026-03-01")])
check(who == [], "asylum stays out")

cols = u.case_columns(built([a], [event("sheet-a:1", "2026-03-01"), event("sheet-a:1", "2026-04-10", "FTA1")])[1])
check(cols == {"sheet-a:1": {"updates_n": 2, "silent_n": 1, "last_update": "2026-04-10"}}, f"the case's own counts: {cols}")
check(all(c in r for r in built([a], [event("sheet-a:1", "2026-03-01")])[1] for c in u.COLUMNS), "every column on every row")

stages = {name for track in u.TRACKS.values() for name, _ in track}
check(stages == set(st._WORDS["updateStages"]), f"every stage has its words for the search: {stages ^ set(st._WORDS['updateStages'])}")

# Between two steps: of the people whose cases went through a stage, those who noted an update in it, and how many each.
recs, evs = crowd(8, interview="2026-06-01", as_of="2026-12-01")
who, _ = built(recs, evs[:6] + [event(f"sheet-a:{i}", f"2026-05-{i + 1:02d}") for i in range(6)])
who += built([record("sheet-b", "x", i485_receipt="2025-03-01", biometrics="2025-04-01", as_of="2026-12-01")],
             [event("sheet-b:x", "2025-05-01")])[0]
view = rs.update_summaries(who, TODAY)["updates:all"]
check([s for s in view["between"] if s["stage"] == "biometrics"] == [{"stage": "biometrics", "of": 6, "had": 6, "median": 2}],
      f"between biometrics and the next step, a stage still open left out: {view['between']}")

if FAILED:
    sys.exit(f"{len(FAILED)} failed")
