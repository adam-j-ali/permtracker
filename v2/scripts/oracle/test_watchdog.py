#!/usr/bin/env python3
"""The watchdog restarts what stopped answering, and nothing else.

Runs the real bin/permtracker-watchdog under bash against stand-ins for curl
and systemctl, in a scratch copy of /srv/permtracker. Two cases from Oct 3
2026, when a deploy's warm-up filled the app, nginx answered every check with
its instant 503 "busy" reply, and the watchdog restarted nginx mid-deploy:

* a full app is not a dead nginx: nginx's own check passes, so nothing restarts;
* while a deploy runs, even a really dead nginx waits for the deploy to end;

and the stuck write lock of Dec 30 2026: restarted at once, twice at most, and never through a link in health/.

Linux only (the script uses bash 4 arrays and GNU stat); CI and the server run it.

Run: python3 scripts/oracle/test_watchdog.py
"""
from __future__ import annotations

import os
import pathlib
import platform
import shutil
import subprocess
import sys
import tempfile
import time

HERE = pathlib.Path(__file__).resolve().parent
SCRIPT = HERE / "bin" / "permtracker-watchdog"
failures: list[str] = []

# A curl that answers like the server does. NGINX_ALIVE / APP_VIA_NGINX choose
# what port 8081 says; the database, both live copies and the tunnel answer.
FAKE_CURL = r"""#!/bin/bash
url="${@: -1}"
case "$url" in
  *:8080/v2/pipeline)
    # DB_WRITE=locked: the write lock can't be had (Hrana's 200 with an error
    # result). DB_READ=down: the read check fails too.
    case "$*" in
      *"BEGIN IMMEDIATE"*) [ "${DB_WRITE:-ok}" = locked ] && { echo '{"results":[{"type":"error","error":{"message":"database is locked"}}]}'; exit 0; } ;;
      *"SELECT 1"*) [ "${DB_READ:-ok}" = down ] && exit 7 ;;
    esac
    echo '{"results":[{"type":"ok"},{"type":"ok"},{"type":"ok"}]}'; exit 0 ;;
  *:8082/v2/pipeline)
    # The LCA database: LCA_WRITE and LCA_READ, as above.
    case "$*" in
      *"BEGIN IMMEDIATE"*) [ "${LCA_WRITE:-ok}" = locked ] && { echo '{"results":[{"type":"error","error":{"message":"database is locked"}}]}'; exit 0; } ;;
      *"SELECT 1"*) [ "${LCA_READ:-ok}" = down ] && exit 7 ;;
    esac
    echo '{"results":[{"type":"ok"},{"type":"ok"},{"type":"ok"}]}'; exit 0 ;;
  *:9097/metrics) echo "libsql_server_writes_count 5"; exit 0 ;;
  *:8081/__pt/nginx-alive) [ "${NGINX_ALIVE:-1}" = 1 ] && exit 0 || exit 7 ;;
  *:8081/*) [ "${APP_VIA_NGINX:-1}" = 1 ] && exit 0 || exit 22 ;;
  *:3001/api/health|*:3011/api/health) exit 0 ;;
  *) exit 0 ;;
esac
"""
FAKE_SYSTEMCTL = r"""#!/bin/bash
case "$1" in
  is-active) case "$3" in permtracker-web@blue|permtracker-web@blue2) exit 0 ;; *) exit 3 ;; esac ;;
  is-enabled) [ "$3" = permtracker-db-lca ] && [ "${LCA_UNIT:-0}" = 1 ] && exit 0; exit 1 ;;
  restart) echo "$2" >> "$WD_ROOT/restarts" ;;
  show) echo 1 ;;
  list-units) echo "permtracker-uscis@quarterly.service loaded activating start" ;;
esac
exit 0
"""


# A 5-second reading's end: BUSY threads have each used TICKS more, and WRITTEN more bytes have reached the disk.
# CALM_FROM=n: from the nth reading on, no thread is busy.
FAKE_SLEEP = r"""#!/bin/bash
n=$(( $(cat "$WD_ROOT/samples" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$WD_ROOT/samples"
busy=${BUSY:-0}
[ -n "${CALM_FROM:-}" ] && [ "$n" -ge "$CALM_FROM" ] && busy=0
i=0
while [ "$i" -lt "$busy" ]; do
  i=$((i+1)); f="$WD_ROOT/proc/1/task/$i/stat"
  read -r -a was < "$f"
  echo "$i (tokio) R 0 0 0 0 0 0 0 0 0 0 $((was[13] + ${TICKS:-100})) 0" > "$f"
done
echo "write_bytes: $((n * ${WRITTEN:-0}))" > "$WD_ROOT/proc/1/io"
exit 0
"""
# The site's account: what's run through it is noted, then run as whoever runs the test.
FAKE_RUNUSER = r"""#!/bin/bash
echo "$1 $2" >> "$WD_ROOT/runuser"
shift 3
exec "$@"
"""
# One program on the database's port, in a unit of its own; its command line must never reach the log.
FAKE_SS = r"""#!/bin/bash
echo '0 0 127.0.0.1:5000 127.0.0.1:8080 users:(("python3",pid=2,fd=4))'
"""


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}{f'  ({detail})' if detail and not ok else ''}")
    if not ok:
        failures.append(name)


def setup(root: pathlib.Path) -> pathlib.Path:
    srv = root / "srv" / "permtracker"
    for d in ("health", "secrets", "app/env"):
        (srv / d).mkdir(parents=True)
    (srv / "secrets" / "db_ro.jwt").write_text("ro")
    (srv / "secrets" / "db_rw.jwt").write_text("rw")
    (srv / "app" / "active").write_text("blue")
    (srv / "app" / "env" / "blue.env").write_text("PORT=3001\n")
    (srv / "app" / "env" / "blue2.env").write_text("PORT=3011\n")
    bindir = root / "bin"
    bindir.mkdir()
    files = {"1/io": "write_bytes: 0\n", "2/cgroup": "0::/system.slice/permtracker-gsc.service\n",
             **{f"1/task/{i}/stat": f"{i} (tokio) R 0 0 0 0 0 0 0 0 0 0 0 0\n" for i in range(1, 61)}}
    for name, body in files.items():
        (root / "proc" / name).parent.mkdir(parents=True, exist_ok=True)
        (root / "proc" / name).write_text(body)
    (root / "etc" / "permtracker").mkdir(parents=True)
    (root / "etc" / "permtracker" / "db-admin.env").write_text("LIBSQL_ADMIN_AUTH_KEY=admin-key\n")
    for name, body in (("curl", FAKE_CURL), ("systemctl", FAKE_SYSTEMCTL), ("ss", FAKE_SS), ("sleep", FAKE_SLEEP),
                       ("runuser", FAKE_RUNUSER)):
        (bindir / name).write_text(body)
        (bindir / name).chmod(0o755)
    script = root / "watchdog"
    script.write_text(SCRIPT.read_text().replace("/srv/permtracker", str(srv))
                      .replace("/run/permtracker", str(srv / "run"))
                      .replace('"/proc/', f'"{root}/proc/').replace("/etc/permtracker", f"{root}/etc/permtracker"))
    script.chmod(0o755)
    return srv


def run(root: pathlib.Path, times: int, **env: str) -> list[str]:
    e = {**os.environ, "PATH": f"{root / 'bin'}:{os.environ['PATH']}", "WD_ROOT": str(root), **env}
    said = []
    for _ in range(times):
        said.append(subprocess.run(["bash", str(root / "watchdog")], env=e, check=True, capture_output=True,
                                   text=True).stdout)
    (root / "journal").write_text("".join(said))
    path = root / "restarts"
    return path.read_text().split() if path.exists() else []


# Dec 30 2026, 7:29 to 7:46 AM: about 200 KB a minute reached the disk (17 KB in 5 s) while 5 to 53 threads shared
# 75 to 108% of one processor, so each of 5 used about 100 hundredths in 5 s and each of 53 about 7.
JAM_WRITTEN = "17000"


def stuck_writes() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        srv = setup(root)
        got = run(root, 1, DB_WRITE="locked", BUSY="5", WRITTEN=JAM_WRITTEN)
        check("the jam's first minutes (5 threads): restarted at the first failed write", got == ["permtracker-db"], str(got))
        said = (root / "journal").read_text()
        check("...after writing down what ran by unit name, and the counters, to the journal",
              all(w in said for w in ("500 ticks of processor, 20% of them one thread's", "running permtracker-uscis@quarterly.service",
                                      "connected permtracker-gsc.service", "counter libsql_server_writes_count 5"))
              and "python3" not in said and "admin-key" not in said, said)
        got = run(root, 1, DB_WRITE="locked", BUSY="53", TICKS="7", WRITTEN=JAM_WRITTEN)
        check("stuck again straight after, 53 threads: restarted past the 30-minute limit",
              got == ["permtracker-db"] * 2, str(got))
        got = run(root, 13, DB_WRITE="locked", BUSY="5", WRITTEN=JAM_WRITTEN)
        check("signs that never clear: two restarts in 30 minutes, not fifteen", got == ["permtracker-db"] * 2, str(got))
        log = (srv / "health" / "repairs.log").read_text()
        check("...and it says once that it stopped", log.count("stopped restarting permtracker-db at once") == 1, log)
        check("repairs are written as the site's account", "-u permtracker" in (root / "runuser").read_text())

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        setup(root)
        got = run(root, 1, LCA_UNIT="1", LCA_WRITE="locked", BUSY="5")
        check("the LCA database stuck the same way: restarted at once", got == ["permtracker-db-lca"], str(got))

    for name, env in (("a writer that's moving bytes waits", {"BUSY": "6", "WRITTEN": "8388608"}),
                      ("one thread doing the work waits", {"BUSY": "1", "TICKS": "480"}),
                      ("a healthy day's threads beside a write that waits (12 at work, a fifth of a processor)",
                       {"BUSY": "12", "TICKS": "8"}),
                      ("signs on the first reading alone aren't enough", {"BUSY": "6", "CALM_FROM": "2"}),
                      ("a write that answers is left alone", {"BUSY": "6", "DB_WRITE": "ok"}),
                      ("an index build on the LCA database moves bytes: no restart",
                       {"DB_WRITE": "ok", "LCA_UNIT": "1", "LCA_WRITE": "locked", "BUSY": "6", "WRITTEN": "8388608"})):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            setup(root)
            got = run(root, 1, **{"DB_WRITE": "locked", **env})
            check(name, got == [], str(got))

    for planted in ("repairs.log", "repairs.log.tmp"):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            srv = setup(root)
            victim = root / "victim"
            victim.write_text("root's own\n")
            victim.chmod(0o600)
            (srv / "health" / planted).symlink_to(victim)
            run(root, 1, DB_WRITE="locked", BUSY="5")
            log = srv / "health" / "repairs.log"
            check(f"a link planted at {planted} leads no write or mode change to its target",
                  victim.read_text() == "root's own\n" and victim.stat().st_mode & 0o777 == 0o600
                  and not log.is_symlink() and "restarted permtracker-db" in log.read_text(),
                  victim.read_text())


def main() -> int:
    if platform.system() != "Linux" or shutil.which("bash") is None:
        print("skipped: the watchdog runs on Linux (bash 4 arrays, GNU stat)")
        return 0
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        setup(root)
        got = run(root, 4, NGINX_ALIVE="1", APP_VIA_NGINX="0")
        check("a full app is not a dead nginx: nothing restarts", got == [], str(got))

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        srv = setup(root)
        (srv / "health" / "deploying").write_text(str(int(time.time())))
        got = run(root, 4, NGINX_ALIVE="0", APP_VIA_NGINX="0")
        check("while a deploy runs, a dead nginx waits", got == [], str(got))
        (srv / "health" / "deploying").unlink()
        got = run(root, 3, NGINX_ALIVE="0", APP_VIA_NGINX="0")
        check("after the deploy, three failed checks restart nginx", got == ["nginx"], str(got))

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        srv = setup(root)
        stale = srv / "health" / "deploying"
        stale.write_text("0")
        old = time.time() - 3600
        os.utime(stale, (old, old))
        got = run(root, 3, NGINX_ALIVE="0", APP_VIA_NGINX="0")
        check("a marker an hour old is a deploy that died, and is ignored", got == ["nginx"], str(got))

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        setup(root)
        got = run(root, 3, DB_WRITE="locked")
        check("three locked writes restart the database once", got == ["permtracker-db"], str(got))
        got = run(root, 3, DB_WRITE="locked")
        check("...and not again inside 30 minutes", got == ["permtracker-db"], str(got))

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        setup(root)
        got = run(root, 3, DB_WRITE="locked", DB_READ="down")
        check("with reads failing too, the read check alone counts: one restart, not two",
              got == ["permtracker-db"], str(got))

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        setup(root)
        # Oct 26 2026: a planned 320-second index build held the LCA database's
        # write lock, and three failed checks restarted it mid-build.
        got = run(root, 3, LCA_UNIT="1", LCA_WRITE="locked")
        check("a long planned write on the LCA database (three locked checks) restarts nothing", got == [], str(got))
        got = run(root, 26, LCA_UNIT="1", LCA_WRITE="locked")
        check("...still nothing at 58 minutes", got == [], str(got))
        got = run(root, 1, LCA_UNIT="1", LCA_WRITE="locked")
        check("...an hour of locked writes restarts it, and only it", got == ["permtracker-db-lca"], str(got))

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        setup(root)
        got = run(root, 3, LCA_UNIT="1", LCA_READ="down", LCA_WRITE="locked")
        check("an LCA database that stopped answering: one restart", got == ["permtracker-db-lca"], str(got))

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        setup(root)
        got = run(root, 3, LCA_UNIT="0", LCA_READ="down")
        check("with no LCA unit installed, its port is never judged", got == [], str(got))

    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        setup(root)
        got = run(root, 3, LCA_UNIT="1", DB_WRITE="locked")
        check("a locked main database restarts the main one, not the LCA one", got == ["permtracker-db"], str(got))

    stuck_writes()
    print(f"{len(failures)} failure(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
