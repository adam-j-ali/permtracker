#!/usr/bin/env python3
"""The server's job runner fails a unit only for what the alarm should email.

Runs the real bin/permtracker-uscis under bash against stand-ins for git,
python3, timeout, nice and curl, in a scratch copy of /srv/permtracker. On Oct
30 and 31 2026 one source of the policy watch (reginfo.gov answering 502, then
a cut-off robots.txt) failed the whole unit on every 30-minute run, and the
alarm emailed for each. These hold:

* one policy source failing records that source's failure row and leaves the
  unit's exit 0, with a warning naming the source;
* every source failing in one run fails the unit (the server, not a source,
  is broken then);
* the FLAG notice's limit is longer than its own two tries can take;
* the quarterly, I-140 and H-1B hub jobs ask the site to rebuild their pages only after a loader said it changed what
  they print, and a refused refresh fails the unit with a failure row.
* EOIR's monthly court load runs its loader, fails the unit with a failure row when it fails, and its own time
  limit ends before its unit's start limit (the drop-in), on a monthly night timer.
* a USCIS sample load whose block update fails (the post every block follow's email, browser notification and
  Telegram message waits on) fails the unit with a failure row, instead of an echo nobody reads.

Run: python3 scripts/oracle/test_uscis_runner.py
"""
from __future__ import annotations

import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
SCRIPT = HERE / "bin" / "permtracker-uscis"
NOTICE = HERE.parent / "ingest_flag_notice.py"
failures: list[str] = []

# A python3 that "runs" a script: it fails the scripts named in FAIL_SCRIPTS
# (or all of them when FAIL_SCRIPTS is "*"), says it changed its pages for the
# scripts named in CHANGE_SCRIPTS (as lib_db.note_pages_changed does), and logs
# every failure row it is asked to record.
FAKE_PYTHON = r"""#!/bin/bash
# A script given --out writes its payload there, as the I-140 reader does.
prev=""; for a in "$@"; do [ "$prev" = --out ] && echo '{}' > "$a"; prev="$a"; done
for a in "$@"; do
  case "$a" in
    scripts/record_ingest_failure.py) echo "$*" >> "$RUN_ROOT/failures"; exit 0 ;;
    scripts/*.py)
      name="${a#scripts/}"
      echo "$name" >> "$RUN_ROOT/ran"
      case " ${CHANGE_SCRIPTS:-} " in *" $name "*) [ -n "${PAGES_CHANGED:-}" ] && echo "$name" >> "$PAGES_CHANGED" ;; esac
      if [ "${FAIL_SCRIPTS:-}" = "*" ]; then exit 1; fi
      case " ${FAIL_SCRIPTS:-} " in *" $name "*) exit 1 ;; esac
      exit 0 ;;
  esac
done
exit 0
"""
FAKE_TIMEOUT = '#!/bin/bash\nshift\nexec "$@"\n'
# flock -w 120 FILE cmd...: runs the command, as the real one does once it holds the lock.
FAKE_FLOCK = '#!/bin/bash\nwhile [ $# -gt 0 ]; do case "$1" in -w) shift 2 ;; -*) shift ;; *) break ;; esac; done\nshift\nexec "$@"\n'
FAKE_NICE = '#!/bin/bash\n[ "$1" = -n ] && shift 2\nexec "$@"\n'
FAKE_OK = "#!/bin/bash\nexit 0\n"
# curl: logs the address it was asked, and answers CURL_CODE (200 unless set) where -w asks for the status.
FAKE_CURL = r"""#!/bin/bash
for a in "$@"; do case "$a" in http*) echo "$a" >> "$RUN_ROOT/curl" ;; esac; done
case "$*" in *http_code*) printf '%s' "${CURL_CODE:-200}" ;; esac
exit 0
"""


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}{f'  ({detail})' if detail and not ok else ''}")
    if not ok:
        failures.append(name)


def run(root: pathlib.Path, job: str, fail: str, *, change: str = "", curl_code: str = "200",
        clock: dict[str, str] | None = None) -> tuple[int, str, list[str], list[str]]:
    for f in ("ran", "failures", "curl"):
        (root / f).unlink(missing_ok=True)
    env = {**os.environ, "PATH": f"{root / 'bin'}:/usr/bin:/bin", "RUN_ROOT": str(root), "FAIL_SCRIPTS": fail,
           "CHANGE_SCRIPTS": change, "CURL_CODE": curl_code}
    env.pop("PAGES_CHANGED", None)
    env.pop("HUB_ANY_HOUR", None)
    env.update(clock or {"PT_NOW_MIN": "150"})  # 2:30 AM Eastern, inside every night window
    r = subprocess.run(["bash", str(root / "permtracker-uscis"), job], capture_output=True, text=True, env=env, timeout=60)
    read = lambda f: (root / f).read_text().splitlines() if (root / f).exists() else []  # noqa: E731
    return r.returncode, r.stdout + r.stderr, read("ran"), read("failures")


def setup(root: pathlib.Path) -> None:
    srv = root / "srv" / "permtracker"
    (srv / "repo" / "v2" / "scripts").mkdir(parents=True)
    (srv / "app" / "env").mkdir(parents=True)
    (srv / "app" / "env" / "uscis.env").write_text("DATA_GOV_API_KEY=test\n")
    (srv / "app" / "env" / "production.env").write_text("REVALIDATE_SECRET=test\n")
    bin_dir = root / "bin"
    bin_dir.mkdir()
    for name, body in (("python3", FAKE_PYTHON), ("timeout", FAKE_TIMEOUT), ("nice", FAKE_NICE),
                       ("git", FAKE_OK), ("curl", FAKE_CURL), ("flock", FAKE_FLOCK)):
        (bin_dir / name).write_text(body)
        (bin_dir / name).chmod(0o755)
    text = SCRIPT.read_text().replace("/srv/permtracker", str(srv))
    (root / "permtracker-uscis").write_text(text)


def main() -> int:
    root = pathlib.Path(tempfile.mkdtemp(prefix="pt-uscis-"))
    try:
        setup(root)
        print("policy-watch")
        rc, out, ran, recorded = run(root, "policy-watch", "")
        check("every source runs", "ingest_rule_pipeline.py" in ran and "ingest_court_opinions.py" in ran
              and len(ran) >= 8, str(ran))
        check("...and a clean run exits 0", rc == 0, out[-300:])
        rc, out, ran, recorded = run(root, "policy-watch", "ingest_rule_pipeline.py")
        check("one source failing leaves the unit's exit 0", rc == 0, out[-300:])
        check("...records that source's failure row", any("ingest_rule_pipeline.py" in r for r in recorded), str(recorded))
        check("...warns naming it", "::warning::ingest_rule_pipeline.py failed" in out, out[-300:])
        check("...and still runs every later source", "ingest_court_opinions.py" in ran, str(ran))
        rc, out, ran, recorded = run(root, "policy-watch", "*")
        check("every source failing fails the unit", rc == 1, out[-300:])
        check("...with a failure row for each", len(recorded) == len(ran), f"{len(recorded)} rows, {len(ran)} sources")

        print("reported-cases")
        rc, out, ran, recorded = run(root, "reported-cases", "")
        check("the hourly build runs with Convex's export and exits 0",
              rc == 0 and ran == ["build_reported_cases.py"] and "--from-convex" in SCRIPT.read_text(), f"{rc} {ran}")
        rc, out, ran, recorded = run(root, "reported-cases", "build_reported_cases.py")
        check("a failed build fails the unit and records why", rc == 1 and len(recorded) == 1, out[-300:])
        timer = (HERE / "systemd" / "permtracker-uscis@reported-cases.timer").read_text()
        check("the timer looks every ten minutes, :35 among them, after GitHub's :05 sheet ingest",
              "OnCalendar=*-*-* *:05/10:00 America/New_York" in timer)
        whole = SCRIPT.read_text()
        check("the whole build runs once an hour, and the runs between only when something shared changed",
              "flag=--if-shared-changed" in whole and '[ "$m" -ge 35 ] && [ "$m" -lt 45 ] && flag=--from-convex' in whole)

        print("uscis-receipt-check")
        rc, out, ran, recorded = run(root, "uscis-receipt-check", "")
        check("the hand-run receipt check runs its one script, exits 0 and records no run",
              rc == 0 and ran == ["uscis_receipt_check.py"] and not recorded, f"{rc} {ran} {recorded}")
        rc, out, ran, recorded = run(root, "uscis-receipt-check", "uscis_receipt_check.py")
        check("...hands on a failed check's exit without a failure row, which would email", rc == 1 and not recorded, f"{rc} {recorded}")
        check("...and has no timer", not (HERE / "systemd" / "permtracker-uscis@uscis-receipt-check.timer").exists())

        print("flag-notice")
        rc, out, _, _ = run(root, "flag-notice", "")
        check("a clean read exits 0", rc == 0, out[-300:])
        rc, out, _, recorded = run(root, "flag-notice", "ingest_flag_notice.py")
        check("a non-zero exit fails the unit and records why", rc == 1 and len(recorded) == 1, out[-300:])
        limit = re.search(r"flag-notice\) site_refresh_env; timeout (\d+)m", SCRIPT.read_text())
        notice = NOTICE.read_text()
        attempts = int(re.search(r"^ATTEMPTS = (\d+)", notice, re.M).group(1))
        per_try = int(re.search(r"^TIMEOUT_S = (\d+)", notice, re.M).group(1))
        # robots.txt (30 s), each try, and the 20-second waits between them.
        worst = 30 + attempts * per_try + 20 * sum(3 ** i for i in range(attempts - 1))
        check("the FLAG notice's two tries fit inside its limit",
              limit is not None and worst < int(limit.group(1)) * 60, f"worst {worst}s, limit {limit and limit.group(1)}m")

        print("eoir-courts")
        rc, out, ran, recorded = run(root, "eoir-courts", "")
        check("the monthly court load runs its loader and exits 0", rc == 0 and ran == ["ingest_eoir_courts.py"],
              f"{rc} {ran}")
        rc, out, ran, recorded = run(root, "eoir-courts", "ingest_eoir_courts.py")
        check("a failed load fails the unit and records why", rc == 1 and len(recorded) == 1, out[-300:])
        job = re.search(r"eoir-courts\)\n\s+timeout (\d+)h ", SCRIPT.read_text())
        unit = re.search(r"^TimeoutStartSec=(\d+)h$",
                         (HERE / "systemd" / "dropins" / "eoir-courts-limit.conf").read_text(), re.M)
        check("its own limit ends before its unit's start limit", bool(job and unit and int(job.group(1))
                                                                     < int(unit.group(1))),
              f"job {job and job.group(1)}h, unit {unit and unit.group(1)}h")
        # The night search builds: each job's own limit ends before its unit's start limit (search-builds-limit.conf).
        unit3 = re.search(r"^TimeoutStartSec=(\d+)h$", (HERE / "systemd" / "dropins" / "search-builds-limit.conf").read_text(), re.M)
        for job_name in ("search-nightly", "search-receipts"):
            own = re.search(job_name + r"\)\s+timeout (\d+)m ", SCRIPT.read_text())
            check(f"{job_name}'s own limit ends before its unit's start limit",
                  bool(own and unit3 and int(own.group(1)) < int(unit3.group(1)) * 60),
                  f"job {own and own.group(1)}m, unit {unit3 and unit3.group(1)}h")
        timer = (HERE / "systemd" / "permtracker-uscis@eoir-courts.timer").read_text()
        check("it runs once a month, at night Eastern", re.search(
            r"^OnCalendar=\*-\*-\d\d (2[2-3]|0[0-4]):\d\d:00 America/New_York$", timer, re.M) is not None, timer)

        print("eoir-appeals")
        rc, out, ran, recorded = run(root, "eoir-appeals", "")
        check("the monthly appeals load runs its loader and exits 0", rc == 0 and ran == ["ingest_eoir_appeals.py"],
              f"{rc} {ran}")
        rc, out, ran, recorded = run(root, "eoir-appeals", "ingest_eoir_appeals.py")
        check("a failed appeals load fails the unit and records why", rc == 1 and len(recorded) == 1, out[-300:])
        appeals = (HERE / "systemd" / "permtracker-uscis@eoir-appeals.timer").read_text()
        check("it runs once a month, the night the courts' does", re.search(
            r"^OnCalendar=\*-\*-13 00:40:00 America/New_York$", appeals, re.M) is not None, appeals)

        print("supreme-court")
        rc, out, ran, recorded = run(root, "supreme-court", "", change="build_supreme_court_cases.py")
        asked = (root / "curl").read_text() if (root / "curl").exists() else ""
        check("the weekly read runs its builder, then refreshes the policy pages",
              rc == 0 and ran == ["build_supreme_court_cases.py"] and "revalidate-policy" in asked, f"{rc} {ran} {asked}")
        rc, out, ran, recorded = run(root, "supreme-court", "build_supreme_court_cases.py")
        check("a failed read fails the unit and records why", rc == 1 and len(recorded) == 1, out[-300:])
        court = (HERE / "systemd" / "permtracker-uscis@supreme-court.timer").read_text()
        check("it runs weekly, well inside the table's 45-day limit", re.search(
            r"^OnCalendar=Thu \*-\*-\* 05:20:00 America/New_York$", court, re.M) is not None, court)

        print("uscis-sample")
        rc, out, ran, recorded = run(root, "uscis-sample", "")
        check("a clean load sends the block update and exits 0", rc == 0 and "block_update.py" in ran, f"{rc} {ran}")
        rc, out, ran, recorded = run(root, "uscis-sample", "block_update.py")
        check("a failed block update fails the unit and records why",
              rc == 1 and any("block_update.py" in r for r in recorded), f"{rc} {recorded} {out[-300:]}")
        rc, out, ran, recorded = run(root, "uscis-sample", "")
        text = SCRIPT.read_text()
        check("a clean load puts back the asked blocks' newer readings, then dates its changes",
              ran.count("ingest_uscis_sample.py") == 4 and "--after-load" in text, str(ran))
        check("...and compresses the sent files last, once everything has read them", ran[-1] == "ingest_uscis_sample.py"
              and text.find("ingest_uscis_sample.py history \"") < text.find("ingest_uscis_sample.py pack"), str(ran))
        check("...by USCIS's own notices, before any page or email reads them",
              0 < text.find("ingest_uscis_sample.py dates") < text.find("refresh_if_changed revalidate-uscis-sample ingest_uscis_sample.py"))

        print("uscis-blocks")
        inbox = root / "srv" / "permtracker" / "inbox" / "uscis-sample-blocks"
        inbox.mkdir(parents=True)
        curl_seen = lambda: (root / "curl").read_text().splitlines() if (root / "curl").exists() else []  # noqa: E731
        rc, out, ran, recorded = run(root, "uscis-blocks", "")
        check("an asked blocks' load that wrote nothing refreshes no page and tells nobody",
              rc == 0 and ran.count("ingest_uscis_sample.py") == 2 and "block_update.py" not in ran, f"{rc} {ran}")
        (inbox / "written.json").write_text("{}")
        rc, out, ran, recorded = run(root, "uscis-blocks", "")
        check("a written block's pages are refreshed through nginx and purged, then Convex is told",
              rc == 0 and curl_seen() == ["http://127.0.0.1:8081/api/revalidate-uscis-sample"]
              and ran[-3:] == ["sample_pages.py", "purge_edge.py", "block_update.py"] and not recorded, f"{rc} {ran} {recorded}")
        rc, out, ran, recorded = run(root, "uscis-blocks", "", curl_code="400")
        check("a refused refresh fails the unit and records why",
              rc == 1 and any("refused the refresh (400)" in r for r in recorded), f"{rc} {recorded}")
        rc, out, ran, recorded = run(root, "uscis-blocks", "ingest_uscis_sample.py")
        check("a refused blocks file fails the unit with a failure row and tells nobody",
              rc == 1 and any("ingest_uscis_sample.py:blocks" in r for r in recorded) and "block_update.py" not in ran,
              f"{rc} {ran} {recorded}")
        rc, out, ran, recorded = run(root, "uscis-blocks", "block_update.py")
        check("a failed block update fails the unit and records why",
              rc == 1 and any("block_update.py" in r for r in recorded), f"{rc} {recorded}")
        unit = (HERE / "systemd" / "permtracker-uscis-blocks.path").read_text()
        check("the path unit starts this job when the blocks file arrives",
              "PathChanged=/srv/permtracker/inbox/uscis-sample-blocks/block-figures.json" in unit
              and "Unit=permtracker-uscis@uscis-blocks.service" in unit)

        print("quarterly figures' pages")
        curl_log = lambda: (root / "curl").read_text().splitlines() if (root / "curl").exists() else []  # noqa: E731
        for job, script in (("quarterly", "ingest_uscis_quarterly.py"), ("i140", "ingest_i140_trends.py"),
                            ("h1b-hub", "ingest_uscis_h1b_hub.py")):
            rc, out, ran, recorded = run(root, job, "")
            asked = [u for u in curl_log() if "revalidate-uscis-quarterly" in u]
            check(f"{job}: a run that changed nothing asks no refresh", rc == 0 and not asked, f"{rc} {curl_log()}")
            rc, out, ran, recorded = run(root, job, "", change=script)
            asked = [u for u in curl_log() if "revalidate-uscis-quarterly" in u]
            check(f"{job}: a run that changed its figures asks the site to rebuild their pages, through nginx",
                  rc == 0 and asked == ["http://127.0.0.1:8081/api/revalidate-uscis-quarterly"] and not recorded,
                  f"{rc} {asked} {recorded}")
            rc, out, ran, recorded = run(root, job, "", change=script, curl_code="403")
            check(f"{job}: a refused refresh fails the unit and records why",
                  rc == 1 and any("refused the refresh (403)" in r for r in recorded), f"{rc} {recorded}")

        print("the H-1B hub's night window")
        loaders = ["ingest_uscis_h1b_hub.py", "ingest_uscis_h2a_hub.py", "build_h1b_ranks.py"]
        for label, at, loads in (("12:59 AM", 59, False), ("1:00 AM", 60, True), ("4:59 AM", 299, True), ("5:00 AM", 300, False),
                                 ("9:27 AM", 567, False)):
            rc, out, ran, recorded = run(root, "h1b-hub", "", clock={"PT_NOW_MIN": str(at)})
            check(f"at {label} it {'loads' if loads else 'loads nothing, says so and exits 0'}",
                  rc == 0 and not recorded and ran == (loaders if loads else []) and ("outside the 1 to 5 AM window" in out) != loads,
                  f"{rc} {ran} {out[-200:]}")
        rc, out, ran, recorded = run(root, "h1b-hub", "", clock={"PT_NOW_MIN": "567", "HUB_ANY_HOUR": "1"})
        check("at 9:27 AM with HUB_ANY_HOUR=1 it loads", rc == 0 and ran == loaders, f"{rc} {ran}")
        slot = re.search(r"^OnCalendar=\S+ (\d\d):(\d\d):00 America/New_York$",
                         (HERE / "systemd" / "permtracker-uscis@h1b-hub.timer").read_text(), re.M)
        check("its own timer starts inside the window", slot is not None and 60 <= int(slot[1]) * 60 + int(slot[2]) < 300)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    if failures:
        print(f"\n{len(failures)} FAILED")
        return 1
    print("\nall passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
