"""lib_weekly_waits: the median, the weights, and when a week or a form is withheld."""
import datetime as dt
import json

import lib_weekly_waits as m
from lib_weekly_waits import WeeklyWaits, median, median_range, official_quarters, passes, weights

fails = 0


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


# The median, and its range.
check(median([(30, 1), (10, 1), (20, 1)]) == 20, "the middle wait, whatever the order")
check(median([(10, 1), (20, 1), (30, 1), (40, 5)]) == 40, "a case that stands for five counts as five")
mid, low, high = median_range([(d, 1.0) for d in range(1, 101)])
check((mid, low, high) == (50, 41, 60), f"100 waits of 1 to 100 days: 50, give or take 0.98 over root n: {(mid, low, high)}")

# The weights: numbers issued over numbers checked, for the online numbers below the newest whole block.
whole = {f"IOE0920{i}": 100_000 for i in range(10)}
half = {f"IOE0910{i}": 100_000 for i in range(5)}
got = weights({**whole, **half, "IOE09210": 100_000, "IOE09300": 1_001, "IOE80010": 1_001})
check(got == {"IOE0920": 1.0, "IOE0910": 2.0}, f"a million half checked counts twice, the newest and other series once: {got}")
check(weights({"IOE09300": 1_001}) == {}, "no whole block, no weights")

# One quarter against USCIS's own.
check(passes((990, 1.3), (1000, 3.3)), "nearly every approval held: shown whatever the median")
check(passes((500, 25.0), (1000, 26.0)) and not passes((500, 24.0), (1000, 26.0)), "half held: within 5% of USCIS's median")
check(passes((500, 2.1), (1000, 1.9)) and not passes((500, 2.4), (1000, 1.9)), "a short wait: within 0.3 month")
check(not passes((390, 2.0), (1000, 2.0)) and not passes((1200, 2.0), (1000, 2.0)), "too few of the approvals, or too many")
check(not passes((500, 2.0), (1000, None)), "no published median and not nearly whole: not shown")
check(official_quarters([("I-485", 2026, 1, 10, 5.0), ("I-485", 2026, 1, 20, 9.0), ("I-140", 2026, "1", "7", 4.9)])
      == {"I-485": {(2026, 1): (30, None)}, "I-140": {(2026, 1): (7, 4.9)}}, "a form in two lines adds its approvals and has no median")

# The whole read.
m.MIN_WEEK, m.MIN_WEEKS, m.SHARE_MIN = 3, 4, 3
APPROVED, WAIT = "approved", "waiting"
serial = 0


def case(*steps, prefix="IOE092000", form="I-140"):
    global serial
    serial += 1
    return [(f"{prefix}{serial:04d}", form if i == 0 else "", s, g, on, "2026-12-01", "2026-12-24", "") for i, (s, g, on) in enumerate(steps)]


def quarter_days(n):
    """Mondays inside each of the newest four fiscal quarters."""
    return [dt.date(y, mo, 1) + dt.timedelta(days=(7 - dt.date(y, mo, 1).weekday()) % 7 + 7 * w)
            for y, mo in ((2025, 11), (2026, 2), (2026, 5), (2026, 8)) for w in range(n)]


def read(cases, official, checked=None, as_of="2026-12-24", settled=None):
    w = WeeklyWaits()
    seen = sum(1 for _ in w.watch(r for c in sorted(cases) for r in c))
    doc = w.figures(as_of, official, checked or {}, settled or dt.date.fromisoformat(as_of) - dt.timedelta(days=3))
    check(seen == sum(len(c) for c in cases), "every row is passed on")
    return doc


def approved(day, waited, **k):
    got = (day - dt.timedelta(days=waited)).isoformat()
    return case(("Case Was Received", WAIT, got), ("Case Approved", APPROVED, day.isoformat()), **k)


mondays = quarter_days(1)
cases = [approved(d + dt.timedelta(days=i), 60 + i) for d in mondays for i in range(3)]
official = {"I-140": {(2026, q): (3, 4.0) for q in (1, 2, 3, 4)}}
doc = read(cases, official)
form = doc["forms"]["I-140"]
check([w[:3] for w in form["weeks"]] == [[d.isoformat(), 3, 61] for d in mondays], f"each week's count and median: {form['weeks']}")
check("reason" in m.WeeklyWaits().figures("2026-12-24", official, {}, dt.date(2026, 12, 21)), "nothing read: a reason, so the last document stays")
m.MIN_WEEKS = 5
check("only 4 weeks" in read(cases, official)["withheld"]["I-140"], "too few weeks: withheld, with why")
m.MIN_WEEKS = 4

# A quarter that fails ends the run: the weeks start after it, however good the quarters before it were.
older = [approved(d + dt.timedelta(days=i), 60) for d in (dt.date(2025, 5, 5), dt.date(2025, 8, 4)) for i in range(3)]
broken = {"I-140": {**official["I-140"], (2025, 4): (300, 4.0), (2025, 3): (3, 4.0)}}
check(read(cases + older, broken)["forms"]["I-140"]["weeks"][0][0] == mondays[0].isoformat(), "no week before the last quarter that failed")

# A form that leaves.
now = {"as_of": "2027-02-01", "forms": {"I-140": {}}, "withheld": {"I-360": "3 of 4"}}
left = m.with_dropped(now, {"forms": {"I-140": {}, "I-360": {}}})
check(left["dropped"] == {"I-360": ["2027-02-01", "3 of 4"]}, f"a form that left is named with its day and why: {left['dropped']}")
check(m.with_dropped({**now, "as_of": "2027-02-02"}, left)["dropped"] == left["dropped"], "it keeps the day it left")
check(m.with_dropped({**now, "forms": {"I-140": {}, "I-360": {}}}, left)["dropped"] == {}, "and is forgotten once it's back")

fresh = [approved(dt.date(2026, 12, 14) + dt.timedelta(days=i), 30) for i in range(3)]
check(read(cases + fresh, official)["forms"]["I-140"]["weeks"][-1][0] == "2026-12-14", "a week three days past is listed")
check(read(cases + fresh, official, as_of="2026-12-22")["forms"]["I-140"]["weeks"][-1][0] != "2026-12-14", "a week still filling isn't")
check(read(cases + fresh, official, settled=dt.date(2026, 12, 19))["forms"]["I-140"]["weeks"][-1][0] != "2026-12-14"
      and read(cases + fresh, official, settled=dt.date(2026, 12, 20))["forms"]["I-140"]["weeks"][-1][0] == "2026-12-14",
      "a week is the newest only once our checks have finished with its Sunday")
check(read(cases + fresh[:2], official)["forms"]["I-140"]["weeks"][-1][0] != "2026-12-14", "a week with too few approvals is withheld")

three = {"I-140": {(2026, 1): (300, 4.0), **{(2026, q): (3, 4.0) for q in (2, 3, 4)}}}
doc = read(cases, three)
check(doc["forms"] == {} and "3 of the newest 4" in doc["withheld"]["I-140"], f"one quarter short of four: withheld, with why: {doc['withheld']}")

# The days a case takes.
cards = [case(("Case Was Received", WAIT, "2026-07-01"), ("Card Was Delivered To Me By The Post Office", APPROVED, d.isoformat())) for d in mondays for _ in range(3)]
check(read(cards, official)["forms"] == {}, "a card's delivery is never an approval's day")
late = [case(("Case Was Received", WAIT, (d - dt.timedelta(days=60)).isoformat()), ("Case Approved", APPROVED, d.isoformat()),
             ("Approval Case Decision Rendered", APPROVED, (d + dt.timedelta(days=40)).isoformat())) for d in mondays for _ in range(3)]
check([w[2] for w in read(late, official)["forms"]["I-140"]["weeks"]] == [60] * 4, "a later wording never moves the approval's day")

near = [case(("Case Was Received", WAIT, (mondays[0] - dt.timedelta(days=90 + i)).isoformat())) for i in range(5)]
undated = [case(("Case Approved", APPROVED, d.isoformat())) for d in mondays for _ in range(3)]
weeks = read(near + undated, official)["forms"]["I-140"]["weeks"]
check(weeks[0][2] == 92, f"a case with no received day takes the middle one of the numbers around it: {weeks[0]}")
check(read(near[:4] + undated, official)["forms"] == {}, "too few received days around it: not dated, not counted")

juvenile = [case(("Case Was Received", WAIT, (d - dt.timedelta(days=60)).isoformat()),
                 ("Special Immigrant Juvenile Form I-360 Approved Without Deferred Action", APPROVED, d.isoformat())) for d in mondays for _ in range(3)]
check([w[1] for w in read(juvenile, official)["forms"]["I-140"]["weeks"]] == [3] * 4, "a juvenile's approval counts on the words it opens with")

# The weights reach the median, and a form they'd move isn't shown.
mixed = [approved(d, w, prefix=p) for d in mondays for w, p in ((10, "IOE092000"), (10, "IOE092000"), (300, "IOE091000"))]
checked = {**whole, "IOE09100": 100_000, "IOE09210": 100_000}
check(read(mixed, official, whole | {"IOE09210": 100_000})["forms"] != {}, "blocks read whole: shown")
check(read(mixed, official, checked)["forms"] == {}, "a median the weights move from 10 to 300 days: withheld")

check(not any(p in json.dumps(read(cases, official)) for p in ("IOE", "EAC")), "no receipt number is kept")

# What became of each week's filings: only for a form in RECORDS, while its quarters are within RECORD_NEAR_MONTHS.
daca = [approved(d + dt.timedelta(days=i), 60, form="I-821D") for d in mondays for i in range(3)]
sept = dt.date(2026, 9, 7)
got = lambda day: ("Case Was Received", WAIT, day.isoformat())
daca += [case(got(sept), form="I-821D"), case(got(sept), ("Case Was Denied", "denied", "2026-10-01"), form="I-821D"),
         case(got(sept), ("Case Was Rejected", "rejected", "2026-09-09"), form="I-821D"),
         case(got(sept), ("Case Approved", APPROVED, (sept + dt.timedelta(days=30)).isoformat()), form="I-821D"),
         case(got(sept), ("Case Approved", APPROVED, (sept + dt.timedelta(days=31)).isoformat()), form="I-821D")]
m.MONTH_FLOOR = 1
doc = read(daca, {"I-821D": official["I-140"]})
rec = doc["records"]["I-821D"]
week = next(w for w in rec["filed"] if w[0] == "2026-09-07")
check(week[1:5] == [4, 2, 1, None], f"four accepted: two approved (too few for a median), one denied, one waiting; the rejected one never filed: {week}")
check(week[5] == [0, 1, 2, 2, 2, 2], f"approved within 15, 30, 45 days, only as far as the whole week has had: {week[5]}")
sep = next(r for r in rec["filed_months"] if r[0] == "2026-09-01")
check(sep[1:4] == [4, 2, 1] and sep[5] == [0, 1, 2, 2, 2], f"the same by whole month, as far as its last day has had: {sep}")
thin = read(daca + [case(got(dt.date(2026, 9, 21)), form="I-821D")], {"I-821D": official["I-140"]})["records"]["I-821D"]
check("2026-09-21" not in {w[0] for w in thin["filed"]} and next(r for r in thin["filed_months"] if r[0] == "2026-09-01")[1] == 5,
      f"a filing week with too few is left out, and its month still counts it: {thin['filed_months']}")
check(rec["months"][mondays[0].isoformat()] == [3, [["2025-09", 3, 60]]], f"an approval week's filing months: {rec['months']}")
check(read(cases, official)["records"] == {}, "no record for a form that isn't followed whole")
check("records" in (gone := read(daca, {"I-821D": {(2026, q): (300, 4.0) for q in (1, 2, 3, 4)}})) and gone["records"] == {}, "a form too far from USCIS's quarters has no record")
ours = rec["quarters"][0][4]
half = lambda months: read(daca, {"I-821D": {q: (2 * n, months) for q, (n, _) in official["I-140"].items()}})
close = half(round(ours + 0.4, 1))
check(close["forms"] == {} and close["records"]["I-821D"]["quarters"][0][4:] == [ours, round(ours + 0.4, 1)],
      f"0.4 months off: no weekly waits, the record stays and says both medians: {close['withheld']}")
check(half(round(ours + 0.6, 1))["records"] == {}, "0.6 months off: no record either")

# What the load stores: a form that left is in the run's words, and a read that failed changes nothing.
import ingest_uscis_sample  # noqa: E402
import lib_db  # noqa: E402

held = {"forms": {"I-140": {}, "I-360": {}}}
stored = []
real = lib_db.read_doc, lib_db.write_doc
lib_db.read_doc, lib_db.write_doc = lambda db, key: held, lambda db, key, doc: stored.append(doc)
week = {"weeks": [1], "from": "2024-07-01"}
words = ingest_uscis_sample.write_weekly_waits(None, {**now, "forms": {"I-140": week}})
check("I-360 dropped out" in words and list(stored[0]["dropped"]) == ["I-360"], f"the run's note names the form that left: {words}")
words = ingest_uscis_sample.write_weekly_waits(None, {**now, "forms": {}, "withheld": {"I-140": "0 of 4", "I-360": "3 of 4"}})
check(len(stored) == 2 and stored[1]["forms"] == {}, "every form failing the rule takes them all down")
words = ingest_uscis_sample.write_weekly_waits(None, {"as_of": "2027-02-01", "forms": {}, "reason": "the counts couldn't be read"})
check(len(stored) == 2 and "kept as they were" in words, "a read that failed keeps the last document")
lib_db.read_doc, lib_db.write_doc = real

raise SystemExit(1 if fails else 0)
