#!/usr/bin/env python3
"""The server alarm warns before the disk fills, and says so once, not every 5 minutes.

bin/permtracker-alarm runs every 5 minutes. On Oct 10 2026 free disk fell at a
steady 3.5 GB an hour for a day (82.6 GB free at 4:10 AM EDT Oct 9) and filled
at about 5:20 AM Oct 10; the only reading was the 7:30 AM report. These hold:

* the rate is a least-squares slope over the last two hours, and none is given
  under an hour of readings;
* Oct 9's readings raise the disk alarm (full in under 24 hours) while 82 GB is
  still free, and 96 GB free with no trend raises nothing;
* under 10 GB free is critical;
* an alarm emails when it starts, again after 6 hours, once when it clears,
  and not in between;
* a job or service of ours in systemd's failed state is an alarm; the OS's own
  units (fwupd, PCP's loggers) are not;
* the daily email cap holds.

Run: python3 scripts/oracle/test_alarm.py
"""
from __future__ import annotations

import importlib.machinery
import importlib.util
import os
import pathlib
import sys
import tempfile
from datetime import datetime, timezone

HERE = pathlib.Path(__file__).resolve().parent
# The alarm's copy kept on disk goes to a throwaway folder, never the server's /var/lib.
os.environ["PT_ALARM_KEEP"] = str(pathlib.Path(tempfile.mkdtemp()) / "alarm.json")
loader = importlib.machinery.SourceFileLoader("alarm", str(HERE / "bin" / "permtracker-alarm"))
spec = importlib.util.spec_from_loader("alarm", loader)
assert spec
alarm = importlib.util.module_from_spec(spec)
loader.exec_module(alarm)
_real_send = alarm.send  # tests below replace alarm.send

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(("ok   " if ok else "FAIL ") + name + (f": {detail}" if detail and not ok else ""))
    if not ok:
        failures.append(name)


def healthy(**over) -> dict:
    snap = {"disk_free_gb": 96.0, "mem_available_mb": 4000, "swap_used_mb": 200,
            "failed_units": [], "sampler_age_s": 300, "prune_age_s": 900, "backup_age_s": 3600 * 5,
            "journal_age_s": 60}
    snap.update(over)
    return snap


T0 = 1_791_500_000.0

# The rate: Oct 9's measured fall, 3.5 GB an hour, one reading every 5 minutes.
pts = [[T0 + i * 300, 82.6 - 3.5 * (i * 300 / 3600)] for i in range(25)]
rate = alarm.rate_gb_per_hour(pts, T0 + 24 * 300)
check("the rate reads Oct 9's 3.5 GB an hour", rate is not None and abs(rate - 3.5) < 0.01, str(rate))
check("no rate under an hour of readings",
      alarm.rate_gb_per_hour(pts[:6], T0 + 5 * 300) is None)
check("readings older than two hours are left out",
      alarm.rate_gb_per_hour([[T0 - 4 * 3600, 200.0]] + pts, T0 + 24 * 300) == rate)

# What Oct 9 would have said: 82.6 GB at 3.5 GB an hour is full in 23.6 hours.
on = alarm.evaluate(healthy(disk_free_gb=82.6), 3.5)
check("Oct 9: the disk alarm fires with 82 GB still free", "disk" in on, str(on))
check("...and says when it will be full", "full in about 24 hours" in on.get("disk", ""), on.get("disk", ""))
# Oct 10 2026: the live cache refilling toward its 60 GB budget fell 5.5 GB an
# hour with 66.9 GB free, which the plain trend read as full in 12 hours. The
# cap stops it with 36 GB free, so the trend alone raises nothing.
check("a fall the page-cache cap will stop raises nothing",
      "disk" not in alarm.evaluate(healthy(disk_free_gb=66.9, cache_headroom_gb=30.6), 5.5))
check("...but a fall that would pass the low line even with the caches full still does",
      "disk" in alarm.evaluate(healthy(disk_free_gb=66.9, cache_headroom_gb=50.0), 5.5))
check("...and Oct 9's blind cap (66 GB of headroom it couldn't see filling) still does",
      "disk" in alarm.evaluate(healthy(disk_free_gb=82.6, cache_headroom_gb=66.0), 3.5))
check("...and a cache the cap can't count keeps the plain trend",
      "disk" in alarm.evaluate(healthy(disk_free_gb=66.9, cache_headroom_gb=30.6, uncounted=["abc-1 (42 GB)"]), 5.5))
check("...and the low line itself never waits on headroom",
      "disk" in alarm.evaluate(healthy(disk_free_gb=20.0, cache_headroom_gb=0.0), None))
# Oct 20 2026, 2:31 AM EDT: 28.3 GB free, falling 1.2 GB an hour, the caches
# allowed 3.9 GB more. The cap stops that fall with 24 GB free, past its own
# 20 GB tight line, so it is no alarm.
check("Oct 20: a fall the cap stops with 24 GB free raises nothing",
      "disk" not in alarm.evaluate(healthy(disk_free_gb=28.3, cache_headroom_gb=3.9), 1.2))
check("...but one it would stop under 20 GB still does",
      "disk" in alarm.evaluate(healthy(disk_free_gb=28.3, cache_headroom_gb=10.0), 2.0))
# Once on, the disk alarm clears only 5 GB (or 6 hours) past its lines.
check("an alarm already on holds at 27 GB free with no trend",
      "disk" in alarm.evaluate(healthy(disk_free_gb=27.0), None, {"disk"}))
check("...where a new one wouldn't start",
      "disk" not in alarm.evaluate(healthy(disk_free_gb=27.0), None))
check("...and clears at 31 GB free",
      "disk" not in alarm.evaluate(healthy(disk_free_gb=31.0), None, {"disk"}))
check("an alarm on holds while the caches' floor is 22 GB",
      "disk" in alarm.evaluate(healthy(disk_free_gb=40.0, cache_headroom_gb=18.0), 2.0, {"disk"}))
check("...and clears once it is 26 GB",
      "disk" not in alarm.evaluate(healthy(disk_free_gb=40.0, cache_headroom_gb=14.0), 2.0, {"disk"}))
check("an alarm on holds at full in 28 hours, where a new one starts under 24",
      "disk" in alarm.evaluate(healthy(disk_free_gb=56.0), 2.0, {"disk"})
      and "disk" not in alarm.evaluate(healthy(disk_free_gb=56.0), 2.0))
# Oct 19 to 20 replayed: a floor wobbling 24.4 / 25.6 each hour around a 25 GB
# line emailed start, clear, start, clear. With the hold it starts once.
st, kinds = {}, []
for i, (free, room) in enumerate([(26.0, 7.0), (26.0, 1.0), (25.6, 5.9), (25.5, 0.2), (25.4, 5.6)]):
    on_now = alarm.evaluate(healthy(disk_free_gb=free, cache_headroom_gb=room), 3.0, st.get("alarms", {}).keys())
    mail, st = alarm.plan(on_now, st, T0 + i * 3600)
    kinds += [kind for _, kind, _ in mail]
check("a floor wobbling around the line emails once, not every hour", kinds == ["start"], str(kinds))
check("headroom adds what each release may still grow",
      alarm.cache_headroom({"releases": [{"budgetGB": 30.0, "gb": 16.2}, {"budgetGB": 30.0, "gb": 13.3},
                                         {"budgetGB": 3.0, "gb": 3.0}, {"budgetGB": 0.0, "gb": 0.0}]}) == 30.5)
check("unreadable headroom is None", alarm.cache_headroom({"releases": [{"gb": 1.0}]}) is None)
check("a healthy server raises nothing", alarm.evaluate(healthy(), None) == {},
      str(alarm.evaluate(healthy(), None)))
check("a slow fall far from full raises nothing", alarm.evaluate(healthy(), 0.5) == {})
check("under 25 GB raises the disk alarm with no trend", "disk" in alarm.evaluate(healthy(disk_free_gb=20), None))
crit = alarm.evaluate(healthy(disk_free_gb=6), None)
check("under 10 GB is critical too", "disk-crit" in crit and "disk" in crit, str(crit))

# Our units only.
check("a failed job of ours is its own alarm, named",
      alarm.evaluate(healthy(failed_units=["permtracker-cron@scorecard.service"]), None)
      == {"unit:permtracker-cron@scorecard": "permtracker-cron@scorecard.service failed"},
      str(alarm.evaluate(healthy(failed_units=["permtracker-cron@scorecard.service"]), None)))
check("the filter keeps ours and drops the OS's",
      [u for u in ["fwupd-refresh.service", "pmlogger_check.service", "permtracker-prune.service",
                   "nginx.service"] if u.startswith(alarm.OUR_UNITS)]
      == ["permtracker-prune.service", "nginx.service"])
check("a sampler silent for an hour is an alarm", "sampler" in alarm.evaluate(healthy(sampler_age_s=3600), None))
check("a page-cache cap that never finished is an alarm",
      "page-cache" in alarm.evaluate(healthy(prune_age_s=None), None))

# The journal: Oct 10 to Nov 4 2026 journald kept its log in memory and a reboot erased it.
check("a journal unwritten for over an hour is an alarm",
      "journal" in alarm.evaluate(healthy(journal_age_s=3700), None))
check("a journal written in the last hour is not", "journal" not in alarm.evaluate(healthy(journal_age_s=600), None))
_now = 1_798_630_000.0
_iso = lambda back: datetime.fromtimestamp(_now - back, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # noqa: E731
_log = [f"{_iso(900)} db: restarted permtracker-db after 3 failed checks",
        f"{_iso(400)} db_write: restarted permtracker-db after 1 failed checks",
        f"{_iso(200)} web_blue: restarted permtracker-web@blue after 3 failed checks",
        f"{_iso(100)} db_lca_write: restarted permtracker-db-lca after 1 failed checks"]
check("database restarts in the last 10 minutes are counted, nothing else", alarm.db_restarts(_log, _now) == 2)
check("two of them are an alarm, one isn't",
      "db-restarts" in alarm.evaluate(healthy(db_restarts=2), None)
      and "db-restarts" not in alarm.evaluate(healthy(db_restarts=1), None))
_gave = [f"{_iso(1200)} db_write: stopped restarting permtracker-db at once: still stuck after 2 restarts in 30 minutes"]
check("the watchdog giving up is an alarm for half an hour, and isn't counted as a restart",
      alarm.db_gave_up(_gave, _now) and not alarm.db_gave_up(_gave, _now + 900) and alarm.db_restarts(_gave, _now) == 0
      and "db-restarts" in alarm.evaluate(healthy(db_gave_up=True), None))
# Dec 30 2026, 8:16 to 9:26 AM EST: every signed-in page failed on one of the two copies and nothing said so.
_page = lambda path, status=200, agent="Mozilla/5.0 Chrome/155", verified="-", asn=7018: (  # noqa: E731
    f'{_now - 60} {status} {asn} {verified} "{path}" "{agent}" - 0')
_front = lambda *lines: alarm.page_errors(alarm.page_requests(list(lines), _now - 600), _now - 600)  # noqa: E731
_pages = lambda errors, on=None: alarm.evaluate(healthy(page_errors=errors), None, on or {}).get("pages", "")  # noqa: E731
_broken = _front(*[_page("/dashboard?tab=1", 500, asn=7018 + i % 4) for i in range(7)], *[_page("/dashboard", 307)] * 2,
                 *[_page("/perm-queue")] * 90)
check("a part of the site failing is an alarm that names it", "/dashboard failed 7 of 9 times" in _pages(_broken), str(_broken))
check("a few errors in a busy part aren't", not _pages(_front(
      *[_page("/perm-employers/acme", 500, asn=i) for i in range(6)], *[_page("/perm-employers/acme")] * 200)))
check("one visitor's own errors aren't", not _pages(_front(*[_page("/tools/x", 500)] * 40)))
check("a path somebody made up is never read out", _front(
      *[_page("/Call 555-0100 now", 500, asn=i) for i in range(9)]) == {})
check("the busy page, an outside source's failure, crawlers and our own checks are never counted", _front(
      *[_page("/signup", 503)] * 9, *[_page("/api/x", 502)] * 9, *[_page("/signup", 500, agent="AhrefsBot/7.0")] * 9,
      *[_page("/signup", 500, verified="true")] * 9) == {})
check("it starts only when the next check reads it too", alarm.confirmed({"pages": "x"}, {}) == ({}, ["pages"])
      and alarm.confirmed({"pages": "x"}, {"pending": ["pages"]}) == ({"pages": "x"}, []))
check("once on, it clears when the errors stop, not at the line", _pages({"/dashboard": (3, 12, 2)}, {"pages": {}})
      and not _pages({"/dashboard": (3, 12, 2)}) and not _pages({}, {"pages": {}}))
check("no system journal on disk at all is an alarm", "journal" in alarm.evaluate(healthy(journal_age_s=None), None))
import tempfile as _tf, os as _os, time as _t
with _tf.TemporaryDirectory() as d:
    (pathlib.Path(d) / "abc").mkdir()
    f = pathlib.Path(d) / "abc" / "system.journal"
    f.write_text("x")
    _os.utime(f, (_t.time() - 7200, _t.time() - 7200))
    saved_j = alarm.JOURNAL
    alarm.JOURNAL = pathlib.Path(d)
    try:
        age = alarm.journal_age(_t.time())
        check("journal_age reads the system journal's own write time", age is not None and 7100 < age < 7300, str(age))
        alarm.JOURNAL = pathlib.Path(d) / "missing"
        check("journal_age is None with no journal", alarm.journal_age(_t.time()) is None)
    finally:
        alarm.JOURNAL = saved_j
calls_j = []
saved_run = alarm.subprocess.run
alarm.subprocess.run = lambda cmd, **kw: (calls_j.append(cmd), type("R", (), {"returncode": 0})())[1]
try:
    acts = alarm.heal({"journal": "a write to the journal on disk last finished 2.0 hours ago"})
finally:
    alarm.subprocess.run = saved_run
check("the journal alarm flushes journald to disk before it emails",
      calls_j == [["journalctl", "--flush"]] and acts and "disk" in acts[0], str((calls_j, acts)))

# Start, quiet, reminder, clear.
on = {"disk": "20 GB free"}
mail, st = alarm.plan(on, {}, T0)
check("a new alarm emails at once", [(k, kind) for k, kind, _ in mail] == [("disk", "start")], str(mail))
mail, st = alarm.plan(on, st, T0 + 300)
check("...and not again five minutes later", mail == [], str(mail))
mail, st = alarm.plan(on, st, T0 + alarm.REMIND_S)
check("...but again after six hours", [(k, kind) for k, kind, _ in mail] == [("disk", "still")], str(mail))
mail, st = alarm.plan({}, st, T0 + alarm.REMIND_S + 300)
check("...and once when it clears", [(k, kind) for k, kind, _ in mail] == [("disk", "clear")], str(mail))
check("...after which nothing is held", st.get("alarms") == {}, str(st))

# A job failing on every run (Oct 29 2026: flag-notice every 15 minutes, then
# policy-watch every 30) reads "failed" between runs and "activating" while it
# runs. It must be one alarm, not a start and a clear every run.
JOB = "permtracker-uscis@policy-watch.service"


def run_checks(states: list[list[str]], step: float = 300.0) -> list[tuple[str, str]]:
    """Feed evaluate and plan one check every `step` seconds, as main() does."""
    st: dict = {}
    sent: list[tuple[str, str]] = []
    for i, failed in enumerate(states):
        now = T0 + i * step
        snap = healthy(failed_units=failed)
        st["units_seen"] = alarm.units_seen(st.get("units_seen"), snap, now)
        snap["units_seen"], snap["now"] = st["units_seen"], now
        mail, st = alarm.plan(alarm.evaluate(snap, None, st.get("alarms", {})), st, now)
        sent += [(k, kind) for k, kind, _ in mail]
    return sent


# Six 30-minute runs, failing each time: failed for 25 minutes, running for 5.
flapping = ([[JOB]] * 5 + [[]]) * 6
check("a job failing on every run is one alarm, not an email a run",
      run_checks(flapping) == [("unit:permtracker-uscis@policy-watch", "start")], str(run_checks(flapping)))
# Then it runs cleanly: the alarm clears once, 45 minutes after it was last failed.
recovered = flapping + [[]] * 12
sent = run_checks(recovered)
check("...and clears once, after it has stayed up for 45 minutes",
      sent == [("unit:permtracker-uscis@policy-watch", "start"), ("unit:permtracker-uscis@policy-watch", "clear")],
      str(sent))
clear_at = next(i for i in range(len(recovered)) if run_checks(recovered[: i + 1])[-1][1] == "clear")
check("...not before", (clear_at - 34) * 300 >= alarm.UNIT_CLEAR_S, f"cleared at check {clear_at}")
# Two units: the second's failure is its own email, and each clear names its unit.
OTHER = "permtracker-uscis@flag-notice.service"
sent = run_checks([[JOB]] * 2 + [[JOB, OTHER]] * 2 + [[OTHER]] * 12 + [[]] * 12)
check("a second unit failing is its own alarm, and each clear names its unit",
      sent == [("unit:permtracker-uscis@policy-watch", "start"), ("unit:permtracker-uscis@flag-notice", "start"),
               ("unit:permtracker-uscis@policy-watch", "clear"), ("unit:permtracker-uscis@flag-notice", "clear")],
      str(sent))
subject, _ = alarm.compose([("unit:permtracker-uscis@flag-notice", "clear", "x failed")], healthy(), None, [], T0)
check("a clear's subject names the unit that recovered", "permtracker-uscis@flag-notice has run cleanly" in subject,
      subject)
subject, _ = alarm.compose([("unit:permtracker-uscis@flag-notice", "start", "x failed")], healthy(), None, [], T0)
check("a start's subject names the unit", "permtracker-uscis@flag-notice failed" in subject, subject)
# Dec 12 2026, 12:00 AM EST: one email carried "disk, still" and a unit's clear; its subject named only the disk.
subject, _ = alarm.compose([("disk", "still", "26.7 GB free"),
                            ("unit:permtracker-sweep@case-status-active", "clear", "x failed")],
                           healthy(disk_free_gb=26.7), None, [], T0)
check("a clear riding with an alarm still on is named in the subject too",
      "the disk is filling" in subject and "back to normal" in subject
      and "permtracker-sweep@case-status-active has run cleanly" in subject, subject)

# The daily cap.
st = {}
for i in range(alarm.EMAILS_PER_DAY):
    st = alarm.count_email(st, T0 + i)
check("the twelfth email of a day is the last", alarm.under_cap(st, T0 + 100) is False)
check("a new day starts the count again", alarm.under_cap(st, T0 + 86_400) is True)
# The cap counts Eastern days: 11:30 PM EDT and 12:30 AM EDT are two days, while
# 8:30 PM and 11:30 PM EDT (00:30 and 03:30 UTC, two UTC days) are one.
late = 1793331000.0  # Thu Oct 29 2026, 11:30 PM EDT
check("the cap's day is Eastern", alarm.email_day(late) == "2026-10-29"
      and alarm.email_day(late + 3600) == "2026-10-30"
      and alarm.email_day(late - 3 * 3600) == alarm.email_day(late), alarm.email_day(late))

subject, text = alarm.compose([("disk", "start", "20.0 GB free")], healthy(disk_free_gb=20.0), 3.5,
                              ["started the page-cache cap"], T0)
check("the email names the trouble in its subject", "the disk is filling" in subject, subject)
_, cleared = alarm.compose([("disk", "clear", "66.9 GB free")], healthy(disk_free_gb=66.6, cache_headroom_gb=30.6), 5.4,
                           [], T0)
check("an all-clear gives no trend, and says where the cap stops the caches",
      "falling" not in cleared and "leave about 36 GB free" in cleared, cleared)
# Oct 10 2026, 3:37 PM EDT: "back to normal (the disk is filling)" with
# "CLEARED: the disk is filling. ... full in about 12 hours" read as still filling.
clear_subject, _ = alarm.compose([("disk", "clear", "66.5 GB free, falling 5.4 GB an hour: full in about 12 hours")],
                                 healthy(disk_free_gb=66.2, cache_headroom_gb=30.6), 5.3, [], T0)
check("a clear's subject says the good news, never the alarm's name",
      clear_subject == "PERM Tracker server: back to normal, the disk is no longer on course to fill", clear_subject)
_, clear_text = alarm.compose([("disk", "clear", "66.5 GB free, falling 5.4 GB an hour: full in about 12 hours")],
                              healthy(disk_free_gb=66.2, cache_headroom_gb=30.6), 5.3, [], T0)
check("...and the body marks the old reason as what it had said",
      "CLEARED: the disk is no longer on course to fill. (It had said: 66.5 GB free" in clear_text, clear_text)
check("every alarm has its cleared wording", set(alarm.CLEARED) == set(alarm.TITLES), str(set(alarm.TITLES) ^ set(alarm.CLEARED)))
mixed_subject, _ = alarm.compose([("disk", "clear", "x"), ("memory", "start", "300 MB")], healthy(), None, [], T0)
check("a mixed email's subject leads with what is wrong now, then the good news in its own words",
      mixed_subject == "PERM Tracker server: memory is low; back to normal, the disk is no longer on course to fill",
      mixed_subject)

# Swap that only holds old pages, with memory to spare, is no alarm (Oct 11 2026).
check("2.5 GB of swap with 7 GB of memory free is no alarm",
      "memory" not in alarm.evaluate(healthy(swap_used_mb=2500, mem_available_mb=7000), None))
check("under 500 MB available is an alarm whatever swap holds",
      "memory" in alarm.evaluate(healthy(swap_used_mb=0, mem_available_mb=400), None))
# Oct 28 2026: with the database file locked in RAM again (4 GB), memory sat near 1.9 to 2.9 GB available
# with 2.5 to 3.6 GB of OLD pages in swap, moving about 42 pages a second, and the alarm emailed "memory is
# low" five times in a day, clearing in between. Swap held is no alarm; swap moving while memory is short is.
check("swap held but barely moving, under 2 GB available, is no alarm",
      "memory" not in alarm.evaluate(healthy(swap_used_mb=3600, mem_available_mb=1900, swap_rate=42), None))
check("swap moving over 100 pages a second with under 2 GB available is",
      "memory" in alarm.evaluate(healthy(swap_used_mb=3600, mem_available_mb=1900, swap_rate=300), None))
check("swap moving fast with memory to spare is no alarm",
      "memory" not in alarm.evaluate(healthy(swap_used_mb=3600, mem_available_mb=5000, swap_rate=300), None))
check("an unknown swap rate (the first run) raises nothing from swap alone",
      "memory" not in alarm.evaluate(healthy(swap_used_mb=3600, mem_available_mb=1900), None))
# Once on, it holds until memory is clear of its line and swap has slowed well under its own.
check("on, it holds at 2,100 MB available with swap at 80 pages a second",
      "memory" in alarm.evaluate(healthy(mem_available_mb=2100, swap_rate=80), None, ["memory"]))
check("...and clears at 2,400 MB with swap at 20",
      "memory" not in alarm.evaluate(healthy(mem_available_mb=2400, swap_rate=20), None, ["memory"]))
check("on for low memory, it holds at 650 MB available",
      "memory" in alarm.evaluate(healthy(mem_available_mb=650, swap_rate=0), None, ["memory"]))
check("...and clears at 900 MB",
      "memory" not in alarm.evaluate(healthy(mem_available_mb=900, swap_rate=0), None, ["memory"]))
check("off, 650 MB with no swap moving is no alarm (the hold only applies once on)",
      "memory" not in alarm.evaluate(healthy(mem_available_mb=650, swap_rate=0), None))
check("the swap rate: pages moved over the seconds between readings",
      alarm.swap_rate([1000.0, 5000], 1300.0, 17000) == 40.0, str(alarm.swap_rate([1000.0, 5000], 1300.0, 17000)))
check("no swap rate across a reboot (the counter went back) or a long gap",
      alarm.swap_rate([1000.0, 5000], 1300.0, 10) is None and alarm.swap_rate([1000.0, 5000], 9000.0, 9000) is None)

# Our services stopped after an error without being marked failed (a crash
# into systemd's start limit leaves a unit "inactive").
SHOW = ("Id=permtracker-web@blue2.service\nActiveState=inactive\nUnitFileState=enabled\nResult=exit-code\n\n"
        "Id=permtracker-web@green2.service\nActiveState=inactive\nUnitFileState=enabled\nResult=success\n\n"
        "Id=permtracker-cron@scorecard.service\nActiveState=inactive\nUnitFileState=static\nResult=exit-code\n")
check("a switched-on unit left inactive after an error is caught",
      alarm.stopped_after_error(SHOW) == ["permtracker-web@blue2.service"], str(alarm.stopped_after_error(SHOW)))
check("...and raises that unit's alarm, named as stopped",
      alarm.evaluate(healthy(stopped_units=["permtracker-web@blue2.service"]), None).get("unit:permtracker-web@blue2")
      == "permtracker-web@blue2.service stopped after an error")
import importlib.machinery as _m, importlib.util as _u
_l = _m.SourceFileLoader("pt_health_for_alarm", str(HERE / "bin" / "permtracker-health"))
_h = _u.module_from_spec(_u.spec_from_loader("pt_health_for_alarm", _l)); _l.exec_module(_h)
check("the alarm and the morning report's sampler read stopped units the same way",
      _h.stopped_after_error(SHOW) == alarm.stopped_after_error(SHOW))
check("...and what was done", "Done automatically" in text and "page-cache cap" in text, text)

# A release holding far more than the cap counted is an alarm (Oct 7 to 10 2026).
blind = alarm.uncounted_releases({"releases": [
    {"release": "abc-1", "serverGB": 42.0, "gb": 0.0},
    {"release": "def-2", "serverGB": 20.0, "gb": 18.0}]})
check("a release with 42 GB on disk and 0 counted is named; one that matches is not",
      len(blind) == 1 and blind[0].startswith("abc-1"), str(blind))
check("...and it raises the cap-can't-see alarm",
      "page-cache-blind" in alarm.evaluate(healthy(uncounted=blind), None))

# The disk-critical cleanup drops other releases' route caches, never the live slot's.
import tempfile as _tf2
_t = pathlib.Path(_tf2.mkdtemp())
for _rel in ("a", "a.w2", "b"):
    (_t / "app" / "releases" / _rel / ".next" / "server" / "route-cache" / "x").mkdir(parents=True)
(_t / "app" / "slots").mkdir()
for _slot, _rel in (("blue", "a"), ("blue2", "a.w2"), ("green", "b")):
    (_t / "app" / "slots" / _slot).symlink_to(_t / "app" / "releases" / _rel)
(_t / "app" / "active").write_text("blue")
_saved_app, _saved_dry = alarm.APP, alarm.DRY_RUN
alarm.APP, alarm.DRY_RUN = _t, False
try:
    dropped = alarm.drop_route_caches()
    check("only the standby release's cache goes", dropped == ["b"], str(dropped))
    check("the live slot's two folders keep theirs",
          (_t / "app/releases/a/.next/server/route-cache").is_dir() and (_t / "app/releases/a.w2/.next/server/route-cache").is_dir())
    (_t / "app" / "active").unlink()
    check("without knowing the live slot it deletes nothing", alarm.drop_route_caches() == [])
finally:
    alarm.APP, alarm.DRY_RUN = _saved_app, _saved_dry

# An email that was due and couldn't go makes the run fail, so systemd shows it.
import os as _os, tempfile as _tf
_d = _tf.mkdtemp()
alarm.RUN = pathlib.Path(_d)
alarm.STATE = alarm.RUN / "alarm.json"
alarm.DRY_RUN = False
alarm.snapshot = lambda now: healthy(disk_free_gb=5.0)
alarm.heal = lambda on: []
alarm.send = lambda subject, text: False
check("a due email that couldn't be sent exits 1", alarm.main() == 1)
alarm.send = lambda subject, text: True
_os.remove(alarm.STATE)
check("a due email that went exits 0", alarm.main() == 0)
# The run hands the alarms already on to evaluate, so a disk alarm started at
# 24 GB free stays on (and quiet) at 27 GB instead of clearing.
_sent: list[str] = []
alarm.send = lambda subject, text: _sent.append(subject) or True
_os.remove(alarm.STATE)
alarm.snapshot = lambda now: healthy(disk_free_gb=24.0)
def until_low_disk_shows() -> None:
    """The checks in a row a low disk is read at before it's told."""
    for _ in range(alarm.CONFIRM_CHECKS["disk"]):
        alarm.main()



until_low_disk_shows()
alarm.snapshot = lambda now: healthy(disk_free_gb=27.0)
alarm.main()
check("a run at 27 GB keeps the disk alarm started at 24 GB, without a clear",
      len(_sent) == 1 and "back to normal" not in _sent[0], str(_sent))

# Dec 3 to 13 2026: free space sat at the 25 GB line, and one 5-minute reading under it (23.9 GB, then 26.6 GB five
# minutes on) emailed and pushed a start and, at 30 GB, a clear: 16 pushed starts in ten days, eight of them over in
# 20 minutes or less. A disk or memory reading starts its alarm only when the checks after it read it too.
_sent.clear()
_os.remove(alarm.STATE)
_pushed: list[str] = []
_real_push = alarm.phone_push.push if alarm.phone_push else None
if alarm.phone_push:
    alarm.phone_push.push = lambda title, message, level: _pushed.append(title) or (True, "")
for _free in (26.2, 23.9, 26.6, 27.0):
    alarm.snapshot = lambda now, f=_free: healthy(disk_free_gb=f)
    alarm.main()
check("Dec 3: one reading under 25 GB, then 26.6 GB, emails and pushes nothing", _sent == [] and _pushed == [],
      str((_sent, _pushed)))
check("...and leaves no event for the morning report",
      not any(e["key"] == "disk" for e in alarm.json.loads(alarm.STATE.read_text()).get("events", [])),
      str(alarm.json.loads(alarm.STATE.read_text()).get("events")))
for _free in (24.6, 23.2, 23.4, 23.1):
    alarm.snapshot = lambda now, f=_free: healthy(disk_free_gb=f)
    alarm.main()
check("four readings in a row under the line start it, once", len(_sent) == 1 and "disk" in _sent[0].lower(), str(_sent))
_sent.clear()
_os.remove(alarm.STATE)
alarm.snapshot = lambda now: healthy(disk_free_gb=8.0)
alarm.main()
check("under 10 GB never waits: the critical alarm and the low one go in the first email",
      len(_sent) == 1 and "the disk is nearly full" in _sent[0] and "the disk is filling" in _sent[0], str(_sent))
_sent.clear()
_os.remove(alarm.STATE)
for _mem in (300, 3000):
    alarm.snapshot = lambda now, m=_mem: healthy(mem_available_mb=m)
    alarm.main()
check("Dec 4: memory short for one reading (a 5-minute start and clear) sends nothing", _sent == [], str(_sent))
_pure_on, _pure_held = alarm.confirmed({"disk": "24 GB free", "backup": "x"}, {})
check("the hold is the disk's and memory's alone: a backup alarm goes at once",
      "backup" in _pure_on and "disk" not in _pure_on and _pure_held == ["disk"], str((_pure_on, _pure_held)))
_held, _went = {}, []
for _ in range(4):
    _pure_on, _held["pending"] = alarm.confirmed({"disk": "24 GB free"}, _held)
    _went.append("disk" in _pure_on)
check("...and a low disk goes out on the fourth reading in a row", _went == [False, False, False, True] and _held["pending"] == [], str(_went))
_, _pure_held = alarm.confirmed({}, {"pending": ["disk", "disk"]})
check("...so a dip two readings long, given back by the third, tells nobody", _pure_held == [])
_pure_on, _ = alarm.confirmed({"disk": "9 GB free", "disk-crit": "x"}, {})
check("...while under 10 GB goes at once", {"disk", "disk-crit"} <= set(_pure_on))
_pure_on, _ = alarm.confirmed({"memory": "x"}, {"pending": ["memory"]})
check("...and the memory still goes on the second", "memory" in _pure_on)
_pure_on, _ = alarm.confirmed({"disk": "27 GB free"}, {"alarms": {"disk": {"since": T0}}})
check("...and an alarm already on is never held back", "disk" in _pure_on)
if alarm.phone_push and _real_push:
    alarm.phone_push.push = _real_push

# Dec 13 2026, 1:30 AM EST: the Sunday restart emptied /run, and the disk alarm on since Fri Dec 11 emailed and pushed
# as new at 1:33 AM. A copy kept on disk carries the alarms across a restart; it's read only when /run is empty after
# a new boot, so a run in the same boot never revives what it dropped.
_sent.clear()
_keep_dir = pathlib.Path(_tf.mkdtemp())
alarm.KEEP = _keep_dir / "alarm.json"
_os.remove(alarm.STATE)
alarm.boot_id = lambda: "boot-1"
alarm.snapshot = lambda now: healthy(disk_free_gb=22.0)
until_low_disk_shows()
check("the disk alarm starts once before the restart", len(_sent) == 1, str(_sent))
check("...and a copy of the state is kept on disk", alarm.KEEP.exists())
_os.remove(alarm.STATE)  # the restart empties /run
alarm.boot_id = lambda: "boot-2"
until_low_disk_shows()
check("after a restart, an alarm still on sends nothing new, at the first reading or the second", len(_sent) == 1,
      str(_sent))
alarm.snapshot = lambda now: healthy(disk_free_gb=40.0)
alarm.main()
check("...and its clear still goes, once", len(_sent) == 2 and "back to normal" in _sent[1], str(_sent))
_sent.clear()
alarm.snapshot = lambda now: healthy(disk_free_gb=22.0)
until_low_disk_shows()
_old = alarm.json.loads(alarm.KEEP.read_text())
_old["kept_at"] = _old["kept_at"] - alarm.KEEP_MAX_S - 60
alarm.KEEP.write_text(alarm.json.dumps(_old))
_os.remove(alarm.STATE)
alarm.boot_id = lambda: "boot-3"
until_low_disk_shows()
check("a copy older than its limit is ignored: the alarm starts again", len(_sent) == 2, str(_sent))
_sent.clear()
_os.remove(alarm.STATE)
until_low_disk_shows()
check("in the same boot, an emptied /run starts fresh (the copy isn't read)", len(_sent) == 1, str(_sent))
_restored = alarm.load_state(T0, "boot-x", run_text=None, kept_text="not json")
check("an unreadable copy starts fresh", _restored == {}, str(_restored))
alarm.KEEP = _keep_dir / "no-such-folder" / "x" / "alarm.json"
_keep_dir.chmod(0o500)
try:
    check("a copy that can't be written changes nothing else", alarm.keep_copy({"alarms": {}}, T0, "boot-x") is not None)
finally:
    _keep_dir.chmod(0o700)
alarm.KEEP = _keep_dir / "alarm.json"


# With the mail Worker set up, an alarm goes there (free); when it fails,
# Resend carries it (Oct 12 2026).
class _R:
    def read(self):
        return b"{}"

def _send_with(worker_fails: bool):
    sent = []
    def _open(req, timeout=None):
        sent.append(req.full_url)
        if worker_fails and req.full_url.startswith("https://mail.example"):
            raise alarm.urllib.error.URLError("down")
        return _R()
    envs = {str(alarm.OWNER_MAIL): {"OWNER_MAIL_URL": "https://mail.example/owner", "OWNER_MAIL_KEY": "k"},
            str(alarm.APP_ENV): {"RESEND_API_KEY": "re_test"},
            str(alarm.CONFIG): {"ALERT_TO": "owner@example.com"}}
    real_open, real_env, real_dry = alarm.urllib.request.urlopen, alarm.read_env, alarm.DRY_RUN
    alarm.urllib.request.urlopen = _open
    alarm.read_env = lambda path: envs.get(str(path), {})
    alarm.DRY_RUN = False
    try:
        ok = _real_send("subject", "text")
    finally:
        alarm.urllib.request.urlopen, alarm.read_env, alarm.DRY_RUN = real_open, real_env, real_dry
    return ok, sent

_ok, _sent = _send_with(worker_fails=False)
check("with the Worker set up, an alarm goes there and not to Resend", _ok and _sent == ["https://mail.example/owner"], str(_sent))
_ok, _sent = _send_with(worker_fails=True)
check("when the Worker fails, Resend carries the alarm",
      _ok and _sent == ["https://mail.example/owner", "https://api.resend.com/emails"], str(_sent))

# Nov 23 2026: one failure of the daily ingest health check sent 5 emails (a start, three 6-hour reminders, a
# clear), and none said why it failed. The email carries the job's own failure lines and what to do; a timed job's
# reminder goes only when a newer run has failed again; and disk and memory are printed only for their own alarms.
JOURNAL = "\n".join([
    "Starting permtracker-cron@ingest-health.service - PERM Tracker job ingest-health...",
    "datasets registered : 312",
    "daily-decisions        2026-07-01    145d    135d  STALE",
    "FAIL: perm_docs quarter_report is 50 hours old",
    "RUNS BROKEN: 1",
    "  ingest_case_status_direct.py: last run finished 'failed' - died in the tail",
    "permtracker-cron@ingest-health.service: Main process exited, code=exited, status=1/FAILURE",
    "permtracker-cron@ingest-health.service: Failed with result 'exit-code'.",
    "Failed to start permtracker-cron@ingest-health.service - PERM Tracker job ingest-health.",
])
why = alarm.failure_lines(JOURNAL)
check("the reason is the job's own FAIL, BROKEN and failed lines, never systemd's",
      why == ["FAIL: perm_docs quarter_report is 50 hours old", "RUNS BROKEN: 1",
              "ingest_case_status_direct.py: last run finished 'failed' - died in the tail"], str(why))
check("a journal with no such line gives its last lines instead",
      alarm.failure_lines("one\ntwo\nthree\nfour\nunit.service: Failed with result 'exit-code'.") == ["two", "three", "four"],
      str(alarm.failure_lines("one\ntwo\nthree\nfour\nunit.service: Failed with result 'exit-code'.")))
check("an empty journal gives nothing", alarm.failure_lines("") == [])

# Nov 24 2026: the community-sheets alarm said why with "recorded failed for ingest_community_sheets.py (verified)"
# twice, the run's own bookkeeping line, while the line that said why ("::error::... Refused: the sheet's columns
# changed") matched none of the words. The reason comes first now, and the bookkeeping only when nothing else says so.
SHEETS = """San Fernando Filers: 131 cases (56 approved), 0 empty rows skipped
::error::I-485 Status Update Sheet: Refused: the sheet's columns changed: tab 'Feb 26' has no receipt_date column in ['1', 'Case Duration']
NVC case dates (r/NationalVisaCenter): 310 cases (0 approved), 58 empty rows skipped
recorded failed for ingest_community_sheets.py (verified)
permtracker-uscis@community-sheets.service: Main process exited, code=exited, status=1/FAILURE"""
sheets_why = alarm.failure_lines(SHEETS)
check("a refusal flagged ::error:: is the reason, without the marker",
      sheets_why == ["I-485 Status Update Sheet: Refused: the sheet's columns changed: tab 'Feb 26' has no receipt_date column in ['1', 'Case Duration']"],
      str(sheets_why))
check("an ::error:: line with no other verdict word is still the reason",
      alarm.failure_lines("read 4 files\n::error::only 3 tests found; the glob is wrong\nrecorded failed for x.py (verified)")
      == ["only 3 tests found; the glob is wrong"],
      str(alarm.failure_lines("read 4 files\n::error::only 3 tests found; the glob is wrong\nrecorded failed for x.py (verified)")))
check("the bookkeeping line still says something when it's all there is",
      alarm.failure_lines("loaded 3 files\nrecorded failed for x.py (verified)") == ["recorded failed for x.py (verified)"],
      str(alarm.failure_lines("loaded 3 files\nrecorded failed for x.py (verified)")))

UNIT = "unit:permtracker-cron@ingest-health"
_, text = alarm.compose([(UNIT, "start", "permtracker-cron@ingest-health.service failed")], healthy(), 0.1, [], T0,
                        why={UNIT: why})
check("a unit's email says why, from its journal", "FAIL: perm_docs quarter_report is 50 hours old" in text, text)
check("...and what to do", "journalctl -u permtracker-cron@ingest-health -n 50" in text, text)
check("...and prints no disk or memory line", "Disk:" not in text and "Memory:" not in text, text)
_, text = alarm.compose([("disk", "start", "20.0 GB free")], healthy(disk_free_gb=20.0), 3.5, [], T0)
check("a disk alarm prints the disk and not the memory", "Disk: 20.0 GB free" in text and "Memory:" not in text, text)
check("...and what to do", alarm.TODO["disk"] in text, text)
_, text = alarm.compose([("memory", "start", "300 MB available")], healthy(mem_available_mb=300), None, [], T0)
check("a memory alarm prints the memory and not the disk", "Memory: 300 MB available" in text and "Disk:" not in text,
      text)

on = {UNIT: "permtracker-cron@ingest-health.service failed"}
mail, st = alarm.plan(on, {}, T0, runs={UNIT: "111"})
check("a timed job's failure emails at once", [(k, kind) for k, kind, _ in mail] == [(UNIT, "start")], str(mail))
mail, st = alarm.plan(on, st, T0 + alarm.REMIND_S, runs={UNIT: "111"})
check("...and not again after six hours while no newer run has failed", mail == [], str(mail))
mail, st = alarm.plan(on, st, T0 + 2 * alarm.REMIND_S, runs={UNIT: "222"})
check("...but again once a newer run has failed", [(k, kind) for k, kind, _ in mail] == [(UNIT, "still")], str(mail))
mail, st = alarm.plan(on, st, T0 + 2 * alarm.REMIND_S + 300, runs={UNIT: "333"})
check("...and never sooner than six hours after the last", mail == [], str(mail))
mail, st = alarm.plan({}, st, T0 + 3 * alarm.REMIND_S, runs={})
check("...and once when it clears", [(k, kind) for k, kind, _ in mail] == [(UNIT, "clear")], str(mail))

# Where each alarm goes is its kind in the routing list (scripts/data/alert_routes.json). A timed job's first failed
# run waits for the morning report; its second in a row goes by email and phone, with the job's own failure lines.
_d3 = _tf.mkdtemp()
alarm.RUN = pathlib.Path(_d3)
alarm.STATE = alarm.RUN / "alarm.json"
_mails: list[tuple[str, str]] = []
alarm.send = lambda subject, text: _mails.append((subject, text)) or True
_asked: list[str] = []
alarm.read_journal = lambda unit: _asked.append(unit) or JOURNAL
_job = "permtracker-cron@ingest-health.service"
_JKEY = "unit:permtracker-cron@ingest-health"
_clock = [T0]
_real_time = alarm.time
alarm.time = type("_FakeTime", (), {"time": staticmethod(lambda: _clock[0])})
alarm.snapshot = lambda now: healthy(failed_units=[_job], stopped_units=[],
                                     unit_info={_job: {"state": "failed", "type": "oneshot", "start": "111"}})
alarm.main()
_saved = alarm.json.loads(alarm.STATE.read_text())
check("a timed job's first failed run emails nothing", _mails == [] and _asked == [], str(_mails))
check("...and is kept as a job-once event for the morning report",
      [(e["key"], e["route"]) for e in _saved.get("events", [])] == [(_JKEY, "alarm.job-once")], str(_saved.get("events")))
# Dec 11 2026, 2:44 to 3:05 PM EST: DOL's site answered 503 for 20 minutes. Two jobs that run every 5 and 15 minutes
# failed two runs in a row inside it and each pushed a start and a clear. A job pages once it has failed two runs in a
# row AND has been failing for 30 minutes; a daily job's second failure is a day on, so it pages at once as before.
_clock[0] = T0 + 600
alarm.snapshot = lambda now: healthy(failed_units=[_job], stopped_units=[],
                                     unit_info={_job: {"state": "failed", "type": "oneshot", "start": "222"}})
alarm.main()
check("a second failed run ten minutes after the first emails nothing yet", _mails == [] and _asked == [],
      str(_mails))
_clock[0] = T0 + alarm.JOB_FAIL_MIN_S + 60
alarm.main()
check("its failing past 30 minutes reads the journal and emails why",
      _asked == [_job] and len(_mails) == 1 and "RUNS BROKEN: 1" in _mails[0][1], str((_asked, _mails[-1:])))
_saved = alarm.json.loads(alarm.STATE.read_text())
check("...as a job-twice event, the first one over",
      [(e["route"], "over" in e) for e in _saved["events"]] == [("alarm.job-once", True), ("alarm.job-twice", False)],
      str(_saved["events"]))
alarm.time = _real_time
_runs = alarm.job_runs(None, {_job: {"state": "failed", "type": "oneshot", "start": "1"}}, T0)
_runs = alarm.job_runs(_runs, {_job: {"state": "failed", "type": "oneshot", "start": "2"}}, T0 + 300)
_runs = alarm.job_runs(_runs, {_job: {"state": "failed", "type": "oneshot", "start": "3"}}, T0 + 600)
_ji = {_job: {"type": "oneshot"}}
check("three failed runs of a 5-minute job in 10 minutes are still one failure's worth",
      alarm.route_of(_JKEY, _ji, _runs, T0 + 600) == "alarm.job-once" and alarm.push_level(_JKEY, _ji, _runs, T0 + 600) is None,
      str(_runs))
check("...and the streak keeps the time of its first failed run", _runs[_job].get("first") == T0, str(_runs))
check("...until it has failed for 30 minutes",
      alarm.route_of(_JKEY, _ji, _runs, T0 + alarm.JOB_FAIL_MIN_S) == "alarm.job-twice"
      and alarm.push_level(_JKEY, _ji, _runs, T0 + alarm.JOB_FAIL_MIN_S) == "high")
_daily = alarm.job_runs(None, {_job: {"state": "failed", "type": "oneshot", "start": "1"}}, T0)
_daily = alarm.job_runs(_daily, {_job: {"state": "failed", "type": "oneshot", "start": "2"}}, T0 + 86_400)
check("a daily job's second failure in a row pages at once", alarm.route_of(_JKEY, _ji, _daily, T0 + 86_400) == "alarm.job-twice")
_fine = alarm.job_runs(_runs, {_job: {"state": "inactive", "result": "success", "type": "oneshot", "start": "4"}}, T0 + 900)
_fresh = alarm.job_runs(_fine, {_job: {"state": "failed", "type": "oneshot", "start": "5"}}, T0 + 1200)
check("a run that passes starts the clock again", _fresh[_job]["first"] == T0 + 1200, str(_fresh))
_idle = {_job: {"state": "inactive", "result": "success", "type": "oneshot", "start": "0"}}
_booted = alarm.job_runs(alarm.job_runs(None, {_job: {"state": "failed", "type": "oneshot", "start": "9"}}, T0), _idle, T0 + 70_000)
check("a restart of the server isn't a run that passed", _booted.get(_job, {}).get("fails") == 1, str(_booted))
check("...so the next day's failure is the second in a row",
      alarm.job_runs(_booted, {_job: {"state": "failed", "type": "oneshot", "start": "4"}}, T0 + 86_400)[_job]["fails"] == 2)
_ev = [{"at": T0, "key": _JKEY, "route": "alarm.job-once", "run": "9"}]
check("...and the failed run isn't over while nothing has run since",
      "over" not in alarm.record_events(_ev, {}, {}, {_JKEY: "9"}, T0 + 70_000)[0])
check("...it's over once a run has passed", alarm.record_events(_ev, {}, {}, {}, T0 + 80_000)[0].get("over") == T0 + 80_000)
_legacy = {_job: {"start": "2", "fails": 2}}
check("a streak recorded before this rule (no first time) keeps the old two-in-a-row rule",
      alarm.route_of(_JKEY, _ji, _legacy, T0) == "alarm.job-twice")

# Every kind the alarm can raise is in the list, so none goes by the "unlisted, so loud" fallback.
_info = {"a.service": {"type": "oneshot"}, "b.service": {"type": "notify"}}
_kinds = {alarm.route_of(k, {}, {}) for k in alarm.ROUTE_OF} | {
    alarm.route_of("unit:a", _info, {}), alarm.route_of("unit:a", _info, {"a.service": {"fails": 2}}),
    alarm.route_of("unit:b", _info, {}), alarm.route_of("unit:c", {}, {})}
check("every alarm's kind is in the routing list", alarm.ROUTES.ok and all(alarm.ROUTES.get(k) for k in _kinds),
      str(sorted(k for k in _kinds if not alarm.ROUTES.get(k))))
check("a unit whose type systemd doesn't report is a service", alarm.route_of("unit:c", {}, {}) == "alarm.service")
check("every alarm's title and clear words cover its key", set(alarm.ROUTE_OF) <= set(alarm.TITLES) & set(alarm.CLEARED))

# What the email deals with: a kind sent at once, or one already emailed (so its clear still goes).
_routes = {"disk": "alarm.disk", _JKEY: "alarm.job-once"}
_on = {"disk": "20 GB free", _JKEY: "x failed"}
check("a job's single failure stays out of the email", alarm.mailable(_on, _routes, {}) == {"disk": "20 GB free"})
check("an alarm already emailed stays in it while on", _JKEY in alarm.mailable(_on, _routes, {"alarms": {_JKEY: {}}}))
mail, st = alarm.plan({"disk": "20 GB free"}, {}, T0, remind={"disk": None})
mail, st = alarm.plan({"disk": "20 GB free"}, st, T0 + 3 * alarm.REMIND_S, remind={"disk": None})
check("a kind the list gives no reminder sends none", mail == [], str(mail))

# A job held on after a run that passed is its event ending, never a new one-failure event.
_ev = alarm.record_events(None, {_JKEY: "x failed"}, {_JKEY: "alarm.job-once"}, {_JKEY: "111"}, T0)
_ev = alarm.record_events(_ev, {_JKEY: "x failed"}, {_JKEY: "alarm.job-once"}, {}, T0 + 600)
check("a job that passed after one failure is one event, over", [("over" in e) for e in _ev] == [True], str(_ev))
_ev = alarm.record_events(_ev, {}, {}, {}, T0 + 25 * 3600)
check("events are kept a day", _ev == [], str(_ev))

# A list that can't be read never silences an alarm: everything is emailed, the pushes keep their old rule.
_real_routes = alarm.ROUTES
alarm.ROUTES = alarm.alert_routes.load("/nonexistent/alert_routes.json")
try:
    check("an unread list emails a job's single failure", _JKEY in alarm.mailable(_on, _routes, {}))
    _uinfo = {_job: {"type": "oneshot"}, "permtracker-web@1.service": {"type": "notify"}}
    check("...and pushes as before the list",
          alarm.push_level(_JKEY, _uinfo, {}) is None and alarm.push_level("unit:permtracker-web@1", _uinfo, {}) == "urgent"
          and alarm.push_level("disk", _uinfo, {}) == "high")
    _, text = alarm.compose([("disk", "start", "20 GB free")], healthy(disk_free_gb=20.0), None, [], T0)
    check("...and the email says why", "The routing list couldn't be used" in text, text[-400:])
finally:
    alarm.ROUTES = _real_routes

# A failed job is started once more by itself, then once for each release that goes live after that try.
def job(start: float, end: float, state: str = "failed", **over) -> dict:
    return {"type": "oneshot", "state": state, "start": str(int(start * 1e6)), "end": str(int(end * 1e6)), **over}


_noon = 1_791_561_600.0  # 12:00 PM EDT
_night = _noon - 10 * 3600  # 2:00 AM EDT
_short, _long = job(1000, 1100), job(1000, 1000 + 25 * 60)
_up = 1100 + alarm.RETRY_AFTER_S
check("a failed job is due a second try ten minutes after it ended", alarm.retries_due({JOB: _short}, None, "r1", _noon, _up) == [JOB])
check("...and not sooner", alarm.retries_due({JOB: _short}, None, "r1", _noon, _up - 1) == [])
_tried = {JOB: {"start": _short["start"], "release": "r1"}}
check("...and once only while the same release is live", alarm.retries_due({JOB: job(2000, 2100)}, _tried, "r1", _noon, 9000) == [])
check("...then again once another release is", alarm.retries_due({JOB: job(2000, 2100)}, _tried, "r2", _noon, 9000) == [JOB])
check("an unreadable release never counts as another one", alarm.retries_due({JOB: job(2000, 2100)}, _tried, None, _noon, 9000) == [])
check("a long job waits for the night", alarm.retries_due({JOB: _long}, None, "r1", _noon, 9000) == []
      and alarm.retries_due({JOB: _long}, None, "r1", _night, 9000) == [JOB])
check("the two evening jobs that end before the night's loads are never started beside them", alarm.RETRY_NEVER
      and alarm.retries_due({u: _long for u in alarm.RETRY_NEVER}, None, "r1", _night, 9000) == []
      and all((HERE / "systemd" / u.replace(".service", ".timer")).exists() for u in alarm.RETRY_NEVER))
check("a job that ran well, a service, and a job that only starts others are left alone", alarm.retries_due(
    {JOB: job(1000, 1100, "inactive"), "permtracker-uscis@x.service": job(1000, 1100, type="notify"),
     "permtracker-cron@dispatch-convex-backup.service": _short, "permtracker-backup.service": _short}, None, "r1", _noon, 9000) == [])
check("a job that has run well since is forgotten", alarm.keep_tries(_tried, {JOB: job(3000, 3100, "inactive")}) == {}
      and alarm.keep_tries(_tried, {JOB: job(3000, 3100, "activating")}) == _tried)
_first = alarm.job_runs(None, {JOB: _short}, T0)
_again = alarm.job_runs(_first, {JOB: job(2000, 2100)}, T0 + 900, _tried)
check("the try it started adds nothing to the count that pages", _again[JOB]["fails"] == 1, str(_again))
check("...and the next run of its own does", alarm.job_runs(_again, {JOB: job(4000, 4100)}, T0 + 90000, _tried)[JOB]["fails"] == 2)

sys.exit(1 if failures else 0)
