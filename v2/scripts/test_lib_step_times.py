#!/usr/bin/env python3
"""How long each USCIS step takes, from the receipts the sample watched move (lib_step_times.py, plan N27 E.1).

    python3 scripts/test_lib_step_times.py

The cases the plan names: a skipped step, a status that comes back, a reopened case, a case first read mid-way and the
fall clock change; and the censoring that keeps the times from leaning toward the fast cases.
"""
from __future__ import annotations

import datetime as dt
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_step_times import (  # noqa: E402
    MIN_ELIGIBLE, Visit, curve, dated, eastern_day, entries, history_from_rows, percentile, receipt_road, step_figures,
    step_of,
)

fails: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


RECEIVED = "Case Was Received and A Receipt Notice Was Sent"
BIO = "Biometrics Appointment Was Scheduled"
PROCESSING = "USCIS Is currently Processing the Case"
APPROVED = "Case Was Approved"
RFE = "Request for Additional Evidence Was Sent"
RFE_BACK = "Response To USCIS' Request For Evidence Was Received"
CARD = "Card Was Mailed To Me"
DENIED = "Case Was Denied"


def v(status, grp, first, last, on=None, office=None):
    return Visit(status=status, grp=grp, first_seen=first, last_seen=last, usc_on=on, office=office)


def by_id(rows):
    return {r[0]: r for r in rows}


# ---- the steps, from the one list ----
check(step_of(RECEIVED, "waiting") == "received", "a received title is the received step")
check(step_of("Case Was Received", "waiting") == "received", "the short received title too")
check(step_of("Case Was Updated To Show Fingerprints Were Taken", "waiting") == "biometrics", "fingerprints taken is biometrics")
check(step_of(RFE, "rfe") == "evidence", "an evidence request")
check(step_of(RFE_BACK, "waiting") == "evidence-answered", "the answer to an evidence request isn't a new request")
check(step_of(CARD, "approved") == "card", "a card mailed is the card step, though its group is approved")
check(step_of("Case Approved", "approved") == "approved", "an approval")
check(step_of("Case Was Rejected", "rejected") == "closed", "a rejection closes")
check(step_of("Some Title Nobody Has Seen", "waiting") == "other", "an unknown waiting title is another update")
check(step_of("Some Title Nobody Has Seen", "rfe") == "evidence", "an unknown title in the evidence group is a request")

# ---- dating each status ----
d = dated([v(RECEIVED, "waiting", "2026-11-25", "2026-11-25", on="2026-11-03"),
           v(BIO, "waiting", "2026-12-02", "2026-12-09", on="2026-11-28"),
           v(PROCESSING, "waiting", "2026-12-16", "2026-12-16", on="2026-12-30")])
check(d[0].start == "2026-11-03" and not d[0].rough, "the first status takes USCIS's own day")
check(d[1].start == "2026-11-28" and not d[1].rough, "a later status takes USCIS's day inside its window")
check(d[2].start == "2026-12-12" and d[2].rough, "a USCIS day outside the window gives way to the window's middle")
d = dated([v(BIO, "waiting", "2026-11-25", "2026-11-25")])
check(d[0].start is None, "a status first read mid-way, with no day of its own, has no start")

# ---- received to each step: one case, exact ----
case = {"form": "I-485", "office": None, "visits": [
    v(RECEIVED, "waiting", "2026-11-04", "2026-12-02", on="2026-11-03"),
    v(BIO, "waiting", "2026-12-09", "2026-12-23", on="2026-12-05"),
    v(APPROVED, "approved", "2026-12-30", "2027-01-06", on="2026-12-28")]}
e = by_id(entries(case))
check(e["received-biometrics"][1:3] == (64, 32), f"received to biometrics: 32 days, watched 64 ({e['received-biometrics']})")
check(e["received-decided"][1:3] == (64, 55), f"received to decided: 55 days ({e['received-decided']})")
check(e["biometrics-decided"][1:3] == (32, 23), f"biometrics to decided: 23 days ({e['biometrics-decided']})")

# ---- a skipped step: approved with no biometrics drops out of biometrics' figure, never counted as waiting ----
skip = {"form": "I-485", "office": None, "visits": [
    v(RECEIVED, "waiting", "2026-11-04", "2026-12-02", on="2026-11-03"),
    v(APPROVED, "approved", "2026-12-09", "2026-12-09", on="2026-12-07")]}
e = by_id(entries(skip))
check(e["received-biometrics"][2] == "skipped", "a case decided without biometrics is a skip, not a censored wait")
check(e["received-decided"][2] == 34, "and its decision is still timed")

# ---- still waiting: counted as at least this long ----
wait = {"form": "I-485", "office": None, "visits": [v(RECEIVED, "waiting", "2026-11-04", "2026-12-20", on="2026-11-03")]}
e = by_id(entries(wait))
check(e["received-biometrics"][1:3] == (47, None), "a case still at received is watched 47 days and hasn't left")

# ---- a status that comes back doesn't restart a clock ----
back = {"form": "I-485", "office": None, "visits": [
    v(RECEIVED, "waiting", "2026-11-04", "2026-11-25", on="2026-11-03"),
    v(BIO, "waiting", "2026-12-02", "2026-12-02", on="2026-11-30"),
    v(RECEIVED, "waiting", "2026-12-09", "2026-12-09", on="2026-12-08"),
    v(APPROVED, "approved", "2026-12-16", "2026-12-16", on="2026-12-15")]}
e = by_id(entries(back))
check(e["received-biometrics"][2] == 27, "biometrics is timed from the first received day")
check(e["received-decided"][2] == 42, "the decision too: the received status coming back is no new filing")
check(sum(1 for x in entries(back) if x[0] == "received-decided") == 1, "one entry a case, however often a status comes back")

# ---- a reopened case is timed to its first decision ----
reopened = {"form": "I-485", "office": None, "visits": [
    v(RECEIVED, "waiting", "2026-11-04", "2026-11-25", on="2026-11-03"),
    v(DENIED, "denied", "2026-12-02", "2026-12-02", on="2026-12-01"),
    v("Case Was Reopened For Reconsideration", "waiting", "2026-12-09", "2026-12-09", on="2026-12-08"),
    v(BIO, "waiting", "2026-12-16", "2026-12-16", on="2026-12-15"),
    v(APPROVED, "approved", "2026-12-23", "2026-12-23", on="2026-12-22")]}
e = by_id(entries(reopened))
check(e["received-decided"][2] == 28, "the clock stops at the first decision")
check(e["received-biometrics"][2] == "skipped", "a step after the first decision is never counted")

# ---- a card after an approval is timed from the approval ----
card = {"form": "I-765", "office": None, "visits": [
    v(RECEIVED, "waiting", "2026-11-04", "2026-11-25", on="2026-11-03"),
    v("Case Approved", "approved", "2026-12-02", "2026-12-02", on="2026-12-01"),
    v(CARD, "approved", "2026-12-09", "2026-12-09", on="2026-12-07")]}
e = by_id(entries(card))
check(e["approved-card"][2] == 6, "approved to the card in the mail: 6 days")
check(e["received-decided"][2] == 28, "and the decision is the approval, not the card")

# ---- a case first read mid-way gives only what it can ----
mid = {"form": "I-485", "office": None, "visits": [
    v(BIO, "waiting", "2026-11-25", "2026-11-25"),
    v(APPROVED, "approved", "2026-12-02", "2026-12-02", on="2026-12-01")]}
e = by_id(entries(mid))
check("received-decided" not in e and "biometrics-decided" not in e,
      "first read at biometrics with no day: nothing from received, nothing from biometrics")
mid_dated = {"form": "I-485", "office": None, "visits": [
    v(BIO, "waiting", "2026-11-25", "2026-11-25", on="2026-11-20"),
    v(APPROVED, "approved", "2026-12-02", "2026-12-02", on="2026-12-01")]}
e = by_id(entries(mid_dated))
check("received-decided" not in e and e["biometrics-decided"][2] == 11,
      "first read at biometrics with USCIS's day: biometrics to decided counts, received to decided can't")
given = {"form": "I-485", "office": None, "received_on": "2026-11-20", "visits": mid_dated["visits"]}
check(by_id(entries(given))["received-decided"][2] == 11, "a received day given from elsewhere, days before our first look, times it")
late = {"form": "I-485", "office": None, "received_on": "2026-11-01", "visits": mid_dated["visits"]}
check("received-decided" not in by_id(entries(late)), "a received day weeks before our first look was never watched from received")
slow = {"form": "I-485", "office": None, "visits": [v(RECEIVED, "waiting", "2026-11-25", "2026-12-20", on="2026-11-03")]}
check(entries(slow) == [], "a case first read three weeks after it was received isn't timed from received: it'd lean slow")
first_final = {"form": "I-485", "office": None, "visits": [v(APPROVED, "approved", "2026-11-25", "2026-12-25", on="2026-10-01")]}
check(entries(first_final) == [], "a case first read already decided was never watched move")

# ---- the fall clock change: days are Eastern days ----
check(eastern_day(dt.datetime(2026, 11, 1, 5, 30, tzinfo=dt.timezone.utc)) == "2026-11-01", "1:30 AM EDT on Nov 1 is Nov 1")
check(eastern_day(dt.datetime(2026, 11, 1, 6, 30, tzinfo=dt.timezone.utc)) == "2026-11-01", "1:30 AM EST, the hour again, is Nov 1")
check(eastern_day(dt.datetime(2026, 11, 2, 4, 30, tzinfo=dt.timezone.utc)) == "2026-11-01", "11:30 PM EST on Nov 1 is still Nov 1")
check(eastern_day(1793511000000) == eastern_day(dt.datetime.fromtimestamp(1793511000, tz=dt.timezone.utc)),
      "a Convex stamp in milliseconds reads the same")
fall = {"form": "I-485", "office": None, "visits": [
    v(RECEIVED, "waiting", "2026-10-31", "2026-10-31", on="2026-10-30"),
    v(BIO, "waiting", "2026-11-02", "2026-11-02", on="2026-11-01")]}
check(by_id(entries(fall))["received-biometrics"][2] == 2, "across the clock change: 2 days, never 1 or 3")

# ---- the curve and its percentiles: censoring keeps the slow cases in ----
rows = [(100, 10)] * 20 + [(100, None)] * 20  # half left at day 10, half still waiting after 100 days
c = curve(rows, min_eligible=10)
check(percentile(c, 0.5)["days"] == 10, "half left by day 10")
check(percentile(c, 0.75) is None, "three in four never left inside 100 days: no 75th percentile, never a guess")
young = [(5, None)] * 40 + [(5, 3)] * 5
c = curve(young, min_eligible=10)
check(max(p[0] for p in c) == 5, "the curve stops where the watching stops: never past 5 days")
check(percentile(c, 0.5) is None, "a young step with few exits has no median yet")
check(curve([(30, 5)] * (MIN_ELIGIBLE - 1)) == [], f"under {MIN_ELIGIBLE} cases, no curve at all")
mixed = [(60, 20)] * 30 + [(15, None)] * 30
c = curve(mixed, min_eligible=10)
p = percentile(c, 0.5)
check(p["days"] == 20, f"cases watched 15 days and still waiting leave the count after day 15 ({p})")
check(p["low"] <= 20 <= p["high"] or p["high"] is None, "the median's range holds it")

# ---- the figures: by form, then by office with enough cases; no receipt number anywhere ----
hist = []
for i in range(80):
    rec = "2026-10-01"
    bio = (dt.date(2026, 10, 1) + dt.timedelta(days=20 + i % 10)).isoformat()
    hist.append({"form": "I-485", "office": "NBC" if i < 40 else None, "visits": [
        v(RECEIVED, "waiting", "2026-10-02", "2026-10-15", on=rec),
        v(BIO, "waiting", bio, "2026-12-20", on=bio)]})
figs = step_figures(hist, as_of="2026-12-20", since="2026-10-01")
rb = [f for f in figs["figures"] if f["id"] == "received-biometrics"]
check(any(f["office"] is None and f["form"] == "I-485" and f["entered"] == 80 for f in rb), "one figure for every office together")
check(any(f["office"] == "NBC" and f["entered"] == 40 for f in rb), "and one for an office with enough cases")
allf = next(f for f in rb if f["office"] is None)
check(24 <= allf["median"] <= 25, f"the median's in the middle of 20 to 29 days ({allf['median']})")
check(allf["reported"] == "i485-bio", "the I-485's biometrics figure names the reported step it sits beside")
check(figs["days"] == 80 and figs["since"] == "2026-10-01", "the doc says how long it's measured so far")
import json, re  # noqa: E401,E402
check(not re.search(r"[A-Z]{3}\d{10}", json.dumps(figs)), "no receipt number in the figures")

# ---- one receipt's road, as the lookup shows it ----
road = receipt_road(case["visits"])
check([s["step"] for s in road["steps"]] == ["received", "biometrics", "approved"], "the road lists each step in order")
check(road["received_on"] == "2026-11-03" and road["steps"][1]["after_days"] == 32, "each step says how long after received")
check(road["steps"][2]["exact"] is True, "a day USCIS gave is marked as its own")
rough = receipt_road([v(RECEIVED, "waiting", "2026-11-25", "2026-11-25"), v(BIO, "waiting", "2026-12-09", "2026-12-09")])
check(rough["received_on"] is None and rough["steps"][1]["exact"] is False and rough["steps"][1]["on"] == "2026-12-02",
      "with no day of USCIS's, a step is dated between our two looks and marked so")

# ---- rows from the table become histories, a receipt at a time ----
table = [("IOE0000000001", "I-485", RECEIVED, "waiting", "2026-11-03", "2026-11-25", "2026-12-02", None),
         ("IOE0000000001", "I-485", BIO, "waiting", "2026-12-05", "2026-12-09", "2026-12-23", "NBC"),
         ("IOE0000000002", "I-765", RECEIVED, "waiting", None, "2026-11-25", "2026-11-25", None)]
hs = list(history_from_rows(table))
check(len(hs) == 2 and hs[0]["form"] == "I-485" and hs[0]["office"] == "NBC" and len(hs[0]["visits"]) == 2,
      "two receipts, the first with its office and two statuses")
check("receipt" not in hs[0], "a history carries no receipt number into the figures")

# ---- the road's shared cases: src/lib/uscisSteps.ts reads the same file and must agree ----
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "road_cases.json"), encoding="utf-8") as f:
    shared = json.load(f)["cases"]
for c in shared:
    got = receipt_road([Visit(x["status"], x["grp"], x["first_seen"], x["last_seen"], x["usc_on"]) for x in c["visits"]])
    want = [{k: s[k] for k in ("step", "on", "exact", "after_days")} for s in got["steps"]]
    check(got["received_on"] == c["received_on"] and want == c["steps"], f"road case: {c['name']}")

if fails:
    print(f"\n{len(fails)} failed")
    sys.exit(1)
print("\nall passed")
