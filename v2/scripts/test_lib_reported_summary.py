"""The reported-case figures (scripts/lib_reported_summary.py): windows, the line by month, who's waiting, the I-140s.

Run: python3 scripts/test_lib_reported_summary.py
"""
from __future__ import annotations

import datetime as dt
from pathlib import Path
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lib_reported_summary as rs  # noqa: E402

TODAY = dt.date(2026, 11, 19)


def ago(days: int) -> str:
    return (TODAY - dt.timedelta(days=days)).isoformat()


def i485(filed_ago: int, took: int, **kw) -> dict:
    return {"i485_receipt": ago(filed_ago), "i485_decided": ago(filed_ago - took), "i485_decision": "approved",
            "as_of": ago(filed_ago - took), **kw}


def step(sid: str) -> dict:
    return next(s for s in rs.STEPS if s["id"] == sid)


def main() -> int:
    failures = 0

    def check(ok: bool, what: str) -> None:
        nonlocal failures
        print(("  ok   " if ok else "  FAIL ") + what)
        failures += not ok

    # The window: 6 months once it holds PREFER cases, else 12, else nothing; old cases never outvote new ones.
    old = [i485(1500, 30) for _ in range(200)]                 # decided four years ago, fast
    recent = [i485(200 + k, 150) for k in range(25)]           # decided in the last 6 months, slow
    f = rs.step_figure(old + recent, step("i485-gc"), TODAY)
    check(f["windowDays"] == rs.RECENT_DAYS and f["n"] == 25 and f["median"] == 150 and f["allTime"] == 225,
          "a step with 25 cases in 6 months uses those, never the 200 old fast ones")
    few = [i485(300 + k, 120) for k in range(8)]                # decided 6 to 12 months ago
    f = rs.step_figure(old + few, step("i485-gc"), TODAY)
    check(f["windowDays"] == rs.WIDE_DAYS and f["n"] == 8 and f["median"] == 120,
          "too few in 6 months widens to 12, and says so")
    f = rs.step_figure(old + few[:3], step("i485-gc"), TODAY)
    check(f["windowDays"] is None and f["median"] is None and f["n"] == 3, "under the floor: no figure, the count kept")

    # The histogram: every day counted in one bucket of a round width, the long tail in the last one, nothing lost.
    spread = [i485(d + 10 + k, d) for k, d in enumerate([20, 45, 60, 90, 95, 120, 150, 150, 180, 210, 240, 300,
                                                      330, 365, 400, 420, 500, 610, 700, 900, 1200])]
    f = rs.step_figure(spread, step("i485-gc"), TODAY)
    bins = f["bins"]
    check(bins["width"] in rs.BIN_WIDTHS and len(bins["counts"]) <= rs.BINS_MAX + 1
          and sum(bins["counts"]) == f["n"] == 21, f"buckets hold every case in the window, at a round width: {bins}")
    check(bins["counts"][0] == sum(1 for d in [20, 45, 60] if d < bins["width"]),
          "the first bucket counts the days under its width")
    check(bins["counts"][-1] >= 1 and bins["top"] == bins["width"] * (len(bins["counts"]) - 1),
          "the last bucket is the long tail, from its top day on")
    check(rs.step_figure(old + few[:3], step("i485-gc"), TODAY)["bins"] is None, "under the floor: no buckets")
    # The average beside the median, and the days nine in ten took or less: true of the very cases counted.
    check(rs._average([10, 20, 30, 40, 50, 60, 70, 80, 90, 1000]) == {"mean": 145, "p90": 90}, "nine of ten within 90, one long wait lifts the average")
    check(rs.within([10, 31, 32, 62, 63, 184, 366, 900]) == [[1, 2], [2, 4], [3, 5], [6, 6], [12, 7]],
          "each mark counts everyone at or under it, and the long wait past a year in none")
    check(rs.step_figure(spread, step("i485-gc"), TODAY)["within"][-1][1] <= rs.step_figure(spread, step("i485-gc"), TODAY)["n"]
          and rs.step_figure(old + few[:3], step("i485-gc"), TODAY)["within"] is None, "the marks count the figure's own cases, none under the floor")
    check(rs._average(list(range(1, 10))) == {"mean": 5, "p90": None} and rs._average(list(range(1, 12)))["p90"] == 10,
          "nine cases give no 'nine in ten' (it would be the longest wait), eleven do (ten of them within 10)")
    # A reader's own time frame counts from the same cases as the figure: the same window, the same count, and the
    # figures src/lib/stepTimes.ts works out are these (one fixture, read by its test too).
    kept = rs.step_days(spread, TODAY)["days:employment:i485-gc"]
    since = (TODAY - rs.DAYS_FROM).days - rs.RECENT_DAYS
    check(sum(1 for e, _ in kept["rows"] if e > since) == rs.step_figure(spread, step("i485-gc"), TODAY)["n"],
          "the stored days hold the figure's own cases")
    check([(s["id"], s["bases"]) for s in rs.step_days(spread, TODAY)["days:index"]["steps"]].count(("i485-gc", ["employment"])) == 1,
          "the index names the step and whose cases it holds")
    check("days:family:i485-gc" not in rs.step_days(spread, TODAY), "a family list never holds an employment case")
    # A reader's own category: a list of its own from FLOOR cases, EB-1 with its three kinds, and none for a handful or
    # where every case is that category's anyway.
    def card(cat, n, took=100):
        return [{"category": cat, "i485_receipt": ago(took + 10 + i), "i485_decided": ago(10 + i), "i485_decision": "approved"} for i in range(n)]
    mixed = rs.step_days(card("EB-3", 6, 150) + card("EB-1A", 3) + card("EB-1", 2) + card("EB-2 NIW", 4), TODAY)
    check([d for _, d in mixed["days:eb3:i485-gc"]["rows"]] == [150] * 6 and len(mixed["days:eb1:i485-gc"]["rows"]) == 5,
          "EB-3 alone, and EB-1 with its kinds")
    check("days:eb2-niw:i485-gc" not in mixed and len(mixed["days:employment:i485-gc"]["rows"]) == 15, "four people make no list of their own")
    check([s["categories"] for s in mixed["days:index"]["steps"] if s["id"] == "i485-gc"] == [["eb1", "eb3"]], "the index names the lists there are")
    check("days:eb3:i485-gc" not in rs.step_days(card("EB-3", 9), TODAY), "one category's cases aren't listed twice")
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "step_times_parity.json"), encoding="utf-8") as fh:
        for c in json.load(fh)["cases"]:
            p25, median, p75 = rs._quartiles(c["days"])
            got = {"p25": p25, "median": median, "p75": p75, **rs._average(c["days"]), "within": rs.within(c["days"])}
            check(got == c["figure"], f"the shared fixture of {len(c['days'])} cases: {got}")
    f = rs.step_figure(spread, step("i485-gc"), TODAY)
    check(f["mean"] >= 1 and f["median"] <= f["p90"], "a drawn step carries both")
    check("mean" not in rs.step_figure(old + few[:3], step("i485-gc"), TODAY), "under the floor: no average either")
    check(rs.histogram([10] * 6)["counts"] == [6] or sum(rs.histogram([10] * 6)["counts"]) == 6,
          "a step where everyone took the same days still sums to its count")

    # The direction: the last 6 months against the 6 before, each with PREFER cases.
    before = [i485(400 + k, 200) for k in range(25)]           # decided 200 to 225 days ago
    f = rs.step_figure(recent + before, step("i485-gc"), TODAY)
    check(f["before"] == {"median": 200, "n": 25} and f["median"] == 150, "faster than the 6 months before, both counted")

    # The line by month: 12 months, oldest first, a month under the floor a gap, never a zero.
    months = f["months"]
    check(len(months) == 12 and months[-1]["month"] == "2026-11" and months[0]["month"] == "2025-12",
          "twelve months ending this one")
    check(all(m["median"] is None or m["n"] >= rs.FLOOR for m in months) and any(m["median"] is None for m in months),
          "a month under the floor has no median")

    # A decision step counts only approvals; a denial's days don't read as a green card's.
    denied = [dict(i485(100 + k, 10), i485_decision="denied") for k in range(30)]   # decided inside the 6 months
    f = rs.step_figure(recent + denied, step("i485-gc"), TODAY)
    check(f["n"] == 25 and f["median"] == 150, "denials leave the green card step")

    # Premium and regular apart; premium added later with no day given can't be timed and is left out.
    i140 = lambda p, took, cat="EB-3": {"i140_receipt": ago(100 + took), "i140_decided": ago(100),  # noqa: E731
                                        "i140_decision": "approved", "premium": p, "category": cat}
    cases = [i140("with filing", 12)] * 20 + [i140("none", 180)] * 20 + [i140("after filing", 60)] * 20
    check(rs.step_figure(cases, step("i140-premium"), TODAY)["median"] == 12
          and rs.step_figure(cases, step("i140-regular"), TODAY)["median"] == 180
          and rs.step_figure(cases, step("i140-premium"), TODAY)["n"] == 20, "premium and regular kept apart")
    # Premium added later starts its own clock on the day it was asked for (the board's rule until D7, Nov 25 2026):
    # filed 200 days before the decision, premium asked 14 days before it, counts 14. A day before the filing is the filing.
    later = [dict(i140("after filing", 200), i140_premium_on=ago(114))] * 20
    early = [dict(i140("after filing", 30), i140_premium_on=ago(200))]
    f = rs.step_figure(cases + later + early, step("i140-premium"), TODAY)
    check(f["n"] == 41 and f["median"] == 14, f"premium added later counts from its own day: n={f['n']} median={f['median']}")
    check(rs.spans(early, step("i140-premium"))[0][1] == 30, "premium asked before the filing counts from the filing")
    check(rs.step_figure(later, step("i140-regular"), TODAY)["n"] == 0, "and never as regular")

    # Biometrics a year and a month after filing is a sheet's year slip ("12/5" typed in 2026 for a December 2025
    # appointment stores 12/5/2026), never a wait: 14 such rows made the Dec 2026 row read 394-396 days. Left out.
    bio = lambda took: {"i485_receipt": ago(took + 5), "biometrics": ago(5), "category": "EB-2"}  # noqa: E731
    kept = [d for _, d in rs.spans([bio(35), bio(240), bio(395)], step("i485-bio"))]
    check(kept == [35, 240], f"biometrics past the step's longest believable span is left out: {kept}")

    # A reused or waived biometrics is no appointment, whatever day another source typed for it.
    check(rs.spans([{**bio(35), "biometrics_how": how} for how in ("reused", "waived")], step("i485-bio")) == [],
          "a reused or waived biometrics was counted as a wait")

    # Regular means one kind of case (Dec 8 2026: the row held 8 NIW self-petitions at 440 days, and a PERM-based reader
    # took it for their own wait). The regular row is PERM-based EB-2 and EB-3; the NIW without premium is its own row.
    # Premium too: the NIW's clock is 45 business days and PERM-based cases' 15, so one premium row read 63 days for
    # PERM-based cases that took 12 to 29 (Dec 8 2026).
    niw_premium = [i140("with filing", 63, "EB-2 NIW")] * 20
    check(rs.step_figure(niw_premium, step("i140-premium"), TODAY)["n"] == 0
          and rs.step_figure(niw_premium, step("i140-premium-niw"), TODAY)["median"] == 63, "an NIW with premium is its own row")
    niw = [i140("none", 440, "EB-2 NIW")] * 20
    check(rs.step_figure(niw, step("i140-regular"), TODAY)["n"] == 0
          and rs.step_figure(niw, step("i140-regular-niw"), TODAY)["median"] == 440, "an NIW without premium is its own row")
    # Most reports don't say premium. A PERM-based case that took longer than premium allows (15 business days), with
    # no evidence request, can't have run premium from filing: it counts as regular, and the row says it was inferred.
    unsaid = [i140(None, 99, "EB-2")] * 10 + [i140(None, 84, "EB-3")] * 10
    f = rs.step_figure(unsaid, step("i140-regular"), TODAY)
    check(f["n"] == 20 and f["median"] == 92 and "doesn't say" in (f.get("note") or ""), f"inferred regular: {f}")
    check(rs.step_figure([i140(None, 30, "EB-2")] * 20, step("i140-regular"), TODAY)["n"] == 0,
          "a short wait that doesn't say could be premium: left out")
    check(rs.step_figure([dict(i140(None, 99, "EB-2"), i140_rfe="rfe")] * 20, step("i140-regular"), TODAY)["n"] == 0,
          "an evidence request restarts premium's clock: left out")
    check(rs.step_figure([i140(None, 99, None)] * 20 + [i140(None, 99, "EB-2 NIW")] * 20, step("i140-regular"), TODAY)["n"] == 0,
          "no category, or an NIW (45 business days of premium), is never inferred")

    # The H-1B, one kind of case a row (Dec 14 2026): premium and regular never share a figure.
    def h1b(premium, took, **kw):
        return {"h1b_filed": ago(took + 5), "h1b_decided": ago(5), "h1b_decision": "approved", "as_of": ago(5),
                **({"h1b_premium": premium} if premium else {}), **kw}
    mixed = [h1b("yes", 12)] * 6 + [h1b("none", 150)] * 6 + [h1b(None, 120)] * 6 + [h1b(None, 12)] * 6
    prem, reg = rs.step_figure(mixed, step("h1b-premium"), TODAY), rs.step_figure(mixed, step("h1b-regular"), TODAY)
    check(prem["n"] == 6 and prem["median"] == 12 and reg["n"] == 12 and reg["median"] in (120, 135, 150),
          f"premium, regular (said or past premium's clock), and a short unsaid one in neither: {prem['n']} {reg['n']}")
    check(rs.step_figure([h1b(None, 120, h1b_rfe_issued=ago(60))] * 6, step("h1b-regular"), TODAY)["n"] == 0,
          "an H-1B evidence request restarts premium's clock: left out")
    check(rs.step_figure([h1b("yes", 12, h1b_decision="denied")] * 6, step("h1b-premium"), TODAY)["n"] == 0,
          "a denial is no approval")
    check(not any(s["id"] == "h1b" for s in rs.STEPS), "no H-1B row mixes the two")
    # A family petition's steps are shown with the family-based figures alone.
    fam = [{"i130_receipt": ago(400), "i130_decided": ago(40), "i130_decision": "approved", "category": "Family",
            "as_of": ago(40)}] * 6
    ids = lambda basis: [s["id"] for s in rs.summarize(fam, TODAY, basis=basis)["steps"]]  # noqa: E731
    check("i130" in ids("family") and "i130" not in ids("employment"), "the I-130 is a family-based figure only")
    # The I-130 by filing month: an open petition counts as longer than any approved one, so no day for half until half
    # are approved.
    f130 = lambda filed, decided=None, **kw: {"category": "Family", "i130_receipt": filed, "i130_decided": decided, **kw}  # noqa: E731
    may = [f130("2026-05-01", f"2026-06-{d:02d}") for d in (10, 12, 14, 16, 30)] + [f130("2026-05-01")] * 3
    june = [f130("2026-06-01", "2026-07-01")] * 5 + [f130("2026-06-01")] * 6
    rest = [f130("2026-07-01")] * 4 + [f130("2023-01-01", "2023-02-01")] * 9 + [f130("2026-05-01", "2026-05-20", i130_decision="denied")]
    split = rs.i130_months(may + june + rest, TODAY)
    check(split == [{"month": "2026-05", "people": 8, "approved": 5, "halfDays": 46},
                    {"month": "2026-06", "people": 11, "approved": 5, "halfDays": None}],
          f"half by day 46 or none; under five people, an old month and a denial are out: {split}")
    asked = [{"id": f"f{i}", "i129f_filed": f"2026-01-{i + 1:02d}", "i129f_rfe": f"2026-03-{i + 1:02d}"} for i in range(5)]
    check(next(f for f in rs.summarize(asked, TODAY)["side"] if f["id"] == "own-i129f-rfe")["median"] == 59,
          "an I-129F's request reads the petition's own days, a post's or a shared timeline's")
    check("i130Months" in rs.summarize(fam, TODAY, basis="family") and "i130Months" not in rs.summarize(fam, TODAY),
          "the split is the family summary's alone")
    check(next(s for s in rs.summarize(fam, TODAY, basis="family")["steps"] if s["id"] == "i130")["median"] == 360,
          "and its days are the filing to the approval")

    # Beside the case (D7): each form's own RFEs, issued to answered and answered to the form's approval, and a
    # spouse's H-4 papers, the work permit by the way it went in. One figure list, kept apart from the case's steps.
    check([x["id"] for x in rs.SIDE_STEPS] == [
        "rfe-answer", "rfe-decision", "i485-rfe-answer", "i485-rfe-decision", "i485j", "h4-i539", "h4-ead-together", "h4-ead-alone",
        "i539-visitor", "i539-l2", "i539-student-premium", "i539-student-regular", "opt-premium", "opt-regular", "opt-card",
        "stem-premium", "stem-regular", "stem-card", "i140-noid", "i485-noid", "card-made", "card-made-mail",
        "i765-rfe-answer", "n400-rfe-answer", "i129f-rfe-answer", "i130-rfe-answer", "i129f", "o1-premium", "o1-regular", "i751", "n400",
        *(f"ead-{k}-{t}" for k in ("asylum", "tps", "parole") for t in ("first", "renewal", "card")),
        "i751-bio", "i751-interview", "i751-denied", "n400-bio", "n400-interview", "n400-approved", "n400-denied", "i821", "i821-first", "i821-renewal", "i821-bio", "i821-rfe", "i821-denied",
        "i821d-bio", "i821d", "i821d-first", "i821d-renewal", "i821d-ead", "i821d-rfe", "i821d-denied", "i730", "wage-redetermination",
        "wage-director", "wage-balca", "perm-audit-answer", "perm-audit-decision", "perm-reconsideration", "perm-appeal", "cert-to-i140-eb2", "cert-to-i140-eb3", "i140-denied-niw", "i485-denied", "i130-interview",
        "consular-notice", "hold-visa", "hold-documents-visa", "visa-passport", *(x["id"] for x in rs.OTHER_FORM_STEPS)]
          and all(x["group"] == "side" for x in rs.SIDE_STEPS), "the side figures, in their group")
    side = lambda sid: next(x for x in rs.SIDE_STEPS if x["id"] == sid)  # noqa: E731
    # Notices of intent to deny: apart from the RFEs, no figure under five, and people who aren't listed join by fives.
    # By the status held: a public sheet's own words read as the form's families, a status the form doesn't offer and a family
    # case in none, and the people who shared a timeline here (`quiet`) only by fives.
    held = lambda said, n, days=300, **k: [{"category": "EB-2", "nonimmigrant_status": said, "i485_receipt": "2025-12-01",  # noqa: E731
                                            "i485_decided": (dt.date(2025, 12, 1) + dt.timedelta(days=days + i)).isoformat(), "i485_decision": "approved", **k} for i in range(n)]
    mine = lambda status, n, rfe="no", **k: held(None, n, held_status=status, held_rfe=rfe, **k)  # noqa: E731
    on = dt.date(2026, 11, 20)
    spelled = held("H1B", 1) + held("H-1B", 1) + held("h1b", 3) + held("F1 STEM OPT", 2) + held("F1/F2", 2) + held("F-2", 1) + held("TPS", 9) + held("B1/B2", 9) + held("L1 A/B", 4)
    check([(x["id"], x["n"], x["asked"]) for x in rs.held_status_view(spelled, on, [])] == [("h1b", 5, None), ("f", 5, None)],
          f"the sheets' spellings: {rs.held_status_view(spelled, on, [])}")
    check(rs.held_status_view(held("H1B", 9, category="Family"), on, []) == [] and rs.held_status_view(held("H1B", 9, days=-60, i485_receipt="2024-01-05"), on, []) == [], "never a family case, nor one decided over a year ago")
    check(rs.held_status_view(held("H1B", 4), on, mine("h1b", 4)) == [], "four beside four nobody listed are none")
    got = rs.held_status_view(held("H1B", 5), on, mine("h1b", 4, "yes") + mine("h1b", 5, days=310))[0]
    check((got["n"], got["asked"], got["rfes"]) == (10, 5, 4), f"nine join by five, the earliest decided first: {got}")
    # A TPS case's wait by the country it's for: the public rows give days, so a country gives none. Twenty people at least, by
    # fives, over the last year, and only the median in whole months.
    tps = lambda country, n, start=0, **k: [{"tps_country": country, "i821_filed": "2026-01-05",  # noqa: E731
                                             "i821_approved": (dt.date(2026, 6, 1) + dt.timedelta(days=start + i)).isoformat(), **k} for i in range(n)]
    by_country = rs.tps_country_view(tps("HN", 24) + tps("SV", 29) + tps("UA", 19) + tps(None, 40), on)
    check(by_country == [{"id": "SV", "n": 25, "months": 5}, {"id": "HN", "n": 20, "months": 5}],
          f"nineteen are none, no quartile and no day, the largest first: {by_country}")
    check(rs.tps_country_view(tps("SV", 20, start=3), on) == rs.tps_country_view(tps("SV", 20), on), "three days on everyone's wait moves nothing shown")
    check(rs.tps_country_view(tps("SV", 25, i821_filed="2024-01-05", i821_approved="2025-11-19") + tps("UA", 25, i821_approved=None), on) == [],
          "none approved over a year ago, and none still waiting")
    # A reader's time frame: the same figure over 1, 2, 3, 6 months and any time, under the same floors and fives.
    old = held("H1B", 7, days=200, i485_receipt="2025-03-01", i485_decided=None)
    newer = [dict(c, i485_decided=(on - dt.timedelta(days=10 + i)).isoformat()) for i, c in enumerate(held("H1B", 6))]
    older = [dict(c, i485_decided=(on - dt.timedelta(days=200)).isoformat()) for c in held("H1B", 6)]
    frames = rs.other_frames(lambda days: rs.held_status_view(newer + older, on, [], days))
    check(sorted(frames) == ["1", "2", "3", "6", "all"] and [(k, frames[k][0]["n"]) for k in ("1", "6", "all")] == [("1", 6), ("6", 6), ("all", 12)],
          f"each frame counts its own days: {frames}")
    check(rs.held_status_view(old, on, [], 31) == [] and rs.interview_share([], on, [], 31) is None, "an empty frame has no figure")
    check([c["n"] for c in rs.tps_country_view(tps("SV", 25), on, None)] == [25] and rs.tps_country_view(tps("SV", 25), on, 31) == [],
          "a country's frames keep the same floor")
    spans_ts = re.search(r"const LAST_DAYS = \{([^}]*)\}", (Path(__file__).parent.parent / "src/lib/timeFrame.ts").read_text()).group(1)
    check({k: int(v) for k, v in re.findall(r"(\d+): (\d+)", spans_ts)} == {k: v for k, v in rs.FRAME_DAYS.items() if v},
          "the frames are the site's own spans")
    noid = lambda end, n=1, **k: [{"category": "EB-2", "i140_rfe": "noid", "i140_decision": end, **k}] * n  # noqa: E731
    check(rs.noid_outcomes(noid("approved", 4) + [{"i140_rfe": "rfe", "i140_decision": "approved"}] * 9, []) is None, "four are no figure, however many RFEs")
    check(rs.noid_outcomes(noid("approved", 4), noid("denied", 4)) is None, "nor are four beside four nobody listed")
    check(rs.noid_outcomes(noid("approved", 4) + noid(None, 2), []) == {"reported": 6, "decided": None, "approved": None}, "no outcome until five are decided")
    check(rs.noid_outcomes(noid("approved", 4) + noid("denied", 2), noid("denied", 7)) == {"reported": 11, "decided": 11, "approved": 4},
          f"five of seven more: {rs.noid_outcomes(noid('approved', 4) + noid('denied', 2), noid('denied', 7))}")
    said = noid("approved", 5, i140_noid_end="denied", i485_noid_end="pending", i485_decision="approved")
    check(rs.noid_outcomes([], said) == {"reported": 10, "decided": 10, "approved": 5}, "each form's own, by what its author said before the form's decision")
    check(rs.noid_outcomes(said[:3], []) is None and rs.noid_outcomes(said[:4], said[:4]) is None, "three people with one on each form are three people, and so are four beside four")
    check(rs.noid_outcomes(noid("approved", 5), said[:4]) == {"reported": 5, "decided": 5, "approved": 5}, "and four more people add nothing")
    part = noid("approved", 3, i485_noid_end="denied") + noid(None, 3)
    check(rs.noid_outcomes(part, []) == {"reported": 9, "decided": None, "approved": None}, "six decided by three people are no outcome")

    # How many green cards came without an interview: only of the reports that say, from five people.
    met = lambda n=1, **k: [i485(200, 100, category="EB-2", interview=ago(120), **k)] * n  # noqa: E731
    waived = lambda n=1, **k: [i485(200, 100, category="EB-2", interview_how="waived", **k)] * n  # noqa: E731
    share = lambda cases, quiet=(): rs.interview_share(cases, TODAY, list(quiet))  # noqa: E731
    check(share(met(3) + waived(1)) is None, "four people who say are no figure")
    check(share(met(3) + waived(2) + [i485(200, 100)] * 9) == {"answered": 5, "waived": 2},
          "five are, and a green card whose report doesn't say is in neither count")
    unsaid = [{**met()[0], "i485_decision": "denied"}, {**met()[0], "i485_decided": None}, {**met()[0], "interview_how": "waived"},
              {**met()[0], "interview": ago(90)}, {**met()[0], "interview": TODAY.isoformat()[:7]}]
    check(share(met(5) + unsaid) == {"answered": 5, "waived": 0},
          "nor is a denial, an open case, one that gives both answers, or an interview set for after the approval")
    told = [i485(200, 100, interview_how="held"), i485(200, 100, interview=ago(100)[:7])]
    check(share(met(3) + told) == {"answered": 5, "waived": 0}, "held with no day is held, and so is one in the month of the approval")
    aged = lambda days: [i485(200, 0, interview_how="waived", i485_decided=ago(days))]  # noqa: E731
    check(share(waived(4) + aged(364)) == {"answered": 5, "waived": 5} and share(waived(4) + aged(365) + aged(-1)) is None,
          "one approved over a year ago isn't counted, nor one dated after today")
    check(rs.interview_share(waived(5) + aged(364), TODAY, [], 183)["answered"] == 5 and rs.interview_share(waived(4) + aged(364), TODAY, [], None)["answered"] == 5,
          "a shorter frame leaves the older approval out, any time takes it")
    listed_only = [{**c, "sources": ["eb-interview-list"]} for c in met(6)]
    check(share(waived(5) + listed_only) == {"answered": 5, "waived": 5}, "nor one known only from a list of people called to an interview")
    check(share(waived(4) + [{**met()[0], "sources": ["eb-interview-list", "another"]}]) == {"answered": 5, "waived": 4}, "until another report tells it too")
    check(share(met(4), waived(4)) is None, "four nobody listed never lift four to a figure")
    check(share(met(5), met(9) + waived(6)) == {"answered": 15, "waived": 5}, "each answer nobody listed joins by fives")
    here = [{**c, "office": "TAM"} for c in met(7) + waived(4)]
    kin = [{**c, "category": "Family"} for c in here[:9]]
    s = rs.all_summaries(here + kin + waived(3), TODAY)
    check([s[k]["interviews"] for k in ("all", "family", "office:TAM", "office-family:TAM")]
          == [{"answered": 14, "waived": 7}, {"answered": 9, "waived": 2}, {"answered": 11, "waived": 4}, {"answered": 9, "waived": 2}],
          "each group and each office counts its own")
    check(set(s["all"]["interviewFrames"]) == set(s["office:TAM"]["interviewFrames"]) == {"1", "2", "3", "6", "all"}
          and "heldStatusFrames" in s["all"], "each stores its other frames")
    both = {"i140_rfe_issued": ago(300), "i140_rfe_answered": ago(270), "i140_decided": ago(250), "i140_decision": "approved",
            "i485_rfe_issued": ago(100), "i485_rfe_answered": ago(60), "i485_decided": ago(20), "i485_decision": "approved"}
    days = lambda sid, c=both: [d for _, d in rs.spans([c], side(sid))]  # noqa: E731
    check(days("rfe-answer") == [30] and days("i485-rfe-answer") == [40], "each form's RFE counts on its own form alone")
    check(days("rfe-decision") == [20] and days("i485-rfe-decision") == [40], "each answered to its own form's approval")
    refused = dict(both, i140_decision="denied", i485_decision="denied")
    check(days("rfe-decision", refused) == [] and days("i485-rfe-decision", refused) == [], "a denial after the answer is never an approval")
    window = {"category": "EB-2", "perm_decided": ago(90), "perm_decision": "certified", "i140_receipt": ago(50)}
    check(days("cert-to-i140-eb2", window) == [40] and days("cert-to-i140-eb3", window) == [], "the filing window in its own category")
    # A denial's own wait: only a decision people report as denied, never an approval or an unsaid one.
    no = {"category": "EB-2 NIW", "i140_receipt": ago(300), "i140_decided": ago(100), "i140_decision": "denied",
          "i485_receipt": ago(280), "i485_decided": ago(30), "i485_decision": "denied"}
    check(days("i140-denied-niw", no) == [200] and days("i485-denied", no) == [250], "a denial, filed to denied")
    check(days("i140-denied-niw", dict(no, category="EB-2")) == [], "the NIW row holds NIWs alone")
    check(all(days(s, dict(no, i140_decision=d, i485_decision=d)) == [] for s in ("i140-denied-niw", "i485-denied")
              for d in ("approved", None)), "an approval, or a decision nobody named, is never a denial")
    rfe_cases = [dict(both, i140_rfe_issued=ago(100 + k), i140_rfe_answered=ago(60 + k)) for k in range(10)]
    check(rs.step_figure(rfe_cases, side("rfe-answer"), TODAY)["n"] == 10, "ten people's I-140 RFEs, their I-485's left out")
    h4 = {"h4_filed": ago(200), "h4_approved": ago(100), "h4_ead_filed": ago(200), "h4_ead_approved": ago(50)}
    check(rs.spans([h4], side("h4-i539"))[0][1] == 100, "the H-4 extension, filed to approved")
    check(rs.spans([dict(h4, h4_ead_route="with-i539")], side("h4-ead-together"))[0][1] == 150
          and rs.spans([dict(h4, h4_ead_route="with-i539")], side("h4-ead-alone")) == []
          and rs.spans([dict(h4, h4_ead_route="alone")], side("h4-ead-alone"))[0][1] == 150,
          "the H-4 work permit by the way it went in")
    check(rs.spans([h4], side("h4-ead-together")) == [] and rs.spans([h4], side("h4-ead-alone")) == [],
          "a work permit that doesn't say how it went in counts in neither")
    # The papers beside the case (Dec 22 2026): each kind its own figure, premium apart from regular.
    i539 = {"i539_filed": ago(200), "i539_approved": ago(100)}
    check(days("i539-visitor", dict(i539, i539_kind="visitor")) == [100] and days("i539-l2", dict(i539, i539_kind="visitor")) == [],
          "an I-539 counts in its own kind alone")
    check(all(days(s["id"], i539) == [] for s in rs.SIDE_STEPS), "one that doesn't say its kind counts in none")
    student = dict(i539, i539_kind="student")
    check(days("i539-student-premium", dict(student, i539_premium="yes")) == [100]
          and days("i539-student-regular", dict(student, i539_premium="yes")) == []
          and days("i539-student-regular", dict(student, i539_premium="none")) == [100], "a change to student status, premium apart")
    opt = {"opt_filed": ago(200), "opt_approved": ago(170), "opt_card": ago(160)}
    check(days("opt-premium", opt) == [] and days("opt-regular", opt) == [] and days("opt-card", opt) == [10],
          "a quick OPT that doesn't say could be either, so it's in neither")
    check(days("opt-regular", dict(opt, opt_approved=ago(60))) == [140], "a slow one can only have run regular")
    check(days("opt-premium", dict(opt, opt_premium="yes")) == [30] and days("stem-premium", dict(opt, opt_premium="yes")) == [],
          "premium when it says so, and OPT is never STEM OPT's")
    check(days("i485j", {"i485j_filed": ago(90), "i485j_approved": ago(40)}) == [50], "the Supplement J, filed to approved")
    rfi = {"perm_filed": ago(400), "perm_rfi": ago(100), "perm_decided": ago(20), "perm_decision": "approved"}
    check([d for _, d in rs.spans([rfi], step("perm-rfi"))] == [300] and [d for _, d in rs.spans([rfi], step("perm-rfi-decided"))] == [80],
          "a PERM's RFI, from the filing and to the decision")
    # A work permit from asylum, TPS or parole: first and renewal apart, in the one median and nowhere finer.
    tps = {"ead_tps_filed": ago(200), "ead_tps_approved": ago(80), "ead_tps_card": ago(70), "ead_tps_round": "renewal"}
    check(days("ead-tps-renewal", tps) == [120] and days("ead-tps-first", tps) == [] and days("ead-tps-card", tps) == [10]
          and days("ead-asylum-renewal", tps) == [], "a TPS renewal counts as one alone")
    six = [dict(tps, category="EB-2", office="SFV", perm_filed=ago(900))] * 6
    kept = {k: str(v) for k, v in rs.step_days(six, TODAY).items()}
    check(not any("ead-" in k or "ead-" in v for k, v in kept.items()) and "ead-tps" not in str(rs.step_places(six, TODAY)),
          "never by office, and never in a reader's own time frame")
    named = lambda n: {x["id"] for x in rs.summarize(six[:n], TODAY)["side"]} & {s["id"] for s in rs.STATUS_STEPS}  # noqa: E731
    check(named(4) == set() and named(6) == {"ead-tps-renewal", "ead-tps-card"}, "four people aren't named at all, six are a median")
    # A person who gave only such papers has no green card case to count at the top.
    got = rs.headline([dict(opt, as_of=ago(1)), dict(rfi, as_of=ago(1))], TODAY)
    check(got["cases"] == 1 and got["heard"] == 1, f"papers alone aren't a green card case: {got}")
    ew = [{"category": "EB-3 EW", "premium": "none", "i140_receipt": ago(200), "i140_decided": ago(20), "i140_decision": "approved"}]
    cats = lambda cs: {(r["category"], r["reported"]) for r in rs.i140_figures(cs, TODAY)}  # noqa: E731
    check(cats(ew * 5) == {("EB-3 EW", 5)}, f"EB-3 other workers apart from five people: {cats(ew * 5)}")
    check(cats(ew * 2 + [dict(ew[0], category="EB-3")]) == {("EB-3", 3)}, "fewer count with the EB-3s, never alone")
    check(len(rs.spans(ew, step("i140-regular"))) == 1, "and they're PERM-based, so they count in its regular time")
    whole = rs.summarize(rfe_cases + [dict(h4, h4_ead_route="alone")] * 6, TODAY)
    check([x["id"] for x in whole["side"]] == [x["id"] for x in rs.PLACED_SIDE]
          and not {x["id"] for x in whole["side"]} & {x["id"] for x in whole["steps"]}
          and next(x for x in whole["side"] if x["id"] == "h4-ead-alone")["median"] == 150,
          "the summary carries them apart from the steps, each with its figure")

    # A month-only date counts, as the 15th, only on a span of 120 days or more, where half a month is a small part of
    # the wait (Nov 20 2026: every month-only report, most of Reddit's and every consulate report's NVC month, was
    # dropped). A short step keeps needing both days.
    month_cases = [{"nvc_complete": "2026-01", "consular_interview": "2026-06-20", "consular_outcome": "issued",
                    "visa_issued": "2026-06-25"}]
    got = rs.spans(month_cases, step("nvc-interview"))
    check(got and got[0][1] == (dt.date(2026, 6, 20) - dt.date(2026, 1, 15)).days, f"a month-only start counts on a long step: {got}")
    short = [{"i485_receipt": "2026-05", "biometrics": "2026-06-10"}]
    check(rs.spans(short, step("i485-bio")) == [], "and never on a short one")
    both = [{"i485_receipt": "2025-06", "i485_decided": "2026-05", "i485_decision": "approved"}]
    check(rs.spans(both, step("i485-gc"))[0][1] == (dt.date(2026, 5, 15) - dt.date(2025, 6, 15)).days,
          "two month-only ends count from the 15th to the 15th")

    # A span past ten years, or a negative one, is a typo.
    bad = [{"i485_receipt": ago(5000), "i485_decided": ago(10), "i485_decision": "approved"},
           {"i485_receipt": ago(10), "i485_decided": ago(50), "i485_decision": "approved"}]
    check(rs.spans(bad, step("i485-gc")) == [], "typos never count")

    # Who's waiting: heard from within a year, at the furthest step, denials out, small lines folded.
    people = ([{"i485_receipt": ago(100), "as_of": ago(20), "category": "EB-2", "chargeability": "India"}] * 6
              + [{"i485_receipt": ago(900), "as_of": ago(800), "category": "EB-2", "chargeability": "India"}] * 50
              + [{"i140_receipt": ago(60), "as_of": ago(10), "category": "EB-3", "chargeability": "ROW"}] * 2
              + [{"i485_receipt": ago(100), "i485_decided": ago(5), "i485_decision": "denied", "as_of": ago(5)}] * 3
              + [{"perm_filed": ago(400), "as_of": ago(30)}] * 4)
    w = rs.waiting(people, TODAY)
    stages = {s["id"]: s["count"] for s in w["byStage"]}
    check(w["heard"] == 12 and stages["i485"] == 6 and stages["i140"] == 2 and stages["perm"] == 4,
          "only people heard from within a year count, a denial leaves")
    check(len(w["lines"]) == 1 and w["lines"][0]["country"] == "India" and w["lines"][0]["total"] == 6
          and w["unlisted"] == 6, "a line under five people folds into the unlisted count")
    # The step before PERM counts, and the people who gave no category or country are counted by step too, so a
    # column never reads all zeros while those people sit in one line under the table (Nov 20 2026).
    pre = people + [{"pwd_filed": ago(90), "as_of": ago(15)}] * 7
    w2 = rs.waiting(pre, TODAY)
    ids = [s_["id"] for s_ in w2["byStage"]]
    check(ids[0] == "pwd" and w2["byStage"][0]["count"] == 7, f"the wage request is its own first step: {w2['byStage'][:2]}")
    by = dict(zip(ids, w2["unlistedCounts"]))
    check(by["pwd"] == 7 and by["perm"] is None and by["i140"] is None and by["i485"] == 0,
          f"the unlisted people by step, under five shown as under five: {by}")
    check(sum(x or 0 for x in w2["unlistedCounts"]) <= w2["unlisted"], "the by-step counts never add past the unlisted total")
    check(rs.stage({"pwd_issued": ago(30)}) == "pwd" and rs.stage({"pwd_filed": ago(90), "perm_filed": ago(10)}) == "perm",
          "a wage request is the step until PERM is filed")
    check(rs.stage({"post": "mumbai", "nvc_complete": ago(30)}) == "consular"
          and rs.stage({"post": "mumbai", "visa_issued": ago(3)}) == "done", "the consulate has its own stage")

    # Every country but the four with their own bulletin line is Rest of world (Nov 20 2026: Canada, Nigeria and Iran
    # counted as "no country"); a placeholder says nothing; EB-3 other workers has its own line.
    check([rs._country(v) for v in ("India", "ROW", "Canada", "nigeria", "Iran", "Brazil")]
          == ["India", "Rest of world", "Rest of world", "Rest of world", "Rest of world", "Rest of world"],
          "any other country is Rest of world")
    check([rs._country(v) for v in ("", None, "N/A", "-", "unknown", "?", "na")] == [None] * 7, "a placeholder is no country")
    check([rs._country(v) for v in ("IN", "PRC", "Mainland China", "Taiwan", "Hong Kong", "PH", "Indian")]
          == ["India", "China (mainland born)", "China (mainland born)", "Rest of world", "Rest of world", "Philippines", "India"],
          "the four's other spellings keep their line; Taiwan and Hong Kong are Rest of world")
    check(rs.CATEGORY_LABELS.get("EB-3 EW") == "EB-3 other workers", "EB-3 other workers is a line")

    # The I-140s by category and premium, over the window.
    nv = [{"category": "EB-2 NIW", "premium": "none", "i140_receipt": ago(300), "i140_decided": ago(30 + k),
           "i140_decision": "approved" if k % 5 else "denied", "i140_rfe": "rfe" if k % 2 else "none"} for k in range(25)]
    nv += [{"category": "EB-2 NIW", "premium": "none", "i140_receipt": ago(3000), "i140_decided": ago(2990),
            "i140_decision": "approved"}] * 100
    fig = next(x for x in rs.i140_figures(nv, TODAY) if x["category"] == "EB-2 NIW" and x["premium"] == "none")
    check(fig["windowDays"] == rs.RECENT_DAYS and fig["decided"] == 25 and fig["decidedAllTime"] == 125
          and abs(fig["approvedShare"] - 0.8) < 1e-9 and fig["medianDays"] == 270-12, "the I-140s over the window, old ones out")

    # The RFE share is of decided cases whose source asks everyone: a post mentions an RFE only when one came.
    sheet = [dict(c, sources=["visastats"]) for c in nv[:25]]
    posts = [dict(c, sources=["reddit"], i140_rfe="rfe") for c in nv[:25]]
    waiting = [{"category": "EB-2 NIW", "premium": "none", "i140_receipt": ago(90), "i140_rfe": "none", "sources": ["visastats"]}] * 50
    of = lambda rows: next((x["rfeShare"], x["rfeOf"]) for x in rs.i140_figures(rows, TODAY) if x["premium"] == "none")  # noqa: E731
    check(of(sheet + posts + waiting) == (12 / 25, 25) and of(posts) == (None, 0), f"posts and waiting cases never raise or lower it: {of(sheet + posts + waiting)}")

    # EB-1's kinds: apart once there are enough of one, and a small one counts with the EB-1s that name no kind.
    kinds = [{"category": cat, "premium": "yes", "i140_receipt": ago(60 + k), "i140_decided": ago(30), "i140_decision": "approved"}
             for cat, n in (("EB-1A", 6), ("EB-1C", 1), ("EB-1", 5)) for k in range(n)]
    rows = {x["category"]: x["reported"] for x in rs.i140_figures(kinds, TODAY)}
    check(rows == {"EB-1A": 6, "EB-1": 6}, f"EB-1A apart, the one EB-1C never on its own: {rows}")

    # An office gets its own summary only with enough cases.
    office = [dict(c, office="SFV") for c in recent] + [dict(c, office="NYC") for c in recent[:4]]
    offices = rs.office_summaries(office, TODAY)
    check(list(offices) == ["SFV"] and {s["id"] for s in offices["SFV"]["steps"]} == set(rs.OFFICE_STEPS),
          "an office with 25 cases gets a summary, one with 4 doesn't")
    # The office pages are about employment-based I-485s: family cases reported there count nowhere on them.
    family = [dict(c, office="SFV", category="Family") for c in recent]
    fam = rs.office_summaries(office + family, TODAY)
    check(fam["SFV"]["cases"] == offices["SFV"]["cases"] and "SFV" not in rs.office_summaries(family, TODAY),
          f"a family case counts toward no office: {fam['SFV']['cases']} vs {offices['SFV']['cases']}")
    own = rs.office_summaries(office + family, TODAY, family=True)
    check(list(own) == ["SFV"] and own["SFV"]["cases"] == len(family), "family cases get their own office summary")
    check("office-family:SFV" in rs.all_summaries(office + family, TODAY), "stored under office-family:<code>")

    # The I-140 by service center and by office: a kind of premium a row, never one median over two.
    i140 = [{"category": "EB-2", "premium": kind, "i140_receipt": ago(took + 20), "i140_decided": ago(20), "i140_decision": "approved",
             "center": "NSC", "office": "SFV"} for kind, took in (("with filing", 14), ("after filing", 200)) for _ in range(6)]
    nsc = {s["id"]: s for s in rs.center_summaries(i140, TODAY)["centers"]["NSC"]["steps"]}
    check(nsc["i140-with-perm"]["median"] == 14 and nsc["i140-after-perm"]["median"] == 200 and nsc["i140-with-niw"]["n"] == 0,
          "premium with filing and premium added later are timed apart, the NIW apart from both")
    check({s["id"] for s in rs.office_summaries(i140, TODAY)["SFV"]["i140Steps"]} == {s["id"] for s in rs.CENTER_STEPS},
          "an office's own I-140 rows are the same ones")
    days = rs.place_days(i140, TODAY)
    check(set(days) == {"placedays:office:SFV", "placedays:center:NSC"} and len(days["placedays:center:NSC"]["steps"]["i140-with-perm"]) == 6,
          "each place keeps its own finished cases for a picked time frame")
    at_post = rs.place_days([dict(nvc_complete=ago(100), consular_interview=ago(40), post="mumbai", category=cat) for cat in ("EB-2", "Family")]
                            + [dict(nvc_complete=ago(100), consular_interview=ago(40), consulate="delhi")], TODAY)
    check(set(at_post) == {"placedays:post:mumbai"} and len(at_post["placedays:post:mumbai"]["steps"]["nvc-interview"]) == 2,
          "a consulate's days count every visa its cases name it for, never an author's pick alone")

    # Every group has its steps, the ids are unique, and every field a step reads is one the merge carries.
    import lib_reported_cases as rc
    check({x["group"] for x in rs.STEPS} == set(rs.GROUPS) and len({x["id"] for x in rs.STEPS}) == len(rs.STEPS)
          and all(x["from"] in rc.FIELDS and x["to"] in rc.FIELDS for x in rs.STEPS),
          "every step reads fields the merge carries, in a known group")
    side_fields = {f for x in rs.SIDE_STEPS for pair in (x.get("pairs") or ((x["from"], x["to"]),)) for f in pair}
    check(side_fields <= {*rc.FIELDS, *rc.STATUS_FORM_DATES, *rc.OTHER_FORM_DATES} and not {x["id"] for x in rs.SIDE_STEPS} & {x["id"] for x in rs.STEPS},
          "and every side figure, with ids of its own")
    posts = [dict(nvc_complete=ago(100 + k), consular_interview=ago(40 + k), post="mumbai") for k in range(25)]
    keys = set(rs.all_summaries(posts + office, TODAY))
    check(keys == {"all", "family", "priority-dates", "centers", "stepplaces", "office:SFV", "post:mumbai"},
          "one summary for all (employment-based), one for family cases, the priority date lines, each busy office and each busy consulate")

    # A self-petition's priority date is its I-140's filing day; an employer's petition's isn't.
    sp = rs.prepared([{"category": "EB-1A", "priority_date": ago(90), "i140_decided": ago(10)},
                      {"category": "EB-2", "priority_date": ago(900), "i140_decided": ago(10)}])
    check(sp[0]["i140_receipt"] == ago(90) and "i140_receipt" not in sp[1], "a self-petition's priority date is its filing day")

    # The week's approvals: the last 7 days, today included, no count under 5, a denial never an approval.
    wk = rs.week([{"ead": ago(k)} for k in range(7)] + [{"ead": ago(7)}] * 9
                 + [{"i485_decided": ago(2), "i485_decision": "denied"}] * 9, TODAY)
    counts = {x["id"]: x["count"] for x in wk["steps"]}
    check(wk["from"] == ago(6) and counts["eadOn"] == 7 and counts["greenCardOn"] is None,
          "a week is the last 7 days; a count under 5 and every denial stay out")

    h = rs.headline(recent + denied, TODAY)
    check(h["cases"] == 55 and h["greenCards30"] == 0, "the headline counts cases and the month's green cards")
    # Nov 25 2026: the NVC-to-interview step for employment cases only, which the planner reads.
    def consular(cat: str, took: int) -> dict:
        return {"nvc_complete": ago(100 + took), "consular_interview": ago(100), "category": cat, "as_of": ago(100)}
    mixed = [consular("EB-2", 60) for _ in range(6)] + [consular("F2A", 200) for _ in range(20)] + [consular("", 300)]
    eb = rs.step_figure(mixed, step("nvc-interview-eb"), TODAY)
    every = rs.step_figure(mixed, step("nvc-interview"), TODAY)
    check(eb["n"] == 6 and eb["median"] == 60, f"the employment step counts EB cases only: {eb['n']} at {eb['median']} days")
    check(every["n"] == 27, f"the plain step still counts every case: {every['n']}")
    check(step("nvc-interview-eb")["id"] in rs.POST_STEPS, "it's a consulate step, so a consulate's own summary carries it")

    # Dec 14 2026: a figure over every consulate that is mostly one consulate's names it, so one consulate's long wait
    # never reads as everyone's. Counted over the figure's own window: an old case elsewhere never hides the lean.
    def at(post: str | None, took: int, done_ago: int = 100) -> dict:
        return {"nvc_complete": ago(done_ago + took), "consular_interview": ago(done_ago), "post": post,
                "category": "Family", "as_of": ago(done_ago)}
    lean = [at("ciudad-juarez", 425) for _ in range(8)] + [at("mumbai", 80), at(None, 90)] + [at("mumbai", 80, 900)] * 9
    nvc = next(f for f in rs.summarize(lean, TODAY)["steps"] if f["id"] == "nvc-interview")
    check(nvc["n"] == 10 and nvc["mostAt"] == {"post": "ciudad-juarez", "n": 8},
          f"every consulate's figure names the one holding most of its cases: {nvc['mostAt']}")
    even = [at("ciudad-juarez", 425) for _ in range(5)] + [at("mumbai", 80) for _ in range(5)]
    check(next(f for f in rs.summarize(even, TODAY)["steps"] if f["id"] == "nvc-interview")["mostAt"] is None,
          "half isn't most: nothing named")
    held = lambda n: [dict(at("manila", 60), consular_admin_processing=ago(90), visa_issued=ago(30 + k)) for k in range(n)]  # noqa: E731
    ids = lambda cs: [f["id"] for f in rs.post_summaries(cs + [at("manila", 60)] * 5, TODAY)["manila"]["steps"]]  # noqa: E731
    check("hold-visa" not in ids(held(4)) and ids(held(5))[-1] == "hold-visa", "a consulate's 221(g) figure needs five cases of its own")
    post = rs.post_summaries(lean, TODAY)["ciudad-juarez"]
    check(all("mostAt" not in f for f in post["steps"]), "a consulate's own figures never name it")

    # The consulate reports' own figures (D7, Nov 25 2026: the rules of convex/lib/consularReport.ts summarizeReports,
    # moved here whole). Every kind of visa; a figure, a breakdown, a week and a median show from three reports.
    R = dt.date(2026, 11, 5)  # a Thursday

    def rep(**kw) -> dict:
        return {"post": "mumbai", "category": "employment", "outcome": "issued", "interview": "2026-11-02",
                "saved": "2026-11-05", **kw}

    v = rs.report_view([rep(), rep(outcome="221g")], R)
    check(v["total"] == 2 and v["floor"] == rs.REPORT_FLOOR == 3
          and v["windows"][0] == {"days": 30, "total": 2, "open": False, "byOutcome": {}},
          "two reports: their number and nothing else")
    cell = v["categories"]["employment"]
    check(cell["count"] is None and not cell["open"] and cell["byOutcome"] == {} and cell["byLine"] == {}
          and v["results"] == {"days": 90, "n": None, "g221": None, "share": None, "holdReasons": {}}
          and v["moved"] == {"days": 90, "n": None, "byWho": {}} and v["wait"] == {"days": 180, "n": None, "median": None}
          and all(w["count"] is None for w in v["weeks"]) and len(v["weeks"]) == rs.REPORT_WEEKS,
          "every cell, share, week and median under the floor is empty")

    rows = [rep(nvc_month="2026-08"), rep(outcome="221g", nvc_month="2026-08"), rep(outcome="refused", nvc_month="2026-08"),
            rep(category="h4"), rep(category="h4", outcome="waiting", interview=None, scheduled="2026-10-20")]
    v = rs.report_view(rows, R)
    w30 = v["windows"][0]
    check(w30["open"] and w30["byOutcome"] == {"issued": 2, "221g": 1, "refused": 1, "waiting": 1}, f"the 30 days open at three: {w30}")
    check(v["categories"]["employment"]["count"] == 3 and v["categories"]["employment"]["open"]
          and v["categories"]["h4"]["count"] is None and v["categories"]["h4"]["byOutcome"] == {},
          "a kind of visa of three opens beside one of two held shut")
    check(v["results"] == {"days": 90, "n": 4, "g221": 1, "share": 0.25, "holdReasons": {}}, f"the 221(g) share: {v['results']}")
    check(v["weeks"][-1] == {"start": "2026-11-02", "count": 4, "partial": True} and v["weeks"][-2]["count"] is None,
          "the week of Nov 2 holds four interviews held, still filling")
    check(v["wait"] == {"days": 180, "n": 3, "median": 79} and v["categories"]["employment"]["waitMedian"] == 79,
          "NVC's month counts from its 15th: mid-August to Nov 2 is 79 days")

    h1b = lambda **kw: rep(category="h1b", interview="2026-10-20", **kw)  # noqa: E731
    v = rs.report_view([h1b(outcome="approved", approved="2026-10-20"), h1b(approved="2026-10-20", resolved="2026-10-27"),
                        h1b(outcome="221g")], R)
    check(v["categories"]["h1b"]["after"] == {"finished": 2, "waiting": 1, "median": None},
          "after the interview: the pair shows from three, the median only from three finished")
    v = rs.report_view([h1b(outcome="approved", approved="2026-10-20"), h1b(approved="2026-10-20", resolved="2026-10-27"),
                        h1b(outcome="221g", resolved="2026-11-03"), h1b(outcome="waiting", mode="dropbox"),
                        h1b(outcome="refused")], R)
    check(v["categories"]["h1b"]["after"] == {"finished": 3, "waiting": 1, "median": 0},
          "a cleared 221(g) finished, a drop box still waiting, a refusal neither")
    check(next(w for w in v["weeks"] if w["start"] == "2026-10-19")["count"] == 4, "a drop box isn't an interview held")
    v = rs.report_view([h1b(outcome="approved", approved=d) for d in ("2026-10-20", "2026-10-22", "2026-10-30", "2026-11-09")], R)
    check(v["categories"]["h1b"]["after"]["median"] == 6, "a median is the summary's own: the middle two averaged")

    v = rs.report_view([rep(), rep(), rep(outcome="cancelled"), rep(interview="2026-06-01")], R)
    check(v["total"] == 4 and v["windows"][1]["total"] == 3 and v["weeks"][-1]["count"] is None,
          "a report older than 90 days leaves both windows; a cancelled interview isn't a week's")
    check(rs.report_day(rep(scheduled="2026-09-01", interview="2026-10-01", resolved="2026-10-15")) == "2026-10-15"
          and rs.report_day(rep(interview=None, nvc_month="2026-01", saved="2026-11-04")) == "2026-11-04"
          and rs.report_day(rep(interview="2026-08-01", approved="2026-11-01")) == "2026-11-01",
          "a report counts on its newest step, or the day it was saved")
    check(rs.report_wait(rep(nvc_month="2026-10", interview="2026-11-04")) == 20
          and rs.report_wait(rep(nvc_month="2026-10", interview="2026-11-04", outcome="cancelled")) is None
          and rs.report_wait(rep()) is None, "the wait from NVC's month, only for an interview held")
    check(rs.week_starts(R, 3) == ["2026-10-19", "2026-10-26", "2026-11-02"], "weeks start on Monday, the newest holding today")

    two = [rep(line="eb2"), rep(line="eb2")]
    check(rs.report_view(two, R)["categories"]["employment"]["byLine"] == {}
          and rs.report_view(two + [rep(line="eb3"), rep()], R)["categories"]["employment"]["byLine"] == {"eb2": 2, "eb3": 1},
          "the exact categories show only once the kind of visa opens")
    g = lambda reason=None: rep(outcome="221g", hold_reason=reason)  # noqa: E731
    check(rs.report_view([g("public-charge"), g("documents"), rep(), rep()], R)["results"]["holdReasons"] == {}
          and rs.report_view([g("public-charge"), g("public-charge"), g()], R)["results"]["holdReasons"] == {"public-charge": 2},
          "why the 221(g) shows from three 221(g)s, and a report that didn't say isn't counted")
    said = lambda **x: rep(outcome="221g", **x)  # noqa: E731
    refused = lambda ground: rep(outcome="refused", refusal_ground=ground)  # noqa: E731
    few = rs.report_view([refused("214b"), refused("214b"), said(slip="blue", email_docs="yes"), said(slip="blue"), said(slip="pink")], R)["answers"]
    check(few == {"days": 90, "grounds": {}, "slips": {}, "emailDocs": {}}, f"two answers of a kind say nothing: {few}")
    more = rs.report_view([*[refused("214b")] * 3, {**refused("214b"), "category": "f1"}, refused("other"), said(slip="pink", email_docs="no"),
                           *[said(slip="blue", email_docs="yes", resolved=d) for d in ("2026-11-04", None, None)]], R)["answers"]
    check(more == {"days": 90, "grounds": {"214b": {"n": 4, "kinds": {rep()["category"]: 3}}}, "slips": {"blue": {"n": 3, "cleared": 1}},
                   "emailDocs": {"yes": 3}}, f"a refusal's ground, a slip's colour and the emailed documents: {more}")
    moved = lambda who=None: rep(outcome="cancelled", interview=None, scheduled="2026-11-01", cancelled_by=who)  # noqa: E731
    check(rs.report_view([moved("consulate"), moved("me")], R)["moved"] == {"days": 90, "n": None, "byWho": {}}
          and rs.report_view([moved("consulate"), moved("consulate"), moved()], R)["moved"]
          == {"days": 90, "n": 3, "byWho": {"consulate": 2}}, "who moved the interview, from three moved")

    # Open slots and expedite requests (behind Convex's CONSULAR_REPORT_EXTRAS_OPEN): a report without them reads as
    # it did, and each figure keeps the floor.
    plain = [rep(), rep(outcome="221g", hold_reason="admin"), rep(category="h1b", mode="dropbox"), moved("me")]
    blank = [{**r, "slot_seen": None, "expedite_asked": None, "expedite_answer": None} for r in plain]
    v = rs.report_view(plain, R)
    check(v == rs.report_view(blank, R) and v["slots"] == {"days": 30, "count": 0, "newest": None}
          and v["expedites"] == {"days": 365, "asked": None, "answered": None, "byAnswer": {}, "share": None},
          "a report without the new fields counts as before, and the new figures have nothing to show")
    slot = lambda d: rep(slot_seen=d)  # noqa: E731
    two_slots = rs.report_view([slot("2026-11-03"), slot("2026-10-01"), slot("2025-10-01")], R)["slots"]
    three_slots = rs.report_view([slot("2026-11-03"), slot("2026-11-02"), slot("2026-06-01")], R)["slots"]
    check(two_slots == {"days": 30, "count": 0, "newest": None},
          f"under three slots in the year nothing shows; one older than a year is out: {two_slots}")
    check(three_slots == {"days": 30, "count": 0, "newest": "2026-11"}, f"from three the newest shows as its month, never its day: {three_slots}")
    check(rs.report_view([slot("2026-11-03")] * 3, R)["slots"]["count"] == 3, "the last 30 days' count shows from three")
    ask = lambda answer, d="2026-09-01": rep(expedite_asked=d, expedite_answer=answer)  # noqa: E731
    two_asked = rs.report_view([ask("approved"), ask("approved"), ask("refused", "2025-10-01")], R)["expedites"]
    check(two_asked == {"days": 365, "asked": None, "answered": None, "byAnswer": {}, "share": None},
          f"two requests in the last year (one asked 13 months ago is out): no count, no answer, no share: {two_asked}")
    three_asked = rs.report_view([ask("approved"), ask("refused"), ask("pending")], R)["expedites"]
    check(three_asked == {"days": 365, "asked": 3, "answered": 2, "byAnswer": {"approved": 1, "refused": 1, "pending": 1},
                          "share": None},
          f"three requests show their answers, the share waits for three answered: {three_asked}")
    shared = rs.report_view([ask("approved"), ask("approved"), ask("refused"), ask("pending")], R)["expedites"]
    check(shared["share"] == 2 / 3 and shared["answered"] == 3 and shared["asked"] == 4,
          f"the share approved is over the requests answered, a pending one on neither side: {shared}")

    # A K-1's petition (behind Convex's K1_PETITION_DATES_OPEN): each wait from three reports ended in the last year.
    k1 = lambda filed, approved, interview="2026-11-01", **kw: rep(  # noqa: E731
        category="k1", petition_filed=filed, petition_approved=approved, interview=interview, **kw)
    two = [k1("2025-06-01", "2026-06-01"), k1("2025-07-01", "2026-06-11")]
    none = {"n": None, "median": None}
    check(rs.report_view(two, R)["k1"] == {"days": 365, "petition": none, "interview": none}, "two K-1s show no figure")
    three = [*two, k1("2025-05-01", "2026-05-31", outcome="cancelled")]
    got_k1 = rs.report_view([*three, k1("2023-01-01", "2024-01-01", "2024-06-01"), rep(petition_filed="2026-01-01", petition_approved="2026-01-02")], R)["k1"]
    check(got_k1 == {"days": 365, "petition": {"n": 3, "median": 365}, "interview": none},
          f"three count, one from two years ago and another visa don't, and a cancelled interview was never held: {got_k1}")

    busy = [rep(post="manila") for _ in range(4)] + [rep(post="manila", outcome="221g")] + [rep(post="lagos")] * 2
    sums = rs.report_summaries(busy, R)
    check(set(sums) == {"reports:all", "reports:manila", "reports:lagos", "reports:_none"}
          and sums["reports:_none"]["total"] == 0 and sums["reports:all"]["total"] == 7,
          "one summary for every consulate, one for each with a report, and one for a consulate with none")
    check(sums["reports:all"]["busiest"] == [{"post": "manila", "reports30": 5, "results": 5, "g221": 1, "share": 0.2}],
          f"the busiest consulates, each from three reports in 30 days: {sums['reports:all']['busiest']}")
    # The month counts a reader can add up: a month under the floor is left out whole.
    by_month = [rep(), rep(), rep(outcome="221g"), rep(interview="2026-10-02"), rep(interview="2026-10-03"),
                rep(interview="2025-11-30"), rep(interview="2025-11-30"), rep(interview="2025-11-30")]
    check(rs.report_view(by_month, R)["months"] == [{"month": "2026-11", "total": 3, "byOutcome": {"issued": 2, "221g": 1},
                                                    "decided": 3, "g221": 1}],
          "a month with two reports, and one over a year old, are left out")
    check(sums["reports:all"]["postMonths"] == {"manila": [["2026-11", 5, 5, 1]]},
          f"the index's months, consulates past the floor alone: {sums['reports:all']['postMonths']}")

    check(set(rs.all_summaries([], R, reports=busy)) >= set(sums) and "reports:all" not in rs.all_summaries([], R),
          "the reports' summaries join the rest only when the reports were read")

    # The average and nine in ten beside a median that stood alone: from the floor for a new figure, the same rule
    # convex/lib/spread.ts holds.
    thirty = list(range(1, 31))
    check(rs._beside(thirty[:29]) == {} and rs._beside(thirty) == {"mean": 16, "p90": 27}, "no average or nine in ten under thirty")

    # The views the consulate section's component test draws (src/components/consular/__tests__/ConsularReports.test.tsx)
    # are this engine's own output, kept in a fixture both sides read: run with --write after a rule changes.
    got = report_fixtures()
    if "--write" in sys.argv:
        with open(FIXTURE, "w") as f:
            json.dump(got, f, indent=1, sort_keys=True)
            f.write("\n")
    with open(FIXTURE) as f:
        check(json.load(f) == got, "the component test's report views are this engine's output (--write to refresh)")

    # People with your priority date (N27 Q.2, Nov 29 2026): one line per category, country and priority date month,
    # each step's count, and its days only from FLOOR people; the newest reports first.
    def pd_case(i: int, **kw) -> dict:
        return {"category": "EB-2", "chargeability": "India", "priority_date": "2024-11-0" + str(1 + i % 9),
                "as_of": ago(10), **kw}
    eads = [pd_case(i, i485_receipt=ago(200), ead=ago(100 + i)) for i in range(5)]
    waiting_only = [pd_case(9, i485_receipt=ago(200))]
    no_country = [{"category": "EB-2", "priority_date": "2024-11-04", "i485_receipt": ago(50)}]
    other_month = [pd_case(0, priority_date="2024-12", i485_receipt=ago(40), ead=ago(10))]
    view = rs.priority_date_view(eads + waiting_only + no_country + other_month, TODAY)
    nov = next(c for c in view["cohorts"] if c["month"] == "2024-11")
    by = {s["id"]: s for s in nov["steps"]}
    check([s["id"] for s in view["steps"]] == ["filed", "ead", "ap", "interview", "gc"], "the five steps, in order")
    check(nov["category"] == "EB-2" and nov["country"] == "India" and nov["people"] == 6,
          f"a line is a category, a country and a priority date month: {nov['people']} people")
    check(by["filed"]["n"] == 6 and by["filed"]["medianMonth"] == _month(ago(200)),
          f"I-485 filed: 6 people, half by the median month: {by['filed']}")
    check(by["ead"]["n"] == 5 and by["ead"]["median"] == 98, f"work permit: 5 people, a median of 98 days: {by['ead']}")
    check(by["ap"]["n"] == 0 and by["ap"]["median"] is None, "travel document: no one yet, no figure")
    dec = next(c for c in view["cohorts"] if c["month"] == "2024-12")
    dec_by = {s["id"]: s for s in dec["steps"]}
    check(dec_by["ead"]["n"] == 1 and dec_by["ead"]["median"] is None and dec_by["filed"]["medianMonth"] is None,
          "under five people, a step shows its count only: no days, no month")
    check(all(c["country"] for c in view["cohorts"]), "a case without a country is in no line")
    check(nov["newest"][0] == {"month": _month(ago(100)), "step": "ead", "count": 5}
          and [n["month"] for n in nov["newest"]] == sorted([n["month"] for n in nov["newest"]], reverse=True),
          f"the newest reports first, each a month's count: {nov['newest']}")
    check("priority-dates" in rs.all_summaries(eads, TODAY), "stored beside the other summaries as 'priority-dates'")
    fam_line = [pd_case(0, category="Family", family_line="F2A"), pd_case(1, category="Family", family_line="IR"), pd_case(2, category="Family")]
    check({c["category"] for c in rs.priority_date_view(fam_line, TODAY)["cohorts"]} == {"F2A", "Immediate relative", "Family"},
          "a family case is in its own category's line where its source says it, else in the family line")
    denied = [pd_case(i, i485_receipt=ago(300), i485_decided=ago(30), i485_decision="denied") for i in range(5)]
    d_by = {s["id"]: s for s in rs.priority_date_view(denied, TODAY)["cohorts"][0]["steps"]}
    check(d_by["gc"]["n"] == 0, "a denial is never counted as a green card")
    typos = [pd_case(0, priority_date=d, i485_receipt=ago(40)) for d in ("0019-01-04", "1986-05-02", "2099-01-01")]
    months = {c["month"] for c in rs.priority_date_view(typos + eads, TODAY)["cohorts"]}
    # The month a timeline's author gave here joins by fives, beside a public line too, and its newest month with it.
    gave = lambda n: [{**{k: v for k, v in c.items() if k != "priority_date"}, "priority_given": str(c["priority_date"])[:7]} for c in (eads * 9)[:n]]  # noqa: E731
    alone = rs.priority_date_view(eads[:1], TODAY)["cohorts"]
    check(rs.priority_date_view(eads[:1], TODAY, gave(4))["cohorts"] == alone, "four people who gave theirs change nothing beside one public report")
    check(rs.priority_date_view(eads[:1], TODAY, gave(5))["cohorts"][0]["people"] == alone[0]["people"] + 5, "five do")
    check(months == {"2024-11"}, f"a priority date before 1995 or after today is a typo, in no line: {sorted(months)}")

    # The account updates people saw (Dec 21 2026): each person once per form and code, at the first; days from the
    # form's filing only when plausible, and no days under FLOOR people.
    ev = lambda key, code, on, filed, form="I-485", listed=True: {"key": key, "form": form, "code": code, "on": on, "filed": filed, "listed": listed}  # noqa: E731
    events = [ev(f"t{i}", "FTA0", ago(10 + i), ago(100 + i)) for i in range(5)]
    events += [ev("t0", "FTA0", ago(5), ago(100))]                       # the same person again: counted once
    events += [ev("t9", "FTA0", ago(40), "0019-01-01")]                  # a typo'd filing: counted, never dated
    events += [ev("t8", "IAF", ago(3), ago(20)), ev("t7", "IAF", ago(2), None)]
    events += [ev("t6", "FTA0", ago(1), ago(30), form="I-765")]
    view = rs.account_code_view(events, TODAY)
    by = {(r["form"], r["code"]): r for r in view["codes"]}
    fta = by[("I-485", "FTA0")]
    check(fta["people"] == 6 and fta["dated"] == 5, f"each person once, a typo'd filing undated: {fta}")
    check(fta["median"] == 90, f"days from filing to the first update, median: {fta}")
    check(("I-485", "IAF") not in by and ("I-765", "FTA0") not in by,
          f"a code fewer than five people saw stays off the table: {sorted(by)}")
    check(fta["last30"] == 5, f"the recent count, at the floor: {fta}")
    few_recent = rs.account_code_view([ev(f"r{i}", "FTA0", ago(60), ago(160)) for i in range(4)]
                                      + [ev("r9", "FTA0", ago(3), ago(100))], TODAY)["codes"][0]
    check(few_recent["last30"] is None and few_recent["median"] == 100, f"a recent count under five isn't shown: {few_recent}")
    six = rs.account_code_view([ev(f"w{i}", "IAF", ago(3), ago(30), form="I-765") for i in range(5)], TODAY)["codes"]
    check(six and six[0]["form"] == "I-765", "a work permit's update is its own row")
    # One the search doesn't list joins by fives: read on any two days, the counts never move by one of them.
    known = [ev(f"k{i}", "FTA0", ago(4 * i), ago(100)) for i in range(7)]
    held = [ev(f"h{i}", "FTA0", ago(3 + 5 * i), ago(90), listed=False) for i in range(9)]
    for back in range(0, 60, 3):
        at = TODAY - dt.timedelta(days=back)
        (with_,), (without,) = (rs.account_code_view(evs, at)["codes"] or [{"people": 0, "last30": 0, "dated": 0}] for evs in (known + held, known))
        gaps = [(with_[k] or 0) - (without[k] or 0) for k in ("people", "dated")]
        singly = sum(1 for e in known if 0 <= (at - dt.date.fromisoformat(e["on"])).days < 30)
        gaps.append((with_["last30"] or singly) - singly)
        fits = without["people"] > 0 or with_["people"] == 0  # under the floor alone, the pair shows only together
        check(not fits or all(g % 5 == 0 for g in gaps), f"{back} days back: the unlisted come in fives: {gaps}")
    check(rs.ACCOUNT_CODES_KEY in rs.all_summaries(eads, TODAY, events=events)
          and rs.ACCOUNT_CODES_KEY not in rs.all_summaries(eads, TODAY), "stored only when the export sent the updates")

    # Silent updates by day: each person once a day, the last SILENT_DAYS days only, nothing under FLOOR people in all.
    sil = [{"key": f"s{i}", "on": ago(2)} for i in range(5)] + [{"key": "s0", "on": ago(2)}, {"key": "s1", "on": ago(0)},
                                                                {"key": "s9", "on": ago(rs.SILENT_DAYS + 5)}]
    sil = [{**e, "listed": True} for e in sil]
    view = rs.silent_update_view(sil, TODAY)
    by_day = {d["day"]: d["people"] for d in view["days"]} if view else {}
    check(view is not None and view["people"] == 5 and by_day.get(ago(2)) == 5 and by_day.get(ago(0)) == 1
          and len(view["days"]) == rs.SILENT_DAYS and view["days"][-1]["day"] == TODAY.isoformat(),
          f"people per day, each once, the window ending today: {view and (view['people'], by_day.get(ago(2)))}")
    check(rs.silent_update_view(sil[:4], TODAY) is None, "under the floor in all, no figure")
    held = [{"key": f"h{i}", "on": ago(2), "listed": False} for i in range(9)]
    both = rs.silent_update_view(sil + held, TODAY)
    check(both["people"] == 10 and {d["day"]: d["people"] for d in both["days"]}[ago(2)] == 10,
          f"one on a timeline or a saved case joins by fives: {both['people']}")

    # Every step, place by place: the same figure as the place's own page, from the publicly listed cases.
    pending = lambda office: [{"i485_receipt": ago(60), "office": office, "category": "EB-2", "as_of": ago(1)}
                              for _ in range(4)]
    nyc_cases = [i485(100 + k, 40 + k, office="NYC", category="EB-2") for k in range(6)]
    two = [i485(100, 50 + k, office="BOS", category="EB-2") for k in range(2)]
    alone = i485(100, 50, office="BOS", category="EB-2")
    hidden = i485(100, 50, office="MIA", category="EB-2")
    fam = i485(90, 30, office="NYC", category="Family")
    listed = nyc_cases + two + pending("BOS") + pending("MIA") + [fam]
    listed += [{**c, "category": "Family"} for c in pending("NYC")]
    sp = rs.step_places(listed, TODAY)
    unplaced = rs.step_places(two, TODAY)
    thin = {t["id"]: t["n"] for t in unplaced["thin"]["employment"]}
    check(not unplaced["employment"] and thin.get("i485-gc") == 2, f"a step no place can list is named with its count: {thin}")
    rows = {r["code"]: r for r in next(s for s in sp["employment"] if s["id"] == "i485-gc")["places"]}
    own = rs.office_summaries(listed, TODAY)
    gc = lambda code: next(s for s in own[code]["steps"] if s["id"] == "i485-gc")
    nyc = rows["NYC"]
    check(nyc["n"] == 6 and (nyc["n"], nyc["median"], nyc["p90"], nyc["windowDays"])
          == (gc("NYC")["n"], gc("NYC")["median"], gc("NYC")["p90"], gc("NYC")["windowDays"]),
          f"a place's row equals its own page's figure: {nyc}")
    # Cases the search doesn't list join a place's figures by fives as they join everyone's: four at each place move
    # only the figures over everyone, where the sixteen together make three fives.
    private = [alone, hidden, {**hidden, "office": None, "center": "TSC"}, {**hidden, "office": None, "post": "mumbai"}] * 4
    made, public = rs.all_summaries(listed, TODAY, quiet=private), rs.all_summaries(listed, TODAY)
    placed = lambda out: {k: v for k, v in out.items()  # noqa: E731
                          if k.split(":")[0] in ("office", "office-family", "post", "centers", rs.STEP_PLACES_KEY)}
    check(placed(made) == placed(public) and "office:NYC" in made
          and made["all"]["headline"]["cases"] == public["all"]["headline"]["cases"] + 15,
          "four unlisted cases a place move the national figures alone")
    check(not any(":" in k for k in placed(rs.all_summaries([], TODAY, quiet=private))), "and give no place a figure of its own")
    fams = next(s for s in sp["family"] if s["id"] == "i485-gc")["places"]
    check([(r["code"], r["n"]) for r in fams] == [("NYC", 1)], f"family kept apart: {fams}")
    check(all(s["group"] != "perm" for s in sp["employment"]), "no PERM step is timed by a place")
    # The NIW and EB-1 details (Dec 21 2026): the decided share approved by each value of each detail, each category
    # apart, a group only from DETAIL_FLOOR decided cases, with its Wilson 95% interval; never a date in a group.
    det = lambda cat, decision, **kw: {"category": cat, "workField": "computing", "dependent": False,  # noqa: E731
                                       "decision": decision, **kw}
    rows = [det("EB-2 NIW", "approved", filedBy="lawyer") for _ in range(9)] + [det("EB-2 NIW", "denied", filedBy="self")]
    rows += [det("EB-2 NIW", "approved", workField="engineering") for _ in range(9)]  # nine decided: under the floor
    rows += [det("EB-2 NIW", None) for _ in range(4)]                                  # still waiting: on neither side
    rows += [det("EB-2 NIW", "approved", dependent=True)]                              # a dependent: the same petition
    rows += [det("EB-1", "approved", workSector="research") for _ in range(10)]
    view = rs.detail_view(rows, TODAY)
    niw = {(g["detail"], g["value"]): g for g in view["niw"]}
    check(set(niw) == {("workField", "computing")}, f"only a group with ten decided cases shows: {sorted(niw)}")
    g = niw.get(("workField", "computing"), {})
    check(g.get("decided") == 10 and g.get("approved") == 9 and g.get("share") == 0.9,
          f"approved over decided, waiting and dependents left out: {g}")
    check(round(g.get("low", 0), 2) == 59.58 and round(g.get("high", 0), 2) == 98.21,
          f"the Wilson 95% interval on 9 of 10: {g.get('low')} to {g.get('high')}")
    eb1 = {(g["detail"], g["value"]) for g in view["eb1"]}
    check(eb1 == {("workField", "computing"), ("workSector", "research")}, f"EB-1 counted apart from the NIW: {eb1}")
    check(view["floor"] == rs.DETAIL_FLOOR == 10 and view["today"] == TODAY.isoformat(), "the floor and the day it says")
    dated = [v for k in ("niw", "eb1") for grp in view[k] for v in grp.values() if re.match(r"^\d{4}-\d{2}", str(v))]
    check(dated == [], f"no group carries a date: {dated}")
    check(rs.DETAILS_KEY in rs.all_summaries([], TODAY, details=rows) and rs.DETAILS_KEY not in rs.all_summaries([], TODAY),
          "stored only when the export sent the details")


    renewed = {"i485_receipt": "2026-01-05", "ead": "2026-04-05", "h4_ead_filed": "2026-01-05", "h4_ead_approved": "2026-04-05"}
    steps = [d for d in (*rs.STEPS, *rs.PLACED_SIDE) if d["id"] in ("i485-ead", "h4-ead-together", "h4-ead-alone")]
    said = [dict(renewed, ead_round="renewal", h4_ead_round="renewal", h4_ead_route=r) for r in ("with-i539", "alone")]
    check(len(steps) == 3 and not any(rs.spans(said, d) for d in steps), "a renewal's card is no first permit's wait")
    check(all(rs.spans([dict(renewed, h4_ead_route="alone")], d) for d in steps if d["id"] != "h4-ead-together"),
          "a case that says no renewal still counts")
    # Who isn't in a figure: the people who began the step and report no end, and those already past its long wait.
    gc = step("office-gc")
    moved = lambda ago_, **kw: {"category": "EB-2", "transfer": ago(ago_), **kw}  # noqa: E731
    done = [moved(200 + k, i485_decided=ago(200 + k - 100), i485_decision="approved") for k in range(12)]
    waiting_ = [moved(40) for _ in range(6)] + [moved(300) for _ in range(7)]
    over = [moved(2000)]                                       # beyond the window and the long wait together
    ended = [moved(300, i485_decision="denied"), moved(300, i485_decision="withdrawn"), moved(300, i140_decision="denied"),
             moved(300, card=ago(10)), moved(300, i485_decision="approved"),
             moved(300, category="Family")]
    f = rs.step_figure(done + waiting_ + over + ended[:5], gc, TODAY)
    check((f["n"], f["windowDays"], f["p75"]) == (12, rs.WIDE_DAYS, 100), "the figure over the finished is unchanged")
    check((f["open"], f["openLonger"]) == (13, 7), f"open: no decision, no card, nothing later; longer: past 100 days ({f['open']}, {f['openLonger']})")
    check(f["doneShare"] == {"of": 21, "done": 14}, f"6 to 18 months: the finished (a card or an approval says so) of those begun ({f['doneShare']})")
    f = rs.step_figure(done + [moved(300) for _ in range(4)], gc, TODAY)
    check(f["open"] is None and f["openLonger"] is None, "four still waiting are never a number")
    check(rs.step_figure(done[:9] + [], gc, TODAY)["doneShare"] is None, "no share under ten starts")
    # The long wait sets how far back a start counts, so a step longer than its window can still hold someone past it.
    long = [moved(700 + k, i485_decided=ago(100), i485_decision="approved") for k in range(5)]
    f = rs.step_figure(long + [moved(800) for _ in range(5)], gc, TODAY)
    check(f["windowDays"] == rs.WIDE_DAYS and f["p75"] > rs.WIDE_DAYS and f["openLonger"] == 5, f"five past a long wait ({f['p75']}, {f['openLonger']})")
    hidden = lambda n: [moved(40) for _ in range(n)]  # noqa: E731
    check(rs.step_figure(done + hidden(5), gc, TODAY, hidden(9))["open"] == 10
          and rs.step_figure(done + hidden(5), gc, TODAY, hidden(4))["open"] == 5, "unlisted people join by fives")
    none = rs.step_figure([moved(40) for _ in range(5)], gc, TODAY)
    check((none["median"], none["open"], none["openLonger"]) == (None, 5, None), "with no figure nobody is 'longer'")
    check(rs.starts([{"i485_receipt": ago(400)}] * 9, step("i485-office"), TODAY) == [], "a move not everyone gets has nobody waiting on it")
    prem = step("i140-regular")
    check(len(rs.starts([{"category": "EB-2", "i140_receipt": ago(300)}], prem, TODAY)) == 1
          and rs.starts([{"category": "EB-2", "i140_receipt": ago(20)}], prem, TODAY) == [], "an open petition older than premium allows is regular")
    days = rs.step_days(rs.prepared(done + waiting_), TODAY)["days:employment:office-gc"]
    check(len(days["open"]) == 13 and days["open"] == sorted(days["open"]), "the stored list carries the day each open one began")

    print(f"{failures} failed")
    return 1 if failures else 0


def _month(iso: str) -> str:
    return iso[:7]


FIXTURE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "components", "consular", "__tests__",
                       "fixtures", "report-views.json")


def report_fixtures() -> dict:
    """Four consulates' reports, H-1B interviews on Nov 2 2026, as report_view stores them on Thursday Nov 5."""
    day = dt.date(2026, 11, 5)
    rep = lambda **kw: {"post": "mumbai", "category": "h1b", "outcome": "issued", "interview": "2026-11-02",  # noqa: E731
                        "saved": "2026-11-05", **kw}
    finished = lambda d: rep(outcome="approved", approved=(dt.date(2026, 11, 2) + dt.timedelta(days=d)).isoformat())  # noqa: E731
    return {
        "two": rs.report_view([rep(), rep(outcome="221g")], day),
        "three": rs.report_view([rep(), rep(outcome="221g"), rep()], day),
        "after": rs.report_view([finished(0), finished(1), finished(2), rep(outcome="waiting")], day),
        "answers": rs.report_view([*[rep(outcome="refused", refusal_ground="214b")] * 3,
                                   *[rep(outcome="221g", slip="blue", email_docs="yes", resolved=d) for d in ("2026-11-04", None, None)]], day),
    }


if __name__ == "__main__":
    sys.exit(main())
