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


rows = [line("I-485", "waiting", "2025-05") for _ in range(1000)] + [line("I-485", "rfe", "2025-05") for _ in range(10)]
gone = [line("I-485", "approved", "2025-05") for _ in range(6)] + [line("I-485", "denied", "2025-05", "Case Was Denied, and mailed") for _ in range(4)]
new = [line("I-485", "waiting", "2026-06") for _ in range(2000)]
fast = [line("I-485", "approved", "2026-06") for _ in range(200)]
left = {r[:13]: r.split(",")[2] for r in gone + fast}
long_ago = [line("I-485", "approved", "2025-05") for _ in range(500)]
filling = [line("I-485", "waiting", "2026-12") for _ in range(300)]
undated = [line("I-485", "waiting", "") for _ in range(300)]
thin = [line("I-485", "waiting", "2021-01") for _ in range(99)]
quiet = [line("I-751", "waiting", "2025-05") for _ in range(5000)]
got = m.count(rows + gone + new + fast + long_ago + filling + undated + thin + quiet, left, "2026-12")
check(got == {"I-485": [["2025-05", 1020, 6, 4], ["2026-06", 2200, 200, 0]]},
      f"waiting when the span began, approved and ended in it; decided before it, still filling, undated and thin months left out: {got}")
back = line("I-485", "waiting", "2026-06")
check(m.count([*new, *fast, back], {**left, back[:13]: "approved"}, "2026-12")["I-485"] == [["2026-06", 2201, 201, 0]],
      "approved in the span and open again counts once, as approved")
check(m.span(dt.date(2026, 12, 19)) == (dt.date(2026, 11, 30), dt.date(2026, 12, 19)), "no day before every case was watched")
check(m.span(dt.date(2027, 1, 20)) == (dt.date(2026, 12, 24), dt.date(2027, 1, 20)), "28 days, both ends counted")
check(not re.search(r"[A-Z]{3}\d{6}", json.dumps(got)), "no receipt number in the document")
print(f"{fails} failed")
raise SystemExit(1 if fails else 0)
