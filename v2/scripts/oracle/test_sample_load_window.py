#!/usr/bin/env python3
"""The nightly USCIS sample load fits its window (Dec 7 2026).

The load stops itself at its own time budget and records where to resume, but only if the runner hasn't killed it
first: after the budget it still writes the figures and rewrites its 2 GB resume file. With a 44-minute budget under a
50-minute kill, the 3:40 AM load was killed on Dec 5, 6 and 7, so nothing recorded where it stopped and each night
redid the last one's work. So the runner leaves the load room to finish after its budget, a kill says it was a kill,
two night runs share the work, and the database refresh at 1:35 AM waits for running jobs before stopping a database.
Run: python3 scripts/oracle/test_sample_load_window.py"""
import importlib.machinery
import importlib.util
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
SCRIPTS = HERE.parent
failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


loader_src = (SCRIPTS / "ingest_uscis_sample.py").read_text()
budget_min = int(re.search(r"^CASES_BUDGET_S = (\d+) \* 60$", loader_src, re.M).group(1))
night = re.search(r"^NIGHT_HOURS = range\((\d+), (\d+)\)$", loader_src, re.M)
night_hours = range(int(night.group(1)), int(night.group(2)))

runner = (HERE / "bin" / "permtracker-uscis").read_text()
step = runner[runner.index("  uscis-sample)"):]
step = step[: step.index(";;")]
kill = re.search(r"timeout (\d+)m nice -n 10 python3 scripts/ingest_uscis_sample.py load", step)
check("the runner names a time limit for the load", kill is not None)
kill_min = int(kill.group(1)) if kill else 0
check("the load has 25 minutes after its budget to write its figures and its resume file",
      kill_min - budget_min >= 25, f"budget {budget_min}m, killed at {kill_min}m")
check("a kill is told apart from a refused file", "124" in step and "ran past" in step)

timer = (HERE / "systemd" / "permtracker-uscis@uscis-sample.timer").read_text()
slots = [(int(h), int(m)) for h, m in re.findall(r"OnCalendar=\*-\*-\* (\d\d):(\d\d):00 America/New_York", timer)]
full = [s for s in slots if s[0] in night_hours]
check("two night runs, so a stopped load resumes the same night", len(full) >= 2, str(slots))
check("the first night run starts after the 1:35 AM database refresh", all(s > (1, 40) for s in full), str(full))
check("every night run ends inside the night window",
      all((h * 60 + m + kill_min) <= night_hours.stop * 60 for h, m in full), f"{full}, {kill_min}m")

loader = importlib.machinery.SourceFileLoader("pt_db_refresh", str(HERE / "bin" / "permtracker-db-refresh"))
spec = importlib.util.spec_from_loader("pt_db_refresh", loader)
dr = importlib.util.module_from_spec(spec)
loader.exec_module(dr)
listing = ("permtracker-db-refresh.service loaded activating start start PERM Tracker: each database\n"
           "permtracker-uscis@uscis-sample.service loaded activating start start PERM Tracker USCIS fetch uscis-sample\n")
check("a running job is seen, never the refresh itself", dr.running_jobs(listing) == ["permtracker-uscis@uscis-sample.service"],
      str(dr.running_jobs(listing)))
check("no running job reads empty", dr.running_jobs("") == [])
GB = 1 << 30
check("a postponed clear-out past twice its line fails for the alarm", dr.postponed_exit(13 * GB, 6 * GB) == 1)
check("a postponed clear-out under twice its line waits for tomorrow quietly", dr.postponed_exit(7 * GB, 6 * GB) == 0)

print(f"\n{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
