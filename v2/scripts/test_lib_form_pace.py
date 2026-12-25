"""lib_form_pace: when a form has stopped, slowed or started again, and when a note is held back."""
import datetime as dt

import lib_form_pace as m
from lib_holidays import is_federal_holiday

fails = 0


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


OTHERS = ("I-129", "I-485", "I-765", "I-821D")
AS_OF = "2027-02-26"
work = [d for i in range(90) if (d := dt.date(2026, 12, 1) + dt.timedelta(days=i)).weekday() < 5 and not is_federal_holiday(d)
        and d <= dt.date(2027, 2, 23)]


def read(daily: dict[int, int], others: dict[int, int] | None = None, as_of: str = AS_OF, usual: int = 100, late: int = 0) -> dict:
    """I-130 brings `usual` a working day and the other forms 100, but for the working days named (counted from 0)."""
    pace = m.FormPace(None)
    for i, d in enumerate(work):
        pace.approved["I-130"][d.isoformat(), (d + dt.timedelta(days=late)).isoformat()] = daily.get(i, usual)
        for f in OTHERS:
            pace.approved[f][d.isoformat(), d.isoformat()] = (others or {}).get(i, 100)
    return pace.figures(as_of)


day = lambda i: work[i].isoformat()
last = len(work) - 1

got = read({})
check(got["forms"] == {} and got["past"]["I-130"] == [] and got["judged_to"] == day(last), "an ordinary form has no note")
got = read({last - i: 10 for i in range(3)})["forms"].get("I-130")
check(got == {"kind": "stopped", "since": day(last - 2), "through": day(last), "days": 3, "approved": 30, "usual": 300, "again": None},
      f"three days in a row under 15%: stopped, since the first: {got}")
check(read({last: 10, last - 1: 10})["forms"] == {}, "two days aren't a stop")
check(read({last - i: 15 for i in range(3)})["forms"] == {}, "15% isn't under 15%")
check(read({last - i: 50 for i in range(8)})["forms"]["I-130"]["kind"] == "slowed", "eight days at half: slowed")
check(read({last - i: 50 for i in range(7)})["forms"] == {} and read({last - i: 51 for i in range(8)})["forms"] == {}, "seven days, or just over half: nothing")
check(read({last - i: 1 for i in range(3)}, usual=39)["forms"] == {}, "under 40 on a usual day: no note")

got = read({last - 10 + i: 0 for i in range(5)})["forms"]["I-130"]
check(got["again"] == day(last - 5) and got["days"] == 5 and got["through"] == day(last - 6), f"back over half: started again, with the days it lasted: {got}")
got = read({last - 10 + i: 0 for i in range(10) if i != 5})["forms"]["I-130"]
check(got["again"] is None, "one good day among the stopped ones isn't a start")
check(read({25 + i: 0 for i in range(5)})["forms"] == {}, "a start more than ten working days old has left the page")
slow = read({last - i: 45 for i in range(25)})
check(slow["forms"] == {}, f"half the pace for twenty working days is the usual pace: {slow['forms']}")

# What isn't USCIS.
got = read({last - i: 5 for i in range(3)}, {last - i: 30 for i in range(3)})
check(got["forms"] == {} and "fell with it, to 30%" in got["held"]["I-130"], f"every form down together: held back, with why: {got['held']}")
got = read({last - i: 0 for i in range(3)}, {last - 1: 0})
check(got["forms"] == {}, "a day every form was at nothing isn't one of the three")
pace = m.FormPace(None)
for d in work:
    pace.approved["I-130"][d.isoformat(), d.isoformat()] = 0 if d >= work[-3] else 100
check("other forms" in pace.figures(AS_OF)["held"]["I-130"], "nothing to compare with: held back")

# Weekdays, ages and checks.
got = read({i: 5 for i, d in enumerate(work) if d.weekday() == 0})
check(got["past"]["I-130"] == [], f"a form that's always quiet on Mondays hasn't stopped: {got['past']}")
got = read({}, late=4)
check(got["forms"] == {} and got["past"]["I-130"] == [], f"a day not yet seen is compared with days counted as young: {got['past']}")
pace = m.FormPace(None)
pace.approved["I-130"] = m.Counter({(d.isoformat(), d.isoformat()): 100 for d in work[:-3]})
for f in OTHERS:
    pace.approved[f] = m.Counter({(d.isoformat(), d.isoformat()): 100 for d in work})
pace.open["I-130"] = m.Counter({day(last - 3): 20, AS_OF: 80})
check(pace.figures(AS_OF)["forms"] == {}, "a fifth of the open cases not checked since: those days aren't judged")
pace.open["I-130"] = m.Counter({AS_OF: 100})
check(pace.figures(AS_OF)["forms"]["I-130"]["kind"] == "stopped", "all checked since: they are")

# What the file's rows count as.
rows = [("A", "I-360", "Case Was Received", "waiting", "2026-10-01", "2026-12-02", "2026-12-08"),
        ("A", "I-360", "Approved Without Deferred Action", "approved", "2026-12-07", "2026-12-09", "2026-12-15"),
        ("A", "I-360", "Case Was Approved", "approved", "2026-12-14", "2026-12-16", "2026-12-24"),
        ("B", "I-360", "Case Was Approved", "approved", "2026-12-08", "2026-12-09", "2026-12-24"),
        ("C", "I-360", "Case Was Received", "waiting", "2026-11-01", "2026-12-02", "2026-12-23")]
from ingest_uscis_sample import decided_day  # noqa: E402

pace = m.FormPace(decided_day)
check(list(pace.watch(iter(rows))) == rows, "the rows pass through")
check(dict(pace.approved["I-360"]) == {("2026-12-07", "2026-12-09"): 1}, f"a case counts once, on its first approval, whatever the words; one first seen approved isn't a move: {dict(pace.approved)}")
check(dict(pace.open["I-360"]) == {"2026-12-23": 1}, "an open case and when it was last checked")

raise SystemExit(1 if fails else 0)
