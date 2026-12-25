"""lib_filed_months: what became of each month's I-130s and I-129Fs."""
import datetime as dt
import json
import re

import lib_filed_months as m

fails = 0
SENT, OK = m.SENT_ON, "Case Was Approved"


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


n = 0


def case(form: str, *steps: tuple[str, str, str], near: str = "LIN3500000") -> list[tuple]:
    """One case's rows, its receipt in the 1,000 numbers of `near`: (status, group, day) each."""
    global n
    n += 1
    return [(f"{near}{n % 1000:03d}{n:06d}", form, s, g, d, d, "2026-12-24") for s, g, d in steps]


def got(cases: list[list[tuple]], settled: dt.date | None = dt.date(2026, 12, 19), months: dict | None = None):
    f = m.FiledMonths(settled)
    rows = [r for c in cases for r in c]
    assert list(f.watch(iter(rows))) == rows
    return f, f.figures("2026-12-24", months or {})


rec = lambda d: ("Case Was Received", "waiting", d)
waiting = [case("I-129F", rec("2025-12-10")) for _ in range(60)]
lately = [case("I-129F", (OK, "approved", "2026-12-01")) for _ in range(40)]
before = [case("I-129F", (OK, "approved", "2026-06-30")) for _ in range(5)]
sent = [case("I-129F", (SENT, "approved", "2026-12-01")) for _ in range(6)]
denied = [case("I-129F", rec("2025-12-12"), ("Case Was Denied", "denied", "2026-12-19")) for _ in range(3)]
gone = [case("I-129F", rec("2025-12-12"), ("Withdrawal Acknowledgement Notice Was Sent", "withdrawn", "2026-12-20")) for _ in range(2)]
back = [case("I-129F", (OK, "approved", "2026-05-01"), ("Department of State Sent Case to USCIS For Review", "waiting", "2026-12-02"))]
turned = [case("I-129F", rec("2025-12-10"), ("Case Was Rejected Because It Was Improperly Filed", "rejected", "2025-12-15"))]
_, doc = got(waiting + lately + before + sent + denied + gone + back + turned)
k1 = doc["forms"]["I-129F"]
check(k1["months"] == [["2025-12", 117, 52, 3, 2, 60]], f"a month's cases by where they stand; a rejected one was never taken in, one State sent back was approved: {k1['months']}")
check(k1["recent"] == {"2025-12": [40, 3]}, f"decided in the 28 days to the finished day; a day sent to State isn't an approval's: {k1['recent']}")
check(k1["waits"] == [["2026-12", 40, 356]], f"waits from July 2026, on the approval's own day, from the days around it: {k1['waits']}")
check(got(waiting[:50])[1]["forms"]["I-129F"]["months"] == [], "under 100 cases: no month")
check(got([case("I-129F", rec("2026-12-02")) for _ in range(120)])[1]["forms"]["I-129F"]["months"] == [], "the month still filling is left out")
edge = [case("I-129F", rec("2025-12-10"), (OK, "approved", d)) for d in ("2026-11-21", "2026-11-22", "2026-12-19", "2026-12-20")]
check(got(waiting + edge)[1]["forms"]["I-129F"]["recent"] == {"2025-12": [2, 0]}, "28 days, the first and the last counted")

on = lambda *steps: case("I-130", *steps, near="IOE0000000")
i130 = [on(("Case Approved", "approved", "2026-12-01"), (SENT, "approved", "2026-12-04")), on((SENT, "approved", "2026-12-04")),
        on(rec("2025-01-02"), ("Case Was Denied", "denied", "2026-12-05")), on(rec("2025-01-02")), on(("Case Approved", "approved", "2026-10-01"))]
f, doc = got(i130, months={c[0][0]: "2025-01" for c in i130[1:]})
check(sorted(f.recent.values()) == ["approved", "approved", "ended"], f"an I-130's day sent abroad stands for its approval: {f.recent.values()}")
check(doc["forms"]["I-130"]["recent"] == {"2025-01": [1, 1]}, "by the cases file's month; one with no month isn't counted")
check(not re.search(r"[A-Z]{3}\d{6}", json.dumps(doc)), "no receipt number in the document")
check(got(waiting, settled=None)[1] is None, "no finished day: nothing written, so the last document stays")

raise SystemExit(1 if fails else 0)
