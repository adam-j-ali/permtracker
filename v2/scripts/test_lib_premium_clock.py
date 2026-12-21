#!/usr/bin/env python3
"""lib_premium_clock keeps the site's premium clock: the periods, the last days and what each status is to a clock.

Held to scripts/fixtures/premium_clock.json, which convex/lib/perm/calculators/premiumClock.test.ts reads too, so the
two halves can't drift. Then one receipt's history through clocks() and the figures, so a clock the sample didn't
watch begin never counts and a refund never reads as a clock met. Then the clock's last day split by what USCIS did
(an approval, a denial or a request for evidence, which meets the clock and decides nothing), the clocks missed
followed to their decision, and the days a premium case usually takes to be decided.

Run: python3 scripts/test_lib_premium_clock.py
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import lib_premium_clock as P  # noqa: E402
from lib_holidays import workdays_between  # noqa: E402
from lib_step_times import Visit  # noqa: E402

FIXTURE = json.loads((pathlib.Path(__file__).resolve().parent / "fixtures" / "premium_clock.json").read_text())
FAILS: list[str] = []
N = 0


def check(label: str, ok: bool, detail: str = "") -> None:
    global N
    N += 1
    if not ok:
        FAILS.append(f"{label} {detail}".strip())


def v(status: str, grp: str, first: str, last: str, usc_on: str | None = None) -> Visit:
    return Visit(status, grp, first, last, usc_on)


def plus(day: str, n: int) -> str:
    return (dt.date.fromisoformat(day) + dt.timedelta(days=n)).isoformat()


START = "2026-12-01"  # "Case Was Changed" between our looks of Nov 30 and Dec 2


def premium(events: list[tuple[str, str, str]], last_look: str) -> dict:
    """An I-129 changed to premium on START, then each (status, group, USCIS's day) first seen the day after its day,
    the newest held to `last_look`."""
    days = [on for _, _, on in events]
    visits = [v("USCIS Is currently Processing the Case", "waiting", "2026-11-26", "2026-11-30"),
              v("Case Was Changed To A Premium Processing Case", "waiting", "2026-12-02", days[0] if days else last_look)]
    for n, (status, grp, on) in enumerate(events):
        visits.append(v(status, grp, plus(on, 1), days[n + 1] if n + 1 < len(days) else last_look, on))
    return {"form": "I-129", "visits": visits}


def bdays(day: str) -> int:
    """Business days from START to `day`, by the clock's own count."""
    return workdays_between(dt.date.fromisoformat(START), dt.date.fromisoformat(day))


APPROVED = ("Case Was Approved", "approved")
RFE = ("Request for Evidence Was Sent", "rfe")
REFUND = ("Premium Processing Fee Will Be Refunded", "waiting")
RESTART = ("Response Was Received And My Premium Processing Clock Was Restarted", "waiting")


def main() -> int:
    check("periods", P.PREMIUM_BUSINESS_DAYS == FIXTURE["days"], str(P.PREMIUM_BUSINESS_DAYS))
    check("the I-140's longer period", P.I140_LONGER_BUSINESS_DAYS == FIXTURE["i140_longer"])
    for c in FIXTURE["deadlines"]:
        got = P.deadline(c["start"], c["days"])
        check(f"deadline {c['start']} + {c['days']}", got == c["deadline"], f"got {got}, want {c['deadline']}")
    for c in FIXTURE["kinds"]:
        got = P.event_kind(c["form"], c["status"], c["grp"])
        check(f"kind {c['form']} {c['status']!r}", got == c["kind"], f"got {got}, want {c['kind']}")

    # Watched from its start (we saw it the day after the page changed), decided on business day 3.
    watched = {"form": "I-129", "visits": [
        v("USCIS Is currently Processing the Case", "waiting", "2026-11-26", "2026-11-30"),
        v("Case Was Changed To A Premium Processing Case", "waiting", "2026-12-02", "2026-12-03"),
        v("Case Approved", "approved", "2026-12-05", "2026-12-14", "2026-12-04"),
    ]}
    got = list(P.clocks(watched))
    check("one clock", len(got) == 1, str(got))
    if got:
        k = got[0]
        check("dated between our looks", k["start"] == "2026-12-01", str(k))
        check("watched from its start", k["watched"] is True, str(k))
        check("acted on business day 3", k["end"] == "acted" and k["lasted"] == 3, str(k))

    # First read weeks into its premium status: never stands for a quick clock.
    late = {"form": "I-129", "visits": [
        v("Premium Processing Clock Started for My Case", "waiting", "2026-12-07", "2026-12-14", "2026-11-02"),
    ]}
    got = list(P.clocks(late))
    check("a clock first read weeks in isn't watched", len(got) == 1 and got[0]["watched"] is False, str(got))

    # An undated change between looks a week apart has no start.
    loose = {"form": "I-129", "visits": [
        v("USCIS Is currently Processing the Case", "waiting", "2026-11-22", "2026-11-23"),
        v("Case Was Changed To A Premium Processing Case", "waiting", "2026-11-30", "2026-12-14"),
    ]}
    got = list(P.clocks(loose))
    check("looks too far apart date nothing", len(got) == 1 and got[0]["start"] is None, str(got))

    # The I-765's period waits for its prerequisites: "Changed" alone starts nothing.
    ead = {"form": "I-765", "visits": [
        v("Case Was Received", "waiting", "2026-11-25", "2026-11-28", "2026-11-20"),
        v("Case Was Changed To A Premium Processing Case", "waiting", "2026-11-30", "2026-12-14"),
    ]}
    check("no I-765 clock from Changed", list(P.clocks(ead)) == [])

    # A refund standing as the newest status counts as one now, and as no clock met.
    refund = {"form": "I-140", "visits": [
        v("Premium Processing Fee Will Be Refunded", "waiting", "2026-11-25", "2026-12-14", "2025-07-01"),
    ]}
    pc = P.PremiumClocks("2026-11-25")
    for h in (watched, late, loose, ead, refund):
        pc.add(h)
    doc = pc.figures("2026-12-14")
    by = {f["form"]: f for f in doc["forms"]}
    check("receipts in premium", by["I-129"]["receipts"] == 3 and by["I-765"]["receipts"] == 1, str(by["I-129"]))
    check("one watched I-129 clock", by["I-129"]["watched"] == 1 and by["I-129"]["acted"] == 1, str(by["I-129"]))
    check("the refund standing now", by["I-140"]["refunds_now"]["n"] == 1 and by["I-140"]["refunds_now"]["oldest"] == "2025-07-01")
    check("no receipt number", "IOE" not in json.dumps(doc))

    # The clock's last day, split by what USCIS did, and the clocks it missed followed to their decision.
    last = "2027-01-08"
    cases = {
        "approved in time": premium([(*APPROVED, "2026-12-04")], last),
        "evidence in time": premium([(*RFE, "2026-12-08")], last),
        "denied in time": premium([("Case Was Denied", "denied", "2026-12-09")], last),
        "refunded, then approved": premium([(*REFUND, "2026-12-28"), (*APPROVED, "2027-01-05")], last),
        "approved late": premium([(*APPROVED, "2026-12-29")], last),
        "approved later still": premium([(*APPROVED, "2026-12-30")], last),
        "nothing yet": premium([], last),
    }
    pc = P.PremiumClocks("2026-11-25")
    for h in cases.values():
        pc.add(h)
    p15 = next(f for f in pc.figures(last)["forms"] if f["form"] == "I-129")["periods"][0]
    check("watched through day 15", p15["watched"] == 7, str(p15))
    check("an approval, a denial and a request for evidence apart",
          (p15["approved"], p15["denied"], p15["evidence"]) == (1, 1, 1), str(p15))
    check("the three add up to the clock met", p15["acted"] == p15["approved"] + p15["denied"] + p15["evidence"], str(p15))
    m = p15["missed"]
    check("the clocks missed", m["n"] == 4 and m["n"] == p15["watched"] - p15["acted"], str(m))
    check("one missed showed the refund", m["refunded"] == 1, str(m))
    check("missed, then decided or still waiting", (m["decided"], m["evidence"], m["waiting"]) == (3, 0, 1), str(m))
    past = sorted(bdays(d) - 15 for d in ("2027-01-05", "2026-12-29", "2026-12-30"))
    check("a decision's business days past the last day, the middle one", m["median_days_past"] == past[1],
          f"got {m['median_days_past']}, want {past[1]} of {past}")

    # How long a premium case takes to be decided: each receipt's first clock to its first decision, whatever came
    # between; half of 30 by the day the 15th was.
    answered = premium([(*RFE, "2026-12-08"), (*RESTART, "2026-12-15"), (*APPROVED, "2026-12-17")], last)
    got = list(P.clocks(answered))
    check("an answered request: two clocks", len(got) == 2 and got[1]["restart"] is True, str(got))
    if got:
        check("the first clock is timed to the decision after the answer", got[0]["decided"] == bdays("2026-12-17"),
              str(got[0]))
    pc = P.PremiumClocks("2026-11-25")
    for _ in range(14):
        pc.add(premium([(*APPROVED, "2026-12-04")], last))
    for _ in range(15):
        pc.add(premium([(*APPROVED, "2026-12-11")], last))
    pc.add(answered)
    d = next(f for f in pc.figures(last)["forms"] if f["form"] == "I-129")["decided_in"]
    check("one first clock per receipt, never the restart", d["cases"] == 30 and d["decided"] == 30, str(d))
    check("half decided by the 15th's day", d["days"] == bdays("2026-12-11"), f"got {d}, want {bdays('2026-12-11')}")
    pc = P.PremiumClocks("2026-11-25")
    for _ in range(29):
        pc.add(premium([(*APPROVED, "2026-12-04")], last))
    d = next(f for f in pc.figures(last)["forms"] if f["form"] == "I-129")["decided_in"]
    check("no day from fewer than 30", d["cases"] == 29 and d["days"] is None, str(d))

    print(f"{N - len(FAILS)} of {N} checks passed")
    for f in FAILS:
        print("FAIL", f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
