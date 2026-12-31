#!/usr/bin/env python3
"""The sweep runner's jobs, in order, and the rebuild of the stored documents after a deploy.

Runs the real bin/permtracker-sweep under bash with stand-ins for everything it calls (python3, node, curl,
git, flock, timeout, nice, systemctl, date), each writing what it was asked to one log. What has to hold:

  1. A pass still runs its steps in the order it always did: the pass, the builders, the full pass's own
     steps, the filings by day, then the pages are expired. The builders are named once now, so a slip in
     that move would show here before it shows in a night's sweep.
  2. `case-status-docs`, which permtracker-deploy starts after a release goes live, rebuilds every stored
     document from the tables and asks DOL nothing: no pass, no walk, no gap sweep, no backtest.
  3. It gives way to a sweep that is about to run, because a sweep that finds the lock taken skips its run.
  4. Its unit's time limit stays under that give-way figure.
  5. A step that fails turns the run red, and the pages are expired all the same: what the other steps wrote is
     in the tables, and a page on its own window would print it anyway. A refresh the site refused is red too, and
     then nothing is purged or told to IndexNow.
  6. The deploy starts it only after the new release is live, in the background, and can't fail over it.
  7. IndexNow hears about the pages a pass refreshed only once they're expired (and the sweep's own pages only
     once Cloudflare's copies are dropped), through scripts/indexnow_submit.py, and a refusal there never turns
     the pass red: the script records it in ingest_runs, and a crash of the step itself is recorded here.
  8. The morning's page-date check waits for a pass still running: a pass stamps today's dates as it writes and
     expires its pages only as it ends, so a page read in between is waiting on the pass, never a missed refresh
     (the 4:10 AM full pass ended at 6:01 AM on Dec 4 2026, a minute after the 6:00 AM check read its pages).
  9. The rebuild after a deploy waits until the release is 15 minutes old, before it takes the lock or the checkout,
     never past 20 minutes, and not at all when the release's time can't be read. No other job waits.

Run: python3 scripts/oracle/test_sweep_runner.py
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
SCRIPT = HERE / "bin" / "permtracker-sweep"
DEPLOY = HERE / "bin" / "permtracker-deploy"
LIMIT = HERE / "systemd" / "dropins" / "sweep-docs-limit.conf"
failures: list[str] = []

# One line per call: the program and its arguments. python3 fails when its script is named in $SWEEP_FAIL.
RECORD = r"""#!/bin/bash
echo "$(basename "$0") $*" >> "$SWEEP_LOG"
"""
# curl as the stand-in above, failing (as curl -f does on a refusal) when the route it asks is named in $SWEEP_FAIL.
FAKE_CURL = r"""#!/bin/bash
echo "curl $*" >> "$SWEEP_LOG"
case "$*" in *"$SWEEP_FAIL"*) [ -n "$SWEEP_FAIL" ] && exit 22 ;; esac
exit 0
"""
# flock as the real one: with a command after the lock file (`flock -w 120 FILE cmd ...`) it runs the command; with a
# descriptor (`flock -n 9`) it only takes the lock.
FAKE_FLOCK = r"""#!/bin/bash
echo "flock $*" >> "$SWEEP_LOG"
while [ $# -gt 0 ]; do case "$1" in -w|-E) shift 2 ;; -*) shift ;; *) break ;; esac; done
shift
[ $# -gt 0 ] && exec "$@"
exit 0
"""
# With $SWEEP_SLUGS set, the employer-page builder names that many changed pages, as build_entity_detail.py does.
FAKE_PYTHON = r"""#!/bin/bash
echo "python3 $*" >> "$SWEEP_LOG"
case "$*" in *"$SWEEP_FAIL"*) [ -n "$SWEEP_FAIL" ] && exit 1 ;; esac
# With $SWEEP_REFUSED naming the pass, it ends as DOL refusing every request does: exit 3, nothing written.
case "$*" in *"$SWEEP_REFUSED"*) [ -n "$SWEEP_REFUSED" ] && exit 3 ;; esac
case "$*" in *build_entity_detail.py*) [ -n "$SWEEP_SLUGS" ] && echo '{"slugs":["a"]}' > changed-employer-slugs.json ;; esac
case "$*" in *builder_files.py*) echo "lib_db.py" ;; esac
case "$*" in *resume-check*) echo "nothing to resume" ;; *"-c "*) echo "${SWEEP_SLUGS:-0}" ;; esac
exit 0
"""
# timeout <limit> cmd... and nice -n 10 cmd... run the command; the limit itself is logged, to be read back.
FAKE_TIMEOUT = r"""#!/bin/bash
echo "timeout $1" >> "$SWEEP_LOG"; shift; exec "$@"
"""
FAKE_NICE = r"""#!/bin/bash
shift 2; exec "$@"
"""
# systemctl show <timer> -p NextElapseUSecRealtime --value: the same answer for every timer, from $SWEEP_NEXT.
# systemctl is-active: one word a unit, the way systemd answers for a oneshot one. The last unit asked about is "activating"
# for as many calls as $SWEEP_ACTIVE_FILE holds, then every one is inactive; systemd exits 3 for both.
FAKE_SYSTEMCTL = r"""#!/bin/bash
echo "systemctl $*" >> "$SWEEP_LOG"
if [ "$1" = is-active ]; then
  n=$(cat "$SWEEP_ACTIVE_FILE" 2>/dev/null || echo 0)
  shift; last=inactive
  if [ "$n" -gt 0 ]; then echo $((n - 1)) > "$SWEEP_ACTIVE_FILE"; last=activating; fi
  while [ $# -gt 1 ]; do [ "$1" = --quiet ] || echo inactive; shift; done
  echo "$last"; exit 3
fi
echo "$SWEEP_NEXT"
"""
# stat -c %Y <the live release>: made as many minutes ago as the next number in $SWEEP_AGES_FILE, whose last one stays;
# no number, and it can't be read.
FAKE_STAT = r"""#!/bin/bash
echo "stat $*" >> "$SWEEP_LOG"
read -r age rest < "$SWEEP_AGES_FILE"
[ -n "$age" ] || exit 1
[ -n "$rest" ] && echo "$rest" > "$SWEEP_AGES_FILE"
echo $(( $(/bin/date +%s) - age * 60 ))
"""
# date +%s, date -u +%u and date -d "<when>" +%s, the last one read by the real python (BSD date has no -d).
FAKE_DATE = r"""#!/bin/bash
if [ "$1" = "-d" ]; then exec "$REAL_PYTHON" -c "import sys; print(int(sys.argv[1]))" "${2#@}"; fi
if [ "$1" = "-u" ] && [ "$2" = "+%u" ]; then echo "${SWEEP_WEEKDAY:-2}"; exit 0; fi
exec /bin/date "$@"
"""


def check(name: str, ok: bool, detail: str = "") -> None:
    print(("ok   " if ok else "FAIL ") + name + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


# What the rebuild after a deploy recorded as the builders' code, read back after each run (None: nothing written).
LAST_RECORD: dict[str, str | None] = {"code": None}


def stand_ins(folder: pathlib.Path) -> str:
    """The stand-in commands, written once for every run: what they answer comes from the environment, and macOS takes
    over a second to clear each newly written script (Dec 29 2026: this file ran past its five minutes)."""
    bodies = {"python3": FAKE_PYTHON, "timeout": FAKE_TIMEOUT, "nice": FAKE_NICE, "systemctl": FAKE_SYSTEMCTL,
              "date": FAKE_DATE, "stat": FAKE_STAT, "curl": FAKE_CURL, "flock": FAKE_FLOCK,
              **dict.fromkeys(("node", "git", "sleep"), RECORD)}
    for name, body in bodies.items():
        f = folder / name
        f.write_text(body)
        f.chmod(0o755)
    return str(folder)


STAND_INS_DIR = tempfile.TemporaryDirectory()
STAND_INS = stand_ins(pathlib.Path(STAND_INS_DIR.name))


def run(job: str, *, next_sweep_min: int | None = 600, fail: str = "", weekday: int = 2,
        slugs: int = 0, active: int = 0, refused: str = "", record: str | None = None,
        ages: tuple[int, ...] = (600,)) -> tuple[int, list[str], str]:
    """The script's exit code, the calls it made, and what it printed. `record` is the builders' code the last
    rebuild left (none by default); `ages` the live release's age in minutes at each look."""
    with tempfile.TemporaryDirectory() as tmp:
        t = pathlib.Path(tmp)
        (t / "repo" / "v2" / "scripts").mkdir(parents=True)
        (t / "env").mkdir()
        (t / "env" / "uscis.env").write_text("DATABASE_URL=http://127.0.0.1:1\n")
        (t / "env" / "production.env").write_text('REVALIDATE_SECRET="test-secret"\n')
        log = t / "calls.log"
        log.write_text("")
        docs_tree = t / "docs-tree"
        if record is not None:
            docs_tree.write_text(record + "\n")
        (t / "active").write_text(str(active))
        (t / "ages").write_text(" ".join(map(str, ages)) + "\n")
        now = int(subprocess.run(["/bin/date", "+%s"], capture_output=True, text=True).stdout)
        env = {
            "PATH": f"{STAND_INS}:/usr/bin:/bin",
            "PT_REPO": str(t / "repo"), "PT_ENV_DIR": str(t / "env"),
            "SWEEP_LOG": str(log), "SWEEP_FAIL": fail, "SWEEP_WEEKDAY": str(weekday),
            "SWEEP_SLUGS": str(slugs) if slugs else "", "SWEEP_REFUSED": refused,
            # The stand-in date reads "@<epoch>"; the real one reads systemd's own wording.
            "SWEEP_NEXT": "" if next_sweep_min is None else f"@{now + next_sweep_min * 60}",
            "REAL_PYTHON": sys.executable, "HOME": tmp, "SWEEP_ACTIVE_FILE": str(t / "active"),
            "SWEEP_AGES_FILE": str(t / "ages"),
            "PT_DOCS_TREE": str(docs_tree),
        }
        res = subprocess.run(["/bin/bash", str(SCRIPT), job], env=env, capture_output=True, text=True, timeout=120)
        LAST_RECORD["code"] = docs_tree.read_text().strip() if docs_tree.exists() else None
        return res.returncode, log.read_text().splitlines(), res.stdout + res.stderr


def scripts_run(calls: list[str]) -> list[str]:
    """The python scripts called, with their flags, in order."""
    out = []
    for c in calls:
        m = re.match(r"python3 scripts/(\S+\.py)((?: --[a-z-]+(?: \d+)?)*)", c)
        if m and m.group(1) not in ("record_ingest_failure.py", "purge_edge.py", "indexnow_submit.py", "check_in_step.py", "builder_files.py"):
            out.append((m.group(1) + m.group(2)).strip())
    return out


BUILDERS = ["build_entity_detail.py --live-recent-only", "build_employer_map.py", "build_sponsor_index.py",
            "build_lca_cities.py", "build_wage_sources.py"]
# A pass by day keeps an employer map made in the last eight hours; the night's full pass and a release always make it.
DAY_BUILDERS = [f"{b} --unless-newer-than 8" if b == "build_employer_map.py" else b for b in BUILDERS]
DERIVED = ["build_straggler_rates.py", "build_census_days.py", "build_wait_trends.py", "build_lca_employer_jobs.py"]


def expired(calls: list[str]) -> list[str]:
    return [m.group(1) for c in calls if (m := re.search(r"/api/(revalidate-[a-z-]+)", c))]


def purged(calls: list[str]) -> bool:
    """Whether the edge purge ran, and only after the sweep's pages were expired."""
    at = [i for i, c in enumerate(calls) if "scripts/purge_edge.py" in c]
    exp = [i for i, c in enumerate(calls) if "/api/revalidate-sweep" in c]
    return len(at) == 1 and bool(exp) and exp[0] < at[0]


def told(calls: list[str], mode: str) -> list[int]:
    """Where indexnow_submit.py was called with `--<mode>`."""
    return [i for i, c in enumerate(calls) if c.startswith("python3 scripts/indexnow_submit.py --" + mode)]


def main() -> int:
    # 7. IndexNow, after the pages are expired and the edge's copies dropped; never a red run over it.
    code, calls, out = run("case-status-active", next_sweep_min=600)
    at, purge = told(calls, "answer"), [i for i, c in enumerate(calls) if "scripts/purge_edge.py" in c]
    check("a pass tells IndexNow about the sweep's pages once, after Cloudflare's copies are dropped",
          code == 0 and len(at) == 1 and purge and purge[0] < at[0], str(calls[-4:]))
    code, calls, out = run("case-status-pending", fail="indexnow_submit.py")
    check("a crashed IndexNow step is recorded and leaves the run green",
          code == 0 and "every step finished clean" in out and told(calls, "answer")
          and any("record_ingest_failure.py" in c and "indexnow_submit.py --answer" in c for c in calls),
          f"{code} {out[-300:]}")
    code, calls, out = run("case-status-pending", fail="api/revalidate-sweep")
    check("no IndexNow when the pages weren't expired", code == 1 and not told(calls, "answer"), f"{code} {calls[-5:]}")
    code, calls, out = run("case-status-pending", slugs=3)
    expired_at = [i for i, c in enumerate(calls) if "/api/revalidate-live-employers" in c]
    check("the employer pages whose live rows moved are told through the same sender, after they're expired",
          code == 0 and len(told(calls, "paths")) == 1 and expired_at and expired_at[0] < told(calls, "paths")[0],
          str([c for c in calls if "employer" in c or "indexnow" in c]))
    check("the runner no longer starts node for IndexNow", not any(c.startswith("node ") for c in calls),
          str([c for c in calls if c.startswith("node")]))
    code, calls, out = run("case-status-pending", slugs=3, fail="indexnow_submit.py --paths")
    check("and a crash of that step is recorded and leaves the run green too",
          code == 0 and any("record_ingest_failure.py" in c and "indexnow_submit.py --paths" in c for c in calls),
          f"{code} {out[-300:]}")


    # 0a. Every pass moves the pages and the search showing its moved cases, before the fixed pages; a refused one ends red.
    for job, least in (("case-status-active", 20), ("pwd-active", 40), ("pwd-pending", 180)):
        code, calls, out = run(job, next_sweep_min=600)
        check(f"{job} follows its changes, reading back past its own length",
              code == 0 and f"follow_changes.py --overlap {least}" in scripts_run(calls), f"{code} {scripts_run(calls)}")
    code, calls, out = run("pwd-full")
    pairs = next((i for i, c in enumerate(calls) if "--h2a-pairs --cap 600" in c), -1)
    check("the night's full pass asks for the H-2A applications filed under numbers it had passed, before the pages move",
          code == 0 and 0 <= pairs < next(i for i, c in enumerate(calls) if "follow_changes.py --overlap 210" in c),
          f"{code} {scripts_run(calls)}")
    code, calls, _ = run("pwd-pending")
    check("and no other pass does", not any("--h2a-pairs" in c for c in calls), str(scripts_run(calls)))
    code, calls, out = run("case-status-active", next_sweep_min=600, fail="check_in_step.py")
    check("a copy left behind ends the run red, read after the pages were refreshed",
          code != 0 and next(i for i, c in enumerate(calls) if "check_in_step.py" in c)
          > next(i for i, c in enumerate(calls) if "revalidate-sweep" in c), f"{code} {out[-200:]}")
    code, calls, out = run("case-status-active", next_sweep_min=600, fail="follow_changes.py")
    check("a follow that stopped short ends the run red and still expires the fixed pages",
          code != 0 and "revalidate-sweep" in expired(calls), f"{code} {out[-200:]}")

    # 0. After the sweep's pages are expired, Cloudflare's copies of them are dropped (purge_edge.py), and a refused
    # purge ends the run red while every step before it still ran.
    code, calls, out = run("case-status-active", next_sweep_min=600)
    check("a daytime pass drops Cloudflare's copies of the pages it expired, after expiring them",
          code == 0 and purged(calls), f"{code} {[c for c in calls if 'purge' in c or 'revalidate' in c]}")
    code, calls, out = run("case-status-pending", fail="purge_edge.py")
    check("a refused purge ends the run red, with the pass and its builders run",
          code != 0 and scripts_run(calls)[:1] == ["ingest_case_status_direct.py --pending"] and purged(calls)
          and any("record_ingest_failure.py" in c and "purge_edge.py" in c for c in calls), f"{code} {out[-300:]}")
    code, calls, out = run("case-status-pending", fail="api/revalidate-sweep")
    check("no purge when the pages weren't expired", not any("purge_edge.py" in c for c in calls), str(calls[-5:]))

    # 9. A pass DOL refused from its first request wrote nothing, so the builders' heavy reads (the employer map's
    #    group-by over every program's filings, beside the live site) wait for the next pass; the run is still red.
    code, calls, out = run("case-status-pending", refused="ingest_case_status_direct.py")
    check("a pass DOL refused outright skips the builders and ends red",
          code != 0 and not any(b.split()[0] in " ".join(scripts_run(calls)) for b in BUILDERS)
          and "ingest_case_status_direct.py --pending" in scripts_run(calls), str(scripts_run(calls)))
    code, calls, out = run("case-status-pending", fail="ingest_case_status_direct.py")
    check("a pass that failed after answers still runs the builders",
          code != 0 and all(b in scripts_run(calls) for b in DAY_BUILDERS), str(scripts_run(calls)))

    # 1. The passes keep their order.
    code, calls, out = run("case-status-pending")
    check("a pending pass runs the pass, the builders, the filings by day, in that order",
          scripts_run(calls) == ["ingest_case_status_direct.py --pending", *DAY_BUILDERS, "build_filings_by_day.py", "follow_changes.py --overlap 200"],
          str(scripts_run(calls)))
    check("then expires the sweep's pages and ends clean",
          code == 0 and expired(calls) == ["revalidate-sweep"] and "every step finished clean" in out, f"{code} {out[-200:]}")
    code, calls, out = run("case-status-full", weekday=2)
    check("a full pass adds its own steps between the builders and the filings by day",
          scripts_run(calls) == ["ingest_case_status_direct.py --full", *BUILDERS,
                                 "sweep_serial_gaps.py --window 90 --cap 600", "sync_published_live.py --cap 400", *DERIVED,
                                 "backtest_queue.py --write", "backtest_pwd.py --write", "build_filings_by_day.py", "follow_changes.py --overlap 200"],
          str(scripts_run(calls)))
    code, calls, out = run("case-status-full", weekday=1)
    check("and on a Monday the two weekly backtests",
          scripts_run(calls)[-4:] == ["backtest_seasonal.py --write", "backtest_bulletin.py --write", "build_filings_by_day.py",
                                    "follow_changes.py --overlap 200"],
          str(scripts_run(calls)[-4:]))

    # 2. The rebuild after a deploy: every stored document, and nothing asked of DOL.
    code, calls, out = run("case-status-docs", next_sweep_min=400)
    ran = scripts_run(calls)
    check("the rebuild after a deploy runs the documents, the builders, the derived summaries and the filings by day",
          ran == ["ingest_case_status_direct.py --docs", *BUILDERS, *DERIVED, "build_filings_by_day.py"], str(ran))
    check("it runs no pass, no walk, no gap sweep, no published sync and no backtest",
          not any(re.search(r"--(full|pending|discover)\b|sweep_serial_gaps|sync_published_live|backtest_", r) for r in ran), str(ran))
    check("it expires the sweep's pages once everything is rebuilt, and ends clean",
          code == 0 and expired(calls) == ["revalidate-sweep"] and "every step finished clean" in out, f"{code} {out[-200:]}")
    check("it takes the case sweeps' own lock, so the two never run together",
          any(c.startswith("flock -n 9") for c in calls) and "permtracker-sweep-case.lock" in SCRIPT.read_text().replace("${job%%-*}", "case"))
    check("it reads the scripts at origin/main first, as every sweep does",
          any("fetch" in c for c in calls if c.startswith("git")) and any("reset" in c for c in calls if c.startswith("git")))
    check("and refreshes the shared checkout under the one lock every runner takes",
          any(c.startswith("flock -w 120 ") and "pt-update.lock sh -c" in c for c in calls), str(calls[:4]))

    # 2b. A release that left the builders' code alone rebuilds nothing: the same code makes the same documents.
    # (The stand-in git lists no files, so the code here is the checksum of nothing.)
    same = subprocess.run(["cksum"], input="", capture_output=True, text=True).stdout.strip()
    code, calls, out = run("case-status-docs", next_sweep_min=400)
    check("a clean rebuild records the builders' code it ran", code == 0 and LAST_RECORD["code"] == same, str(LAST_RECORD))
    code, calls, out = run("case-status-docs", next_sweep_min=400, record=same)
    check("with the same code recorded it rebuilds nothing, expires nothing, says why and ends clean",
          code == 0 and scripts_run(calls) == [] and expired(calls) == [] and "they stand" in out, f"{code} {out[-200:]}")
    code, calls, out = run("case-status-docs", next_sweep_min=400, record="123 456")
    check("with other code recorded it rebuilds everything and records the new code",
          code == 0 and len(scripts_run(calls)) == 11 and LAST_RECORD["code"] == same, f"{scripts_run(calls)} {LAST_RECORD}")
    code, calls, out = run("case-status-docs", next_sweep_min=400, record=same, fail="builder_files.py")
    check("when the builders' files can't be worked out it rebuilds everything",
          code == 0 and len(scripts_run(calls)) == 11, f"{code} {scripts_run(calls)}")
    for step in ("build_employer_map.py", "build_census_days.py"):
        code, calls, out = run("case-status-docs", next_sweep_min=400, fail=step)
        check(f"a rebuild with a failed step ({step}) records nothing, so the next release rebuilds again",
              LAST_RECORD["code"] is None, str(LAST_RECORD))

    # 3. It gives way to a sweep that is about to run.
    code, calls, out = run("case-status-docs", next_sweep_min=20)
    check("with a sweep due in 20 minutes it rebuilds nothing, says why, and isn't a failure",
          code == 0 and scripts_run(calls) == [] and expired(calls) == []
          and "a case sweep starts in" in out and "rebuilds the documents itself" in out, f"{code} {out[-300:]}")
    code, calls, out = run("case-status-docs", next_sweep_min=79)
    check("with a sweep 79 minutes off it still gives way: the rebuild may need 75", code == 0 and scripts_run(calls) == [], str(scripts_run(calls)))
    code, calls, out = run("case-status-docs", next_sweep_min=81)
    check("with a sweep 81 minutes off it runs", code == 0 and len(scripts_run(calls)) == 11, str(scripts_run(calls)))
    code, calls, out = run("case-status-docs", next_sweep_min=None)
    check("when no timer can be read it runs: an unreadable clock is no reason to leave old documents up",
          code == 0 and len(scripts_run(calls)) == 11, f"{code} {out[-200:]}")

    # 4. The unit's limit sits under the give-way figure, and every timer a sweep has is asked about.
    src = SCRIPT.read_text()
    give_way = int(re.search(r"^DOCS_GIVE_WAY=(\d+)$", src, re.M).group(1))
    limit = int(re.search(r"^TimeoutStartSec=(\d+)min$", LIMIT.read_text(), re.M).group(1))
    check("the unit is stopped before the give-way figure is reached", 0 < limit < give_way, f"limit {limit}, give way {give_way}")
    # The employer map's read of the LCA table took 21 minutes on Nov 12 2026, while the release's old page cache
    # (about 40 GB) was being deleted beside it: the step ran out of its 30 minutes, the unit ended red at 3 AM, and
    # the 4:10 AM sweep rebuilt the map in six. The step gets an hour, the unit 75 minutes, and the rest still fits.
    code, calls, out = run("case-status-docs", next_sweep_min=400)
    at = next(i for i, c in enumerate(calls) if c.startswith("python3 scripts/build_employer_map.py"))
    map_limit = int(re.fullmatch(r"timeout (\d+)m", calls[at - 1]).group(1))
    check("the employer map has an hour, inside the unit's own limit", map_limit == 60 and map_limit < limit, f"map {map_limit}m, unit {limit}min")
    check("the release goes live about 100 minutes before the 4:10 AM sweep, so the rebuild still runs after it", give_way <= 90, f"give way {give_way}")
    # The daytime pass isn't among them: it runs every 15 minutes, so the rebuild after a deploy would never run.
    timers = sorted(p.name.split("@")[1].removesuffix(".timer") for p in (HERE / "systemd").glob("permtracker-sweep@case-status-*.timer"))
    asked = sorted(re.search(r"for t in ([a-z -]+); do", src).group(1).split())
    check("every case-status timer but the daytime pass is one it checks before starting",
          [x for x in timers if x != "case-status-active"] == asked and "case-status-active" in timers,
          f"timers {timers}, asked {asked}")

    # 4b. The daytime pass (Nov 19 2026): only the cases DOL is deciding, the day's pages, nothing heavy.
    code, calls, out = run("case-status-active", next_sweep_min=60)
    check("a daytime pass asks DOL about the cases it's deciding, rebuilds nothing, and refreshes the day's pages",
          code == 0 and scripts_run(calls) == ["ingest_case_status_direct.py --active", "follow_changes.py --overlap 20"]
          and expired(calls) == ["revalidate-sweep"], f"{code} {scripts_run(calls)} {expired(calls)}")
    code, calls, out = run("case-status-active", next_sweep_min=10)
    check("and steps aside when one of the four passes is due within 15 minutes",
          code == 0 and scripts_run(calls) == [] and expired(calls) == [] and "skipping this daytime pass" in out,
          f"{code} {scripts_run(calls)} {out[-200:]}")
    code, calls, out = run("case-status-active", next_sweep_min=60, fail="ingest_case_status_direct.py --active")
    check("a failed daytime pass ends red, records the failure, and still refreshes what it wrote",
          code == 1 and expired(calls) == ["revalidate-sweep"]
          and any("record_ingest_failure.py" in c and "--active" in c for c in calls), f"{code} {out[-300:]}")
    timer = (HERE / "systemd" / "permtracker-sweep@case-status-active.timer").read_text()
    check("its timer runs every 15 minutes every day, Eastern, and never catches up a missed run",
          "OnCalendar=*-*-* 07..19:00/15:00 America/New_York" in timer and "Persistent=false" in timer)
    evening = (HERE / "systemd" / "permtracker-sweep@pwd-evening.timer").read_text()
    check("the wage requests are read again at 8 PM Eastern, by the pending pass",
          "OnCalendar=*-*-* 20:00:00 America/New_York" in evening and "Unit=permtracker-sweep@pwd-pending.service" in evening)

    # 5. A failure is red, and the pages are refreshed all the same.
    code, calls, out = run("case-status-docs", next_sweep_min=400, fail="ingest_case_status_direct.py --docs")
    check("a failed rebuild ends red, records the failure, and still expires the pages",
          code == 1 and expired(calls) == ["revalidate-sweep"]
          and any("record_ingest_failure.py" in c and "--docs" in c for c in calls)
          and "these steps failed" in out, f"{code} {out[-300:]}")
    check("the steps after a failed one still run", len(scripts_run(calls)) == 11, str(scripts_run(calls)))
    code, calls, out = run("case-status-docs", next_sweep_min=400, fail="build_employer_map.py")
    check("a failed builder ends red too, and its pass's pages are expired",
          code == 1 and expired(calls) == ["revalidate-sweep"], f"{code} {expired(calls)}")
    code, calls, out = run("case-status-pending", fail="build_sponsor_index.py")
    check("a pending pass with a failed builder refreshes, purges and tells IndexNow, and ends red",
          code == 1 and expired(calls) == ["revalidate-sweep"] and purged(calls) and told(calls, "answer")
          and "these steps failed and the run carried on: build_sponsor_index.py" in out, f"{code} {out[-300:]}")
    code, calls, out = run("pwd-pending", fail="ingest_pwd_status_direct.py --pending")
    check("a failed wage-request pass refreshes the pages too, and ends red",
          code == 1 and expired(calls) == ["revalidate-sweep"], f"{code} {expired(calls)}")

    # 6. The deploy starts it after the release is live, in the background, and never fails over it.
    d = DEPLOY.read_text()
    start = d.find("systemctl start --no-block permtracker-sweep@case-status-docs.service")
    check("the deploy starts the rebuild", start > 0)
    check("after the site answered through nginx on the new release, and before it reports the deploy",
          d.find("if ! site_ok; then") < start < d.find('log "deployed $rel"'))
    line = d[start:d.find("\n", d.find("\n", start) + 1)]
    check("in the background, with a failure logged and the deploy going on", "--no-block" in line and "|| log " in line, line)
    check("an unknown job still prints the usage and exits 2", run("nonsense")[0] == 2)

    # 8. The page-date check waits for a running pass, a minute at a time, and never forever.
    code, calls, _ = run("ingest-health")
    check("with no pass running the page dates are read at once",
          "sleep 60" not in calls and scripts_run(calls)[:1] == ["check_page_dates.py"], str(calls[:6]))
    code, calls, out = run("ingest-health", active=3)
    page_read = next((i for i, c in enumerate(calls) if "check_page_dates.py" in c), -1)
    waits = [i for i, c in enumerate(calls) if c == "sleep 60"]
    check("with a pass running it waits until the pass ends, then reads the page dates",
          len(waits) == 3 and 0 < page_read and max(waits) < page_read, str(calls[:12]))
    check("and says why it waited", "still running" in out, out[:300])
    asked = next((c for c in calls if c.startswith("systemctl is-active")), "")
    check("it waits on every pass that stamps a status date",
          all(f"permtracker-sweep@{j}.service" in asked
              for j in ("case-status-full", "case-status-pending", "case-status-active", "case-status-docs",
                        "pwd-pending", "pwd-full", "pwd-active")), asked)
    code, calls, _ = run("ingest-health", active=10_000)
    waits = [c for c in calls if c == "sleep 60"]
    check("a pass that never ends holds it 75 minutes at most, before the 7:30 AM report, then the dates are read anyway",
          len(waits) == 75 and any("check_page_dates.py" in c for c in calls), str(len(waits)))

    # No two jobs can wait for each other: the only one that waits is one no job waits for, and it takes its own lock.
    text = SCRIPT.read_text()
    waiting = re.findall(r"^  ([a-z-]+)\)(?:(?!;;).)*?\bwait_for_passes\b", text[text.index('case "$job" in'):], re.M | re.S)
    units = re.search(r"PASS_UNITS=\((.*?)\)", text, re.S).group(1)
    check("only the health check waits for a pass, and no pass is the health check",
          waiting == ["ingest-health"] and "ingest-health" not in units, f"{waiting} {units}")
    check("its lock is one no pass takes", "ingest" not in re.findall(r"permtracker-sweep@([a-z]+)-", units))

    # 9. The rebuild after a deploy starts once the release has settled.
    def waited(calls: list[str]) -> int:
        return calls.count("sleep 60")

    code, calls, out = run("case-status-docs", next_sweep_min=400, ages=(15,))
    check("a release 15 minutes old is rebuilt at once", waited(calls) == 0 and len(scripts_run(calls)) == 11, str(calls[:4]))
    code, calls, out = run("case-status-docs", next_sweep_min=400, ages=(13, 14, 15))
    check("a newer one is waited for, a minute at a time, and says so",
          code == 0 and waited(calls) == 2 and len(scripts_run(calls)) == 11 and "the rebuild waits" in out, f"{waited(calls)} {out[:200]}")
    lock = next(i for i, c in enumerate(calls) if c.startswith("flock -n 9"))
    check("before the lock and the checkout, so the daytime passes run meanwhile and the newest release is what's rebuilt",
          max((i for i, c in enumerate(calls) if c == "sleep 60"), default=len(calls)) < lock < next(i for i, c in enumerate(calls) if c.startswith("git")))
    code, calls, out = run("case-status-docs", next_sweep_min=400, ages=(14, 0, 14, 15))
    check("a release made during the wait is waited for too", waited(calls) == 3, str(waited(calls)))
    code, calls, out = run("case-status-docs", next_sweep_min=400, ages=(0,))
    check("never past 20 minutes, then it rebuilds anyway", code == 0 and waited(calls) == 20 and len(scripts_run(calls)) == 11, str(waited(calls)))
    code, calls, out = run("case-status-docs", next_sweep_min=400, ages=())
    check("a release whose time can't be read is never waited for", code == 0 and waited(calls) == 0 and len(scripts_run(calls)) == 11)
    check("no other job waits for a release", all(waited(run(j, ages=(0,))[1]) == 0 for j in ("case-status-active", "case-status-pending", "pwd-active")))
    settle, most = (int(re.search(rf"\b{n}=(\d+)", src).group(1)) for n in ("SETTLE_MIN", "SETTLE_MAX_MIN"))
    check("the wait leaves the rebuild 50 minutes or more of its unit's time", limit - most >= 50, f"{limit} - {most}")
    check("and after it the night's release is still far enough ahead of the 4:10 AM sweep", 100 - settle >= give_way, f"{settle} {give_way}")
    print(f"\n{len(failures)} failed" if failures else "\nall passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
