"""lib_open_odds: who was approved out of the cases still waiting, by the month they were filed."""
import datetime as dt
import json
import re

import lib_open_odds as m

fails = 0


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


n = 0


def line(form: str, group: str, month: str, status: str = "USCIS Is currently Processing the Case") -> str:
    global n
    n += 1
    return f'IOE{n:010d},{form},{group},"{status}",2026-12-20,2026-12-01,{month},online\n'


SPAN = ("2026-11-30", "2026-12-19")
SET = "Interview Was Scheduled"
rows = [line("I-485", "waiting", "2025-05") for _ in range(1000)] + [line("I-485", "rfe", "2025-05", "Request, for Evidence") for _ in range(100)]
gone = [line("I-485", "approved", "2025-05", "Case Was Approved") for _ in range(6)] + [line("I-485", "denied", "2025-05", "Case Was Denied, and mailed") for _ in range(4)]
new = [line("I-485", "waiting", "2026-06") for _ in range(2000)]
fast = [line("I-485", "approved", "2026-06", "Case Was Approved") for _ in range(200)]
late = [line("I-485", "approved", "2026-06", "Case Was Approved") for _ in range(30)]
long_ago = [line("I-485", "approved", "2025-05") for _ in range(500)]
seen_late = [line("I-485", "approved", "2025-05") for _ in range(7)]
filling = [line("I-485", "waiting", "2026-12") for _ in range(300)]
undated = [line("I-485", "waiting", "") for _ in range(300)]
thin = [line("I-485", "waiting", "2021-01") for _ in range(4)]
quiet = [line("I-751", "waiting", "2025-05") for _ in range(5000)]
left, began = {}, {}
id_ = lambda r: r[:13]
m.read_changes([(id_(r), "In process", "waiting", r.split(",")[2], "2026-12-05") for r in gone], left, began)
m.read_changes([(id_(r), SET, "waiting", "approved", "2026-12-10") for r in fast], left, began)
# Set for an interview in the span, approved after it: waiting throughout, under the status it had when the span began.
m.read_changes([(id_(r), "In process", "waiting", "waiting", None) for r in late], left, began)
m.read_changes([(id_(r), SET, "waiting", "approved", "2026-12-22") for r in late], left, began)
m.read_changes([(id_(r), "In process", "waiting", "approved", "2026-11-27") for r in seen_late], left, began)
got = m.count(rows + gone + new + fast + late + long_ago + seen_late + filling + undated + thin + quiet, left, began, *SPAN)
check(got["forms"] == {"I-485": [["2025-05", 1110, 6, 4], ["2026-06", 2230, 200, 0]]},
      f"waiting when the span began, approved and ended in it; decided before or after it, still filling, undated and thin months: {got['forms']}")
check(got["statuses"] == {"I-485": [["USCIS Is currently Processing the Case", 3004, 0, 0], [SET, 200, 200, 0], ["Request, for Evidence", 100, 0, 0], ["In process", 40, 6, 4]]},
      f"by the status shown when the span began, small ones left out: {got['statuses']}")
back = line("I-485", "waiting", "2026-06")
m.read_changes([(id_(back), SET, "waiting", "approved", "2026-12-08"), (id_(back), "Case Was Approved", "approved", "waiting", None)], left, began)
check(m.count([*new, *fast, back], left, began, *SPAN)["forms"]["I-485"] == [["2026-06", 2201, 201, 0]],
      "approved in the span and open again counts once, as approved")
check(m.span(dt.date(2026, 12, 19)) == (dt.date(2026, 11, 30), dt.date(2026, 12, 19)), "no day before every case was watched")
check(m.span(dt.date(2027, 1, 20)) == (dt.date(2026, 12, 24), dt.date(2027, 1, 20)), "28 days, both ends counted")
check(not re.search(r"[A-Z]{3}\d{6}", json.dumps(got)), "no receipt number in the document")
# A family package (the I-130 right after its I-485) is counted on its own beside the pooled rows.
pairs = []
for i in range(300):
    pairs.append(f'IOE{5_000_000 + 10 * i:010d},I-485,waiting,"x",2026-12-20,2026-12-01,2026-04,online\n')
    pairs.append(f'IOE{5_000_001 + 10 * i:010d},I-130,waiting,"x",2026-12-20,2026-12-01,2026-04,online\n')
    pairs.append(f'IOE{5_000_005 + 10 * i:010d},I-485,waiting,"x",2026-12-20,2026-12-01,2026-04,online\n')
done = [(f"IOE{5_000_000 + 10 * i:010d}", "x", "waiting", "approved", "2026-12-08") for i in range(250)]
left, began = {}, {}
m.read_changes(done, left, began)
kinds = m.count(pairs, left, began, *SPAN)["kinds"]["I-485"]
check(kinds == {"i130": [["2026-04", 300, 250, 0]], "i140": [], "alone": [["2026-04", 300, 0, 0]]},
      f"each kind's own waiting and decided cases: {kinds}")
print(f"{fails} failed")
raise SystemExit(1 if fails else 0)
