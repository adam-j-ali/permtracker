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

before_load = step[: step.index("ingest_uscis_sample.py load")]
check("the load waits for the night's backup, which reads the whole database",
      "is-active permtracker-backup.service" in before_load)
backup = (HERE / "bin" / "permtracker-backup").read_text()
dump = backup.index('dump_db /srv/permtracker/db/data.sqld')
check("and only while the backup reads this database, never for the compressing and the upload after it",
      "backups/DUMPING ]" in before_load
      and backup.index('touch "$B/DUMPING"') < dump < backup.index('rm -f "$B/DUMPING"') < backup.index('harder "$f"'))

timer = (HERE / "systemd" / "permtracker-uscis@uscis-sample.timer").read_text()
slots = [(int(h), int(m)) for h, m in re.findall(r"OnCalendar=\*-\*-\* (\d\d):(\d\d):00 America/New_York", timer)]
full = [s for s in slots if s[0] in night_hours]
check("two night runs, so a stopped load resumes the same night", len(full) >= 2, str(slots))
check("the first night run starts after the 1:35 AM database refresh", all(s > (1, 40) for s in full), str(full))
check("every night run ends inside the night window",
      all((h * 60 + m + kill_min) <= night_hours.stop * 60 for h, m in full), f"{full}, {kill_min}m")


# The history step after the load (Dec 7 2026): killed at the old 30-minute limit on a big day, it recorded nothing,
# and its gate read a file a stopped load sets aside, so one bad night could end the nightly history loads for good.
import subprocess  # noqa: E402

hist = step[step.index("# history-budget:"):step.index("# end history-budget")]
check("the history step's gate reads the mark a stopped load keeps", "loaded/history-started" in step)
check("the history step stops itself well inside its own limit", "--budget-min \"$hist_budget\"" in hist
      and "timeout $(( hist_budget + 10 ))m" in hist)


def history_at(now_min: int) -> str:
    script = hist.replace("timeout $(( hist_budget + 10 ))m nice -n 10 python3", "echo RUN $hist_budget; : python3")
    script = script.replace('fail "ingest_uscis_sample.py:history"', "echo FAIL")
    out = subprocess.run(["bash", "-c", "rc=0; " + script], env={"PT_NOW_MIN": str(now_min), "PATH": "/usr/bin:/bin"},
                         capture_output=True, text=True)
    return out.stdout.strip()


# Night only, like the cases table (Dec 7 2026: an 11:15 AM history load wrote for 45 minutes beside the site's reads, with
# the main database at 120% of a two-core server and the busy page shown to 1 request in 8).
for label, at in (("at 11:15 AM", 11 * 60 + 15), ("at 6 PM", 18 * 60), ("at 12:30 AM", 30), ("at 5:30 AM", 330)):
    check(f"{label} it waits for the night", "outside the 1 to 5 AM window" in history_at(at), history_at(at))
check("at 4:30 AM it takes what's left before 5", history_at(270).startswith("RUN 25"), history_at(270))
check("at 4:45 AM, under the 25 it needs, it waits", "RUN" not in history_at(285), history_at(285))
check("at 2:30 AM, its full 35 minutes, ending well before 3:40", history_at(150).startswith("RUN 35"), history_at(150))
check("at 3:00 AM it takes only what's left before 3:40", history_at(180).startswith("RUN 35"), history_at(180))
check("at 3:05 AM, 30 minutes", history_at(185).startswith("RUN 30"), history_at(185))
check("at 3:20 AM it leaves the history to the 3:40 AM run", "the next night run loads it" in history_at(200), history_at(200))
check("the 3:40 AM run itself gets its full budget", history_at(225).startswith("RUN 35"), history_at(225))

# The count before the night (Dec 25 2026): it ends before the 1:30 AM weekly restart and the 1:35 AM refresh, which would
# otherwise wait for it, and it's the command that leaves the tables alone.
count = runner[runner.index("  uscis-history-count)"):]
count = count[: count.index(";;")]
count_limit = int(re.search(r"timeout (\d+)m nice -n 10 python3 scripts/ingest_uscis_sample.py history", count).group(1))
count_timer = (HERE / "systemd" / "permtracker-uscis@uscis-history-count.timer").read_text()
ch, cm = map(int, re.search(r"OnCalendar=\*-\*-\* (\d\d):(\d\d):00 America/New_York", count_timer).groups())
check("the history count ends by 1:30 AM", ch * 60 + cm + count_limit <= 90, f"{ch}:{cm:02d} + {count_limit}m")
check("the history count never writes the tables", "--count-only" in count)

# Then the next load's base read from the cases table (Dec 26 2026): once a week or when asked, never into the load.
import os  # noqa: E402
import tempfile  # noqa: E402


def base_at(now_min: int, weekday: int, asked: bool, works: bool = True) -> tuple[str, bool]:
    """What that step does at a time and a weekday, and whether it's still asked for afterwards."""
    script = count[count.index('    inbox="${2:-'):]
    script = re.sub(r"timeout \$\(\( base_budget \+ 5 \)\)m nice -n 10 python3 \S+ base \"\$inbox\" --budget-min \"\$base_budget\"",
                    "{ echo RUN $base_budget; " + ("true" if works else "false") + "; }", script)
    script = script.replace('fail "ingest_uscis_sample.py:base"', "echo FAIL")
    with tempfile.TemporaryDirectory() as folder:
        os.makedirs(os.path.join(folder, "loaded"))
        mark = os.path.join(folder, "loaded", "base-asked")
        if asked:
            pathlib.Path(mark).touch()
        out = subprocess.run(["bash", "-c", "rc=0; " + script, "runner", "uscis-history-count", folder], capture_output=True, text=True,
                             env={"PT_NOW_MIN": str(now_min), "PT_WEEKDAY": str(weekday), "PATH": "/usr/bin:/bin"})
        return out.stdout.strip() + out.stderr.strip(), os.path.exists(mark)


check("on a Wednesday at 12:57 AM the base is read from the table, over by 1:30", base_at(57, 3, False) == ("RUN 33", False), str(base_at(57, 3, False)))
check("on another night it isn't", base_at(57, 7, False) == ("", False), str(base_at(57, 7, False)))
check("asked for, it runs on any night, and the asking is done", base_at(57, 7, True) == ("RUN 33", False), str(base_at(57, 7, True)))
check("too near the load, it's asked again for the next night", base_at(85, 3, False)[1] and "RUN" not in base_at(85, 3, False)[0], str(base_at(85, 3, False)))
check("one that fails is recorded, and stays asked for", base_at(57, 7, True, works=False) == ("RUN 33\nFAIL ingest_uscis_sample.py:base the next load's base "
      "wasn't read from the cases table; the kept file stays", True) or "FAIL" in base_at(57, 7, True, works=False)[0] and base_at(57, 7, True, works=False)[1],
      str(base_at(57, 7, True, works=False)))
check("what tells people about a load reads that load's own figures", 'loaded/sample-figures.json"' in step
      and 'sample_pages.py "$figures"' in step and 'block_update.py "$figures" --check-pages' in step)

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
