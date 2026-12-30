#!/usr/bin/env python3
"""The page-cache cap sees every folder Next renders pages into.

bin/permtracker-prune removes rendered pages above a disk budget. Next 16.3
moved those pages from .next/server/app into .next/server/route-cache, and the
cap, reading only the first folder, reported "0 pages" while the second grew:
on Oct 10 2026 the 145 GB disk filled to 100% and the database stopped writing.

* a page under server/route-cache/<KIND>/<hash>/$/ counts, with its .segments;
* a page under server/app still counts;
* an old release's budget of 0 removes both, .html first.

Run: python3 scripts/oracle/test_prune.py
"""
from __future__ import annotations

import importlib.machinery
import importlib.util
import os
import pathlib
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("prune", str(HERE / "bin" / "permtracker-prune"))
spec = importlib.util.spec_from_loader("prune", loader)
assert spec
prune = importlib.util.module_from_spec(spec)
loader.exec_module(prune)
# Every file this test writes is "after the deploy": the real margin counts
# pages written within two minutes of server.js as the build's own.
prune.MARGIN_S = -10
# No test reads or writes the server's own list.
_ledger_dir = tempfile.TemporaryDirectory()
prune.LEDGER = os.path.join(_ledger_dir.name, "pages.json")

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(("ok   " if ok else "FAIL ") + name + (f": {detail}" if detail and not ok else ""))
    if not ok:
        failures.append(name)


def page(stem: pathlib.Path, size: int = 1000) -> None:
    stem.parent.mkdir(parents=True, exist_ok=True)
    for ext in (".html", ".rsc", ".meta"):
        (stem.parent / (stem.name + ext)).write_bytes(b"x" * size)
    seg = stem.parent / (stem.name + ".segments")
    seg.mkdir()
    (seg / "_index.segment.rsc").write_bytes(b"x" * size)


with tempfile.TemporaryDirectory() as tmp:
    rel = pathlib.Path(tmp) / "abc-1"
    (rel / ".next" / "server").mkdir(parents=True)
    (rel / "server.js").write_text("")
    page(rel / ".next/server/app/perm-queue")
    page(rel / ".next/server/route-cache/APP_PAGE/195f96ac/$/calculators")

    found = sorted(stem for _u, _s, stem in prune.groups(str(rel)))
    check("a route-cache page counts", any("route-cache" in s for s in found), str(found))
    check("a server/app page still counts", any("/server/app/" in s for s in found), str(found))
    sizes = [s for _u, s, _st in prune.groups(str(rel))]
    check("a page's size includes its segments", sizes == [4000, 4000], str(sizes))

    check("the tree size counts every file under .next/server",
          prune.tree_size(str(rel / ".next" / "server")) == 8000, str(prune.tree_size(str(rel / ".next" / "server"))))
    freed = [prune.remove(stem) for _u, _s, stem in prune.groups(str(rel))]
    left = [p for p in rel.rglob("*") if p.is_file() and p.name != "server.js"]
    check("removing frees both folders", left == [], str(left))
    check("remove reports the bytes it actually freed", freed == [4000, 4000], str(freed))
    page(rel / ".next/server/app/shared")
    os.link(rel / ".next/server/app/shared.meta", pathlib.Path(tmp) / "second-copy.meta")
    check("a built page both copies share is never counted or removed",
          not any(s.endswith("shared") for _u, _s, s in prune.groups(str(rel))))
    os.remove(pathlib.Path(tmp) / "second-copy.meta")
    check("PROBE: the same page unshared is counted", any(s.endswith("shared") for _u, _s, s in prune.groups(str(rel))))
    check("a page that's already gone frees nothing", prune.remove(str(rel / ".next/server/app/perm-queue")) == 0)

# The site's packed pages (page-cache.cjs): one .zst names a page, is counted once, and goes with the least used.
with tempfile.TemporaryDirectory() as tmp:
    rel = pathlib.Path(tmp) / "abc-2"
    (rel / ".next" / "server").mkdir(parents=True)
    (rel / "server.js").write_text("")
    cache = rel / ".next/server/route-cache/APP_PAGE/195f96ac/$"
    page(cache / "both")
    (cache / "both.zst").write_bytes(b"z" * 500)
    (cache / "packed.zst").write_bytes(b"z" * 300)
    got = {os.path.basename(stem): size for _u, size, stem in prune.groups(str(rel))}
    check("a packed page counts by its one file, and beside Next's own files once", got == {"both": 4500, "packed": 300}, str(got))
    os.utime(cache / "packed.zst", (1, 1))
    order = [os.path.basename(stem) for _u, _s, stem in prune.oldest_first(list(prune.groups(str(rel))))]
    check("a packed page's age is its file's", order == ["packed", "both"], str(order))
    freed = [prune.remove(stem) for _u, _s, stem in prune.groups(str(rel))]
    check("removing a page takes its packed file", sorted(freed) == [300, 4500] and not list(cache.rglob("*.*")), str(freed))

# The whole run: roles from the slots, least recently used out first, the
# budget per role, the report on disk.
import json as _json, os as _os, re as _re, time as _time
with tempfile.TemporaryDirectory() as tmp:
    app = pathlib.Path(tmp) / "app"
    for rel in ("a", "a.w2", "b", "c"):
        r = app / "releases" / rel
        (r / ".next" / "server").mkdir(parents=True)
        (r / "server.js").write_text("")
        for i in range(5):
            stem = r / f".next/server/route-cache/APP_PAGE/h{i}/$/p{i}"
            page(stem)
            t = _time.time() - 1000 + i * 100       # p4 newest
            for ext in (".html", ".meta"):
                _os.utime(str(stem) + ext, (t, t))
    (app / "slots").mkdir()
    for slot, rel in (("blue", "a"), ("blue2", "a.w2"), ("green", "b")):
        (app / "slots" / slot).symlink_to(app / "releases" / rel)
    (app / "active").write_text("blue")
    saved = (prune.APP, prune.HEALTH, prune.BUDGET, prune.TIGHT, prune.FREE_FLOOR, prune.disk_free)
    try:
        prune.APP, prune.HEALTH = str(app), str(pathlib.Path(tmp) / "prune.json")
        prune.BUDGET = {"live": 12_000, "standby": 4_000, "old": 0}   # 3 pages, 1 page, none
        prune.FREE_FLOOR = 0
        prune.disk_free = lambda: 1000 * prune.GB     # a roomy disk, so the budgets stay as set
        prune.main()
        report = {r["release"]: r for r in _json.loads(pathlib.Path(prune.HEALTH).read_text())["releases"]}
        check("both live folders keep their 3 newest pages", report["a"]["pages"] == 3 and report["a.w2"]["pages"] == 3,
              str({k: v["pages"] for k, v in report.items()}))
        check("the standby slot keeps 1, an old release none", report["b"]["pages"] == 1 and report["c"]["pages"] == 0,
              str({k: v["pages"] for k, v in report.items()}))
        check("roles come from the slots", (report["a"]["role"], report["b"]["role"], report["c"]["role"]) == ("live", "standby", "old"))
        kept = sorted(pp.name for pp in (app / "releases" / "a").rglob("*.meta"))
        check("the least recently used went first", kept == ["p2.meta", "p3.meta", "p4.meta"], str(kept))
        check("the report records what Next really holds beside what was counted",
              all("serverGB" in r for r in report.values()))
    finally:
        prune.APP, prune.HEALTH, prune.BUDGET, prune.TIGHT, prune.FREE_FLOOR, prune.disk_free = saved

# The folder every release shares (page-cache.cjs): capped as one more live folder, whichever release drew the pages,
# with the whole budget once the live copies keep none of their own, and never touched when a deploy makes room.
with tempfile.TemporaryDirectory() as tmp:
    app = pathlib.Path(tmp) / "app"
    for rel in ("a", "a.w2", "b"):
        (app / "releases" / rel / ".next" / "server").mkdir(parents=True)
        (app / "releases" / rel / "server.js").write_text("")
    (app / "slots").mkdir()
    for slot, rel in (("blue", "a"), ("blue2", "a.w2"), ("green", "b")):
        (app / "slots" / slot).symlink_to(app / "releases" / rel)
    (app / "active").write_text("blue")
    drawn = {}
    for i in range(6):
        drawn[i] = app / "page-cache" / ("blue", "green")[i % 2] / f"route-cache/APP_PAGE/h/$/p{i}.zst"
        drawn[i].parent.mkdir(parents=True, exist_ok=True)
        drawn[i].write_bytes(b"z" * 1000)
        _os.utime(drawn[i], (1000 + i, 1000 + i))
    half, fresh = drawn[0].parent / "old.tmp", drawn[0].parent / "new.tmp"
    for litter in (half, fresh):
        litter.write_bytes(b"z")
    _os.utime(half, (1000, 1000))
    refreshed = app / "page-cache/refreshed/blue.jsonl"
    refreshed.parent.mkdir()
    refreshed.write_text("[1]\n")
    saved = (prune.APP, prune.HEALTH, prune.LEDGER, prune.BUDGET, prune.TIGHT, prune.FREE_FLOOR, prune.KEEP_FREE, prune.disk_free, sys.argv)
    try:
        prune.APP, prune.HEALTH, prune.LEDGER = str(app), str(pathlib.Path(tmp) / "prune.json"), str(pathlib.Path(tmp) / "pages.json")
        prune.TIGHT = {"live": 0, "standby": 0, "old": 0}
        prune.FREE_FLOOR = prune.KEEP_FREE = 0
        prune.disk_free = lambda: 1000 * prune.GB
        prune.BUDGET = {"live": 9000, "standby": 0, "old": 0}
        sys.argv = ["prune", "--standby-only"]
        prune.main()
        check("a deploy making room leaves the shared pages alone", all(p.exists() for p in drawn.values()))
        sys.argv = ["prune"]
        for _ in range(2):      # the second run reads the first one's list
            prune.BUDGET = {"live": 4000, "standby": 0, "old": 0}
            prune.main()
        report = {r["release"]: r for r in _json.loads(pathlib.Path(prune.HEALTH).read_text())["releases"]}
        check("the shared folder keeps its budget's worth, the least used gone first, across both slots",
              [i for i, p in drawn.items() if p.exists()] == [2, 3, 4, 5] and report["page-cache"]["pages"] == 4, str(report))
        check("a half-written page goes after an hour; one being written and the refresh lists stay",
              not half.exists() and fresh.exists() and refreshed.exists())
        prune.BUDGET, prune.disk_free = {"live": 60 * prune.GB, "standby": 0, "old": 0}, lambda: 10 * prune.GB
        prune.main()
        budget = {r["release"]: r["budgetGB"] for r in _json.loads(pathlib.Path(prune.HEALTH).read_text())["releases"]}
        check("live copies that keep no pages leave the shared folder all the room", budget["page-cache"] == 10.0, str(budget))
    finally:
        prune.APP, prune.HEALTH, prune.LEDGER, prune.BUDGET, prune.TIGHT, prune.FREE_FLOOR, prune.KEEP_FREE, prune.disk_free, sys.argv = saved

# The budgets fit the disk (Nov 5 2026): every cache at its budget leaves KEEP_FREE free.
G = prune.GB
b, f = prune.fit(prune.BUDGET, 100 * G, 10 * G, 2, 2)
check("with room to spare the budgets stay as set", b == prune.BUDGET and not f, str(b))
# Nov 5 2026 on the server: 63 GB free, the caches holding 27.7 GB, two live and two standby folders.
b, f = prune.fit(prune.BUDGET, 63 * G, int(27.7 * G), 2, 2)
at_cap = 63 * G + int(27.7 * G) - (b["live"] * 2 + b["standby"] * 2)
check("a disk that has grown shrinks the live budget", f and b["live"] < prune.BUDGET["live"], str(b))
check("every cache at its fitted budget leaves KEEP_FREE free", abs(at_cap - prune.KEEP_FREE) < G, f"{at_cap / G:.1f} GB")
check("the standby keeps its budget while the live one can still shrink", b["standby"] == prune.BUDGET["standby"])
b, f = prune.fit(prune.BUDGET, 35 * G, 5 * G, 2, 2)
check("a disk with little room drops the standby first", b["standby"] == 0 and b["live"] >= prune.TIGHT["live"], str(b))
b, f = prune.fit(prune.BUDGET, 25 * G, 0, 2, 2)
check("the live budget never goes under the tight one", b["live"] == prune.TIGHT["live"], str(b))

# The whole run with a crowded disk records the fitted budget, which the alarm reads.
with tempfile.TemporaryDirectory() as tmp:
    app = pathlib.Path(tmp) / "app"
    for rel in ("a", "a.w2"):
        r = app / "releases" / rel
        (r / ".next" / "server").mkdir(parents=True)
        (r / "server.js").write_text("")
        for i in range(5):
            page(r / f".next/server/route-cache/APP_PAGE/h{i}/$/p{i}")
    (app / "slots").mkdir()
    for slot, rel in (("blue", "a"), ("blue2", "a.w2")):
        (app / "slots" / slot).symlink_to(app / "releases" / rel)
    (app / "active").write_text("blue")
    saved = (prune.APP, prune.HEALTH, prune.BUDGET, prune.TIGHT, prune.FREE_FLOOR, prune.KEEP_FREE, prune.disk_free)
    try:
        prune.APP, prune.HEALTH = str(app), str(pathlib.Path(tmp) / "prune.json")
        prune.BUDGET = {"live": 20_000, "standby": 4_000, "old": 0}
        prune.TIGHT = {"live": 4_000, "standby": 0, "old": 0}
        prune.FREE_FLOOR, prune.KEEP_FREE = 0, 30_000
        prune.disk_free = lambda: 18_000          # with 40,000 cached: room 28,000, 14,000 a folder
        prune.main()
        rep = _json.loads(pathlib.Path(prune.HEALTH).read_text())
        by = {r["release"]: r for r in rep["releases"]}
        check("the run fits the budgets and says so", rep["fitted"] is True and rep["keepFreeGB"] == 0, str(rep))
        check("each live folder keeps what the fitted budget allows (3 of 5 pages)",
              by["a"]["pages"] == 3 and by["a.w2"]["pages"] == 3, str({k: v["pages"] for k, v in by.items()}))
    finally:
        (prune.APP, prune.HEALTH, prune.BUDGET, prune.TIGHT, prune.FREE_FLOOR, prune.KEEP_FREE, prune.disk_free) = saved

# A deploy makes room first, and fast (Nov 13 2026). The caches at their budgets leave about KEEP_FREE free and a
# release needs about 5 GB more for a few minutes; one took the disk under the alarm's line that night. The first
# answer, fitting every budget to a wider line, walked every page of the live caches and took 13 minutes at midday,
# past the deploy's 5-minute limit. `--standby-only` drops the pages of the folders that aren't live, the slot the
# release is about to replace among them, and never opens a live folder.
with tempfile.TemporaryDirectory() as tmp:
    app = pathlib.Path(tmp) / "app"
    for rel in ("live", "live.w2", "idle", "idle.w2", "older"):
        r = app / "releases" / rel
        (r / ".next" / "server").mkdir(parents=True)
        (r / "server.js").write_text("")
        for i in range(5):
            page(r / f".next/server/route-cache/APP_PAGE/h{i}/$/p{i}")
    (app / "slots").mkdir()
    for slot, rel in (("blue", "live"), ("blue2", "live.w2"), ("green", "idle"), ("green2", "idle.w2")):
        (app / "slots" / slot).symlink_to(app / "releases" / rel)
    (app / "active").write_text("blue")
    health = pathlib.Path(tmp) / "prune.json"
    health.write_text('{"at": 1, "kept": "the last full run"}')
    walked: list[str] = []
    real_scan = prune.scan
    real_groups = lambda rel: real_scan(rel)[0]  # noqa: E731
    saved = (prune.APP, prune.HEALTH, prune.scan, sys.argv)
    try:
        prune.APP, prune.HEALTH = str(app), str(health)
        prune.scan = lambda rel, kept=None: (walked.append(pathlib.Path(rel).name), real_scan(rel, kept))[1]
        sys.argv = ["permtracker-prune", "--standby-only"]
        rc = prune.main()
        left = {rel: len(list(real_groups(str(app / "releases" / rel)))) for rel in ("live", "live.w2", "idle", "idle.w2", "older")}
        check("a standby-only run ends well", rc == 0, str(rc))
        check("it drops every page of the idle slot's two folders and of an older release",
              left["idle"] == 0 and left["idle.w2"] == 0 and left["older"] == 0, str(left))
        check("it leaves the live folders' pages alone", left["live"] == 5 and left["live.w2"] == 5, str(left))
        check("it never walks a live folder, which is what took 13 minutes",
              "live" not in walked and "live.w2" not in walked, str(walked))
        check("it leaves the last full run's report as it was (the alarm reads its headroom from that)",
              health.read_text() == '{"at": 1, "kept": "the last full run"}', health.read_text()[:80])
        # The probe: the same tree through an ordinary run walks the live folders.
        walked.clear()
        sys.argv = ["permtracker-prune", "--dry-run"]
        saved_dry, prune.DRY_RUN = prune.DRY_RUN, True
        prune.main()
        prune.DRY_RUN = saved_dry
        check("PROBE: an ordinary run does walk the live folders", "live" in walked and "live.w2" in walked, str(walked))
    finally:
        prune.APP, prune.HEALTH, prune.scan, sys.argv = saved

# A full run stands aside for a release, goes in batches, and starts over when the live slot changes (Dec 24 2026).
class _Clock:
    """time, with sleeps counted and never slept, and half a second of work between any two looks at the clock."""

    WORKED = 0.5

    def __init__(self, on_sleep=None):
        self.slept: list[float] = []
        self.on_sleep = on_sleep
        self.now = 0.0

    def monotonic(self) -> float:
        self.now += self.WORKED
        return self.now

    def time(self) -> float:
        return _time.time()

    def sleep(self, s: float) -> None:
        self.slept.append(s)
        if self.on_sleep:
            self.on_sleep(len(self.slept))


with tempfile.TemporaryDirectory() as tmp:
    proc = pathlib.Path(tmp)
    me = _os.getuid()
    for pid, comm in (("10", "bash"), ("11", "systemd"), ("self", "sshd-session")):
        (proc / pid).mkdir()
        (proc / pid / "comm").write_text(comm + "\n")
    check("no session of the release job is no release", prune.releasing(str(proc), me) is False)
    (proc / "12").mkdir()
    (proc / "12" / "comm").write_text("sshd-session\n")
    check("the release job's open session is a release", prune.releasing(str(proc), me) is True)
    check("another user's session isn't", prune.releasing(str(proc), me + 1) is False)
    check("an unreadable process list holds nothing", prune.releasing(str(proc / "none"), me) is False)

with tempfile.TemporaryDirectory() as tmp:
    app = pathlib.Path(tmp) / "app"
    for rel in ("one", "two"):
        r = app / "releases" / rel
        (r / ".next" / "server").mkdir(parents=True)
        (r / "server.js").write_text("")
        for i in range(6):
            page(r / f".next/server/route-cache/APP_PAGE/h{i}/$/p{i}")
    (app / "slots").mkdir()
    for slot, rel in (("blue", "one"), ("green", "two")):
        (app / "slots" / slot).symlink_to(app / "releases" / rel)
    (app / "active").write_text("blue")

    def pages_left(rel: str) -> int:
        return len(list((app / "releases" / rel).rglob("*.meta")))

    names = ("APP", "HEALTH", "BUDGET", "FREE_FLOOR", "BATCH", "disk_free", "releasing", "time")
    saved_all = {n: getattr(prune, n) for n in names}
    saved_argv = sys.argv
    try:
        sys.argv = ["permtracker-prune"]
        prune.APP, prune.HEALTH = str(app), str(pathlib.Path(tmp) / "prune.json")
        prune.BUDGET = {"live": 10**9, "standby": 0, "old": 0}
        prune.FREE_FLOOR, prune.BATCH = 0, 2
        prune.disk_free = lambda: 1000 * prune.GB

        # The release builds through three checks, goes live on green, and ends: green's pages must all survive.
        def goes_live(n: int) -> None:
            if n == 3:
                (app / "active").write_text("green")
        clock = _Clock(goes_live)
        prune.time = clock
        prune.releasing = lambda: len(clock.slept) < 4
        rc = prune.main()
        check("a run waits while a release builds and goes live", clock.slept[:4] == [prune.HOLD_CHECK_S] * 4, str(clock.slept[:5]))
        check("then prunes by the roles as they are now", rc == 0 and (pages_left("two"), pages_left("one")) == (6, 0),
              f"{rc} {pages_left('two')} {pages_left('one')}")
        rests = [s for s in clock.slept if s != prune.HOLD_CHECK_S]
        check("and rests between batches, longer than it worked", len(rests) >= 6 and set(rests) == {prune.REST_SHARE * clock.WORKED}, str(rests))

        # A release that goes live in the middle of the walk: the run starts over.
        for i in range(6):
            page(app / f"releases/one/.next/server/route-cache/APP_PAGE/n{i}/$/p{i}")
        clock = _Clock(lambda n: (app / "active").write_text("blue") if n == 1 else None)
        prune.time, prune.releasing = clock, lambda: False
        rc = prune.main()
        check("a slot that goes live mid-run keeps its pages", rc == 0 and pages_left("one") == 6 and pages_left("two") == 0,
              f"{rc} {pages_left('one')} {pages_left('two')}")

        # A session that never closes holds it only so long, and a filling disk never.
        clock = _Clock()
        prune.time, prune.releasing = clock, lambda: True
        prune.main()
        check("a release that never ends holds it for HOLD_MAX_S in all",
              clock.slept.count(prune.HOLD_CHECK_S) * prune.HOLD_CHECK_S == prune.HOLD_MAX_S, str(len(clock.slept)))
        clock = _Clock()
        prune.time, prune.disk_free = clock, lambda: prune.HOLD_FLOOR - 1
        prune.main()
        check("a disk near its usual low is rested for and never waited on",
              clock.slept != [] and prune.HOLD_CHECK_S not in clock.slept, str(clock.slept[:3]))
        clock = _Clock()
        prune.time, prune.disk_free = clock, lambda: prune.REST_FLOOR - 1
        prune.main()
        check("a disk running low is never waited on or rested for", clock.slept == [], str(clock.slept[:3]))
        prune.disk_free = lambda: 1000 * prune.GB
        sys.argv = ["permtracker-prune", "--standby-only"]
        prune.main()
        check("the deploy's own run never waits for its own release", clock.slept == [], str(clock.slept[:3]))
    finally:
        sys.argv = saved_argv
        for n, v in saved_all.items():
            setattr(prune, n, v)

_unit = (HERE / "systemd" / "permtracker-prune.service").read_text()
check("no kernel cap on its disk use: a capped process stops with the disk's journal open (Dec 25 2026)",
      _re.search(r"^IO\w*Max=", _unit, _re.M) is None)
check("and the unit outlasts the longest wait by 45 minutes",
      int(_re.search(r"^TimeoutStartSec=(\d+)min$", _unit, _re.M).group(1)) * 60 >= prune.HOLD_MAX_S + 45 * 60)

# The numbers hold together: with every cache at its budget KEEP_FREE is free, the idle slot's pages add their
# budget back, and a release's own use (5.3 GB measured Nov 13 2026, 10 allowed here) still leaves the disk above
# the alarm's line.
_low = int(_re.search(r"^DISK_LOW_GB = (\d+)$", (HERE / "bin" / "permtracker-alarm").read_text(), _re.M).group(1))
_after = (prune.KEEP_FREE + prune.BUDGET["standby"] * prune.COPIES) / prune.GB
check("the idle slot holds no pages, so a release never waits on giving them back (Dec 14 2026)", prune.BUDGET["standby"] == 0)
check("and a release's own 10 GB still leaves the disk above the alarm's line", _after - 10 >= _low, f"{_after:.0f} - 10 against {_low}")

# The cap's floor sits above the alarm's clear line by the caches' growth between two runs (Nov 24 2026). With 30 GB
# kept free, a run every 30 minutes (6 minutes each) and the caches refilling at about 7 GB an hour after a deploy, the
# disk dipped to the alarm's 25 GB line between runs: the alarm emailed and pushed at 10:32 PM about the cap working as
# designed, then stayed on for five hours because its clear line (25 + 5) was the cap's own floor.
_clear = _low + int(_re.search(r"^DISK_CLEAR_MARGIN_GB = (\d+)$", (HERE / "bin" / "permtracker-alarm").read_text(), _re.M).group(1))
GROWTH_BETWEEN_RUNS_GB = 5  # 7 GB an hour over a 30-minute interval plus a 6-minute run, rounded up
check("the cap's floor sits above the alarm's clear line by the growth between two runs",
      prune.KEEP_FREE / prune.GB >= _clear + GROWTH_BETWEEN_RUNS_GB, f"{prune.KEEP_FREE / prune.GB:.0f} against {_clear} + {GROWTH_BETWEEN_RUNS_GB}")

# Every slot runs two copies, each in its own folder with the slot's role, so
# a folder's budget is half the slot's: two live folders must fit 60 GB.
check("the cap stops waiting for a release before the disk reaches the alarm's line", prune.HOLD_FLOOR / prune.GB > _low)
check("and stops resting by the alarm's line", prune.REST_FLOOR / prune.GB >= _low)
# The kept list (Dec 26 2026): a run reads only what it hasn't seen, and never removes a page on an old list's word.
with tempfile.TemporaryDirectory() as tmp:
    app = pathlib.Path(tmp) / "app"
    rel = app / "releases" / "a"
    (rel / ".next" / "server" / "chunks").mkdir(parents=True)
    (rel / "server.js").write_text("")
    (rel / ".next/server/chunks/1.js").write_bytes(b"x" * 500)
    cache = rel / ".next/server/route-cache/APP_PAGE/h/$"
    T0 = _time.time() - 1000

    def used_at(name: str, t: float) -> None:
        for ext in (".html", ".meta"):
            _os.utime(str(cache / name) + ext, (t, t))
    for i in range(5):
        page(cache / f"p{i}")
        used_at(f"p{i}", T0 + i * 10)
    (app / "slots").mkdir()
    (app / "slots" / "blue").symlink_to(rel)
    (app / "active").write_text("blue")
    names = ("APP", "HEALTH", "LEDGER", "BUDGET", "FREE_FLOOR", "disk_free", "size_of", "last_used", "releasing")
    saved_all, saved_argv = {n: getattr(prune, n) for n in names}, sys.argv
    seen: list[str] = []
    looked: list[str] = []
    try:
        sys.argv = ["permtracker-prune"]
        prune.APP, prune.HEALTH, prune.LEDGER = str(app), str(pathlib.Path(tmp) / "prune.json"), str(pathlib.Path(tmp) / "pages.json")
        prune.FREE_FLOOR, prune.disk_free, prune.releasing = 0, lambda: 1000 * prune.GB, lambda: False
        prune.size_of = lambda p: (seen.append(p), saved_all["size_of"](p))[1]
        prune.last_used = lambda stem, st: (looked.append(pathlib.Path(stem).name), saved_all["last_used"](stem, st))[1]

        def go(live: int) -> dict:
            seen.clear()
            looked.clear()
            prune.BUDGET = {"live": live, "standby": 0, "old": 0}
            assert prune.main() == 0
            return _json.loads(pathlib.Path(prune.HEALTH).read_text())["releases"][0]

        def left() -> list[str]:
            return sorted(p.stem for p in cache.glob("*.meta"))
        saved_gb, prune.GB = prune.GB, 1000                       # the report in thousands of bytes, so it can be read
        go(10**9)
        check("the first run reads every file", len(seen) >= 5 * 4 + 1 and sorted(looked) == [f"p{i}" for i in range(5)], str(len(seen)))
        r = go(10**9)
        check("the next reads none of them again", seen == [] and looked == [], f"{seen[:3]} {looked}")
        check("and still reports every page and everything Next holds", (r["pages"], r["gb"], r["serverGB"]) == (5, 20.0, 20.5), str(r))
        page(cache / "p5")
        used_at("p5", T0 + 50)
        r = go(10**9)
        check("a page written since is the only one read", looked == ["p5"] and r["pages"] == 6, f"{looked} {r}")
        # p0 was the oldest on the list, and has been served since.
        used_at("p0", T0 + 500)
        r = go(12_000)
        check("a page served since the list was made is kept, and the next oldest go", left() == ["p0", "p4", "p5"], str(left()))
        check("the report counts what's left", (r["pages"], r["removed"], r["gb"]) == (3, 3, 12.0), str(r))
        # A removed page that's rendered again is new, never remembered as old.
        page(cache / "p1")
        used_at("p1", T0 + 900)
        go(8_000)
        check("a removed page rendered again is read as new", left() == ["p0", "p1"], str(left()))
        # Next writing where the cap doesn't look shows in what it holds, by the next run.
        (rel / ".next/server/new-cache").mkdir()
        (rel / ".next/server/new-cache/x.html").write_bytes(b"x" * 7000)
        r = go(10**9)
        check("files in a folder the cap doesn't know show as uncounted at once", (r["gb"], r["serverGB"]) == (8.0, 15.5), str(r))
        check("PROBE: with the list lost, everything is read again", (_os.remove(prune.LEDGER), go(10**9), len(looked))[2] == 2)
        pathlib.Path(prune.LEDGER).write_text('{"a": 1}')
        go(10**9)
        check("and with a broken one", len(looked) == 2, str(looked))
        for age, want in ((prune.LEDGER_FULL_S - 60, 0), (prune.LEDGER_FULL_S + 60, 2)):
            doc = _json.loads(pathlib.Path(prune.LEDGER).read_text())
            doc["a"]["full"] = _time.time() - age
            pathlib.Path(prune.LEDGER).write_text(_json.dumps(doc))
            go(10**9)
            check(f"a list {age // 60} minutes old is {'read again in full' if want else 'trusted'}", len(looked) == want, str(looked))
        _os.utime(rel / "server.js")
        _os.chmod(rel / "server.js", 0o600)                       # unpacked again: its change time moves
        go(10**9)
        check("a release unpacked again under the same name starts a new list", len(looked) == 2, str(looked))
    finally:
        prune.GB, sys.argv = saved_gb, saved_argv
        for n, v in saved_all.items():
            setattr(prune, n, v)
check("the list is read whole often enough that a day never rests on one", prune.LEDGER_FULL_S <= 12 * 3600)
# A page whose own address ends in ".segments" is counted like any other; a page's segments are never counted twice.
with tempfile.TemporaryDirectory() as tmp:
    _rel = pathlib.Path(tmp)
    (_rel / "server.js").write_text("")
    _root = _rel / ".next" / "server" / "route-cache" / "APP_PAGE"
    page(_root / "h1" / "x.segments" / "01")
    page(_root / "h2" / "y")
    _stems = sorted(pathlib.Path(s).name for _u, _s, s in prune.groups(str(_rel)))
    check("a page under a folder named like segments is still counted", _stems == ["01", "y"], str(_stems))
check("the live slot's two folders share 60 GB", prune.BUDGET["live"] * 2 == 60 * prune.GB,
      str(prune.BUDGET["live"] / prune.GB))
check("the standby slot keeps no pages (it serves only after a rollback, which refills it)", prune.BUDGET["standby"] == 0)

sys.exit(1 if failures else 0)
