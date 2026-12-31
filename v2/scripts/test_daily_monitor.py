#!/usr/bin/env python3
"""daily_monitor.py: the pure parts, and the one rule that keeps it safe in a
public repository (stdout carries status words, never a figure).

    python3 scripts/test_daily_monitor.py
"""
from __future__ import annotations

import contextlib
import datetime as dt
import io
import json
import pathlib
import re
import os
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import daily_monitor as dm  # noqa: E402

FAILS: list[str] = []



def says(sec: dict) -> list[str]:
    """Everything a section says: its summary, then its lines (the lead warning
    is the summary and isn't repeated under it)."""
    return [sec["summary"], *sec["lines"]]

def check(ok: bool, msg: str, detail: str = "") -> None:
    print(("PASS " if ok else "FAIL ") + msg + ("" if ok or not detail else f"\n    {detail[:600]}"))
    if not ok:
        FAILS.append(msg)



def ga_section_reads_the_day() -> None:
    """Google Analytics: yesterday against the days before, then channels, countries, devices, pages and key events,
    from the doc ga4_pull.py builds out of a recorded answer (made-up figures). It warns only when the pull stopped,
    never on traffic."""
    import ga4_pull  # noqa: PLC0415 - the doc's own builder, so the report reads what the pull writes

    recorded = {k: v for k, v in json.loads((HERE / "fixtures" / "ga4_run_report.json").read_text()).items()
                if not k.startswith("_")}
    doc = ga4_pull.build_doc("2026-12-20", recorded)
    now = doc["computedAt"] + 3_600_000
    v = dm.ga_verdict(doc, now)
    check(v["status"] == "ok" and v["key"] == "ga" and v["title"] == "Google Analytics (GA4)", "ga: a fresh day is OK", str(v))
    # 168 people against (100 + ... + 160) / 7 = 130, 210 sessions against 150, 330 views against 360.
    check(v["summary"] == "Sunday, Dec 20: 168 people (up 29% on the week's daily average, 130), 210 sessions (up 40% "
          "on 150) and 330 page views (down 8% on 360).", "ga: the day against the week's daily average, up or down",
          v["summary"])
    check(v["lines"] == [
        "120 new people; 60% of sessions engaged; 45 seconds of engagement per person (the days before: 53% engaged, "
        "40 seconds).",
        "Channels: Organic Search 150 sessions, Direct 40, Referral 15, Unassigned 5.",
        "Countries: United States 90 people, India 40, Canada 12, Germany 6.",
        "Devices: mobile 100 people, desktop 60, tablet 8.",
        "Most viewed: /, 120 views by 90 people",
        "Most viewed: /perm-processing-time, 80 views by 60 people",
        "Most viewed: /perm-case-status, 50 views by 40 people",
        "Key events: sign_up 3."], "ga: engagement, channels, countries, devices, pages and key events", str(v["lines"]))

    quiet = {**doc, "keyEvents": [], "yesterday": {**doc["yesterday"], "activeUsers": 13, "sessions": 15,
                                                   "screenPageViews": 36}}
    v = dm.ga_verdict(quiet, now)
    check(v["status"] == "ok" and "down 90% on the week's daily average" in v["summary"]
          and not any(l.startswith("Key events") for l in v["lines"]),
          "ga: a day down 90% is said, never warned; no key events, no line", str(v))
    short = {**doc, "week": {**doc["week"], "daysWithData": 3, "activeUsers": 390, "sessions": 450, "screenPageViews": 1080}}
    check("on the daily average of the 3 days before, 130" in dm.ga_verdict(short, now)["summary"],
          "ga: fewer than seven days before are named as such", dm.ga_verdict(short, now)["summary"])
    first = {**doc, "week": {**doc["week"], "daysWithData": 0}}
    check(dm.ga_verdict(first, now)["summary"] == "Sunday, Dec 20: 168 people, 210 sessions and 330 page views.",
          "ga: no days before, no comparison", dm.ga_verdict(first, now)["summary"])
    odd = {**doc, "timeZone": "America/Los_Angeles", "thresholded": True}
    lines = dm.ga_verdict(odd, now)["lines"]
    check(any("GA4 counts its days in America/Los_Angeles" in l for l in lines) and any("thresholding" in l for l in lines),
          "ga: a property on another clock, and held-back rows, are said", str(lines))
    check(not any("America/" in l or "thresholding" in l for l in dm.ga_verdict(doc, now)["lines"]),
          "ga: an Eastern property with every row says neither")

    v = dm.ga_verdict(None, now)
    check(v["status"] == "warn" and "hasn't written yet" in v["summary"] and v["lines"] == [], "ga: no doc warns", str(v))
    v = dm.ga_verdict(None, now, "the days report: HTTP 403: User does not have sufficient permissions")
    check(v["status"] == "warn" and v["lines"] == ["Its newest run failed: the days report: HTTP 403: User does not "
                                                   "have sufficient permissions"],
          "ga: no doc, and the newest run's failure is named", str(v))
    old = doc["computedAt"] + 2 * 24 * 3_600_000 + 3_600_000
    v = dm.ga_verdict(doc, old, "GA4 had no figures for 2026-12-21")
    check(v["status"] == "warn" and v["summary"].startswith("The GA4 pull last wrote 49 hours ago")
          and v["lines"] == ["Its newest run failed: GA4 had no figures for 2026-12-21"],
          "ga: a doc over two days old warns, with why", str(v))
    check(dm.ga_verdict(doc, doc["computedAt"] + 47 * 3_600_000)["status"] == "ok", "ga: a day late is still OK")

    real = dm.guarded
    try:
        dm.guarded = lambda key, title, fn, *args: {"key": key, "fn": fn}
        keys = [(s["key"], s["fn"]) for s in dm.build(dt.datetime(2026, 12, 21, 12, tzinfo=dt.timezone.utc))["sections"]]
    finally:
        dm.guarded = real
    names = [k for k, _ in keys]
    check(("ga", dm.ga_section) in keys and names.index("ga") == names.index("gscfeeds") + 1,
          "ga: the report carries the section, after Google's index and sitemaps", str(names))
    check(("kpi", dm.kpi_section) in keys, "kpi: the report carries the nine figures", str(names))
    now = 1_798_160_000_000
    held = lambda **page: {"checkedAt": now - 3_600_000, "lists": 116, "stale": [], "feeds": [  # noqa: E731
        {"url": "https://permtracker.app/sitemaps/pages.xml", "readDaysAgo": 1, "addresses": 7604, "handedBack": False, **page}]}
    ok, late, never = (dm.gsc_feeds_verdict(held(**p), now) for p in ({}, {"readDaysAgo": 51}, {"readDaysAgo": None}))
    check(ok["status"] == "ok" and "7,604" in ok["summary"], "sitemaps: a list read yesterday is ok", str(ok))
    check(late["status"] == "warn" and "/sitemaps/pages.xml" in late["summary"] and never["status"] == "warn",
          "sitemaps: a list unread for weeks, or never read, warns", str(late))
    check(dm.gsc_feeds_verdict(None, now)["status"] == "warn" and dm.gsc_feeds_verdict({**held(), "checkedAt": 0}, now)["status"] == "warn",
          "sitemaps: no check, or an old one, warns")


def page_checks_never_read_a_missing_check_as_a_pass() -> None:
    """The live-page checks: all passing is ok, findings warn, a broken browser
    flow or a check that didn't run fails, and no results at all fails."""
    now = 1_761_400_000_000
    def doc(*checks, age_h=0.5):
        return {"base": "https://permtracker.app", "checkedAt": now - int(age_h * 3_600_000), "checks": list(checks)}
    ok = {"key": "glued", "title": "Words run together", "ok": True, "exit": 0, "seconds": 9, "tail": []}
    bad = {"key": "headings", "title": "Headings", "ok": False, "exit": 1, "seconds": 9, "tail": ["/layoffs: 2 h1"]}
    flows = {"key": "flows", "title": "Browser flows (Playwright)", "ok": False, "exit": 1, "seconds": 9, "tail": ["1 failed"]}
    slow = {"key": "axe", "title": "Accessibility (axe, WCAG AA)", "ok": False, "exit": -1, "seconds": 900, "tail": []}
    v = dm.page_checks_verdict(doc(ok), now)
    check(v["status"] == "ok" and "words run together" in v["summary"], "page checks: all passing is ok, named", str(v))
    v = dm.page_checks_verdict(doc(ok, bad), now)
    check(v["status"] == "warn" and any("/layoffs: 2 h1" in l for l in says(v)), "page checks: a finding warns and says what", str(v))
    check(dm.page_checks_verdict(doc(ok, flows), now)["status"] == "fail", "page checks: a broken browser flow fails")
    named = {**flows, "tail": ["17 passed (2.1m)"],
             "findings": ["1) [chromium] › public-flows.spec.ts:18:1 › the case lookup answers", "Error: expect(locator).toBeVisible() failed"]}
    v = dm.page_checks_verdict(doc(ok, named), now)
    check(any("the case lookup answers" in l and "Error: expect" in l for l in says(v)) and not any("17 passed" in l for l in says(v)),
          "page checks: a failed flow names the test and its error, not the passing count", str(v))
    check(dm.page_checks_verdict(doc(ok, slow), now)["status"] == "fail", "page checks: a check that timed out fails")
    near = {**ok, "warns": ["warn: /x: 1.40 MB"], "report_warns": True}
    v = dm.page_checks_verdict(doc(near), now)
    check(v["status"] == "warn" and "/x: 1.40 MB" in str(v), "page checks: a page near its weight budget is a warning")
    check(dm.page_checks_verdict(None, now)["status"] == "fail", "page checks: no results fail")
    check(dm.page_checks_verdict(doc(), now)["status"] == "fail", "page checks: results with no checks fail")
    check(dm.page_checks_verdict(doc(ok, age_h=9), now)["status"] == "fail", "page checks: yesterday's results fail")


def sentry_names_issues_that_came_back() -> None:
    """An issue resolved earlier that fires again keeps its old first-seen day,
    so a read of new issues alone never lists it (Oct 31 2026)."""
    new = [{"id": "1", "shortId": "JS-5X", "title": "TypeError: x is undefined", "count": "3"}]
    back = [{"id": "2", "shortId": "JS-4T", "title": "turso query deadline", "count": "12"}]
    v = dm.sentry_verdict(new, back)
    check(v["status"] == "warn" and "1 resolved earlier and seen again" in v["summary"]
          and any(l.startswith("Seen again, JS-4T") for l in says(v)), "sentry: an issue that came back is named as seen again", str(v))
    v = dm.sentry_verdict([], back)
    check(v["status"] == "warn", "sentry: an issue that came back warns on its own", str(v))
    check(dm.sentry_verdict([], [])["status"] == "ok", "sentry: nothing new and nothing back is ok")
    v = dm.sentry_verdict([], [], [{"shortId": "JS-9Z", "title": "no database", "count": "3", "lastSeen": "2026-12-25"}])
    check(v["status"] == "ok" and any("kept its old copy, JS-9Z" in l for l in says(v)),
          "sentry: a page that failed to redraw is a line of the report", str(v))


def security_section_says_what_is_open() -> None:
    """Every open code-scanning alert is untriaged, a severe Dependabot alert
    fails, update pull requests are lines, and an unread list is never a zero."""
    now = dt.datetime(2026, 10, 24, 12, tzinfo=dt.timezone.utc)
    alert = {"number": 457, "rule": {"id": "js/double-escaping", "security_severity_level": "high"},
             "most_recent_instance": {"location": {"path": "v2/convex/lib/ownerWorker.ts", "start_line": 29}}}
    note = {"number": 451, "rule": {"id": "unsafe-formatstring", "severity": "note"}}
    pr = {"number": 63, "title": "chore(deps): Bump the production-dependencies group", "created_at": "2026-10-20T09:00:00Z",
          "user": {"login": "dependabot[bot]"}}
    clean = dm.security_verdict([], [], [], now)
    check(clean["status"] == "ok" and clean["summary"] == "no open code-scanning or Dependabot alerts",
          f"nothing open reads ok ({clean['summary']})")
    open_ = dm.security_verdict([alert, note], [], [pr], now)
    check(open_["status"] == "warn" and "2 code-scanning alerts open (1 high, 1 note)" in open_["summary"]
          and any("ownerWorker.ts:29" in ln for ln in open_["lines"]), f"open alerts warn and are named ({open_})")
    check(any("waiting for a decision, the oldest 4 days" in ln for ln in open_["lines"]),
          "an update pull request is a line with its age")
    waiting = dm.security_verdict([], [], [pr], now)
    check(waiting["status"] == "ok" and "1 update pull request waiting" in waiting["summary"],
          "update pull requests alone don't warn")
    # By what can be done today: the workspace's seven-day wait for a new release decides between a warning and a fail.
    dep = {"security_advisory": {"severity": "high", "ghsa_id": "GHSA-1111-2222-3333"}, "dependency": {"package": {"name": "next"}},
           "security_vulnerability": {"first_patched_version": {"identifier": "16.5.1"}}}
    def judged_at(published_on: str | None, alerts=(dep,)):
        out = None if published_on is None else dt.datetime.fromisoformat(published_on + "T12:00:00+00:00")
        return dm.security_verdict([], list(alerts), [], now, published=lambda module, version: out)
    check(dm.release_wait() == dt.timedelta(days=7), "the wait is the workspace file's minimumReleaseAge")
    waiting_fix = judged_at("2026-10-23")
    check(waiting_fix["status"] == "warn" and "next 16.5.1 can go in Fri Oct 30" in waiting_fix["summary"],
          f"a fix inside the wait warns and names the day ({waiting_fix['summary']})")
    due = judged_at("2026-10-01")
    check(due["status"] == "fail" and "could have gone in since Thu Oct 8" in due["summary"],
          f"a fix that could have gone in fails ({due['summary']})")
    check(judged_at(None)["status"] == "warn", "an unread publish day warns, never passes")
    unfixed = judged_at("2026-10-01", [dep | {"security_vulnerability": {"first_patched_version": None}}])
    check(unfixed["status"] == "warn" and "no fixed version published" in unfixed["summary"], "no fix published warns")
    low = {"security_advisory": {"severity": "low"}, "dependency": {"package": {"name": "braces"}}}
    check(dm.security_verdict([], [low], [], now)["status"] == "warn", "a low Dependabot alert warns")
    # An alert for an advisory accepted on purpose is a line until its date, then warns again.
    gid = next(iter(dm.ACCEPTED_ADVISORIES))
    held = {"security_advisory": {"severity": "moderate", "ghsa_id": gid}, "dependency": {"package": {"name": "glob"}}}
    inside = dm.security_verdict([], [held], [], dt.datetime(2026, 10, 1, 12, tzinfo=dt.timezone.utc))
    check(inside["status"] == "ok" and any(gid in ln and "accepted until" in ln for ln in inside["lines"]),
          f"an accepted advisory's alert is a line inside its date ({inside})")
    past = dm.security_verdict([], [held], [], dt.datetime(2099, 1, 1, tzinfo=dt.timezone.utc))
    check(past["status"] == "warn", "the same alert warns once its date has passed")
    unread = dm.security_verdict("HTTP 403", [], [], now)
    check(unread["status"] == "warn" and "couldn't be read (HTTP 403)" in unread["summary"],
          "a list the token can't read warns, never reads as zero")
    yml = (HERE.parent.parent / ".github" / "workflows" / "daily-monitor.yml").read_text()
    check("security-events: read" in yml and "vulnerability-alerts: read" in yml,
          "the workflow grants the permissions the section reads with")
    src = (HERE / "daily_monitor.py").read_text()
    check('guarded("security"' in src, "the section is in the report")

def audit_findings_are_sorted() -> None:
    """pnpm audit's findings: a critical or high one in what the site ships fails, a moderate one warns, one in
    the test and build tools alone is a line, an accepted one is a line until its date, and an audit that didn't
    run warns. Fixtures in pnpm's own JSON shape, so no network is needed."""
    now = dt.datetime(2026, 10, 24, 12, tzinfo=dt.timezone.utc)
    def doc(*advisories: tuple[str, str, str]) -> str:
        return json.dumps({"actions": [], "metadata": {}, "advisories": {
            str(i): {"github_advisory_id": gid, "severity": sev, "module_name": mod, "patched_versions": ">=9.0.0"}
            for i, (gid, sev, mod) in enumerate(advisories)}})
    def long_out(module: str, version: str) -> dt.datetime:
        return dt.datetime(2026, 10, 1, tzinfo=dt.timezone.utc)
    crit = ("GHSA-mchm-gjx6-7h55", "critical", "@sentry/nextjs")
    mod = ("GHSA-aaaa-bbbb-cccc", "moderate", "dompurify")
    dev = ("GHSA-f2ph-cmg5-wxc8", "critical", "storybook")
    clean = {"prod": dm.audit_findings(doc()), "full": dm.audit_findings(doc())}
    sec = dm.security_verdict([], [], [], now, clean)
    check(sec["status"] == "ok" and sec["summary"].endswith("pnpm audit finds nothing"), f"a clean audit reads ok ({sec['summary']})")
    # A day with another warning (an open scanning alert) still says the audit ran clean (Oct 25 2026: the
    # morning report had no audit line because the summary went to the warning).
    alert = [{"number": 494, "rule": {"id": "x", "security_severity_level": "medium"}}]
    sec = dm.security_verdict(alert, [], [], now, clean)
    check(sec["status"] == "warn" and "pnpm audit: nothing found." in sec["lines"],
          f"a clean audit is a line on a day with another warning ({sec['lines']})")
    shipped = {"prod": dm.audit_findings(doc(crit)), "full": dm.audit_findings(doc(crit, dev))}
    sec = dm.security_verdict([], [], [], now, shipped, long_out)
    check(sec["status"] == "fail" and "@sentry/nextjs 9.0.0" in sec["summary"] and "critical GHSA-mchm-gjx6-7h55" in sec["summary"],
          f"a critical advisory in what the site ships fails and is named ({sec['summary']})")
    check(any("test and build tools only: storybook critical" in ln for ln in sec["lines"]),
          "an advisory only the tools reach is its own line")
    tools = {"prod": dm.audit_findings(doc()), "full": dm.audit_findings(doc(dev))}
    sec = dm.security_verdict([], [], [], now, tools)
    check(sec["status"] == "ok" and "nothing in what the site ships" in sec["summary"],
          f"tools alone don't warn, and the summary says so ({sec['summary']})")
    moderate = {"prod": dm.audit_findings(doc(mod)), "full": dm.audit_findings(doc(mod))}
    check(dm.security_verdict([], [], [], now, moderate, long_out)["status"] == "fail",
          "a moderate one with a fix that could have gone in fails too: the age of the fix decides, not the severity")
    dm.ACCEPTED_ADVISORIES["GHSA-mchm-gjx6-7h55"] = ("not reachable here", "2026-11-01")
    try:
        sec = dm.security_verdict([], [], [], now, shipped)
        check(sec["status"] == "ok" and any("accepted until 2026-11-01" in ln for ln in sec["lines"]),
              f"an accepted advisory is a line, never a failure ({sec['status']})")
        dm.ACCEPTED_ADVISORIES["GHSA-mchm-gjx6-7h55"] = ("not reachable here", "2026-10-01")
        sec = dm.security_verdict([], [], [], now, shipped)
        check(sec["status"] == "warn" and "which has passed" in sec["summary"], "an acceptance past its date warns")
    finally:
        dm.ACCEPTED_ADVISORIES.clear()
    for broken, why in (("not json", "unreadable output"), (json.dumps({"error": {"code": "ERR_PNPM_AUDIT_BAD_RESPONSE"}}),
                                                          "ERR_PNPM_AUDIT_BAD_RESPONSE")):
        sec = dm.security_verdict([], [], [], now, {"prod": dm.audit_findings(broken), "full": dm.audit_findings(doc())})
        check(sec["status"] == "warn" and f"pnpm audit couldn't run ({why})" in sec["summary"],
              f"an audit that couldn't run warns, never reads as clean ({why})")
    yml = (HERE.parent.parent / ".github" / "workflows" / "daily-monitor.yml").read_text()
    check("pnpm/action-setup@" in yml and "actions/setup-node@" in yml, "the workflow gives the audit pnpm and Node")
    src = (HERE / "daily_monitor.py").read_text()
    check('"full": run_audit(prod=False)' in src and '"prod": run_audit(prod=True)' in src,
          "the report runs both audits")

def newsworthy_is_first_and_says_each_move() -> None:
    check(dm.newsworthy_verdict([]) is None, "newsworthy: a quiet day has no section")
    line = 'OIRA finished its review of "A rule" on Oct 23, 2026. Its decision: "Consistent with Change". Source: OIRA.'
    busy = dm.newsworthy_verdict([line])
    check(busy["status"] == "ok" and busy["summary"] == "1 move worth telling in 24 h" and busy["lines"] == [line],
          "newsworthy: each move is a line under the count", str(busy))
    import inspect  # noqa: PLC0415
    src = inspect.getsource(dm.build)
    check(src.index('guarded("newsworthy"') < src.index('guarded("health"'), "newsworthy: it is the report's first section")


def main() -> int:
    # The ranking is shared with convex/lib/dailyReportCompose.ts.
    ts = (HERE.parent / "convex" / "lib" / "dailyReportCompose.ts").read_text()
    ts_rank = dict(re.findall(r"^\s{2}(\w+): (\d),$", ts, re.M))
    check({k: int(v) for k, v in ts_rank.items()} == dm.RANK, f"RANK matches STATUS_RANK in TypeScript ({ts_rank})")
    check(dm.worst(["ok", "off"]) == "off" and dm.worst(["warn", "fail"]) == "fail" and dm.worst([]) == "ok",
          "worst() picks the worst status")

    # Page speed (bin/permtracker-perf writes perm_docs['server_perf'] hourly).
    pnow = 1_800_000_000_000
    healthy = {"computedAt": pnow - 600_000, "errors": {}, "day": {"runs": 24, "warnings": [], "failedRuns": 0},
               "pages": {"entityBuilds": {"n": 300, "p50": 0.34, "p90": 0.56}, "cached": {"n": 900, "p50": 0.016}},
               "preloads": {"share": 0.21, "requests": 30000},
               "profile": {"busyShare": 0.25, "seconds": 30, "self": [{"what": "Node (write)", "share": 0.15}],
                           "ours": [{"what": "src/lib/db/client.ts", "share": 0.02}]},
               "database": {"totalSeconds": 60.0, "top": [{"runs": 9000, "meanMs": 1.1, "sql": "SELECT slug"}]}}
    v = dm.perf_verdict(healthy, pnow)
    check(v["status"] == "ok" and "340 ms" in v["summary"], "perf: a healthy hour is OK and says the build time", str(v))
    check(any("busy 25%" in ln for ln in v["lines"]), "perf: the profile's busy share is reported", str(v["lines"]))
    served = dict(healthy, sqld={"main": {"writes_count": 1200, "wal_mb": 4.1}, "lca": {}})
    v = dm.perf_verdict(served, pnow)
    check([ln for ln in v["lines"] if "database server" in ln]
          == ["The main database server since the last reading: 1,200 writes, 4 MB in its write log."],
          "perf: each database server's hour is one line, and an empty one none", str(v["lines"]))
    check(dm.perf_verdict(None, pnow)["status"] == "warn", "perf: no readings at all is a warning")
    stale = dict(healthy, computedAt=pnow - 4 * 3_600_000)
    check(dm.perf_verdict(stale, pnow)["status"] == "fail", "perf: readings 4 hours old mean the job stopped: FAIL")
    hot = dict(healthy, day={"runs": 24, "warnings": ["src/lib/content/index.ts is under 75% of the copy's busy time."]})
    v = dm.perf_verdict(hot, pnow)
    check(v["status"] == "warn" and "index.ts" in v["summary"], "perf: a warning from any hour of the day is raised", str(v))
    # The real job keeps its time in perm_docs' computed_at column, not in the document (Oct 22 2026: the report
    # called fresh readings 497,963 hours old). Shaped like the real row: no computedAt inside.
    as_written = {k: v for k, v in healthy.items() if k != "computedAt"}
    check(dm.perf_verdict(dm.with_computed_at(as_written, str(pnow - 600_000)), pnow)["status"] == "ok",
          "perf: the time comes from the row's computed_at when the document has none")
    check(dm.with_computed_at(healthy, "1")["computedAt"] == healthy["computedAt"],
          "perf: a time inside the document wins over the column")
    check(dm.with_computed_at(as_written, None) == as_written and dm.with_computed_at(None, "5") is None,
          "perf: no column time and no document leave things as they are")
    broke = dict(healthy, errors={"profile": "the copy's inspector didn't open"})
    v = dm.perf_verdict(broke, pnow)
    check(v["status"] == "warn" and "inspector" in v["summary"], "perf: a failed reading is said, never skipped", str(v))

    # The chat's AI models (scripts/check_chat_models.py writes perm_docs['chat_models'] daily).
    def model(name, verdict, role="chat", reason="answered"):
        return {"name": name, "verdict": verdict, "role": role, "reason": reason}
    fresh = {"checkedAt": pnow - 3_600_000, "models": [model("Gemini 2.5 Flash", "ok"), model("GPT-OSS 120B", "ok"),
                                                       model("gpt-oss-20b", "ok", "summary")]}
    v = dm.chat_models_verdict(fresh, pnow)
    check(v["status"] == "ok" and "2 of 2" in v["summary"], "chat: every model answering is OK", str(v))
    check(len(v["lines"]) == 3, "chat: every model gets its line, the summarizer's included", str(v["lines"]))
    # Nov 23 2026: "2 of 2 chat models" sat over three lines, and nothing said which one wasn't a chat model.
    check(v["lines"][2].startswith("gpt-oss-20b (the conversation summarizer, outside the chat's chain): ok")
          and "(" not in v["lines"][0], "chat: a model that isn't in the chat's chain says what it does instead",
          str(v["lines"]))
    mixed = dict(fresh, models=fresh["models"] + [model("Mistral Small", "refused", reason="the account allows 0 requests a minute")])
    v = dm.chat_models_verdict(mixed, pnow)
    check(v["status"] == "warn" and "Mistral Small is refused" in v["summary"] and "0 requests" in v["summary"],
          "chat: a refused model with others answering is a warning that names it and why", str(v))
    busy = dict(fresh, models=[model("Gemini 2.5 Flash", "ok"), model("Gemini 3.8 Flash", "busy", reason="503")])
    check(dm.chat_models_verdict(busy, pnow)["status"] == "ok", "chat: a busy model is a line, never a warning")
    dead = dict(fresh, models=[model("A", "gone"), model("B", "busy"), model("s", "ok", "summary")])
    check(dm.chat_models_verdict(dead, pnow)["status"] == "fail",
          "chat: no chat model answering fails, even with the summarizer answering")
    old = dict(fresh, checkedAt=pnow - 31 * 3_600_000)
    check(dm.chat_models_verdict(old, pnow)["status"] == "fail", "chat: a check over a day old means the job stopped")
    check(dm.chat_models_verdict(None, pnow)["status"] == "warn", "chat: no check yet is a warning")

    runs = [
        {"name": "Case status (direct from DOL)", "status": "completed", "conclusion": "failure", "run_attempt": 1,
         "updated_at": "2026-09-29T08:30:00Z"},
        {"name": "Case status (direct from DOL)", "status": "completed", "conclusion": "success", "run_attempt": 2,
         "updated_at": "2026-09-29T13:30:00Z"},
        {"name": "Tests", "status": "completed", "conclusion": "cancelled", "run_attempt": 1},
        {"name": "Tests", "status": "in_progress", "conclusion": None, "run_attempt": 1},
        {"name": "Oracle build and deploy", "status": "completed", "conclusion": "success", "run_attempt": 1,
         "updated_at": "2026-09-30T09:00:00Z"},
        {"name": "Oracle build and deploy", "status": "completed", "conclusion": "failure", "run_attempt": 1,
         "updated_at": "2026-09-30T11:00:00Z"},
    ]
    by = dm.summarize_runs(runs)
    case = by["Case status (direct from DOL)"]
    check({k: case[k] for k in ("runs", "failed", "cancelled", "reruns", "running")}
          == {"runs": 2, "failed": 1, "cancelled": 0, "reruns": 1, "running": 0},
          "a failure and a re-run are both counted")
    check(dm.recovered(case), "a failure followed by a pass is recovered, so it does not rank as FAILING")
    check(not dm.recovered(by["Oracle build and deploy"]), "a pass followed by a failure is still failing")
    check(not dm.recovered(by["Tests"]), "a workflow that never failed is not 'recovered'")
    check(by["Tests"]["cancelled"] == 1 and by["Tests"]["running"] == 1, "cancelled and still-running are told apart")
    check(dm.summarize_runs([{"name": "npm_and_yarn in /v2 for next - Update #1", "status": "completed"}]) == {},
          "Dependabot version-update runs are left out")
    pr_runs = [
        {"name": "Tests", "head_branch": "main", "status": "completed", "conclusion": "success",
         "updated_at": "2026-10-24T13:00:00Z"},
        {"name": "Tests", "head_branch": "dependabot/npm_and_yarn/v2/next-16.4.1", "status": "completed",
         "conclusion": "failure", "updated_at": "2026-10-24T14:00:00Z"},
    ]
    t = dm.summarize_runs(pr_runs)["Tests"]
    check(t["failed"] == 0 and t["branch_failed"] == 1 and t["runs"] == 1 and not dm.recovered(t),
          f"a red Dependabot branch never reads as main still failing ({t})")
    # One workflow file, three titles: the name before a rename, and per-file
    # titles after it (Oct 3 2026). Grouped by the file, the old title's
    # failure is followed by the newer passes, so nothing reads still failing.
    renamed = [
        {"name": "PW and LCA disclosure ingest", "path": ".github/workflows/flag-disclosure-ingest.yml",
         "status": "completed", "conclusion": "failure", "updated_at": "2026-10-03T17:05:00Z"},
        {"name": "FLAG disclosure ingest (lca) LCA_Disclosure_Data_FY2020_Q2.xlsx",
         "path": ".github/workflows/flag-disclosure-ingest.yml",
         "status": "completed", "conclusion": "success", "updated_at": "2026-10-03T20:00:00Z"},
        {"name": "FLAG disclosure ingest (h2a) H-2A_Disclosure_Data_FY2025_Q4.xlsx",
         "path": ".github/workflows/flag-disclosure-ingest.yml",
         "status": "completed", "conclusion": "success", "updated_at": "2026-10-03T21:00:00Z"},
    ]
    names = {".github/workflows/flag-disclosure-ingest.yml": "FLAG disclosure ingest"}
    grouped = dm.summarize_runs(renamed, names)
    check(list(grouped) == ["FLAG disclosure ingest"], f"one line per workflow file, under its current name ({list(grouped)})")
    check(dm.recovered(grouped["FLAG disclosure ingest"]), "the renamed workflow's old failure reads as passed since")
    check("FLAG disclosure ingest" in dm.DATA_WORKFLOWS, "its name is the one the data-workflow list knows")
    import inspect
    # Traffic separates likely people from single-page crawler visits.
    yday = (dt.datetime.now(dm.ET).date() - dt.timedelta(days=1)).isoformat()
    real_http, real_key = dm.http_json, __import__("os").environ.get("POSTHOG_PERSONAL_API_KEY")
    try:
        __import__("os").environ["POSTHOG_PERSONAL_API_KEY"] = "test"
        dm.http_json = lambda *a, **k: {"results": [[yday, 4000, 1000, 700, 1]]}
        t = dm.traffic_section()
        dm.http_json = lambda *a, **k: {"results": [[yday, 4000, 1000, 700, 3]]}
        sampled = json.dumps(dm.traffic_section())
    finally:
        dm.http_json = real_http
        if real_key is None:
            __import__("os").environ.pop("POSTHOG_PERSONAL_API_KEY", None)
        else:
            __import__("os").environ["POSTHOG_PERSONAL_API_KEY"] = real_key
    blob = json.dumps(t)
    check("about 700 people" in blob and "1,000 visitors" in blob,
          "traffic reports likely people beside raw visitors")
    check("1 page load in 3" in sampled and "1 page load in" not in blob,
          "a sampled day says its people were counted from a sample, and a whole day doesn't")
    # Browser errors live in PostHog; one seen in 2+ sessions warns.
    real_http = dm.http_json
    try:
        __import__("os").environ["POSTHOG_PERSONAL_API_KEY"] = "test"
        many = [['["Minified React error #185"]', 3, 3, 0, "/perm-wages"],
                ['["Brand new thing"]', 1, 1, 1, "/tools"]]
        many += [[f'["one-off {i}"]', 1, 1, 0, "/x"] for i in range(20)]
        dm.http_json = lambda *a, **k: {"results": many}
        b = dm.browser_errors_section()
        dm.http_json = lambda *a, **k: {"results": [['["Rejected"]', 1, 1, 0, "/login"]]}
        quiet = dm.browser_errors_section()
    finally:
        dm.http_json = real_http
        if real_key is None:
            __import__("os").environ.pop("POSTHOG_PERSONAL_API_KEY", None)
        else:
            __import__("os").environ["POSTHOG_PERSONAL_API_KEY"] = real_key
    check(b["status"] == "warn" and "24 error events in 24 h, 22 kinds" in b["summary"]
          and "Minified React error #185" in json.dumps(b), "a browser error seen in 2+ sessions warns, with the message")
    check(any(l.startswith("NEW Brand new thing") for l in b["lines"]), "an error kind never seen before is marked NEW")
    check(b["lines"][-1] == "and 20 more kinds, each seen in one session",
          "kinds not listed are counted, never silently dropped")
    check(quiet["status"] == "ok", "a one-off browser error stays ok")
    check("browser_errors_section" in inspect.getsource(dm.build), "the report includes the browser-errors section")
    check("toDateTime('2026-10-01 02:42:00')" in inspect.getsource(dm.browser_errors_section),
          "browser errors from before the fix deploy are not reported as new")
    check("toDate(toTimeZone(" in inspect.getsource(dm.traffic_section),
          "the traffic query shifts the zone before toDate (HogQL's toDate takes one argument)")
    check(dm.et_time("2026-09-27T19:54:52+00:00") == "Sep 27, 3:54 PM EDT"
          and dm.et_time("2026-12-01T12:00:00Z") == "Dec 1, 7:00 AM EST" and dm.et_time("x") is None,
          "times read in Eastern, 12-hour, with the zone")
    check(all(w in dm.DATA_WORKFLOWS for w in ["Case status (direct from DOL)", "Ingest health"]),
          "the data workflows are named as the YAML names them")
    names = {m.group(1).strip().strip('"') for f in (HERE.parent.parent / ".github" / "workflows").glob("*.yml")
             for m in [re.search(r"^name:\s*(.+)$", f.read_text(), re.M)] if m}
    missing = sorted(dm.DATA_WORKFLOWS - names)
    check(not missing, f"every DATA_WORKFLOWS name exists as a workflow (missing: {missing})")

    check(dm.spike_note(210, [100, 90, 110, 100], "rows") is not None, "a day at 2.1x the median is unusual")
    check(dm.spike_note(150, [100, 90, 110, 100], "rows") is None, "a day at 1.5x is not")
    check(dm.spike_note(40, [100, 90, 110], "views") is None, "a fall is ignored unless asked for")
    check(dm.spike_note(40, [100, 90, 110], "views", drop=True) is not None, "a fall is flagged for traffic")
    check(dm.spike_note(500, [100, 100], "rows") is None, "two prior days are not a baseline")


    out = ("datasets registered : 40\n::warning::i485-inventory is 53 days old against a 45-day budget\n"
           "ok row\nOUR INGEST HAS STOPPED for: lca-status (has not RUN).\n")
    lines = dm.health_lines(out)
    check(lines == ["Watching: i485-inventory is 53 days old against a 45-day budget",
                    "OUR INGEST HAS STOPPED for: lca-status (has not RUN)."], f"health lines kept: {lines}")
    # A source that hasn't republished while our ingest keeps reading it is nobody's to act on, so it waits in a
    # green section (Nov 16 2026: five such rows made the section "to watch" every morning, and its own summary
    # read "every dataset inside its budget, 5 to watch").
    wait = ("::warning::daily-decisions is 139 days old against a 135-day budget; the agency has not republished "
            "and our ingest is fine. Becomes a failure at 405 days.\n")
    waits = dm.health_lines(wait)
    check(waits == ["Waiting on the agency: daily-decisions is 139 days old against a 135-day budget; the agency "
                    "has not republished and our ingest is fine. Becomes a failure at 405 days."],
          f"a source wait is named as one: {waits}")
    status, summary = dm.health_verdict(0, waits)
    check(status == "ok" and summary == "our ingests are current; 1 dataset waiting on its agency to republish",
          f"a source wait alone is green: {status}, {summary}")
    status, summary = dm.health_verdict(0, waits + ["Watching: The browser timer x has never checked in."])
    check(status == "warn" and summary.endswith("1 to watch"), f"anything else to watch still warns: {status}, {summary}")
    check(dm.health_verdict(0, lines)[0] == "warn", "a warning without the source-wait words still warns")
    check(dm.health_verdict(0, []) == ("ok", "every dataset inside its budget"), "a clean run says so")
    check(dm.health_verdict(1, waits)[0] == "fail", "a failed check is a failure, waits or not")
    # The run that broke is named. The report said "RUNS BROKEN: 1" and nothing else on six mornings by Nov 11 2026:
    # the verdict row's BROKEN sits past column 40, and the line that names the run starts with the script's name.
    broken = dm.health_lines(
        "ingests with a run in 40d: 61 (4120 runs)\n"
        "ingest_balca.py                        ok         2.8h ago  ok\n"
        "ingest_niv_issuances.py                failed     2.8h ago  BROKEN\n"
        "\nRUNS BROKEN: 1\n"
        "  ingest_niv_issuances.py: last run finished 'failed' - oracle timer (niv-archive): the Internet Archive's months were refused\n")
    check(any("ingest_niv_issuances.py" in l and "last run finished" in l for l in broken),
          f"the broken run is named: {broken}")
    check(dm.health_verdict(1, broken) == ("fail", "the newest run failed: ingest_niv_issuances.py"),
          f"and the section's own line names it: {dm.health_verdict(1, broken)}")
    check(not any("ingest_balca.py" in l for l in broken), f"a clean run's row is left out: {broken}")
    check(sum("ingest_niv_issuances.py" in l for l in broken) == 1, f"and it's named once: {broken}")
    stalled = dm.health_lines("frontier          : 26280:1 6d  budget 5d  STALLED\n"
                              "  live_census            MISSING - the case lookup's queue position is being served\n"
                              "  month_detail           2.1d ago  ok\n")
    check(len(stalled) == 2 and "STALLED" in stalled[0] and "MISSING" in stalled[1],
          f"a stalled frontier and a missing doc are kept, an ok row is not: {stalled}")
    stopped = dm.health_lines("A REBUILD HAS STOPPED for: build_groups.py (120.0d ago, budget 100d). The pages\n"
                              "THE CASE INDEX ISN'T CATCHING UP: it holds cases but no clean catch-up ran\n"
                              "  1,200 published, 1,100 listed  DIFFERENT\n"
                              "newest decision 2026-12-01 (FY2027), year chart through FY2026  BEHIND\n")
    check(len(stopped) == 4, f"a stopped rebuild, a stopped index and two tables out of step are named: {stopped}")
    crowded = dm.health_lines("".join(f"::warning::thing {i} is late\n" for i in range(15)) + "RUNS BROKEN: 1\n")
    check(len(crowded) == 12 and crowded[0] == "RUNS BROKEN: 1", f"warnings never push a failure out: {crowded}")

    # stdout: one status word per section, nothing numeric.
    fake = {"day": "2026-09-28", "generatedAt": 1, "sections": [
        dm.section("bills", "Bills", "warn", "$143.12 over so far", ["9.29B rows read"]),
        dm.section("site", "Site", "ok", "8 of 8", [])]}
    orig = dm.build
    dm.build = lambda now: fake
    buf = io.StringIO()
    with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(buf):
        sys.argv = ["daily_monitor.py", "--out", str(pathlib.Path(d) / "r.json")]
        dm.main()
        written = json.loads((pathlib.Path(d) / "r.json").read_text())
    dm.build = orig
    printed = buf.getvalue()
    check(printed.strip() == "bills=warn site=ok", f"stdout is status words only: {printed!r}")
    check(not re.search(r"\d", printed), "no digit reaches the public log")
    check(written == fake, "the full report goes to the file")

    # The server section: judge the doc the server writes every 10 minutes.
    now = dt.datetime(2026, 9, 28, 11, 30, tzinfo=dt.timezone.utc)
    now_ms = int(now.timestamp() * 1000)

    def doc(**over):
        d = {"at": "2026-09-28T11:25:00Z",
             "now": {"cpuPct": 3.0, "memPct": 35.0, "diskPct": 15.0, "dbBytes": 6_500_000_000},
             "idle": {"hours": 168, "cpuP95": 6.0, "memP95": 36.0, "memMin": 33.0},
             "backup": {"lastOk": {"at": "2026-09-28T07:16:00Z"}, "count": 7,
                        "offsiteOk": {"at": "2026-09-28T07:18:00Z"},
                        "serverOk": {"at": "2026-09-28T07:35:00Z"}, "convexOk": {"at": "2026-09-28T07:52:00Z"},
                        "restoreOk": {"at": "2026-09-02T09:40:00Z", "tables": 44, "rows": 6_509_035},
                        "diskCopy": {"at": "2026-09-28T07:50:00Z", "count": 4, "free": "yes"}},
             "services": {u: "active" for u in ["permtracker-db", "permtracker-web@blue",
                                                "permtracker-web@green", "nginx", "cloudflared"]},
             "failedUnits": [], "slot": {"active": "blue", "release": "abc-1"},
             "pageCache": {"at": "2026-09-28T11:05:00Z", "liveGB": 3.2, "standbyGB": 4.0, "tight": False},
             "timers": dm.expected_timers()}
        for k, v in over.items():
            d[k] = {**d[k], **v} if isinstance(d.get(k), dict) and isinstance(v, dict) else v
        return d

    v = dm.server_verdict
    check(v(None, now_ms)["status"] == "off", "no doc: the section is off, not a failure")
    check(v(doc(), now_ms)["status"] == "ok", "a healthy server reads ok")
    check(v(doc(timers=[]), now_ms)["status"] == "fail", "an empty timer list fails: it can't be read as all enabled")
    check(v(doc(now={"diskPct": 93.0}), now_ms)["status"] == "fail", "a disk over 90% full fails")
    _no_timers = doc(); _no_timers.pop("timers")
    check(v(_no_timers, now_ms)["status"] == "fail", "so does a report with no timer list")
    check(v(doc(timers=dm.expected_timers()[1:]), now_ms)["status"] == "fail", "a timer missing from the list fails")
    text = lambda sec: " ".join([sec["summary"], *sec["lines"]])
    saved = dict(dm.HELD_TIMERS)
    planted = dm.expected_timers()[0]
    dm.HELD_TIMERS.clear()
    dm.HELD_TIMERS[planted] = "a planted reason"
    off = v(doc(timers=dm.expected_timers()), now_ms)
    check("timers not enabled" not in text(off) and "Held on purpose" in text(off),
          "a held timer that's off isn't reported missing, and the report says why it's off")
    on = v(doc(timers=dm.expected_timers() + [planted]), now_ms)
    check(on["status"] == "fail" and "held timers are on" in text(on), "a held timer found on fails, so its entry gets removed")
    dm.HELD_TIMERS.clear()
    dm.HELD_TIMERS.update(saved)
    check(v(doc(at="2026-09-28T09:00:00Z"), now_ms)["status"] == "fail", "a server silent for 2.5 h fails")
    check(v(doc(services={"nginx": "failed"}), now_ms)["status"] == "fail", "nginx down fails")
    check(v(doc(services={"permtracker-web@blue": "failed"}), now_ms)["status"] == "fail",
          "the LIVE copy down fails")
    check(v(doc(services={"permtracker-web@green": "inactive"}), now_ms)["status"] == "ok",
          "the idle copy down does not")
    live = (doc().get("slot") or {}).get("active") or "blue"
    check(v(doc(services={f"permtracker-web@{live}2": "failed"}), now_ms)["status"] == "warn",
          "the live slot's second copy down warns (one copy still serves)")
    check(v(doc(services={f"permtracker-web@{live}2": "active"}), now_ms)["status"] == "ok",
          "both copies up reads ok")
    check(v(doc(idle={"memP95": 12.0, "cpuP95": 4.0}), now_ms)["status"] == "fail",
          "memory and CPU both under 20% for the window fails (Oracle can reclaim it)")
    check(v(doc(idle={"memP95": 22.0, "cpuP95": 4.0}), now_ms)["status"] == "warn", "under 25% warns")
    check(v(doc(idle={"memP95": 12.0, "cpuP95": 40.0}), now_ms)["status"] == "ok",
          "busy CPU keeps it above the line")
    check(v(doc(idle={"hours": 3, "memP95": 12.0, "cpuP95": 4.0}), now_ms)["status"] == "ok",
          "three hours of samples is not a window")
    check(v(doc(backup={"lastOk": {"at": "2026-09-27T03:00:00Z"}}), now_ms)["status"] == "warn",
          "a 32 h old backup warns")
    check(v(doc(backup={"lastOk": {"at": "2026-09-26T03:00:00Z"}}), now_ms)["status"] == "fail",
          "a 56 h old backup fails")
    check(v(doc(backup={"lastOk": None}), now_ms)["status"] == "fail", "no backup fails")
    # The disk's trend (Oct 10 2026: full overnight from 50%, which a daily
    # percentage could not see coming).
    check(v(doc(now={"diskHoursToFull": 23.6}), now_ms)["status"] == "fail",
          "the disk full within a day at the current rate fails")
    check(v(doc(now={"diskHoursToFull": 60}), now_ms)["status"] == "warn",
          "the disk full within three days warns")
    check(v(doc(now={"diskHoursToFull": None}), now_ms)["status"] == "ok",
          "no fall in free disk reads ok")
    # A cache refilling toward its cap isn't the disk filling (Oct 12 2026:
    # "full in about 47 hours" with 81 GB free and 45 GB of cache headroom).
    _refill = v(doc(now={"diskHoursToFull": 47, "diskFreeGB": 81.4}, pageCache={"headroomGB": 45.0}), now_ms)
    check(_refill["status"] == "ok", "a fall the cache cap stops with 25 GB to spare is no warning")
    check(any("leaves about 36 GB" in ln for ln in _refill.get("lines", [])),
          "and the report says what the cap leaves", str(_refill.get("lines")))
    check(v(doc(now={"diskHoursToFull": 47, "diskFreeGB": 60.0}, pageCache={"headroomGB": 45.0}), now_ms)["status"] == "warn",
          "a fall that would leave under 25 GB with every cache full still warns")
    check(v(doc(now={"diskHoursToFull": 47, "diskFreeGB": 81.4}, pageCache={"headroomGB": None}), now_ms)["status"] == "warn",
          "unknown headroom keeps the plain trend")
    # The off-site copy (R2) and the monthly restore test.
    check(v(doc(backup={"offsiteOk": None}), now_ms)["status"] == "fail",
          "no off-site copy fails, so a missing R2 key cannot read as fine")
    check(v(doc(backup={"offsiteOk": {"at": "2026-09-27T03:00:00Z"}}), now_ms)["status"] == "warn",
          "a 32 h old off-site copy warns")
    check(v(doc(backup={"offsiteOk": {"at": "2026-09-26T03:00:00Z"}}), now_ms)["status"] == "fail",
          "a 56 h old off-site copy fails")
    check(v(doc(backup={"restoreOk": None}), now_ms)["status"] == "warn",
          "an off-site copy never restore-tested warns")
    check(v(doc(backup={"restoreOk": {"at": "2026-08-10T09:40:00Z", "tables": 44, "rows": 6_500_000}}),
            now_ms)["status"] == "warn", "a restore test 49 days old warns")
    check(any("Off-site copy" in ln for ln in v(doc(), now_ms)["lines"]), "the report names the off-site copy")
    check(v(doc(backup={"offsiteOk": {"at": "2026-09-28T07:18:00Z", "bucketBytes": 8_600_000_000}}),
            now_ms)["status"] == "warn", "an R2 bucket past 8 GB warns")
    check(v(doc(backup={"offsiteOk": {"at": "2026-09-28T07:18:00Z", "bucketBytes": 9_700_000_000}}),
            now_ms)["status"] == "fail", "an R2 bucket about to pass the free 10 GB fails")
    check(v(doc(now={"diskPct": 85.0}), now_ms)["status"] == "warn", "disk over 80% warns when free space is unknown")
    # Nov 23 2026: the disk is 150 GB of Oracle's free 200 on purpose, and the page-cache cap keeps 25 GB free, so
    # 80% full (30 GB free) is no warning; under the cap's 25 GB is.
    check(not any("page-cache cap keeps" in line for line in says(v(doc(now={"diskPct": 82.0, "diskFreeGB": 27.0}), now_ms))),
          "a disk 82% full with 27 GB free is inside the cap's line")
    low = v(doc(now={"diskPct": 85.0, "diskFreeGB": 22.0}), now_ms)
    check(low["status"] == "warn" and "22 GB free" in low["summary"],
          "under the cap's 25 GB free warns and says how much is free", str(low["summary"]))
    check(v(doc(now={"diskPct": 93.0, "diskFreeGB": 10.0}), now_ms)["status"] == "fail", "over 90% full still fails")
    # The R2 line says when the bucket is on course to pass the free 10 GB, from the last 7 days of its size.
    hist = [{"day": f"2026-09-{d:02d}", "bytes": int(6_500_000_000 + (d - 21) * 270_000_000)} for d in range(19, 29)]
    r2 = v(doc(backup={"offsiteOk": {"at": "2026-09-28T07:18:00Z", "bucketBytes": hist[-1]["bytes"],
                                     "bucketHistory": hist}}), now_ms)
    line = next((ln for ln in r2["lines"] if ln.startswith("R2 bucket:")), "")
    check("0.27 GB a day" in line and "on course to pass 10 GB around Sun Oct 4" in line,
          "the R2 line names the day it passes 10 GB at the last week's pace", line)
    flat = [{"day": f"2026-09-{d:02d}", "bytes": 6_000_000_000} for d in range(22, 29)]
    line = next((ln for ln in v(doc(backup={"offsiteOk": {"at": "2026-09-28T07:18:00Z", "bucketBytes": 6_000_000_000,
                                                         "bucketHistory": flat}}), now_ms)["lines"]
                 if ln.startswith("R2 bucket:")), "")
    check(line == "R2 bucket: 6.0 GB used of the free 10 GB, not growing over the last week", line)
    check(dm.r2_pace(hist[-2:]) is None, "two days aren't a pace")
    check("GB" in " ".join(v(doc(), now_ms)["lines"]) and "BB" not in " ".join(v(doc(), now_ms)["lines"]),
          "database size reads in GB")
    check("server" in inspect.getsource(dm.build), "build() includes the server section")
    # A restart that worked and the defense acting on a scraper fixed themselves: the routing list keeps both on the
    # admin page, as lines, never a warning in the email.
    rep = v(doc(repairCount24h=2, repairs24h=["2026-09-28T17:35:39Z web_blue: restarted"]), now_ms)
    check(rep["status"] == "ok" and any("Repair:" in ln for ln in rep["lines"])
          and any("restarted something 2 time(s)" in ln for ln in rep["lines"]),
          "a watchdog repair in the last day is named as a line, not a warning", str(rep))
    ua = v(doc(underAttack24h=2, defenseCount24h=4,
               defense24h=["2026-10-02T21:38:35Z defend: Under Attack Mode on (no single source)"]), now_ms)
    said = " ".join(ua["lines"]) + " " + str(ua.get("summary", ""))
    check(ua["status"] == "ok" and "restarted" not in said
          and "Under Attack Mode 2 time(s)" in said and any("Defense:" in ln for ln in ua["lines"]),
          "the defense is reported as the defense, never as restarts, and as a line", str(ua))
    # The alarm keeps a timed job's one failed run out of the email (alarm.job-once): the report names it.
    t0 = now_ms / 1000 - 5 * 3600
    once = v(doc(alarmEvents24h=[{"at": t0, "key": "unit:permtracker-cron@flag-notice", "route": "alarm.job-once",
                                  "reason": "x failed", "over": t0 + 900}]), now_ms)
    check(once["status"] == "warn" and "permtracker-cron@flag-notice failed one run at" in once["summary"]
          and "its next run passed by" in once["summary"], "a job's one failed run warns in the report", str(once))
    many = v(doc(alarmEvents24h=[
        {"at": t0 + 900 * i, "key": "unit:permtracker-cron@flag-notice", "route": "alarm.job-once", **({"over": t0 + 900 * (i + 1)} if i < 3 else {})}
        for i in range(4)]), now_ms)
    check([s.count("failed 4 runs in a row") for s in says(many) if "flag-notice" in s][:1] == [1]
          and "it hasn't run cleanly since" in many["summary"] and "passed" not in many["summary"],
          "a failed run whose next run failed too is never said to have passed", str(many))
    both = v(doc(alarmEvents24h=[
        {"at": t0, "key": "unit:permtracker-cron@flag-notice", "route": "alarm.job-once", "over": t0 + 900},
        {"at": t0 + 900, "key": "unit:permtracker-cron@flag-notice", "route": "alarm.job-twice"}]), now_ms)
    check(not any("failed one run" in s for s in says(both)),
          "a failed run followed by a second isn't listed as one: it went by email and phone", str(both))
    blind = v(doc(alarmEvents24h=None), now_ms)
    check(blind["status"] == "warn" and any("couldn't be read" in s for s in says(blind)),
          "an unreadable alarm record warns, never reads as a quiet day", str(blind))
    check(v(doc(), now_ms)["status"] == "ok", "a report from before the alarm's record says nothing about it")
    check(v(doc(now={"dbBytes": 7_000_000_000, "dbDataBytes": 3_300_000_000}), now_ms)["status"] == "ok",
          "a database folder at 2.1x its data file is normal (one snapshot)")
    # Oct 11 2026, the morning that read "3.1x ... not being trimmed": sqld
    # inside both of its own rules. Judged by its parts and by the old total.
    oct11 = {"dbBytes": 20_300_000_000, "dbDataBytes": 6_471_090_176,
             "dbSnapshotBytes": 11_600_000_000, "dbLogBytes": 2_386_543_024}
    healthy_db = v(doc(now=oct11), now_ms)
    check(healthy_db["status"] == "ok", "sqld inside its own log and merge rules is ok (Oct 11: 3.1x)",
          str(healthy_db.get("lines")))
    check(any(ln.startswith("Database parts: data 6.5 GB, snapshots 11.6 GB") for ln in healthy_db["lines"]),
          "the report names the database's parts", str(healthy_db["lines"]))
    old_doc = {"dbBytes": 20_300_000_000, "dbDataBytes": 6_471_090_176}
    check(v(doc(now=old_doc), now_ms)["status"] == "ok", "an older report with only the total reads 3.1x as ok")
    check(v(doc(now={"dbBytes": 25_000_000_000, "dbDataBytes": 3_300_000_000}), now_ms)["status"] == "warn",
          "an older report past the summed ceiling still warns")
    unmerged = v(doc(now={**oct11, "dbSnapshotBytes": 25_000_000_000}), now_ms)
    check(unmerged["status"] == "warn" and any("isn't merging" in w for w in says(unmerged)),
          "snapshots past 3x the data plus one log warn that sqld isn't merging", str(unmerged))
    stuck_log = v(doc(now={**oct11, "dbLogBytes": 6_000_000_000}), now_ms)
    check(stuck_log["status"] == "warn" and any("isn't compacting" in w for w in says(stuck_log)),
          "a log past its cap warns that sqld isn't compacting", str(stuck_log))
    cap = int(re.search(r"--max-log-size (\d+)", (HERE / "oracle/systemd/permtracker-db.service").read_text()).group(1))
    check(dm.SQLD_LOG_CAP_BYTES == cap * 1_000_000, "the report's log cap is the server's --max-log-size",
          f"{dm.SQLD_LOG_CAP_BYTES} vs {cap}")
    # Swap judged by use (Oct 11 2026: 1,253 MB held, 7,171 MB free, idle).
    held = v(doc(now={"swapUsedMb": 1253, "memAvailableMb": 7171, "swapPagesPerS": 0.03}), now_ms)
    check(held["status"] == "ok" and any(ln.startswith("Swap: 1,253 MB holds pages set aside earlier") for ln in held["lines"]),
          "swap holding old pages with memory free is a line, not a warning", str(held))
    check(v(doc(now={"swapUsedMb": 1253, "memAvailableMb": 7171}), now_ms)["status"] == "ok",
          "an older report with no swap rate and memory free is ok")
    moving = v(doc(now={"swapUsedMb": 1253, "memAvailableMb": 7171, "swapPagesPerS": 450.0}), now_ms)
    check(moving["status"] == "warn" and "pages a second moving" in (moving.get("summary") or ""),
          "swap pages moving fast warns", str(moving))
    short = v(doc(now={"swapUsedMb": 1500, "memAvailableMb": 1800}), now_ms)
    check(short["status"] == "warn" and "1,800 MB of memory available" in (short.get("summary") or ""),
          "swap held while memory is short warns", str(short))
    # Oct 11 2026: the wage-request line summed every method, the retired
    # one included, and read 83 days where the method in use missed by 8.
    priv = {"pwd": {"bySource": {"ours": {"all": {"recorded": 306, "graded": 52, "typicalMissDays": 83}, "byModel": {
        "pwd-workday": {"recorded": 54, "graded": 0, "typicalMissDays": None},
        "pwd-day": {"recorded": 210, "graded": 120, "typicalMissDays": 2},
        "pwd-queue": {"recorded": 108, "graded": 45, "typicalMissDays": 8},
        "pwd-queue-request-month": {"recorded": 144, "graded": 37, "typicalMissDays": 84}}}}},
        "bulletin": {"bySource": {"ours": {"all": {"recorded": 4, "graded": 0}}}}}
    est = dm.estimate_lines(priv)
    check(est == ["Scorecard, wage-request days: 54 recorded, 0 graded",
                  "Scorecard, wage-request months: 108 recorded, 45 graded, typical miss 8 days",
                  "Scorecard, visa bulletin release days: 4 recorded, 0 graded"],
          "the wage-request lines read each method in use, never the retired one", str(est))
    score_ts = (HERE.parent / "src/lib/scorecard/score.ts").read_text()
    check(int(re.search(r"MIN_GRADED = (\d+)", score_ts).group(1)) == dm.MIN_GRADED,
          "the report calls a method too early to read under the site's own count")
    verdict_ts = (HERE.parent / "src/lib/scorecard/verdict.ts").read_text()
    ts_retired = set(re.findall(r'^\s+"([\w-]+)": "[A-Z][a-z]+ \d{1,2}, \d{4}",$', verdict_ts.split("RETIRED_METHODS")[1].split("};")[0], re.M))
    check(ts_retired == dm.RETIRED_METHODS and len(ts_retired) >= 2,
          "the report's retired methods are the site's", f"{ts_retired} vs {dm.RETIRED_METHODS}")
    stopped = v(doc(stoppedUnits=["pmlogger.service"]), now_ms)
    check(stopped["status"] == "warn" and "pmlogger.service" in " ".join(says(stopped)),
          "a service stopped after an error (not marked failed) warns by name", str(stopped))
    check(v(doc(backup={"convexOk": None}), now_ms)["status"] == "warn", "no sealed Convex copy on record warns")
    check(v(doc(backup={"serverOk": {"at": "2026-09-26T03:00:00Z"}}), now_ms)["status"] == "fail",
          "a sealed server copy 56 h old fails")
    check(v(doc(backup={"convexOk": {"at": "2026-09-27T03:00:00Z"}}), now_ms)["status"] == "warn",
          "a sealed Convex copy 32 h old warns")
    check(any("Convex copy" in ln for ln in v(doc(), now_ms)["lines"]), "the report names the Convex copy")
    check(v(doc(backup={"diskCopy": None}), now_ms)["status"] == "warn", "no Oracle disk copy on record warns")
    check(v(doc(backup={"diskCopy": {"at": "2026-09-26T03:00:00Z", "count": 4, "free": "yes"}}), now_ms)["status"]
          == "fail", "an Oracle disk copy 56 h old fails")
    check(v(doc(backup={"diskCopy": {"at": "2026-09-28T07:50:00Z", "count": 4, "free": "no"}}), now_ms)["status"]
          == "fail", "a disk copy Oracle didn't mark free fails")
    check(v(doc(backup={"diskCopy": {"at": "2026-09-28T07:50:00Z", "count": 6, "free": "yes"}}), now_ms)["status"]
          == "fail", "six disk copies, over the free five, fails")
    check(any("Oracle disk copies: 4 held" in ln and "all free" in ln for ln in v(doc(), now_ms)["lines"]),
          "the report names the disk copies")
    all_timers = dm.expected_timers()
    check(len(all_timers) >= 20 and "permtracker-prune.timer" in all_timers, "the repo's timers are found")
    check(v(doc(timers=all_timers), now_ms)["status"] == "ok", "every expected timer enabled reads ok")
    check(dm.RETIRED_TIMERS <= set(dm.repo_timers()), "every retired timer is still a file in the repo")
    check(not dm.RETIRED_TIMERS & set(all_timers), "no retired timer is expected on")
    back = v(doc(timers=all_timers + ["permtracker-cron@dispatch-pwd-daily.timer"]), now_ms)
    check(back["status"] == "fail" and any("dispatch-pwd-daily" in f and "twice" in f for f in says(back)),
          "a retired timer enabled again fails and is named")
    gone = v(doc(timers=[t for t in all_timers if t != "permtracker-backup-server.timer"]), now_ms)
    check(gone["status"] == "fail" and any("permtracker-backup-server.timer" in f for f in says(gone)),
          "a repo timer missing on the server fails and is named")
    check(v(doc(pageCache=None), now_ms)["status"] == "warn", "no page-cache result on record warns")
    check(v(doc(pageCache={"at": "2026-09-28T08:05:00Z"}), now_ms)["status"] == "warn",
          "a page-cache cap silent for 3.4 h warns")
    check(v(doc(pageCache={"tight": True}), now_ms)["status"] == "fail",
          "free disk below the cap's floor fails")
    check(v(doc(now={"memAvailableMb": 700}), now_ms)["status"] == "warn", "under 1 GB of memory available warns")
    check(v(doc(now={"swapUsedMb": 1800, "memAvailableMb": 1500}), now_ms)["status"] == "warn",
          "1.8 GB of swap held with 1.5 GB of memory available warns")
    check(v(doc(now={"memAvailableMb": 5300, "swapUsedMb": 20}), now_ms)["status"] == "ok",
          "a roomy machine reads ok")

    # People shown a refusal page (the server's count of the pages' image).
    def busy(last_busy, days, people=None):
        return {"last24h": {"busyPeople": last_busy, "people": people if people is not None else last_busy},
                "days": [{"day": f"2026-09-{d:02d}", "busyPeople": n} for d, n in days]}
    check(v(doc(), now_ms)["status"] == "ok" and not any("busy" in ln for ln in v(doc(), now_ms)["lines"]),
          "a doc from before the count says nothing about it")
    check(v(doc(busySeen=None), now_ms)["status"] == "warn", "a count the server can't read warns, never zero")
    quiet = v(doc(busySeen=busy(2, [(26, 0), (27, 4), (28, 2)], people=5)), now_ms)
    check(quiet["status"] == "ok" and any("2 in 24 h" in ln and "0, 0, 0, 0, 0, 4, 2" in ln and "one moment" in ln
                                           for ln in quiet["lines"]),
          "a few people on a day reads ok and prints the week, oldest first, zeros filled")
    check(v(doc(busySeen=busy(12, [(28, 12)])), now_ms)["status"] == "warn",
          "10+ people shown busy in 24 h warns: the server is too small")
    check(v(doc(busySeen=busy(4, [(26, 3), (27, 5), (28, 4)])), now_ms)["status"] == "warn",
          "people shown busy three days running warns")
    check(v(doc(busySeen=busy(4, [(25, 6), (26, 0), (27, 5), (28, 4)])), now_ms)["status"] == "ok",
          "a quiet day in between breaks the streak")

    # The busy hours, set against deploy switches (Oct 19 2026).
    hrs = [{"hour": "2026-09-28T06:00:00Z", "busyPeople": 8}, {"hour": "2026-09-28T09:00:00Z", "busyPeople": 4}]
    b12 = busy(12, [(28, 12)])
    b12["busyHours"] = hrs
    def ms(*a):
        return int(dt.datetime(*a, tzinfo=dt.timezone.utc).timestamp() * 1000)
    near = dm.server_verdict(doc(busySeen=b12), now_ms, [ms(2026, 9, 28, 6, 20)])
    check(near["status"] == "warn" and any("8 of them within an hour of a deploy" in ln for ln in says(near)),
          "busy people mostly in a deploy's hour are put down to the deploy")
    check(any(ln == "By hour (Eastern): Mon 2 AM 8, Mon 5 AM 4" for ln in near["lines"]), "the hours are named, Eastern")
    far = dm.server_verdict(doc(busySeen=b12), now_ms, [ms(2026, 9, 27, 18, 0)])
    check(any("the most around Mon 2 AM (none near a deploy): the server is too small" in ln for ln in says(far)),
          "busy people away from any deploy still say the server is too small, and when")
    blind = dm.server_verdict(doc(busySeen=b12), now_ms, None)
    check(any("the most around Mon 2 AM: the server is too small" in ln for ln in says(blind)),
          "no deploy record says nothing about deploys")
    check(any(ln.startswith("12 people were shown \"busy\" in 24 h: the server is too small")
              for ln in says(v(doc(busySeen=busy(12, [(28, 12)])), now_ms))),
          "a doc from before the hours keeps the plain sentence")
    steps = {1: [{"name": "Build", "conclusion": "success", "completed_at": "2026-10-19T06:05:00Z"},
                 {"name": dm.SHIP_STEP, "conclusion": "success", "completed_at": "2026-10-19T06:11:20Z"}],
             2: [{"name": dm.SHIP_STEP, "conclusion": "skipped", "completed_at": "2026-10-18T14:30:00Z"}]}
    check(dm.switch_times(steps) == [ms(2026, 10, 19, 6, 11, 20)], "only a run whose ship step ran has a switch time")

    # The case index's own file (Dec 2 2026).
    f, w, ln = dm.search_db_checks({"now": {"searchDataBytes": 8_503_353_344, "searchWalBytes": 4_120_000}})
    check(f == [] and w == [] and ln == ["Search index file: 8.5 GB, its write-ahead log 4 MB"],
          f"a healthy search index is a line ({f}, {w}, {ln})")
    check(dm.search_db_checks({"services": {}, "now": {}}) == ([], [], []), "no search index, nothing said")
    w = dm.search_db_checks({"now": {"searchDataBytes": 8_503_353_344, "searchWalBytes": 1_600_000_000}})[1]
    check(any("write-ahead log is 1.6 GB" in x for x in w), "a search index log past its cap warns")


    # The H-1B LCA filings' own database (Oct 19 2026).
    now_ms = int(dt.datetime(2026, 10, 20, 11, 30, tzinfo=dt.timezone.utc).timestamp() * 1000)
    base = {"services": {"permtracker-db-lca": "active"},
            "now": {"lcaDataBytes": 2_468_593_664, "lcaSnapshotBytes": 0, "lcaLogBytes": 2_483_058_144},
            "backup": {"lcaOk": {"at": "2026-10-20T07:20:00Z", "current": True},
                       "lcaRestoreOk": {"at": "2026-10-20T09:00:00Z", "file": "lca-x.sql.zst", "rows": 3_754_961}}}
    f, w, ln = dm.lca_db_checks(base, now_ms)
    check(f == [] and w == [] and any("LCA database parts" in x for x in ln), f"a healthy LCA database is a line ({f}, {w})")
    check(dm.lca_db_checks({"services": {}, "now": {}}, now_ms) == ([], [], []), "no LCA database, nothing said")
    down = {**base, "services": {"permtracker-db-lca": "failed"}}
    check(any("permtracker-db-lca" in x for x in dm.lca_db_checks(down, now_ms)[0]), "a stopped LCA database fails")
    stale = {**base, "backup": {**base["backup"], "lcaOk": {"at": "2026-10-18T07:20:00Z", "current": False}}}
    check(any("changed after its newest backup" in x for x in dm.lca_db_checks(stale, now_ms)[1]),
          "an LCA database changed since a two-day-old backup warns")
    fresh = {**base, "backup": {**base["backup"], "lcaOk": {"at": "2026-10-20T07:20:00Z", "current": False}}}
    check(dm.lca_db_checks(fresh, now_ms)[1] == [], "changed since this morning's backup: not yet a warning")
    none = {**base, "backup": {}}
    check(any("no backup of the H-1B LCA database" in x for x in dm.lca_db_checks(none, now_ms)[1]),
          "no LCA backup on record warns")
    check(any("never been restore-tested" in x for x in dm.lca_db_checks(none, now_ms)[1]),
          "an LCA copy never restore-tested warns")
    check(any(x.startswith("LCA restore test: 3,754,961 filings") for x in dm.lca_db_checks(base, now_ms)[2]),
          "a restored LCA copy is a line with its count")
    old_rest = {**base, "backup": {**base["backup"], "lcaRestoreOk": {"at": "2026-08-20T09:00:00Z", "rows": 3_754_961}}}
    check(any("last LCA restore test 61 days ago" in x for x in dm.lca_db_checks(old_rest, now_ms)[1]),
          "an LCA restore test past 40 days warns")
    restore = (HERE / "oracle" / "bin" / "permtracker-restore-test").read_text()
    health = (HERE / "oracle" / "bin" / "permtracker-health").read_text()
    check("LCA_RESTORE_OK" in restore and "LCA_RESTORE_OK" in health and '"lcaRestoreOk"' in health
          and "r2:permtracker-backups/$1/" in restore and "newest_in lca" in restore,
          "the restore test writes LCA_RESTORE_OK and the health file reads it")
    big = {**base, "now": {**base["now"], "lcaLogBytes": 6_000_000_000}}
    check(any(x.startswith("LCA database replication log") for x in dm.lca_db_checks(big, now_ms)[1]),
          "an LCA log past sqld's cap warns, by the main database's rule")
    backup = (HERE / "oracle" / "bin" / "permtracker-backup").read_text()
    health = (HERE / "oracle" / "bin" / "permtracker-health").read_text()
    check('stat -c %s:%Y "$L/data"):$(stat -c %s "$L/wallog"' in backup
          and 'f"{st.st_size}:{int(st.st_mtime)}:{lca_log or 0}"' in health,
          "the backup and the health report build the LCA signature the same way")

    # Traffic against the same weekday (Oct 19 2026: a Sunday read as a drop).
    views = {}
    d0 = dt.date(2026, 9, 14)
    for i in range(35):
        day = d0 + dt.timedelta(days=i)
        views[day.isoformat()] = 3400 if day.weekday() == 6 else 7100
    prior, usual = dm.usual_prior(views, "2026-10-18")
    check(usual == "Sunday" and prior == [3400] * 4, f"a Sunday is judged against Sundays ({usual}, {prior})")
    check(dm.spike_note(3409, prior, "pageviews", drop=True, usual=usual) is None, "an ordinary Sunday isn't a drop")
    check(dm.spike_note(1500, prior, "pageviews", drop=True, usual=usual).endswith(
          "of the usual Sunday (1.50K pageviews against a median of 3.40K)"), "a real drop names the weekday")
    week = [v7 for k, v7 in sorted(views.items()) if k < "2026-10-18"][-7:]
    check(dm.spike_note(3409, week, "pageviews", drop=True) is not None, "control: against every day the Sunday read as a drop")
    # A busy day is news, not a warning: the server section and PostHog's allowance line watch what a crawler's surge
    # costs (Nov 16 2026: a busy Sunday of single-page crawler visits warned, with the allowance on course).
    line, warn = dm.traffic_unusual(7140, prior, usual)
    check(line == "Busier than usual: 2.1x the usual Sunday (7.14K pageviews against a median of 3.40K)" and not warn,
          f"a busy day is noted, not warned: {line}, {warn}")
    line, warn = dm.traffic_unusual(1500, prior, usual)
    check(line.startswith("Unusual: 44% of the usual Sunday") and warn, f"a drop still warns: {line}, {warn}")
    check(dm.traffic_unusual(3409, prior, usual) == (None, False), "an ordinary Sunday says nothing")
    few = {k: v7 for k, v7 in views.items() if k >= "2026-10-05"}
    check(dm.usual_prior(few, "2026-10-18")[1] == "day", "under three of that weekday falls back to the week")

    # A slow page is timed again.
    cold = dm.slow_verdict("/llms.txt", 8700, 300)
    check(cold == ("/llms.txt 8.7s on the first load, 0.3s once cached", False), f"slow once, fast after, doesn't warn: {cold}")
    check(dm.slow_verdict("/x", 8700, 5200)[1] and dm.slow_verdict("/x", 8700, None)[1], "slow twice, or no second answer, warns")

    data_section_reads_the_scorecard_alarms()
    long_lines_end_at_a_sentence()
    security_section_says_what_is_open()
    sentry_names_issues_that_came_back()
    newsworthy_is_first_and_says_each_move()
    page_checks_never_read_a_missing_check_as_a_pass()
    ga_section_reads_the_day()
    audit_findings_are_sorted()
    busy_replies_are_tried_again()
    ai_assistant_visits_are_counted()
    site_audit_says_what_grew()
    github_judges_each_workflow_by_its_newest_run()
    mac_section_reads_the_macs_own_check()
    funnel_reads_the_week()
    the_nine_figures_are_always_nine()

    # The API and the assistants: keyed calls by account, keyless ones by bucket.
    rows = [("2026-10-07", "acct_a", "k1", 30), ("2026-10-07", "acct_b", "k2", 5), ("2026-10-07", "anonymous", "mcp", 12),
            ("2026-10-07", "anonymous", "lookup", 4), ("2026-10-06", "acct_a", "k1", 9), ("2026-10-08", "acct_a", "k1", 100)]
    summ, alines = dm.api_lines(rows, "2026-10-08")
    check(summ == "35 keyed calls from 2 accounts yesterday", "yesterday's keyed calls, today's partial day left out")
    check("Without a key yesterday: lookup 4, mcp 12" in alines, "keyless calls by bucket")
    check("Last 2 days: 44 keyed calls from 2 accounts" in alines, "the week's keyed calls")
    check(dm.api_lines([], "2026-10-08")[0] == "No API calls recorded yet", "an empty table says so")

    tools = [("2026-10-07", "mcp", "get_case", 12, 3), ("2026-10-07", "mcp", "get_queue", 20, 0),
             ("2026-10-07", "v1", "/cases/{caseNumber}", 1500, 0), ("2026-10-08", "mcp", "get_case", 99, 0), ("2026-10-06", "mcp", "get_case", 7, 0)]
    check(dm.tool_lines(tools, "2026-10-08") == ["Assistant tools on 2026-10-07: get_queue 20, get_case 12 (3 found nothing)",
                                                 "API endpoints on 2026-10-07: /cases/{caseNumber} 1,500"], "yesterday's calls by tool")
    check(dm.tool_lines([], "2026-10-08") == [], "no counts, no line")

    # Live DOL lookups through the API, against the ceiling every account shares.
    ts_cap = re.search(r"export const API_LIVE_DAILY_CAP = ([\d_]+);", (HERE.parent / "convex" / "lib" / "apiPlans.ts").read_text())
    check(ts_cap is not None and int(ts_cap.group(1).replace("_", "")) == dm.API_LIVE_DAILY_CAP,
          "the report's live-lookup ceiling is the one the API enforces")
    line, warn = dm.live_lookup_line({"all": 120, "acct_a": 100, "acct_b": 20}, 20_000)
    check(line == "Live DOL lookups yesterday: 120 of the 20,000 a day every account shares, from 2 accounts" and not warn,
          f"live lookups yesterday ({line})")
    line, warn = dm.live_lookup_line({"all": 17_000, "acct_a": 17_000}, 20_000)
    check(warn and "17,000 of the 20,000" in line and "from 1 account" in line, "near the ceiling asks for a look")
    line, warn = dm.live_lookup_line(None, 20_000)
    check(line == "No live DOL lookups through the API yesterday" and not warn, "a day without any says so")

    # How long things take: passing runs only, a deploy split into its steps.
    T, D = dm.TESTS_PATH, dm.DEPLOY_PATH
    sruns = [
        {"path": T, "status": "completed", "conclusion": "success", "run_started_at": "2026-10-08T17:43:00Z", "updated_at": "2026-10-08T17:45:00Z"},
        {"path": T, "status": "completed", "conclusion": "success", "run_started_at": "2026-10-08T12:00:00Z", "updated_at": "2026-10-08T12:03:00Z"},
        {"path": T, "status": "completed", "conclusion": "failure", "run_started_at": "2026-10-08T10:00:00Z", "updated_at": "2026-10-08T10:30:00Z"},
        {"path": D, "status": "completed", "conclusion": "success", "id": 7, "run_started_at": "2026-10-08T17:43:00Z", "updated_at": "2026-10-08T17:53:00Z"},
        {"path": D, "status": "in_progress", "conclusion": None, "id": 8, "run_started_at": "2026-10-08T18:00:00Z"},
    ]
    steps = {7: [{"name": "Build", "started_at": "2026-10-08T17:44:00Z", "completed_at": "2026-10-08T17:48:00Z"},
                 {"name": "Wait for the full test suite to pass for this commit", "started_at": "2026-10-08T17:48:00Z", "completed_at": "2026-10-08T17:48:00Z"},
                 {"name": "Deploy to the idle copy, health-check, switch", "started_at": "2026-10-08T17:48:00Z", "completed_at": "2026-10-08T17:53:00Z"}]}
    ssum, slines = dm.speed_lines(sruns, steps)
    check(ssum == "1 deploy, run to live typically 10.0 min, tests 2.5 min", f"the speed summary ({ssum})")
    # A push held for the night builds and stops; a night run with nothing new
    # builds nothing. Neither is a deploy, and only the first is counted as held.
    held_runs = sruns + [
        {"path": D, "status": "completed", "conclusion": "success", "id": 9, "run_started_at": "2026-10-08T19:00:00Z", "updated_at": "2026-10-08T19:06:00Z"},
        {"path": D, "status": "completed", "conclusion": "success", "id": 10, "run_started_at": "2026-10-09T06:00:00Z", "updated_at": "2026-10-09T06:01:00Z"},
    ]
    held_steps = {**steps,
                  9: [{"name": "Build", "conclusion": "success"}, {"name": "Deploy to the idle copy, health-check, switch", "conclusion": "skipped"}],
                  10: [{"name": "Build", "conclusion": "skipped"}, {"name": "Deploy to the idle copy, health-check, switch", "conclusion": "skipped"}]}
    hsum, hlines = dm.speed_lines(held_runs, held_steps)
    check(hsum.startswith("1 deploy,") and "Pushes built and held for the night deploy: 1" in hlines,
          f"held and empty runs aren't deploys ({hsum}; {hlines[-1]})")
    check("Tests: 2 runs, typically 2.5 min (slowest 3.0)" in slines, "a failed test run is not timed")
    check(any("build 4.0, waiting for tests 0.0, server 5.0" in x for x in slines), "the deploy's parts, by step name")
    deploy_yml = (HERE.parent.parent / ".github" / "workflows" / "oracle-deploy.yml").read_text()
    check(all(f"name: {n}\n" in deploy_yml for n, _ in dm.DEPLOY_STEPS), "every timed step name is one oracle-deploy.yml has")
    check(dm.speed_lines([], {})[0] == "No deploys or test runs", "an empty day says so")

    # PostHog's free million a billing period (30 days from Oct 22 2026, 12:39 UTC, as its overview gave).
    utc = dt.timezone.utc
    start, end = dm.posthog_period(dt.datetime(2026, 11, 4, 22, 0, tzinfo=utc))
    check((start, end) == (dt.datetime(2026, 10, 22, 12, 39, 55, tzinfo=utc), dt.datetime(2026, 11, 21, 12, 39, 55, tzinfo=utc)),
          f"the period is the one PostHog's overview gave ({start} to {end})")
    check(dm.posthog_period(dt.datetime(2026, 11, 21, 13, 0, tzinfo=utc))[0] == dt.datetime(2026, 11, 21, 12, 39, 55, tzinfo=utc),
          "the next period starts where the last ended")
    line, warn = dm.posthog_allowance_line(514_341, dt.datetime(2026, 11, 4, 22, 0, tzinfo=utc))
    check(warn and "514,341 of the free 1,000,000" in line and "stops recording in about" in line,
          f"Nov 4's pace warns and says when it runs out ({line})")
    line, warn = dm.posthog_allowance_line(200_000, dt.datetime(2026, 11, 4, 22, 0, tzinfo=utc))
    check(not warn and "stops recording" not in line, f"a month well inside the million doesn't warn ({line})")
    # Nov 5 2026: the period's average kept warning after the site sent less. The last day's pace decides.
    line, warn = dm.posthog_allowance_line(560_000, dt.datetime(2026, 11, 5, 14, 0, tzinfo=utc), last_day=18_000)
    check(not warn and "the last day's pace (18,000 a day)" in line,
          f"a smaller last day projects at its own pace and doesn't warn ({line})")
    line, warn = dm.posthog_allowance_line(560_000, dt.datetime(2026, 11, 5, 14, 0, tzinfo=utc), last_day=40_000)
    check(warn and "stops recording in about 11 days" in line, f"a heavy last day still warns ({line})")

    # Dec 2 2026: a weekday morning projected every day left at a weekday's pace, weekends included (1.06 million
    # where the weekday and weekend mix gave about 880,000). The days left split by kind, in Eastern time.
    wk_left, we_left = dm.period_days_left(dt.datetime(2026, 12, 2, 12, 30, tzinfo=utc),
                                           dt.datetime(2026, 12, 21, 12, 39, 55, tzinfo=utc))
    check(abs(wk_left - 13.0069) < 0.001 and abs(we_left - 6.0) < 0.001,
          f"Wed Dec 2 7:30 AM to Mon Dec 21 7:39 AM is 13.0 weekdays and 6 weekend days ({wk_left:.4f}, {we_left:.4f})")

    def fortnight(last: dt.date, weekday: int, weekend: int, yesterday: int) -> dict:
        out = {last - dt.timedelta(days=i): (weekend if (last - dt.timedelta(days=i)).weekday() >= 5 else weekday)
               for i in range(1, 15)}
        out[last] = yesterday
        return out

    wed = dt.datetime(2026, 12, 2, 12, 30, tzinfo=utc)
    pace = dm.day_paces(fortnight(dt.date(2026, 12, 1), 30_000, 15_000, 30_000))
    check(pace == (30_000, 15_000), f"a weekday yesterday keeps weekends at their usual share ({pace})")
    projected = dm.posthog_projection(300_000, wed, fortnight(dt.date(2026, 12, 1), 30_000, 15_000, 30_000))
    check(abs(projected - (300_000 + 30_000 * 13.006887 + 15_000 * 6)) < 2,
          f"the rest is projected day by day, weekdays and weekends at their own pace ({projected:,.0f})")
    pace = dm.day_paces(fortnight(dt.date(2026, 12, 6), 30_000, 15_000, 15_000))
    check(pace == (30_000, 15_000), f"a Sunday yesterday (Monday's report) doesn't drag the weekdays down ({pace})")
    pace = dm.day_paces(fortnight(dt.date(2026, 12, 1), 30_000, 15_000, 18_000))
    check(pace == (18_000, 9_000), f"a quieter weekday after a fix lowers both at once ({pace})")
    only_weekdays = {d: n for d, n in fortnight(dt.date(2026, 12, 1), 30_000, 15_000, 30_000).items() if d.weekday() < 5}
    check(dm.day_paces(only_weekdays) == (30_000, 30_000), "with no weekend in the history, every day at yesterday's pace")
    check(dm.day_paces({}) is None, "no days, no pace")
    line, warn = dm.posthog_allowance_line(300_000, wed, days=fortnight(dt.date(2026, 12, 1), 30_000, 15_000, 30_000))
    check(not warn and "about 780,206 by Dec 21" in line and "30,000 a weekday and 15,000 a weekend day" in line,
          f"the line names both paces and doesn't warn inside the million ({line})")
    line, warn = dm.posthog_allowance_line(300_000, wed, days=fortnight(dt.date(2026, 12, 1), 50_000, 25_000, 50_000))
    check(warn and "stops recording in about" in line, f"a heavy week still warns and says when it runs out ({line})")

    print(f"\n{len(FAILS)} failure(s)")
    return 1 if FAILS else 0


def github_judges_each_workflow_by_its_newest_run() -> None:
    """A workflow is still failing when its newest run on main that passed or failed, whatever its age, failed.
    The 24-hour window started about 11 minutes after the previous morning's report began, so the report never saw
    its own red run (Nov 23 2026: four red mornings in a row read clean)."""
    def run(rid, conclusion, at, branch="main", name="Daily monitor"):
        return {"id": rid, "name": name, "path": ".github/workflows/x.yml", "head_branch": branch,
                "status": "completed", "conclusion": conclusion, "created_at": at, "updated_at": at}
    listed = [run(5, None, "2026-11-23T12:31:00Z") | {"status": "in_progress"},
              run(4, "cancelled", "2026-11-23T01:00:00Z"),
              run(3, "failure", "2026-11-22T22:00:00Z", branch="dependabot/x"),
              run(2, "failure", "2026-11-22T12:31:00Z"),
              run(1, "success", "2026-11-21T12:31:00Z")]
    check(dm.newest_decided(listed, "5")["id"] == 2,
          "the newest passed-or-failed run on main: not this run, a cancelled one or another branch's")
    check(dm.newest_decided(listed[:2], None) is None, "a workflow with no decided run on main has none")
    check(dm.newest_decided([run(9, "failure", "2026-11-23T12:00:00Z")], "9") is None,
          "the run building the report is never its own verdict")

    yesterday = run(2, "failure", "2026-11-22T12:31:00Z")
    v = dm.github_verdict([], {}, {"Daily monitor": yesterday}, {"Daily monitor": "A failed page check turns the run red"})
    check(v["status"] == "warn" and any(l.startswith("Daily monitor: newest run failed at Nov 22, 7:31 AM EST")
                                        and "A failed page check turns the run red" in l for l in v["lines"]),
          "a red run older than the window still reads failing, with its time and the step that failed", str(v))
    check("1 workflow's newest run failed" in v["summary"], f"the summary counts it ({v['summary']})")

    ingest = "Case status (direct from DOL)"
    day = [run(11, "failure", "2026-11-23T03:00:00Z", name=ingest), run(12, "success", "2026-11-23T05:00:00Z", name=ingest)]
    v = dm.github_verdict(day, {}, {ingest: day[1]})
    check(v["status"] == "ok" and any("1 failed, then passed at" in l for l in v["lines"]),
          "a failure the workflow has since passed is a tally, never a task", str(v))
    v = dm.github_verdict(day[:1], {}, {ingest: day[0]})
    check(v["status"] == "fail", "a data workflow whose newest run failed fails the section", str(v))
    v = dm.github_verdict(day[:1], {}, {})
    check(v["status"] == "fail" and any("still failing" in l for l in v["lines"]),
          "a workflow whose newest run couldn't be read falls back on the 24-hour tally", str(v))
    check("github_verdict" in dm.github_section.__code__.co_names, "the section uses the verdict")

    # A step that failed inside a passed run: GitHub calls the step passed, so its own note is the only trace.
    flows = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".github", "workflows")
    says = {f".github/workflows/{f}" for f in os.listdir(flows)
            if f"title={dm.CARRIED_ON}::" in open(os.path.join(flows, f), encoding="utf-8").read()}
    check(says == dm.CARRY_ON_WORKFLOWS, "the report reads every workflow that can carry on past a failure", str(says))
    path = ".github/workflows/oracle-deploy.yml"
    shipped = run(21, "success", "2026-11-23T05:00:00Z", name="Oracle build and deploy") | {"path": path}
    real, asked = dm.http_json, []
    def fake(url, _headers=None):
        asked.append(url)
        if url.endswith("/jobs"):
            return {"jobs": [{"id": 7, "conclusion": "success"}]}
        return [{"title": "Carried on", "message": "Bing was not told"}, {"title": "Carried on", "message": "Bing was not told"},
                {"title": "", "message": "a plain notice"}]
    dm.http_json = fake
    try:
        went = dm.carried_on([shipped, shipped | {"id": 22}, shipped | {"id": 23, "conclusion": "failure"}], {path: "Deploy"})
        dm.http_json = lambda *_a: (_ for _ in ()).throw(OSError("down"))
        unread = dm.carried_on([shipped], {path: "Deploy"})
    finally:
        dm.http_json = real
    check(went == {"Deploy": ["Bing was not told"]}, "a passed run's own notes are named once each", str(went))
    check(not any("/23/" in u for u in asked), "a failed run is read by its failed step, never twice")
    check("couldn't be read" in unread["Deploy"][0], "notes that couldn't be read say so", str(unread))
    v = dm.github_verdict([shipped], {path: "Deploy"}, {"Deploy": shipped}, {}, went)
    check(v["status"] == "warn" and any("passed, but Bing was not told" in l for l in v["lines"]),
          "a release that went on past a failure asks for a look", str(v))


def site_audit_says_what_grew() -> None:
    """The weekly site audit (scripts/site_audit.py writes perm_docs['site_audit'] each night): a week that grew
    or read too little of the sitemap warns, a job that stopped fails, and an ordinary week is OK with its counts."""
    now = 1_800_000_000_000
    hour = 3_600_000
    night = {"day": "2026-11-22", "slice": 6, "finishedAt": now - 8 * hour, "read": 26104, "planned": 26104,
             "stragglers": 0, "left": 0, "stoppedBy": "done", "refused": 0}
    week = {"week": "2026-11-22", "complete": True, "sitemap": 182729, "read": 182700, "unread": 29,
            "coverage": 182700 / 182729, "counts": {"orphan": 3713, "title_long": 24},
            "examples": {"orphan": [{"path": "/soc-codes/a"}, {"path": "/soc-codes/b"}],
                         "title_long": [{"path": "/perm-industries/x", "detail": "67 characters"}]},
            "rises": [], "comparedWith": "2026-11-15", "before": {"orphan": 3713, "title_long": 24}}
    calm = {"night": night, "latestWeek": week, "mail": {}}
    v = dm.site_audit_verdict(calm, now)
    check(v["status"] == "ok" and "182,700" in v["summary"], "site audit: a full week with nothing grown is OK", str(v))
    check(any("3,713" in ln and "/soc-codes/a" in ln for ln in says(v)), "site audit: each count is said with examples",
          str(says(v)))
    grew = dict(calm, latestWeek=dict(week, counts={"orphan": 3720, "title_long": 24, "big": 1},
                                      rises=[{"family": "orphan", "before": 3713, "now": 3720, "new": False},
                                             {"family": "big", "before": 0, "now": 1, "new": True}]))
    v = dm.site_audit_verdict(grew, now)
    check(v["status"] == "warn" and "2 problems grew" in v["summary"], "site audit: a week that grew warns", str(v))
    check(any("up from 3,713" in ln for ln in says(v)) and any("new this week" in ln for ln in says(v)),
          "site audit: what grew says by how much", str(says(v)))
    short = dict(calm, latestWeek=dict(week, complete=False, read=150000, unread=32729, coverage=150000 / 182729))
    v = dm.site_audit_verdict(short, now)
    check(v["status"] == "warn" and "82%" in v["summary"], "site audit: a week that read too little warns", str(v))
    # While the first five-week pass over the employer pages runs (to Dec 27 2026), a short week is a line, not a warning:
    # nobody can make the cycle finish sooner (Nov 26 2026).
    early = int(dt.datetime(2026, 12, 6, 12, tzinfo=dt.timezone.utc).timestamp() * 1000)
    v_early = dm.site_audit_verdict(dict(short, at=early), early)
    check(v_early["status"] != "warn" and any("Dec 27" in ln for ln in v_early.get("lines", []) + [v_early["summary"]]),
          "site audit: a short week during the first employer pass is a line with its end date", str(v_early))
    stopped = dict(calm, night=dict(night, finishedAt=now - 60 * hour))
    v = dm.site_audit_verdict(stopped, now)
    check(v["status"] == "fail" and "permtracker-site-audit" in v["summary"], "site audit: a job that stopped fails",
          str(v))
    cut = dict(calm, night=dict(night, stoppedBy="the front door didn't answer 20 pages in a row", left=900))
    check(any("stopped early because the front door didn't answer" in ln for ln in says(dm.site_audit_verdict(cut, now))),
          "site audit: a night cut short says why")
    check(dm.site_audit_verdict(None, now)["status"] == "warn", "site audit: no run yet is a warning")
    # Nov 23 2026: a sweep's timer read as a sweep running, so each night waited out its window and read 1 page.
    held = dict(calm, night=dict(night, read=1, left=26103, stoppedBy="deadline", pausedSeconds=21000,
                                 pauseReasons={"sweep": 1}))
    v = dm.site_audit_verdict(held, now)
    check(v["status"] == "fail" and "1 of 26,104" in v["summary"] and "a DOL sweep" in v["summary"],
          "site audit: a night that read under 1% of its plan fails and says what held it up", str(v))
    v = dm.site_audit_verdict(dict(calm, night=dict(night, read=3, left=26101, stoppedBy="deadline")), now)
    check(v["status"] == "fail" and "no reason was recorded" in v["summary"],
          "site audit: and says so when the night recorded no reason", str(v))
    short_v = dm.site_audit_verdict(short, now)
    check(not any(ln.startswith(("Sitemap pages no other page links to", "Sitemap pages not read"))
                  for ln in short_v["lines"]),
          "site audit: an incomplete week leaves out the orphan and unread counts", str(short_v["lines"]))
    check(any(ln.startswith("Titles over 60 characters") for ln in short_v["lines"]),
          "site audit: and keeps the counts that don't depend on reading every page", str(short_v["lines"]))
    first = {"night": night, "mail": {}}
    v = dm.site_audit_verdict(first, now)
    check(v["status"] == "ok" and "first" in v["summary"], "site audit: the first week still running is OK", str(v))
    unsent = dict(calm, mail={"pending": {"week": "2026-11-22", "subject": "s", "text": "t"}, "lastError": "HTTP 502"})
    v = dm.site_audit_verdict(unsent, now)
    check(v["status"] == "warn" and "email" in v["summary"], "site audit: an alert email that wasn't sent warns", str(v))
    check("site_audit_section" in dm.build.__code__.co_names, "site audit: the morning report runs the section")


def data_section_reads_the_scorecard_alarms() -> None:
    """The scorecard's alarms, worked out by the site (scorecard/alarms.ts),
    reach the email and turn the data section amber; the other estimates get
    a line each."""
    import os
    import types

    priv = {
        "alarms": ["Wage-request months: no case graded yet, though 12 predicted dates passed a week ago or more."],
        "pwd": {"bySource": {"ours": {"all": {"recorded": 234, "graded": 12, "typicalMissDays": 9},
                                      "byModel": {"pwd-queue": {"recorded": 234, "graded": 12, "typicalMissDays": 9}}}}},
        "seasonal": {"bySource": {"ours": {"all": {"recorded": 30, "graded": 0, "typicalMissDays": None}}}},
    }

    def query_rows(_db, sql, _args=None):
        if "COUNT(*)" in sql:
            return [[5]]
        if "scorecard_rivals" in sql:
            return [[json.dumps(priv)]]
        return []

    fake = types.ModuleType("lib_db")
    fake.Database = lambda *a, **k: None
    fake.query_rows = query_rows
    saved = sys.modules.get("lib_db")
    sys.modules["lib_db"] = fake
    os.environ.setdefault("DATABASE_URL", "http://x")
    os.environ.setdefault("DATABASE_AUTH_TOKEN", "x")
    try:
        sec = dm.data_section(0)
    finally:
        if saved is not None:
            sys.modules["lib_db"] = saved
        else:
            del sys.modules["lib_db"]
    lines = sec["lines"]
    check(sec["status"] == "warn", "a scorecard alarm turns the data section amber")
    check(any(l.startswith("Scorecard alarm: Wage-request months: no case graded yet") for l in lines),
          "the alarm is printed in the site's own words")
    check("Scorecard, wage-request months: 234 recorded, 12 graded, too early to read" in lines,
          "the wage-request estimate gets its own line")
    check("Scorecard, H-2A, H-2B and CW-1 dates: 30 recorded, none old enough to grade" in lines,
          "a seasonal record with no grade yet says so without a miss")
    early = {"recorded": 90, "graded": 60, "typicalMissDays": 19}
    done = {"through": "2026-10-20", "recorded": 40, "graded": 38, "typicalMissDays": 6}
    got = dm.seasonal_line({"all": early, "byModel": {"H-2A-start": {**early, "complete": {"graded": 0, "typicalMissDays": None}},
                                                      "H-2A-start-first-rule": {**early, "complete": done},
                                                      "H-2B-filed-season": {**early, "complete": done}}})
    check(got == "Scorecard, H-2A, H-2B and CW-1 dates: 90 recorded; H-2B-filed-season, 38 graded, typical miss 6 days",
          "seasonal grades are the finished recordings' alone, the retired rule left out", str(got))
    check(dm.seasonal_line({"all": early, "byModel": {"H-2A-start": early}}).endswith("90 recorded, none old enough to grade"),
          "a summary from before the finished grades prints no early miss")

    # A bulletin State hasn't published is a plain line, never an alarm (Nov 23 2026: it counted among the morning's
    # things to look at, though nobody here can act on State being late).
    et = dm.ET
    read_at = int(dt.datetime(2026, 11, 22, 12, 25, tzinfo=et).timestamp() * 1000)
    now_ms = int(dt.datetime(2026, 11, 23, 7, 30, tzinfo=et).timestamp() * 1000)
    line = dm.bulletin_wait_line(("bulletin:2026-12", "2026-11-13"), read_at, now_ms)
    check(line == "December 2026's visa bulletin is 10 days past our estimate (Fri Nov 13); State hadn't posted it "
                  "when the bulletin read last checked, Sun Nov 22, 12:25 PM EST.", "a late bulletin is said plainly",
          str(line))
    check(dm.bulletin_wait_line(("bulletin:2026-12", "2026-11-25"), read_at, now_ms) is None,
          "a bulletin not yet past our estimate says nothing")
    held = {"uscis-monthly-report-2026-10"}
    check("November 2026" in (dm.month_post_line("2026-11", held) or ""), "a month of USCIS's report with no write-up is a line")
    check(dm.month_post_line("2026-10", held) is None, "a month already written up says nothing")
    check(dm.month_post_line(None, held) is None, "no month held says nothing")
    behind = dm.older_quarter_line((2026, 4), {"a-guide": (2026, 3), "b-guide": (2026, 4)}) or ""
    check("a-guide" in behind and "b-guide" not in behind, "a guide on an older quarter is a line, one on the newest isn't")
    check(dm.older_quarter_line((2027, 1), {"a-guide": (2026, 4)}) is not None, "a new fiscal year's first quarter is newer than the last one's fourth")
    check(dm.older_quarter_line((2026, 4), {"b-guide": (2026, 4)}) is None, "guides on the newest quarter say nothing")
    check(dm.guide_quarters().get("ead-and-advance-parole-timelines", (0, 0))[0] >= 2026, "the guides that link the quarterly file are found")
    printed = [("2026-12-17", "2026-25758", "Termination of the Designation of Sudan for Temporary Protected Status"),
               ("2027-01-05", "2027-00012", "Extension of the Designation of Ukraine for Temporary Protected Status")]
    unread = dm.tps_notice_lines(printed, dm.tps_record_numbers())
    check(len(unread) == 1 and "Ukraine" in unread[0] and "2027-00012" in unread[0], "a TPS notice the record hasn't read is a line, one it has isn't")
    check(dm.tps_notice_lines(None, set()) == [], "no TPS notice read says nothing")
    orders = json.loads((pathlib.Path(dm.__file__).parent / "data" / "federal_closings.json").read_text())
    eo = lambda n, signed, title: {"executive_order_number": n, "signing_date": signed, "title": title, "html_url": "https://x"}  # noqa: E731
    closing = "Providing for the Closing of Executive Departments and Agencies of the Federal Government on "
    said = dm.closing_order_lines([eo("14501", "2027-12-10", closing + "December 24, 2027"),
                                   eo("14444", "2026-12-11", closing + "December 24, 2026"),
                                   eo("14502", "2027-12-11", "Half-Day Closing of Executive Departments on December 31, 2027"),
                                   eo("13682", "2014-12-05", closing + "December 26, 2014"),
                                   eo("14503", "2027-12-12", "An order on something else that cites a closing")], orders)
    check(len(said) == 1 and "14501" in said[0], "a closing order the list lacks is a line; one it has, a half day and an old one aren't", str(said))
    check("closing_orders" in dm.data_section.__code__.co_names, "the data section asks for closing orders")
    check("uscis-monthly-report-2026-10" in dm.blog_slugs(), "the blog's own posts are read from the repository")
    check(dm.bulletin_wait_line(None, read_at, now_ms) is None, "no bulletin waiting says nothing")
    check("never checked" in (dm.bulletin_wait_line(("bulletin:2026-12", "2026-11-13"), None, now_ms) or ""),
          "a bulletin read that never checked in says so")
    check("bulletin_wait_line" in dm.data_section.__code__.co_names, "the data section prints it")


def long_lines_end_at_a_sentence() -> None:
    """Convex keeps LINE_MAX characters of a line and drops the rest wherever
    it falls; the report shortens a longer line itself, at a sentence."""
    ts = (HERE.parent / "convex" / "lib" / "dailyReportCompose.ts").read_text()
    cap = re.search(r"\.map\(\(l\) => String\(l\)\.slice\(0, (\d+)\)\)", ts)
    check(cap is not None and int(cap.group(1)) == dm.LINE_MAX,
          f"LINE_MAX matches the cap Convex puts on each line ({cap.group(1) if cap else None})")
    scap = re.search(r"summary: String\(x\.summary \?\? \"\"\)\.slice\(0, (\d+)\)", ts)
    check(scap is not None and int(scap.group(1)) == dm.SUMMARY_MAX,
          f"SUMMARY_MAX matches the cap Convex puts on a summary ({scap.group(1) if scap else None})")
    once = dm.section("perf", "Page speed", "warn", "Pages are slow.", ["Pages are slow.", "Last hour: fine."])
    check(once["lines"] == ["Last hour: fine."], f"a section's lead warning isn't printed twice ({once['lines']})")
    long_warn = "A warning that runs long. " * 20
    kept = dm.section("perf", "Page speed", "warn", long_warn, [long_warn])
    check(len(kept["summary"]) <= dm.SUMMARY_MAX and len(kept["lines"]) == 1,
          "a lead warning too long for the summary keeps its line under it")
    short = "Scorecard, ours: typically 4 days off."
    check(dm.fit(short) == short, "a short line is left alone")
    # The shape that was cut on Oct 9 2026: a headline, then one sentence per point.
    rival = ("Scorecard, Rival A: Rival A leads so far, not clearly yet. "
             + " ".join(f"Point {i} says something about the cases both of us dated and how far each was off." for i in range(9)))
    out = dm.fit(rival)
    check(len(rival) > dm.LINE_MAX and len(out) <= dm.LINE_MAX, f"a long line fits the cap ({len(out)})")
    check(out.endswith("off." + dm.MORE), f"it ends at a whole sentence and points to the admin page ({out[-50:]!r})")
    words = "word " * 120
    w = dm.fit(words.strip())
    check(len(w) <= dm.LINE_MAX and w.endswith("word..."), "a line with no sentence to end at stops at a whole word")
    sec = dm.section("data", "The data", "ok", "s", [short, rival])
    check(sec["lines"][0] == short and len(sec["lines"][1]) <= dm.LINE_MAX, "every section line is fitted")


def busy_replies_are_tried_again() -> None:
    """A busy or failed reply (429, 5xx) is tried again; a refusal (404) is
    not; and a section that still fails names the status code."""
    import email.message
    import urllib.error

    def fail(code):
        hdrs = email.message.Message()
        return urllib.error.HTTPError("https://example.test", code, "x", hdrs, None)

    class Body(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    real_open, real_sleep = dm.urllib.request.urlopen, dm.time.sleep
    slept: list[float] = []
    try:
        dm.time.sleep = slept.append
        answers = [fail(503), fail(504), Body(b'{"results": [1]}')]

        def opener(*_a, **_k):
            a = answers.pop(0)
            if isinstance(a, Exception):
                raise a
            return a

        dm.urllib.request.urlopen = opener
        try:
            got = dm.http_json("https://example.test")
        except urllib.error.HTTPError as e:
            got = f"HTTP {e.code} raised"
        check(got == {"results": [1]} and slept == [5, 15],
              f"two busy replies are waited out and the third answer is read (got {got}, waits {slept})")
        calls = []

        def refuse(*_a, **_k):
            calls.append(1)
            raise fail(404)

        dm.urllib.request.urlopen = refuse
        try:
            dm.http_json("https://example.test")
            check(False, "a 404 raises")
        except urllib.error.HTTPError:
            check(len(calls) == 1, "a 404 is not tried again")

        slept.clear()
        answers = [urllib.error.URLError(ConnectionResetError("reset")), TimeoutError("timed out"), Body(b'{"results": [2]}')]
        dm.urllib.request.urlopen = opener
        try:
            got = dm.http_json("https://example.test")
        except Exception as e:  # noqa: BLE001 - the check below names it
            got = f"{type(e).__name__} raised"
        check(got == {"results": [2]} and slept == [5, 15],
              f"a dropped connection and a timeout are tried again (got {got}, waits {slept})")

        def always_busy(*_a, **_k):
            raise fail(504)

        dm.urllib.request.urlopen = always_busy
        sec = dm.guarded("traffic", "Traffic", lambda: dm.http_json("https://example.test"))
        check(sec["status"] == "unknown" and sec["summary"] == "could not be read (HTTP 504)",
              f"a section that still fails names the status code ({sec['summary']})")
    finally:
        dm.urllib.request.urlopen, dm.time.sleep = real_open, real_sleep


def ai_assistant_visits_are_counted() -> None:
    """Visits ChatGPT, Perplexity and the other assistants send, from the referrer or the utm_source they add."""
    check(dm.assistant_of("chatgpt.com", None) == "ChatGPT" and dm.assistant_of("www.perplexity.ai", None) == "Perplexity",
          "an assistant's own domain names it")
    check(dm.assistant_of("$direct", "https://permtracker.app/perm-queue?utm_source=chatgpt.com") == "ChatGPT",
          "ChatGPT's utm_source names it when the referrer is gone")
    check(dm.assistant_of("google.com", "https://permtracker.app/?utm_source=newsletter") is None
          and dm.assistant_of("notchatgpt.com", None) is None, "a search engine, another utm or a lookalike domain is not an assistant")
    rows = [
        ("2026-10-27", "chatgpt.com", None, "/perm-queue", 3),
        ("2026-10-27", "$direct", "https://permtracker.app/?utm_source=chatgpt.com", "/", 2),
        ("2026-10-27", "perplexity.ai", None, "/perm-queue", 1),
        ("2026-10-26", "gemini.google.com", None, "/visa-bulletin", 4),
        ("2026-10-27", "google.com", None, "/", 50),
    ]
    summary, lines = dm.ai_referral_lines(rows, "2026-10-27")
    check(summary == "About 6 visits from AI assistants yesterday (ChatGPT 5, Perplexity 1); 10 in 8 days",
          f"yesterday's assistant visits by assistant, and the week ({summary})")
    check(any(ln.startswith("Landing pages yesterday: /perm-queue 4, / 2") for ln in lines), f"the pages they land on ({lines})")
    check(dm.ai_referral_lines([], "2026-10-27")[0] == "No visits from AI assistants in 8 days", "none says so")
    fetched = {"day": "2026-11-24", "total": 1459, "byAgent": {"ChatGPT": 1192, "Claude": 230, "DuckDuckGo": 35, "Perplexity": 2},
               "topPages": [["/perm-case-status", 251], ["/mcp", 152], ["/case-search", 84], ["/robots.txt", 23], ["/x", 1]]}
    got = dm.assistant_fetch_line(fetched, "2026-11-24")
    check(got == "1,459 pages fetched by people's AI assistants yesterday (ChatGPT 1,192, Claude 230, DuckDuckGo 35, "
          "Perplexity 2); most: /perm-case-status 251, /mcp 152, /case-search 84, /robots.txt 23",
          f"yesterday's assistant fetches, by assistant and page ({got})")
    check("newest count is for 2026-11-23" in dm.assistant_fetch_line(dict(fetched, day="2026-11-23"), "2026-11-24"),
          "an old count says which day it's for")
    check("not counted yet" in dm.assistant_fetch_line(None, "2026-11-24"), "no count yet says so")
    # Cloudflare's data rule against the route list (bin/permtracker-perf, perm_docs['cf_data_rule'], once a day).
    good = {"day": "2026-12-07", "routes": 23, "ruleFound": True, "enabled": True, "ok": True, "missing": [], "extra": []}
    check(dm.data_rule_line(good, "2026-12-07") == ("Cloudflare's browser check covers all 23 data routes the list marks", "ok"),
          "rule: a rule written from the list is OK", str(dm.data_rule_line(good, "2026-12-07")))
    line, st = dm.data_rule_line(dict(good, ok=False, missing=["/api/consular-scheduling", "/api/case-search"]), "2026-12-07")
    check(st == "warn" and "misses 2 data routes the list marks: /api/consular-scheduling, /api/case-search" in line
          and "scripts/data/data_routes.json" in line, "rule: a missing route warns, names it and says how to fix", line)
    line, st = dm.data_rule_line(dict(good, extra=["/api/old-route"]), "2026-12-07")
    check(st == "ok" and "still checks /api/old-route" in line, "rule: a retired route still checked is said, not warned", line)
    check(dm.data_rule_line(dict(good, ok=False), "2026-12-07")[1] == "warn", "rule: names all but differs from the list warns")
    check(dm.data_rule_line(dict(good, ruleFound=False, ok=False), "2026-12-07")[1] == "warn", "rule: no rule found warns")
    check("switched off" in dm.data_rule_line(dict(good, enabled=False), "2026-12-07")[0], "rule: a disabled rule says so")
    line, st = dm.data_rule_line(dict(good, day="2026-12-04"), "2026-12-07")
    check(st == "warn" and "last checked 2026-12-04" in line, "rule: a check that stopped warns with its day", line)
    check(dm.data_rule_line(dict(good, day="2026-12-06"), "2026-12-07")[1] == "ok", "rule: yesterday's check still counts")
    check(dm.data_rule_line(None, "2026-12-07")[1] == "warn", "rule: never checked warns")
    checks = {"day": "2026-11-30", "model": "gemini-2.5-flash", "asked": 3, "cited": 1, "results": [
        {"q": "How long does PERM take?", "status": "ok", "cited": False},
        {"q": "How do I check my PERM case?", "status": "ok", "cited": True},
        {"q": "Where is the EB-2 India cutoff?", "status": "ok", "cited": False},
        {"q": "A question that failed", "status": "error 429", "cited": False}]}
    got = dm.ai_answer_line(checks, "2026-12-01")
    check(got == "AI answers (gemini-2.5-flash with Google Search, 2026-11-30): this site cited in 1 of 3; not cited for: "
          "How long does PERM take?; Where is the EB-2 India cutoff?", f"the week's AI answers and the misses ({got})")
    check("12 days old" in dm.ai_answer_line(checks, "2026-12-12"), "an old check says how old")
    check("not checked yet" in dm.ai_answer_line(None, "2026-12-01"), "no check yet says so")

    # The query names its row cap (PostHog's default is 100 rows, which cut 1,501 rows to a sample, Nov 18 2026), and
    # an answer that fills the cap says so in a line.
    seen: list[str] = []
    real_http = dm.http_json
    try:
        def fake(url, headers, body):
            seen.append(json.loads(body)["query"]["query"])
            return {"results": [["2026-10-27", "chatgpt.com", None, "/perm-queue", 1]] * dm.AI_ROWS_CAP}
        dm.http_json = fake
        _, capped = dm.ai_referrals("key")
    finally:
        dm.http_json = real_http
    check(seen and f"LIMIT {dm.AI_ROWS_CAP}" in seen[0], f"the AI query sets its own row cap ({seen[:1]})")
    check("sampled_one_in" in seen[0], "the AI query counts a sampled load for the loads it stands for")
    check(any("row cap" in ln for ln in capped), f"a full answer says the cap was reached ({capped[-1:]})")


def funnel_reads_the_week() -> None:
    """The week's funnel, a lookup to a saved case, against the week before (requirements row P4)."""
    this = {"lookups": 2454, "alerts": 231, "accounts": 24, "cases": 16}
    last = {"lookups": 2301, "alerts": 210, "accounts": 19, "cases": 12}
    got = dm.funnel_line(this, last)
    check(got == "The week's funnel: 2,454 case lookups, 231 alert sign-ups (9.4 per 100 lookups), 24 new accounts, "
          "16 saved cases. The week before: 2,301, 210 (9.1 per 100), 19, 12",
          "the funnel line: each step, alerts per 100 lookups, and the week before", got)
    got = dm.funnel_line({"lookups": 0, "alerts": 0, "accounts": 0, "cases": 0}, None)
    check(got == "The week's funnel: 0 case lookups, 0 alert sign-ups, 0 new accounts, 0 saved cases",
          "an empty week says its zeros, with no share of nothing and no week before", got)
    check(set(dm.FUNNEL_EVENTS) == {"lookups", "alerts", "accounts", "cases"}
          and all(events and all(isinstance(e, str) and e for e in events) for events in dm.FUNNEL_EVENTS.values()),
          "every step names its events")
    # A case is saved three ways: the case manager's add page (case_created), a number added to the waiting side's
    # road (road_number_added) and a road started from dates (road_started_from_dates). Each counts as a saved case.
    seen: list[str] = []
    real_http = dm.http_json
    try:
        def fake(url, headers, body):
            seen.append(json.loads(body)["query"]["query"])
            return {"results": [["case_created", 1, 1], ["road_number_added", 1, 3], ["road_started_from_dates", 1, 2],
                                ["road_number_added", 0, 4], ["case_lookup_submitted", 1, 50]]}
        dm.http_json = fake
        this, last = dm.funnel_counts("key")
    finally:
        dm.http_json = real_http
    check(this["cases"] == 6 and last["cases"] == 4 and this["lookups"] == 50,
          "a case saved on the road counts as a saved case, beside the add page's", f"{this} {last}")
    check(bool(seen) and all(f"'{e}'" in seen[0] for e in ("case_created", "road_number_added", "road_started_from_dates")),
          "the funnel's query asks for every way a case is saved", seen[0] if seen else "no query")


def the_nine_figures_are_always_nine() -> None:
    """One section holds the nine figures, each on its own line whether or not it could be read."""
    gsc = {"week": ["2026-12-15", "2026-12-21"], "impressions": [1000, 1500], "clicks": [90, 120], "topThree": [4, 6],
           "intents": [{"intent": "something else", "impressions": [300, 500]}, {"intent": "our name", "impressions": [80, 70]},
                       {"intent": "how to", "impressions": [100, 200]}]}
    ga = {"day": "2026-12-23", "yesterday": {"activeUsers": 900, "newUsers": 650}}
    score = {"perm": {"bySource": {"ours": {"all": {"graded": 120, "typicalMissDays": 9}}}}}
    ai = {"cited": 5, "asked": 12, "day": "2026-12-21"}
    funnel = ({"alerts": 231}, {"alerts": 210})
    links = {"reads": [{"day": "2026-12-14", "sites": 63, "links": 322}, {"day": "2026-12-24", "sites": 83, "links": 363}]}
    got = dm.kpi_lines(gsc, ga, score, ai, funnel, links)
    week = "2026-12-15 to 2026-12-21"
    check(got == [
        f"Google impressions and clicks, {week}: 1,500 impressions (week before 1,000), 120 clicks (week before 90)",
        f"Impressions without our name, of the searches Google names, {week}: 700 (week before 400)",
        f"Searches for our name, {week}: 70 impressions (week before 80)",
        f"Searches we rank in the top 3 for, {week}: 6 (week before 4)",
        "Cited by AI: 5 of 12 fixed questions, checked 2026-12-21",
        "Sites linking to us (referring domains): 83 sites, 363 links, read 2026-12-24 (63 sites on 2026-12-14)",
        "Alert sign-ups, last 7 days: 231 (week before 210)",
        "Returning people, 2026-12-23: 250 of 900",
        "PERM estimates: 120 graded, typical miss 9 days",
    ], "kpi: the nine figures, each with its days", str(got))
    check("no count kept yet" in dm.kpi_lines(gsc, ga, score, ai, funnel)[5], "kpi: no link count kept yet says so")
    none = dm.kpi_lines(None, None, None, None, None)
    check(len(none) == 9 and sum("couldn't be read" in x for x in none) == 8 and " 0" not in "".join(none),
          "kpi: a figure that couldn't be read says so, never a zero", str(none))
    old = dm.kpi_lines({k: v for k, v in gsc.items() if k != "topThree"}, ga, score, ai, funnel)
    check("not counted until the next Search Console pull" in old[3] and len(old) == 9,
          "kpi: a read from before the top-3 count says so", old[3])
    few = dm.kpi_lines(gsc, ga, {"perm": {"bySource": {"ours": {"all": {"graded": 3, "typicalMissDays": 1}}}}}, ai, funnel)
    check(few[8] == "PERM estimates: 3 graded, too early to read", "kpi: too few grades give no typical miss", few[8])


def mac_section_reads_the_macs_own_check() -> None:
    """perm_docs['mac_health'], which the owner's Mac sends after its own check every two hours (Nov 24 2026)."""
    now_ms = int(dt.datetime(2026, 11, 24, 12, 30, tzinfo=dt.timezone.utc).timestamp() * 1000)  # 7:30 AM ET
    good = {"at": "2026-11-24T07:05:00-05:00", "ok": True, "problems": [], "notes": [], "freeGb": 7.0,
            "asks": {"total": 96, "open": 64, "behind": [], "unreadable": 0, "error": None}}
    v = dm.mac_verdict
    r = v(good, now_ms)
    check(r["key"] == "mac" and r["status"] == "ok" and "7.0 GB free" in r["summary"], f"a clean check reads ok ({r['summary']})")
    check(v(None, now_ms)["status"] == "off", "no check yet is off, never a failure")
    late = v({**good, "at": "2026-11-23T17:05:00-05:00"}, now_ms)
    check(late["status"] == "warn" and "5:05 PM" in late["summary"], f"a check over 12 hours old warns with its time ({late['summary']})")
    check(v({**good, "at": "not a time"}, now_ms)["status"] == "warn", "a check with no readable time warns")
    bad = v({**good, "ok": False, "problems": ["A job: failed twice in a row"]}, now_ms)
    check(bad["status"] == "warn" and bad["summary"] == "A job: failed twice in a row", f"a problem warns and leads ({bad['summary']})")
    check(v({**good, "ok": False}, now_ms)["status"] == "warn", "not ok with no problem named still warns")
    behind = v({**good, "asks": {**good["asks"], "behind": ["G3", "N4"]}}, now_ms)
    check(behind["status"] == "ok" and "2 asks past their date" in behind["summary"]
          and any("G3, N4" in ln for ln in behind["lines"]), f"asks past their date are named, without turning the section yellow ({behind})")
    broken = v({**good, "asks": {**good["asks"], "error": "ASKS.md missing"}}, now_ms)
    check(broken["status"] == "warn" and any("ASKS.md missing" in ln for ln in [broken["summary"], *broken["lines"]]),
          "an asks list that can't be read warns")
    check(v({**good, "asks": None}, now_ms)["status"] == "warn", "no asks count at all warns")
    noted = v({**good, "notes": ["A reader: 3 chats not found"]}, now_ms)
    check(noted["status"] == "ok" and "A reader: 3 chats not found" in noted["lines"], "notes are listed under an ok")

    # Our figures against DOL's own (figure_scores, D11, Nov 25 2026): the newest row per figure and scope, plain
    # lines, never amber (counting every open case sits outside DOL's scope by design).
    rows = [("perm.pending", "DOL's apparent scope", "2026-09-30", "cases", "89969", "90121", "-152.0", "-0.17", "1"),
            ("perm.pending", "every open case", "2026-09-30", "cases", 92931, 90121, 2810, 3.12, 0),
            ("perm.pending", "every open case", "2026-06-30", "cases", 1, 1, 0, 0, 1),
            ("perm.analyst_review_mean_30d", "analyst review decisions", "2026-10-31", "days", 300.8, 300, 0.8, 0.27, 1)]
    got = dm.official_score_lines(rows)
    check(got == [
        "Against DOL: PERM analyst review, mean of the last 30 days, Oct 31 2026: ours 300.8 days, DOL's 300.0, "
        "0.8 over (0.27%), inside tolerance",
        "Against DOL: PERM pending (DOL's apparent scope), Sep 30 2026: ours 89,969, DOL's 90,121, 152 under (0.17%), "
        "inside tolerance",
        "Against DOL: PERM pending (every open case), Sep 30 2026: ours 92,931, DOL's 90,121, 2,810 over (3.12%), "
        "outside tolerance",
    ], "official scores: the newest row per figure and scope, each in one plain line", str(got))
    check(dm.official_score_lines(None) == [] and dm.official_score_lines([]) == [], "no scores yet says nothing")
    # USCIS's receipts a month (R4-USCIS step 1, Dec 1 2026): named for USCIS and the month, the newest month per form.
    scope = "the sample's online IOE09 numbers, by received month"
    uscis = [("uscis.receipts.I-765", scope, "2026-10-31", "receipts", 61181, 138705, -77524.0, -55.89, 0),
             ("uscis.receipts.I-765", scope, "2026-09-30", "receipts", 55310, 137669, -82359.0, -59.82, 0)]
    got = dm.official_score_lines(rows[:1] + uscis)
    check(got[-1] == f"Against USCIS: I-765 receipts ({scope}), October 2026: ours 61,181, USCIS's 138,705, 77,524 "
          "under (55.89%), outside tolerance" and len(got) == 2 and got[0].startswith("Against DOL: "),
          "a USCIS score says USCIS and its month, a DOL score still says DOL", str(got))
    # Each score's kind (Dec 9 2026): a wider count shown beside a score says so, a part of the agency's count reads
    # as the share it covers, never "outside tolerance", and a part above the whole says it needs a check.
    got = dm.official_score_lines([
        ("perm.pending", "every open case", "2026-09-30", "cases", 92931, 90121, 2810, 3.12, 0, "context"),
        ("uscis.receipts.I-130", scope, "2026-10-31", "receipts", 26438, 47268, -20830.0, -44.07, 0, "coverage"),
        ("uscis.receipts.I-751", scope, "2026-10-31", "receipts", 12230, 11657, 573.0, 4.92, 0, "coverage"),
        ("uscis.receipts.I-751", scope, "2026-09-30", "receipts", 12035, 13073, -1038.0, -7.94, 0, "coverage"),
        ("uscis.receipts.N-400", scope, "2026-10-31", "receipts", 30000, 29000, 1000.0, 3.45, 0, "coverage"),
        ("uscis.receipts.N-400", scope, "2026-09-30", "receipts", 20000, 47000, -27000.0, -57.4, 0, "coverage"),
        ("pwd.pending_perm", "received 2026-08", "2026-11-30", "requests", 5231, 5090, 141.0, 2.77, 0, "score")])
    check(got == [
        "Against DOL: PERM pending (every open case), Sep 30 2026: ours 92,931, DOL's 90,121, 2,810 over (3.12%), "
        "wider than DOL's count by design",
        "Against DOL: PERM wage requests waiting (received 2026-08), Nov 30 2026: ours 5,231, DOL's 5,090, 141 over "
        "(2.77%), outside tolerance",
        "Against USCIS: I-130 receipts (the sample's online IOE09 numbers, by received month), October 2026: ours "
        "26,438 of USCIS's 47,268, covering 56% (paper filings and other number series aren't in ours)",
        "Against USCIS: I-751 receipts (the sample's online IOE09 numbers, by received month), October 2026: ours "
        "12,230 of USCIS's 11,657, covering nearly all (98% over its newest 2 months together; a single month can "
        "read above or below USCIS's)",
        "Against USCIS: N-400 receipts (the sample's online IOE09 numbers, by received month), October 2026: ours "
        "30,000 of USCIS's 29,000, above USCIS's whole count, which a part can't be: needs a check",
    ], "each kind of line reads as what it is; a form read nearly whole isn't a check in a month above", str(got))
    # Only the newest 12 months count together (Dec 14 2026): the I-751's months from before the sample held it
    # (Nov 2022 to May 2023, 30% of USCIS's) took its share from 100% to 91% and October back to "needs a check".
    i751 = [("uscis.receipts.I-751", scope, f"{y}-{m:02d}-28", "receipts", o, w, o - w, 0.0, 0, "coverage")
            for y, m, o, w in [(2022, 11, 25, 10045), (2022, 12, 0, 10281), (2023, 1, 0, 12038), (2023, 2, 169, 11351),
                               *((2025, m, 12500, 12500) for m in range(11, 13)),
                               *((2026, m, 12500, 12500) for m in range(1, 10)),
                               (2026, 10, 12230, 11657)]]
    got = dm.official_score_lines(i751)
    check(len(got) == 1 and "covering nearly all (100% over its newest 12 months together" in got[0],
          "months older than the newest 12 don't decide whether a form is read nearly whole", str(got))
    # USCIS's pending at a month's end (R4-USCIS step 2, Dec 2 2026): named for the form and the day it's counted.
    since = "the sample's online IOE09 numbers received since 2018-07"
    got = dm.official_score_lines([("uscis.pending.I-751", since, "2026-12-31", "cases", 368468, 379117, -10649.0,
                                    -2.81, 0)])
    check(got == [f"Against USCIS: I-751 pending at the month's end ({since}), Dec 31 2026: ours 368,468, USCIS's "
                  "379,117, 10,649 under (2.81%), outside tolerance"],
          "a pending score names the form, its scope and the month's last day", str(got))
    # The figures that can't score yet, each with why (figure_score_waits, R4-USCIS steps 3 and 4, Dec 2 2026): one
    # line per figure and reason, its forms listed, never amber.
    why = "these are the sample's month estimates, frozen on the 1st after each month"
    waits = [("uscis.denied_share.I-765", "denials among the month's approvals and denials", why),
             ("uscis.denied_share.I-485", "denials among the month's approvals and denials", why),
             ("uscis.pending_6mo_share.I-485", "pending over six months", why),
             ("uscis.processing_months.I-485", "receipt to completion", "it needs the same dated completions"),
             ("uscis.pending.I-485", "at the month's end", "USCIS's newest report is for 2026-10")]
    got = dm.official_wait_lines(waits)
    check(got == [f"Not scored yet against USCIS: the denial share (I-485, I-765): {why}",
                  f"Not scored yet against USCIS: the share pending over six months (I-485): {why}",
                  "Not scored yet against USCIS: average processing time (I-485): it needs the same dated completions",
                  "Not scored yet against USCIS: pending at the month's end (I-485): USCIS's newest report is for "
                  "2026-10"],
          "each waiting figure in one plain line with its forms and why", str(got))
    # The month estimates (R4, Dec 8 2026): a share in percent and points, a time in months, dated by the month.
    est_scope = "the sample's rolling group: cases drawn at random from the online numbers, watched to their decision"
    got = dm.official_score_lines([
        ("uscis.denied_share.I-765", est_scope, "2026-12-31", "percent", 5.0, 4.5, 0.5, 11.11, 1),
        ("uscis.pending_6mo_share.I-765", est_scope, "2026-12-31", "percent", 40.0, 38.0, 2.0, 5.26, 1),
        ("uscis.processing_months.I-765", est_scope, "2026-12-31", "months", 4.0, 4.2, -0.2, -4.76, 1)])
    check(got == [f"Against USCIS: I-765 denials among the month's decisions ({est_scope}), December 2026: ours 5.0%, "
                  "USCIS's 4.5%, 0.5 points over, inside tolerance",
                  f"Against USCIS: I-765 pending over six months at the month's end ({est_scope}), December 2026: "
                  "ours 40.0%, USCIS's 38.0%, 2.0 points over, inside tolerance",
                  f"Against USCIS: I-765 months from receipt to decision ({est_scope}), December 2026: ours 4.0 "
                  "months, USCIS's 4.2, 0.2 under (4.76%), inside tolerance"],
          "a share reads in percent with its gap in points, a time in months, each dated by its month", str(got))
    check(dm.official_wait_lines(None) == [] and dm.official_wait_lines([]) == [], "nothing waiting says nothing")
    disk_forecast_cases()


def disk_forecast_cases() -> None:
    """The disk's daily low and the days left before it reaches the floor (M4839)."""
    now = dt.datetime(2026, 12, 26, 12, 0, tzinfo=dm.ET)
    now_ms = int(now.timestamp() * 1000)

    def hourly(by_day: dict[int, float]) -> list:
        """One reading at noon Eastern each day, `by_day` by days before today."""
        return [[int((now - dt.timedelta(days=n)).timestamp()), gb] for n, gb in sorted(by_day.items(), reverse=True)]

    def room(files: dict, free: float = 60.0, spare: float | None = None, at_ms: int = now_ms):
        return dm.disk_room({"diskFreeGB": free, "diskHourlyFiles": hourly(files)}, {"givesBackGB": spare}, at_ms)

    steady = {3: 30.0, 2: 34.0, 1: 38.0, 0: 42.0}
    check(dm.disk_pace(hourly(steady), now_ms) == 4.0, "disk: steady growth reads GB a day")
    check(abs(dm.disk_pace(hourly({3: 30.0, 1: 38.0, 0: 42.0}), now_ms) - 4.0) < 1e-9, "disk: a missing day keeps the pace")
    check(dm.disk_pace(hourly({1: 38.0, 0: 42.0}), now_ms) is None, "disk: two days are no pace")
    check(dm.disk_pace(hourly({9: 1.0, **steady}), now_ms) == 4.0, "disk: only the last seven days count")
    line, warn = room(steady)
    check("about 9 days" in line and warn, "disk: under 14 days to the floor warns", line)
    line, warn = room(steady, free=65.0, spare=20.0)
    check("about 15 days" in line and not warn, "disk: what the page cache gives back counts", line)
    line, warn = room({3: 45.0, 2: 43.0, 1: 41.0, 0: 39.0})
    check("haven't grown" in line and not warn, "disk: a shrinking week is no countdown", line)
    line, warn = room({1: 38.0, 0: 42.0})
    check("not enough days yet" in line and not warn, "disk: under three days says so", line)
    check(dm.next_restore_test(now_ms).strftime("%Y-%m-%d %H") == "2027-01-02 05",
          "disk: the next restore test, over the year's end")
    check(dm.next_restore_test(int(dt.datetime(2027, 1, 2, 6, tzinfo=dm.ET).timestamp() * 1000)).strftime(
        "%Y-%m-%d") == "2027-02-02", "disk: after this month's test, next month's")
    line, warn = room({1: 38.0, 0: 42.0}, free=33.0)
    check("Sat Jan 2" in line and "would refuse" in line and warn, "disk: no room for the restore test warns", line)
    line, warn = room({3: 30.0, 2: 30.5, 1: 31.0, 0: 31.5}, free=55.0)
    check("Sat Jan 2" not in line, "disk: room left at the test's day says nothing of it", line)
    line, warn = room({3: 30.0, 2: 40.0, 1: 50.0, 0: 60.0}, free=55.0)
    check("would have about" in line, "disk: the pace eats the room before the test", line)
    check(dm.disk_room({}, None, now_ms) is None, "disk: a report with no free figure says nothing")


if __name__ == "__main__":
    sys.exit(main())
