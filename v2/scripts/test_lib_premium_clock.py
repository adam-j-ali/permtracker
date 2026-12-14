#!/usr/bin/env python3
"""lib_premium_clock keeps the site's premium clock: the periods, the last days and what each status is to a clock.

Held to scripts/fixtures/premium_clock.json, which convex/lib/perm/calculators/premiumClock.test.ts reads too, so the
two halves can't drift. Then one receipt's history through clocks() and the figures, so a clock the sample didn't
watch begin never counts and a refund never reads as a clock met.

Run: python3 scripts/test_lib_premium_clock.py
"""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import lib_premium_clock as P  # noqa: E402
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

    print(f"{N - len(FAILS)} of {N} checks passed")
    for f in FAILS:
        print("FAIL", f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
