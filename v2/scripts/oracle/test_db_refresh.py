#!/usr/bin/env python3
"""The nightly database refresh (bin/permtracker-db-refresh): it restarts sqld only when sqld's own
memory (in RAM plus in swap) passes the line, never during a deploy, and counts no file-backed page.
Run: python3 scripts/oracle/test_db_refresh.py"""
import importlib.machinery
import importlib.util
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("pt_db_refresh", str(HERE / "bin" / "permtracker-db-refresh"))
spec = importlib.util.spec_from_loader("pt_db_refresh", loader)
dr = importlib.util.module_from_spec(spec)
loader.exec_module(dr)

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


# sqld on Nov 1 2026: 4.1 GB in RAM, 1.4 GB in swap, and its file-backed pages beside them.
STATUS = """Name:\tsqld
VmRSS:\t 4102000 kB
RssAnon:\t 4089200 kB
RssFile:\t 12800 kB
RssShmem:\t 0 kB
VmSwap:\t 1426860 kB
"""
mb = dr.memory_mb(STATUS)
check("memory counts RAM and swap, not file pages", mb == (4089200 + 1426860) // 1024, str(mb))
check("a fresh sqld reads small", dr.memory_mb("RssAnon:\t 300000 kB\nVmSwap:\t 0 kB\n") == 292)
go, why = dr.decide(5386, 4096, deploying=False)
check("over the line restarts", go and "restarting" in why, why)
go, why = dr.decide(3000, 4096, deploying=False)
check("under the line does nothing", not go and "nothing to do" in why, why)
go, why = dr.decide(9000, 4096, deploying=True)
check("never during a deploy", not go and "deploy" in why, why)
check("the default line is 4 GB", dr.LIMIT_MB == 4096 or "DB_REFRESH_LIMIT_MB" in __import__("os").environ)
timer = (HERE / "systemd" / "permtracker-db-refresh.timer").read_text()
check("the timer runs at 1:35 AM Eastern", "01:35:00 America/New_York" in timer)

# The snapshot folders (Dec 7 2026): sqld keeps old snapshots beside the data and never removes them (18 GB on the
# main database and 11 GB on the LCA one by Dec 6, the disk at 90%). Past the line the database is stopped, its
# snapshots deleted and it's started again: a stopped sqld starts in seconds and the data and its log stay.
import tempfile
with tempfile.TemporaryDirectory() as tmp:
    snaps = pathlib.Path(tmp) / "snapshots"
    snaps.mkdir()
    (snaps / "a.snap").write_bytes(b"x" * 1000)
    (snaps / "b.snap").write_bytes(b"x" * 500)
    (snaps / "notes.txt").write_bytes(b"x" * 9999)
    check("only .snap files are counted", dr.snapshot_bytes(snaps) == 1500, str(dr.snapshot_bytes(snaps)))
    check("a missing folder counts nothing", dr.snapshot_bytes(pathlib.Path(tmp) / "none") == 0)
GB = 1 << 30
act, why = dr.decide_db(1000, 9 * GB, 4096, 6 * GB, deploying=False)
check("snapshots past their line are cleared", act == "clear" and "snapshot" in why, why)
act, why = dr.decide_db(5000, 9 * GB, 4096, 6 * GB, deploying=False)
check("clearing them restarts too, so memory over its line needs no second stop", act == "clear", why)
act, why = dr.decide_db(5000, 1 * GB, 4096, 6 * GB, deploying=False)
check("memory alone restarts", act == "restart", why)
act, why = dr.decide_db(1000, 1 * GB, 4096, 6 * GB, deploying=False)
check("under both lines does nothing", act == "none", why)
act, why = dr.decide_db(9000, 20 * GB, 4096, 6 * GB, deploying=True)
check("never during a deploy", act == "none" and "deploy" in why, why)
check("both databases are looked after", [d["unit"] for d in dr.DATABASES] == ["permtracker-db", "permtracker-db-lca"])

print(f"\n{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
