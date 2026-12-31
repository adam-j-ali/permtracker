#!/usr/bin/env python3
"""The morning report: is everything healthy, and did anything cost more than it should.

A daily check of health, cost, every GitHub Action, the ingests, failures,
retries, the stats and traffic, and what was and wasn't expected, emailed every
morning.

This script gathers the parts that live OUTSIDE Convex and writes one JSON
report. `convex/dailyReport.ts` then adds what only Convex can see (users,
subscribers, recorded errors, the email outbox, Resend's own log), stores the
report for the admin page and emails it:

    python3 scripts/daily_monitor.py --out report.json
    npx convex run dailyReport:send "$(python3 -c 'import json;print(json.dumps({"report": json.load(open("report.json"))}))')"

A section whose credential is missing reports status "off" and says which
secret would switch it on. A section that errors reports "unknown" with the
error's class, never its text: THIS REPOSITORY IS PUBLIC AND SO ARE ITS
ACTIONS LOGS. Nothing here prints a figure; the only stdout is one status word
per section.

Section statuses, worst first: fail, warn, unknown, off, ok.
"""
from __future__ import annotations

import argparse
import datetime as dt
import http.client
import json
import os
import pathlib
import re
import socket
import ssl
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "oracle" / "lib"))
import alert_routes  # noqa: E402 - the one routing list, shared with the server's scripts
import lib_days  # noqa: E402 - Eastern days

ET = ZoneInfo("America/New_York")
# Where each finding goes (scripts/data/alert_routes.json): one the list keeps on the admin page is a plain line in
# its section, never a warning in the email; anything else that needs a look warns.
ROUTES = alert_routes.load()


def needs_look(route: str) -> bool:
    """True when the routing list puts this kind in the morning email (the report's channel, or a louder one the
    report repeats); False when it's the admin page's alone."""
    return ROUTES.channel(route) != "admin"


def routed(route: str, text: str, warns: list[str], lines: list[str]) -> None:
    """A finding goes where its kind's channel says: a warning, or a plain line for the admin page."""
    (warns if needs_look(route) else lines).append(text)
REPO = "adam-j-ali/permtracker"
SITE = "https://permtracker.app"
POSTHOG_PROJECT = "322551"

# A day is "unusual" at this multiple of the median of the seven before it.
SPIKE = 2.0
# ...and traffic is "unusual" when it falls below this share of that median.
DROP = 0.5

# Workflows whose failure means data stopped moving. Anything else failing is
# a warning (CodeQL, Dependabot, a test run on a branch).
DATA_WORKFLOWS = {
    "Case status (direct from DOL)", "PWD case status (direct from DOL)",
    "DOL processing times", "Federal data ingest", "Ingest health",
    "FLAG disclosure ingest", "PERM history ingest (FY2008 to FY2023)",
    "Watched cases (by hand)", "Backup observations",
}

# Pages a visitor reads every day. Each must answer 200 to a plain request.
PROBES = ["/", "/perm-queue", "/visa-bulletin",
          "/perm-employers", "/perm-by-the-numbers", "/layoffs", "/today",
          "/sitemap.xml", "/llms.txt"]

RANK = {"fail": 4, "warn": 3, "unknown": 2, "off": 1, "ok": 0}

# Convex keeps this many characters of each report line (readReport in
# convex/lib/dailyReportCompose.ts) and cuts the rest wherever it falls, so a
# longer line has to be shortened here, at a sentence. The scorecard's rival
# readings ran past it on Oct 9 2026 and the email ended them mid-word.
LINE_MAX = 400
SUMMARY_MAX = 300
MORE = " More on the admin page."

# Answers a second try can cure: the far end was busy or briefly down.
# PostHog's query endpoint gave one on Oct 5 and Oct 9 2026, and a section
# read "unknown" for the day. The waits are seconds before each retry.
RETRY_CODES = frozenset({429, 500, 502, 503, 504})
RETRY_WAITS = (5, 15)
# No answer at all: the line dropped, the name didn't resolve or the wait ran out.
NO_ANSWER = (urllib.error.URLError, TimeoutError, ConnectionError, http.client.HTTPException)


def fit(line: str, limit: int = LINE_MAX) -> str:
    """A line Convex will keep whole: the sentences that fit, then a pointer
    to the admin page, or as many words as fit when no sentence does."""
    if len(line) <= limit:
        return line
    room = limit - len(MORE)
    cut = line.rfind(". ", 0, room)
    if cut >= room // 3:
        return line[: cut + 1] + MORE
    cut = line.rfind(" ", 0, limit - 3)
    return (line[:cut] if cut > 0 else line[: limit - 3]) + "..."


def worst(statuses) -> str:
    """The worst status of a set, "ok" for an empty one."""
    return max(statuses, key=lambda s: RANK[s], default="ok")


def section(key: str, title: str, status: str, summary: str, lines=None) -> dict:
    """A report section. A warning section leads with its first warning as the
    summary; that warning isn't printed again under it unless the summary had to
    be shortened (Convex keeps SUMMARY_MAX characters of it)."""
    lines = [str(l) for l in (lines or [])]
    short = fit(summary, SUMMARY_MAX)
    if lines and lines[0] == summary and short == summary:
        lines = lines[1:]
    return {"key": key, "title": title, "status": status, "summary": short,
            "lines": [fit(l) for l in lines]}


def judged(key: str, title: str, fails: list[str], warns: list[str], notes: list[str], fine: str) -> dict:
    """The one rule for a part's colour, on the admin page, the email and the 14-day strip.

    fail: something of ours is broken now and hasn't recovered by itself. warn: something of ours needs work from us
    soon, and the line says what. Everything else is a note: true and worth reading, nobody has to act (an agency that
    hasn't republished, a run that failed once and passed next, a figure that took itself off the site by its own rule,
    a busy day, a defense that came on and went off, something waiting for the owner, a limit that turned somebody away
    on purpose). A note is a plain line and never colours the part, so it never colours the day.
    """
    status = "fail" if fails else "warn" if warns else "ok"
    said = fails + warns
    return section(key, title, status, said[0] if said else fine, said + notes)


def http_json(url: str, headers=None, data=None, timeout=45, waits=RETRY_WAITS):
    """Read a JSON answer, trying again after a busy or failed reply, or none."""
    for wait in (*waits, None):
        req = urllib.request.Request(url, headers=headers or {}, data=data)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if wait is None or e.code not in RETRY_CODES:
                raise
            asked = str(e.headers.get("Retry-After") or "") if e.headers else ""
            time.sleep(min(int(asked), 30) if asked.isdigit() else wait)
        except NO_ANSWER:
            if wait is None:
                raise
            time.sleep(wait)


def spike_note(today: float, prior: list[float], unit: str, *, drop: bool = False, usual: str = "day") -> str | None:
    """A sentence when `today` is far from the median of `prior`, else None.

    Needs at least three prior days, or a single odd day would be its own
    baseline. `drop` also flags a fall (traffic); cost only flags a rise.
    `usual` names what `prior` is ("day", or a weekday when it's the same weekday).
    """
    base = [p for p in prior if p is not None]
    if len(base) < 3:
        return None
    med = statistics.median(base)
    if med <= 0:
        return None
    ratio = today / med
    if ratio >= SPIKE:
        return f"{ratio:.1f}x the usual {usual} ({fmt(today)} {unit} against a median of {fmt(med)})"
    if drop and ratio <= DROP:
        return f"{ratio:.0%} of the usual {usual} ({fmt(today)} {unit} against a median of {fmt(med)})"
    return None


def et_time(iso) -> str | None:
    """'2026-09-27T19:54:52+00:00' -> 'Sep 27, 3:54 PM EDT' (the owner's clock)."""
    try:
        t = dt.datetime.fromisoformat(str(iso).replace("Z", "+00:00")).astimezone(ET)
    except ValueError:
        return None
    return t.strftime("%b %-d, %-I:%M %p %Z")


def fmt(n: float) -> str:
    """1234567 -> '1.23M'. Short enough for a one-line email."""
    for div, suf in ((1e9, "B"), (1e6, "M"), (1e3, "K")):
        if abs(n) >= div:
            return f"{n / div:.2f}{suf}"
    return f"{n:.0f}"


# ── GitHub Actions ────────────────────────────────────────────────────────

FAILED_CONCLUSIONS = ("failure", "timed_out", "startup_failure")


def summarize_runs(runs: list[dict], names: dict[str, str] | None = None) -> dict:
    """Per workflow: runs, failures, cancellations, re-runs, and when it last
    failed and last passed (ISO times, which sort as text). Pure, for the test.

    Grouped by the workflow FILE, named by its current name (`names`: path to
    name, from GitHub's workflow list). A run's own name is its title: a
    renamed workflow, or one whose runs carry the file they load, used to split
    into one line per title, and the old title's last failure then read "still
    failing" with no newer run to clear it (Oct 4 2026: "PW and LCA disclosure
    ingest", renamed the afternoon before). Without `names`, the run's name.
    """
    names = names or {}
    by: dict[str, dict] = {}
    for r in runs:
        # Dependabot's version-update runs ("npm_and_yarn in /v2 for x - Update
        # #123") are one-off noise, one name per update.
        if " in /" in (r.get("name") or "") and " - Update #" in (r.get("name") or ""):
            continue
        w = by.setdefault(names.get(r.get("path") or "") or r.get("name") or "?", {"runs": 0, "failed": 0, "cancelled": 0,
                                                 "reruns": 0, "running": 0,
                                                 "last_fail": "", "last_ok": "",
                                                 "branch_runs": 0, "branch_failed": 0})
        c = r.get("conclusion")
        # A run on another branch (Dependabot's pull requests above all) says
        # nothing about main: a red one used to read "still failing" whenever
        # no later main run had passed. Counted apart, never ranked (Oct 24 2026).
        branch = r.get("head_branch")
        if branch and branch != "main":
            w["branch_runs"] += 1
            if r.get("status") == "completed" and c in FAILED_CONCLUSIONS:
                w["branch_failed"] += 1
            continue
        w["runs"] += 1
        at = str(r.get("updated_at") or r.get("created_at") or "")
        if r.get("status") != "completed":
            w["running"] += 1
        elif c in FAILED_CONCLUSIONS:
            w["failed"] += 1
            w["last_fail"] = max(w["last_fail"], at)
        elif c == "cancelled":
            w["cancelled"] += 1
        elif c == "success":
            w["last_ok"] = max(w["last_ok"], at)
        if (r.get("run_attempt") or 1) > 1:
            w["reruns"] += 1
    return by


def recovered(w: dict) -> bool:
    """A workflow that failed and has passed since."""
    return bool(w["failed"]) and w["last_ok"] > w["last_fail"]


def gh_headers() -> dict:
    token = os.environ.get("GITHUB_TOKEN")
    headers = {"Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


_RUNS: dict[str, list] = {}


def runs_since(since: dt.datetime) -> list[dict]:
    """Every workflow run created since `since`, read once per report."""
    created = since.strftime("%Y-%m-%dT%H:%M:%SZ")
    if created not in _RUNS:
        runs, page = [], 1
        while page <= 5:
            d = http_json(f"https://api.github.com/repos/{REPO}/actions/runs"
                          f"?created=%3E%3D{created}&per_page=100&page={page}", gh_headers())
            runs += d.get("workflow_runs", [])
            if len(d.get("workflow_runs", [])) < 100:
                break
            page += 1
        _RUNS[created] = runs
    return _RUNS[created]


def newest_decided(runs: list[dict], skip_id: str | None) -> dict | None:
    """The newest run on main that passed or failed, whatever its age. Pure, for the test.

    A cancelled run (a newer push replaced it) and a skipped one decide nothing, and the run building this report
    (`skip_id`, GITHUB_RUN_ID) is never its own verdict.
    """
    for r in sorted(runs, key=lambda r: str(r.get("created_at") or ""), reverse=True):
        if skip_id and str(r.get("id")) == skip_id:
            continue
        if r.get("status") != "completed" or (r.get("head_branch") or "main") != "main":
            continue
        if r.get("conclusion") == "success" or r.get("conclusion") in FAILED_CONCLUSIONS:
            return r
    return None


# The report's own workflow goes red on purpose, at this step, when a page check failed: the same finding as "The live
# pages, checked", and yesterday's. test_daily_monitor.py holds the name equal to daily-monitor.yml's.
REPORT_WORKFLOW, REPORT_RED_STEP = "Daily monitor", "A failed page check turns the run red"


def github_verdict(runs: list[dict], names: dict[str, str], newest: dict[str, dict | None],
                   reasons: dict[str, str] | None = None, carried: dict[str, list[str]] | None = None) -> dict:
    """The section from the last 24 hours' runs and each workflow's newest decided run on main. Pure, for the test.

    A workflow is still failing when its newest decided run on main failed, whatever its age: the 24-hour window
    began about 11 minutes after the previous morning's report started, so the report never saw its own red run
    (Nov 2026: four red mornings read clean). The 24-hour runs are tallies only. A workflow missing from `newest`
    couldn't be read, and the 24-hour rule judges it. `reasons`: workflow name to the step that failed.
    `carried`: workflow name to what a passed run of the day went on without (`carried_on`).
    """
    reasons = reasons or {}
    carried = carried or {}
    by = summarize_runs(runs, names)
    failing_newest = {n for n, r in newest.items() if r and r.get("conclusion") in FAILED_CONCLUSIONS}
    lines, statuses = [], []
    still = 0
    # The ones still failing first: they're what the section is about.
    for name in sorted(set(by) | failing_newest, key=lambda n: (n not in failing_newest, n)):
        w = by.get(name)
        if name in newest:
            failing = name in failing_newest
        else:
            failing = bool(w and w["failed"] and not recovered(w))
        bits = []
        if failing:
            r = newest.get(name)
            at = et_time(r.get("updated_at") or r.get("created_at")) if r else None
            lead = "newest run failed" + (f" at {at}" if at else ", still failing")
            if reasons.get(name):
                lead += f", at the step '{reasons[name]}'"
            bits.append(lead)
            if name == REPORT_WORKFLOW and reasons.get(name) == REPORT_RED_STEP:
                bits.append("its page checks, counted in today's under The live pages, checked")
            elif w and w["running"]:
                bits.append("a newer run is going, which decides")
            else:
                still += 1
                if needs_look("report.github-red"):
                    statuses.append("fail" if name in DATA_WORKFLOWS else "warn")
        if w:
            bits.append(f"{w['runs']} run{'s' if w['runs'] != 1 else ''} in 24 h")
            if w["failed"] and not failing:
                passed = (newest.get(name) or {}).get("updated_at") or w["last_ok"]
                bits.append(f"{w['failed']} failed, then passed at {et_time(passed) or passed}")
            elif w["failed"]:
                bits.append(f"{w['failed']} failed")
            if w["reruns"]:
                bits.append(f"{w['reruns']} re-run")
            if w["cancelled"]:
                bits.append(f"{w['cancelled']} cancelled")
            if w["running"]:
                bits.append(f"{w['running']} still running")
            if w.get("branch_runs"):
                bits.append(f"{w['branch_runs']} on other branches"
                            + (f", {w['branch_failed']} of them failed" if w.get("branch_failed") else ""))
        if carried.get(name):
            bits.append("passed, but " + "; ".join(carried[name]))
            statuses.append("warn")
        lines.append(f"{name}: {', '.join(bits)}")
    failed = sum(w["failed"] for w in by.values())
    if still:
        tail = "1 workflow's newest run failed" if still == 1 else f"{still} workflows' newest runs failed"
    elif failed:
        tail = f"{failed} failed and every one has since passed"
    else:
        tail = "none failed"
    summary = f"{len(runs)} runs in 24 h across {len(by)} workflows, {tail}"
    return section("github", "GitHub Actions", worst(statuses), summary, lines)


def failed_step(run: dict) -> str | None:
    """The first failed step's name in a failed run, or None when its jobs couldn't be read."""
    try:
        d = http_json(str(run.get("jobs_url") or
                          f"https://api.github.com/repos/{REPO}/actions/runs/{run.get('id')}/jobs"), gh_headers())
    except Exception:  # noqa: BLE001 - the line still says the run failed, only without the step
        return None
    for job in d.get("jobs", []):
        for st in job.get("steps", []):
            if st.get("conclusion") in FAILED_CONCLUSIONS:
                return str(st.get("name") or "") or None
    return None


# The workflows with a step that carries on past its own failure. GitHub records such a step as passed, so each names
# itself in a note titled "Carried on" (oracle-deploy.yml says why); test_daily_monitor.py holds the two lists equal.
CARRY_ON_WORKFLOWS = {".github/workflows/oracle-deploy.yml", ".github/workflows/perm-disclosure-ingest.yml"}
CARRIED_ON = "Carried on"


def carried_on(runs: list[dict], names: dict[str, str]) -> dict[str, list[str]]:
    """What each passed run went on without, by workflow name, once each. A run whose notes can't be read says so."""
    out: dict[str, list[str]] = {}
    for run in runs:
        path = str(run.get("path") or "").split("@")[0]
        if path not in CARRY_ON_WORKFLOWS or run.get("conclusion") != "success":
            continue
        try:
            jobs = http_json(f"https://api.github.com/repos/{REPO}/actions/runs/{run['id']}/jobs", gh_headers()).get("jobs", [])
            said = [str(note.get("message") or "").strip()
                    for job in jobs if job.get("conclusion") == "success"
                    for note in http_json(f"https://api.github.com/repos/{REPO}/check-runs/{job['id']}/annotations", gh_headers())
                    if note.get("title") == CARRIED_ON]
        except Exception as e:  # noqa: BLE001 - named, so an unread note never reads as nothing to say
            said = [f"its notes couldn't be read ({type(e).__name__})"]
        have = out.setdefault(names.get(path) or str(run.get("name") or path), [])
        have.extend(m for m in dict.fromkeys(said) if m and m not in have)
    return {k: v for k, v in out.items() if v}


def github_section(since: dt.datetime) -> dict:
    headers = gh_headers()
    runs = runs_since(since)
    unread: list[str] = []
    try:
        listed = http_json(f"https://api.github.com/repos/{REPO}/actions/workflows?per_page=100", headers)
        workflows = listed.get("workflows", [])
    except Exception as e:  # noqa: BLE001 - the run titles still group, as they did before
        workflows = []
        unread.append(f"the list of workflows ({type(e).__name__})")
    names = {w["path"]: w["name"] for w in workflows if w.get("path") and w.get("name")}
    skip = os.environ.get("GITHUB_RUN_ID")
    newest: dict[str, dict | None] = {}
    reasons: dict[str, str] = {}
    for w in workflows:
        # A disabled workflow, and GitHub's own dynamic ones (Dependabot's updates), decide nothing about main.
        if w.get("state") != "active" or not str(w.get("path") or "").startswith(".github/workflows/"):
            continue
        try:
            d = http_json(f"https://api.github.com/repos/{REPO}/actions/workflows/{w['id']}/runs"
                          "?branch=main&status=completed&per_page=20", headers)
        except Exception:  # noqa: BLE001 - unread: the 24-hour tally judges this one
            unread.append(str(w["name"]))
            continue
        r = newest_decided(d.get("workflow_runs", []), skip)
        newest[w["name"]] = r
        if r and r.get("conclusion") in FAILED_CONCLUSIONS:
            step = failed_step(r)
            if step:
                reasons[w["name"]] = step
    got = github_verdict(runs, names, newest, reasons, carried_on(runs, names))
    if unread:
        # A red run older than a day shows only through these reads, so a read that failed is said.
        got["lines"] = [*got.get("lines", []), f"Newest run not read, judged on the last 24 hours alone: {', '.join(unread)}"]
    return got


# ── the repository's security alerts and update pull requests ─────────────

SEVERE = {"critical", "high", "error"}

# `pnpm audit` reads the lockfile and finds what Dependabot's alert list can't raise: a pinned or transitive
# version. On Oct 24 2026 it listed 21 advisories (5 critical, 7 high) while Dependabot showed none open.
WORKSPACE = HERE.parent / "pnpm-workspace.yaml"
_PUBLISHED: dict[str, dict] = {}
# An advisory left in place on purpose, by GHSA id: (why, look again by YYYY-MM-DD). Empty is the aim; an entry
# past its date warns until someone looks.
ACCEPTED_ADVISORIES: dict[str, tuple[str, str]] = {
    # deepmerge 4.3.1 (low): no fixed version exists. It reaches us only as html-to-text inside the email
    # renderer, merging the renderer's own option objects, never anything a visitor sends.
    # .planning/VERSION-DECISIONS.md, Oct 28 2026.
    "GHSA-gcqx-w48m-w2h4": ("deepmerge: no fix published; merges only our own email options", "2027-01-28"),
    # picomatch 4.0.7 (high, ReDoS from a crafted glob pattern): no fixed version exists; 4.0.7 is the latest. It
    # reaches the shipped tree only as @sentry/nextjs's build-time Rollup plugin, matching our own build globs. No
    # code of ours calls picomatch, and nothing a visitor sends ever becomes a glob pattern.
    # .planning/VERSION-DECISIONS.md, Nov 18 2026.
    "GHSA-fc5q-39xc-vjpf": ("picomatch: no fix published; only build tools match our own globs", "2026-12-18"),
}


def audit_findings(raw: str) -> dict[str, dict] | str:
    """`pnpm audit --json`'s advisories by GHSA id, or why its output couldn't be read."""
    try:
        doc = json.loads(raw)
    except ValueError:
        return "unreadable output"
    if not isinstance(doc, dict) or not isinstance(doc.get("advisories"), dict):
        err = doc.get("error") if isinstance(doc, dict) else None
        return str(err.get("code") if isinstance(err, dict) and err.get("code") else "unexpected output")
    found: dict[str, dict] = {}
    for a in doc["advisories"].values():
        gid = str(a.get("github_advisory_id") or a.get("id") or "?")
        found[gid] = {"severity": str(a.get("severity") or "unknown").lower(), "module": str(a.get("module_name") or "?"),
                      "fixed": first_fixed(a.get("patched_versions"))}
    return found


def first_fixed(patched: str | None) -> str | None:
    """The lowest version a patched range names (">=8.17.1"), or None when nothing is published ("<0.0.0")."""
    got = re.search(r">=\s*(\d+\.\d+\.\d+[\w.+-]*)", patched or "")
    return got[1] if got else None


def release_wait() -> dt.timedelta:
    """How long a new release waits before pnpm will install it: minimumReleaseAge, the workspace file's minutes."""
    got = re.search(r"^minimumReleaseAge:\s*(\d+)", WORKSPACE.read_text(), re.M)
    return dt.timedelta(minutes=int(got[1]) if got else 0)


def published_at(module: str, version: str) -> dt.datetime | None:
    """When the npm registry says `module` published `version`, or None when it can't be read."""
    try:
        if module not in _PUBLISHED:
            _PUBLISHED[module] = http_json(f"https://registry.npmjs.org/{urllib.parse.quote(module, safe='@')}").get("time") or {}
        return dt.datetime.fromisoformat(str(_PUBLISHED[module][version]).replace("Z", "+00:00"))
    except Exception:  # noqa: BLE001 - the line says it couldn't be read
        return None


def run_audit(prod: bool) -> dict[str, dict] | str:
    """One `pnpm audit` from v2/. Its output is captured and never printed: the Actions log is public."""
    try:
        done = subprocess.run(["pnpm", "audit", "--json", *(["--prod"] if prod else [])], cwd=HERE.parent,
                              capture_output=True, text=True, timeout=180)
    except FileNotFoundError:
        return "pnpm isn't installed"
    except subprocess.TimeoutExpired:
        return "timed out"
    # It exits non-zero whenever it finds anything, so the output decides, never the exit code.
    return audit_findings(done.stdout)


def plural(n: int, one: str = "advisory", many: str = "advisories") -> str:
    return f"{n} {one if n == 1 else many}"


def audit_lines(audit: dict, shipped: dict[str, dict], warns: list[str], lines: list[str]) -> str:
    """pnpm audit's findings: what the site ships goes into `shipped`, to be judged with Dependabot's, and what reaches
    only the test and build tools is a note. Returns how the summary should end when nothing needs anyone."""
    prod, full = audit.get("prod"), audit.get("full")
    unread = next((x for x in (prod, full) if isinstance(x, str) or x is None), False)
    if unread is not False:
        warns.append(f"pnpm audit couldn't run ({unread or 'not run'}).")
        return ""
    shipped.update(prod)
    tools = sorted(f"{a['module']} {a['severity']} ({gid})" for gid, a in full.items() if gid not in prod)
    if tools:
        lines.append(f"pnpm audit: {plural(len(tools))} in the test and build tools only: {', '.join(tools)}.")
    # The clean result is a line too, so a day with some other warning still says the audit ran and what it found.
    if not prod and not full:
        lines.append("pnpm audit: nothing found.")
        return ", and pnpm audit finds nothing"
    if not prod:
        lines.append("pnpm audit: nothing found in what the site ships.")
        return ", and pnpm audit finds nothing in what the site ships"
    return ", and pnpm audit finds only accepted advisories in what the site ships"


def advisory_verdicts(found: dict[tuple[str, str], dict], now: dt.datetime, published, fails: list[str], warns: list[str],
                      lines: list[str]) -> None:
    """Each open advisory by what can be done about it today: an accepted one is a note until its date passes; a fix
    still inside the wait for new releases (release_wait) warns and names the day it can go in; one that could have
    gone in already fails when it's rated critical or high and warns below that; one with no published fix warns. `published(module, version)` is the registry's publish
    time, or None. Advisories one version fixes share a line."""
    today = now.date().isoformat()
    by_fix: dict[tuple[str, str | None], list[str]] = {}
    for (gid, _), a in sorted(found.items()):
        accepted = ACCEPTED_ADVISORIES.get(gid)
        if not accepted:
            by_fix.setdefault((a["module"], a.get("fixed")), []).append(f"{a['severity']} {gid}")
            continue
        why, until = accepted
        if until < today:
            warns.append(f"{a['module']} ({gid}) was accepted until {until}, which has passed: look at it again.")
        else:
            lines.append(f"{a['module']} ({gid}) accepted until {until}: {why}")
    wait = release_wait() if any(fixed for _, fixed in by_fix) else dt.timedelta()
    # One line a package for what can go in today and one for what can't yet: the newest of its fixes covers the rest.
    due: dict[tuple[str, bool], list[tuple[tuple[int, ...], str, dt.datetime, list[str]]]] = {}
    for (module, fixed), ids in by_fix.items():
        what = f"{plural(len(ids))}: {', '.join(ids)}"
        if not fixed:
            warns.append(f"{module} has no fixed version published ({what}). Accept it with a reason in "
                         "daily_monitor.py or replace the package.")
            continue
        out = published(module, fixed)
        if out is None:
            warns.append(f"{module} {fixed} fixes {what}, and the registry didn't say when it was published.")
            continue
        order = tuple(int(n) for n in re.findall(r"\d+", fixed)[:3])
        due.setdefault((module, out + wait > now), []).append((order, fixed, out + wait, ids))
    for (module, waits), fixes in due.items():
        _, fixed, ready, _ = max(fixes)
        ids = [i for f in fixes for i in f[3]]
        what = f"{plural(len(ids))}: {', '.join(ids)}"
        day = ready.astimezone(ET).strftime("%a %b %-d")
        if waits:
            warns.append(f"{module} {fixed} can go in {day}, when its {wait.days}-day wait ends: update it then "
                         f"({what}).")
        else:
            severe = any(i.split(" ", 1)[0] in SEVERE for i in ids)
            (fails if severe else warns).append(f"{module} {fixed} could have gone in since {day} and hasn't: update it ({what}).")


def alert_severity(a: dict) -> str:
    """A code-scanning alert's security severity, else the rule's own level."""
    rule = a.get("rule") or {}
    return str(rule.get("security_severity_level") or rule.get("severity") or "unknown").lower()


def security_verdict(scanning, dependabot, prs, now: dt.datetime, audit: dict | None = None,
                     published=published_at) -> dict:
    """Open code-scanning alerts, open Dependabot alerts and Dependabot's update
    pull requests. Every code-scanning alert is fixed or dismissed with a reason,
    so an open one hasn't been looked at: 44 had piled up unseen over two weeks
    before this section existed (Oct 24 2026). Each argument is a list, or a
    string saying why it couldn't be read; an unread list is a warning, never
    a silent zero. `audit` is {"prod": ..., "full": ...} from run_audit, or
    None where it wasn't run."""
    title = "Security alerts and updates"
    fails: list[str] = []
    warns: list[str] = []
    lines: list[str] = []
    if isinstance(scanning, str):
        warns.append(f"Code-scanning alerts couldn't be read ({scanning}).")
    elif scanning:
        by: dict[str, int] = {}
        for a in scanning:
            sev = alert_severity(a)
            by[sev] = by.get(sev, 0) + 1
        sevs = ", ".join(f"{n} {k}" for k, n in sorted(by.items(), key=lambda kv: -kv[1]))
        warns.append(f"{len(scanning)} code-scanning alert{'s' if len(scanning) != 1 else ''} open ({sevs}): "
                     "fix each or dismiss it with its reason.")
        for a in scanning[:5]:
            loc = ((a.get("most_recent_instance") or {}).get("location") or {})
            lines.append(f"#{a.get('number')} {(a.get('rule') or {}).get('id', '?')} at "
                         f"{loc.get('path', '?')}:{loc.get('start_line', '?')}")
    # By advisory and package: one advisory can name two packages, each with its own fix.
    found: dict[tuple[str, str], dict] = {}
    if isinstance(dependabot, str):
        warns.append(f"Dependabot alerts couldn't be read ({dependabot}).")
    else:
        for a in dependabot:
            advisory = a.get("security_advisory") or {}
            fix = (a.get("security_vulnerability") or {}).get("first_patched_version") or {}
            gid = str(advisory.get("ghsa_id") or f"alert #{a.get('number')}")
            module = str(((a.get("dependency") or {}).get("package") or {}).get("name", "?"))
            found[gid, module] = {"severity": str(advisory.get("severity") or "unknown").lower(), "module": module,
                                  "fixed": fix.get("identifier")}
    if isinstance(prs, str):
        lines.append(f"Dependabot's update pull requests couldn't be read ({prs}).")
    elif prs:
        def opened(pr):
            return dt.datetime.fromisoformat(str(pr.get("created_at", "")).replace("Z", "+00:00"))
        oldest = min(prs, key=opened)
        days = max(0, (now - opened(oldest)).days)
        lines.append(f"{len(prs)} Dependabot update pull request{'s' if len(prs) != 1 else ''} waiting for a "
                     f"decision, the oldest {days} day{'s' if days != 1 else ''}: "
                     + "; ".join(f"#{pr.get('number')} {pr.get('title', '')[:70]}" for pr in prs[:4]))
    shipped: dict[str, dict] = {}
    audit_tail = audit_lines(audit, shipped, warns, lines) if audit is not None else ""
    found.update({(gid, a["module"]): a for gid, a in shipped.items()})
    advisory_verdicts(found, now, published, fails, warns, lines)
    fine = "no open code-scanning or Dependabot alerts" + audit_tail
    if isinstance(prs, list) and prs:
        fine += f", {len(prs)} update pull request{'s' if len(prs) != 1 else ''} waiting"
    return judged("security", title, fails, warns, lines, fine)


def read_all(url: str, numbered: bool = True) -> list:
    """Every page of a GitHub list endpoint (up to 1,000 rows). The Dependabot
    alerts list pages by cursor and answers 400 to a page number, so it is read
    as one page of 100 (numbered=False); more than 100 open is its own alarm."""
    out: list = []
    sep = "&" if "?" in url else "?"
    if not numbered:
        return list(http_json(f"{url}{sep}per_page=100", gh_headers()))
    for page in range(1, 11):
        got = http_json(f"{url}{sep}per_page=100&page={page}", gh_headers())
        out += got
        if len(got) < 100:
            break
    return out


def security_section(now: dt.datetime) -> dict:
    def read(url: str, numbered: bool = True):
        try:
            return read_all(url, numbered)
        except urllib.error.HTTPError as e:
            return f"HTTP {e.code}"
        except Exception as e:  # noqa: BLE001 - said in the section, never dropped
            return type(e).__name__
    base = f"https://api.github.com/repos/{REPO}"
    scanning = read(f"{base}/code-scanning/alerts?state=open")
    dependabot = read(f"{base}/dependabot/alerts?state=open", numbered=False)
    pulls = read(f"{base}/pulls?state=open")
    prs = pulls if isinstance(pulls, str) else [p for p in pulls
                                                if (p.get("user") or {}).get("login") == "dependabot[bot]"]
    audit = {"prod": run_audit(prod=True), "full": run_audit(prod=False)}
    return security_verdict(scanning, dependabot, prs, now, audit)


# ── how long things take ──────────────────────────────────────────────────

TESTS_PATH = ".github/workflows/test.yml"
DEPLOY_PATH = ".github/workflows/oracle-deploy.yml"
# The deploy's own step names (oracle-deploy.yml), read for its parts.
DEPLOY_STEPS = (("Build", "build"),
                ("Wait for the staged release", "waiting for the stage"),
                ("Wait for the full test suite to pass for this commit", "waiting for tests"),
                ("Deploy to the idle copy, health-check, switch", "server"))
# A deploy run that ended without this step running was held for the night
# window or had nothing to ship (scripts/deploy_plan.py), and isn't a deploy.
SHIP_STEP = DEPLOY_STEPS[-1][0]


def switch_times(deploy_steps: dict) -> list[int]:
    """Epoch ms at which each deploy's ship step finished, for runs that shipped."""
    out = []
    for steps in deploy_steps.values():
        for st in steps:
            if st.get("name") == SHIP_STEP and st.get("conclusion") == "success" and st.get("completed_at"):
                out.append(int(dt.datetime.fromisoformat(st["completed_at"].replace("Z", "+00:00")).timestamp() * 1000))
    return sorted(out)


def minutes(start, end) -> float | None:
    try:
        a = dt.datetime.fromisoformat(str(start).replace("Z", "+00:00"))
        b = dt.datetime.fromisoformat(str(end).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return max(0.0, (b - a).total_seconds() / 60)


def typical(xs: list[float]) -> str:
    return f"{statistics.median(xs):.1f}"


def speed_lines(runs: list[dict], deploy_steps: dict) -> tuple[str, list[str]]:
    """Pure: (summary, lines) for the test runs and deploys that passed in the
    window. A deploy's time is from its run's start to the switch; `deploy_steps`
    maps a run id to its steps, for the parts and for whether it shipped (the
    site goes live at night, so a push's run often builds and stops)."""
    def done(path):
        return [r for r in runs if r.get("path") == path and r.get("status") == "completed"
                and r.get("conclusion") == "success"]
    tests = [m for r in done(TESTS_PATH) if (m := minutes(r.get("run_started_at") or r.get("created_at"), r.get("updated_at"))) is not None]
    def skipped(r, name):
        return any(st.get("name") == name and st.get("conclusion") == "skipped" for st in deploy_steps.get(r.get("id"), []))
    runs_ok = done(DEPLOY_PATH)
    deploys = [r for r in runs_ok if not skipped(r, SHIP_STEP)]
    held = sum(1 for r in runs_ok if skipped(r, SHIP_STEP) and not skipped(r, "Build"))
    total = [m for r in deploys if (m := minutes(r.get("run_started_at") or r.get("created_at"), r.get("updated_at"))) is not None]
    lines = []
    if tests:
        lines.append(f"Tests: {len(tests)} run{'s' if len(tests) != 1 else ''}, typically {typical(tests)} min (slowest {max(tests):.1f})")
    else:
        lines.append("Tests: no passing run in the last 24 hours")
    if total:
        parts = []
        for name, label in DEPLOY_STEPS:
            xs = [m for r in deploys for st in deploy_steps.get(r.get("id"), []) if st.get("name") == name
                  if (m := minutes(st.get("started_at"), st.get("completed_at"))) is not None]
            if xs:
                parts.append(f"{label} {typical(xs)}")
        lines.append(f"Deploys: {len(total)}, run to live typically {typical(total)} min (slowest {max(total):.1f})"
                     + (f": {', '.join(parts)}" if parts else ""))
        summary = f"{len(total)} deploy{'s' if len(total) != 1 else ''}, run to live typically {typical(total)} min" \
            + (f", tests {typical(tests)} min" if tests else "")
    else:
        lines.append("Deploys: none in the last 24 hours")
        summary = f"No deploys; tests typically {typical(tests)} min" if tests else "No deploys or test runs"
    if held:
        lines.append(f"Pushes built and held for the night deploy: {held}")
    return summary, lines


# When each deploy in the window put its release live (its ship step's end),
# filled by speed_section for the server section's busy line.
DEPLOY_SWITCH_MS: list[int] = []
SPEED_READ: list[bool] = []


def speed_section(since: dt.datetime) -> dict:
    runs = runs_since(since)
    steps = {}
    for r in runs:
        if r.get("path") == DEPLOY_PATH and r.get("conclusion") == "success":
            d = http_json(f"https://api.github.com/repos/{REPO}/actions/runs/{r['id']}/jobs", gh_headers())
            steps[r["id"]] = [st for j in d.get("jobs", []) for st in j.get("steps", [])]
    DEPLOY_SWITCH_MS[:] = switch_times(steps)
    SPEED_READ[:] = [True]
    summary, lines = speed_lines(runs, steps)
    return section("speed", "How long things take (24 h)", "ok", summary, lines)


# ── the ingest health check ───────────────────────────────────────────────


# check_ingest_health.py's words for a source that hasn't republished while our ingest keeps reading it. Nobody can
# act on one until its own failure line (three times its budget), so it waits in a green section instead of counting
# as a thing to watch (Nov 16 2026: five of them made "to watch" every morning).
SOURCE_WAIT = "the agency has not republished and our ingest is fine"
# How check_ingest_health.py names a run that broke: "<script>: last run finished '<status>' - <its note>".
RUN_BROKE = ": last run finished '"
WAITING = "Waiting on the agency: "
WATCHING = "Watching: "
NOTED = "Note: "


def health_lines(out: str) -> list[str]:
    """The lines of check_ingest_health.py's output a person needs to read."""
    keep = []
    for line in out.splitlines():
        s = line.strip()
        if s.startswith("::notice::"):
            keep.append(NOTED + s[len("::notice::"):])
        elif s.startswith("::warning::"):
            text = s[len("::warning::"):]
            keep.append((WAITING if SOURCE_WAIT in text else WATCHING) + text)
        elif s.startswith("::error::"):
            keep.append(s[len("::error::"):])
        elif s.startswith(("FAIL", "OUR INGEST HAS STOPPED", "THE SOURCE HAS BEEN SILENT",
                           "RUNS BROKEN", "A REBUILD HAS STOPPED", "THE CASE INDEX", "COVERAGE:",
                           "UNREADABLE")) or " BROKEN" in s[:40]:
            keep.append(s)
        # The run that broke, by name and with its own note: "RUNS BROKEN: 1" alone says nothing to act on.
        elif RUN_BROKE in s:
            keep.append(s[:220])
        # The verdicts the other checks print: a stalled frontier, a missing,
        # empty or stale doc, a dry walk, a sweep that probed nothing. Without
        # them the email said only "the health check failed".
        elif any(w in s for w in (" STALLED", " MISSING", " EMPTY", " STALE", " DRY", " ZERO", " BEHIND",
                                    " DIFFERENT")) \
                or s.startswith(("STALLED", "STALE", "Discovery has not")):
            keep.append(s)
    # Twelve lines at most, and a wait, a watch or a note never pushes a failure out of them.
    if len(keep) > 12:
        keep.sort(key=lambda line: line.startswith((WAITING, WATCHING, NOTED)))
    return keep[:12]


def health_verdict(returncode: int, lines: list[str]) -> tuple[str, str]:
    """The section's status and summary from the check's exit code and its kept lines."""
    if returncode != 0:
        broken = [l.split(RUN_BROKE)[0].strip() for l in lines if RUN_BROKE in l]
        if broken:
            return "fail", f"the newest run failed: {', '.join(broken)}"
        return "fail", next((l for l in lines if not l.startswith((WATCHING, WAITING, NOTED))),
                            f"the health check stopped with exit {returncode} and named nothing")
    watching = sum(1 for l in lines if l.startswith(WATCHING))
    waiting = sum(1 for l in lines if l.startswith(WAITING))
    if not waiting:
        summary = "every dataset inside its budget"
    else:
        summary = (f"our ingests are current; {waiting} dataset{'s' if waiting != 1 else ''} waiting on "
                   f"{'their agencies' if waiting != 1 else 'its agency'} to republish")
    if watching:
        summary += f", {watching} to watch"
    # A late data load is a warning line only when the routing list puts ingest.late in the report: the check decides.
    return ("warn" if watching else "ok"), summary


def health_section() -> dict:
    p = subprocess.run([sys.executable, str(HERE / "check_ingest_health.py")],
                       capture_output=True, text=True, timeout=600)
    lines = health_lines(p.stdout + "\n" + p.stderr)
    status, summary = health_verdict(p.returncode, lines)
    if status == "fail" and not lines:
        lines = ["(no verdict line: read the Ingest health run)"]
    return section("health", "Ingests and data freshness", status, summary, lines)


# ── the site itself ───────────────────────────────────────────────────────


def cert_days(host: str) -> int:
    ctx = ssl.create_default_context()
    with socket.create_connection((host, 443), timeout=15) as s:
        with ctx.wrap_socket(s, server_hostname=host) as t:
            end = dt.datetime.strptime(t.getpeercert()["notAfter"], "%b %d %H:%M:%S %Y %Z")
    return (end - dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)).days


def domain_days(domain: str) -> int | None:
    d = http_json(f"https://pubapi.registry.google/rdap/domain/{domain}")
    for e in d.get("events", []):
        if e.get("eventAction") == "expiration":
            end = dt.datetime.fromisoformat(e["eventDate"].replace("Z", "+00:00"))
            return (end - dt.datetime.now(dt.timezone.utc)).days
    return None


# A page slower than this is timed once more. One slow first load is usually a
# copy nobody had asked for since the cache refreshed (Oct 19 2026: /llms.txt
# 8.7 s at 7:30 AM, 0.3 s minutes later); a page slow twice is slow.
SLOW_PAGE_MS = 4000


def probe(path: str) -> tuple[object, float]:
    """One request: (status code or error name, milliseconds)."""
    t0 = time.monotonic()
    try:
        req = urllib.request.Request(SITE + path, headers={"User-Agent": "permtracker-daily-monitor"})
        with urllib.request.urlopen(req, timeout=30) as r:
            code = r.status
            r.read(1)
    except urllib.error.HTTPError as e:
        code = e.code
    except Exception as e:  # noqa: BLE001 - a probe reports, it never raises
        code = type(e).__name__
    return code, (time.monotonic() - t0) * 1000


def slow_verdict(path: str, first_ms: float, again_ms: float | None) -> tuple[str, bool]:
    """(what to say, whether to warn) for a page slow on its first request."""
    if again_ms is not None and again_ms <= SLOW_PAGE_MS:
        return f"{path} {first_ms / 1000:.1f}s on the first load, {again_ms / 1000:.1f}s once cached", False
    again = "no answer" if again_ms is None else f"{again_ms / 1000:.1f}s"
    return f"{path} {first_ms / 1000:.1f}s, and {again} again", True


RULE_FIX = "write rule 4 from scripts/data/data_routes.json (docs/notes/ops.md, Dec 7 2026)"


def data_rule_line(doc: dict | None, today: str) -> tuple[str, str]:
    """Pure: perm_docs['cf_data_rule'] (bin/permtracker-perf, once a day) -> one line and its status. Cloudflare's
    browser check (the managed-challenge rule) must name every data route the list marks for it; the list reaches
    Cloudflare only by hand."""
    if doc is None:
        return "Cloudflare's browser check on the data routes: not checked yet (the server's perf job checks it daily)", "warn"
    yday = (dt.date.fromisoformat(today) - dt.timedelta(days=1)).isoformat()
    if str(doc.get("day", "")) < yday:
        return (f"Cloudflare's browser check on the data routes: last checked {doc.get('day')}; the server's perf job "
                "stopped checking it", "warn")
    if not doc.get("ruleFound"):
        return "Cloudflare's browser check on the data routes wasn't found among the zone's custom rules", "warn"
    if doc.get("enabled") is False:
        return "Cloudflare's browser check on the data routes is switched off", "warn"
    missing = doc.get("missing") or []
    if missing:
        return (f"Cloudflare's browser check misses {len(missing)} data route{'s' if len(missing) != 1 else ''} the list "
                f"marks: {', '.join(missing)}; {RULE_FIX}", "warn")
    if not doc.get("ok"):
        return f"Cloudflare's browser check names every data route but wasn't written from the current list; {RULE_FIX}", "warn"
    line = f"Cloudflare's browser check covers all {doc.get('routes')} data routes the list marks"
    extra = doc.get("extra") or []
    if extra:
        line += f"; it still checks {', '.join(extra)}, which the list no longer marks"
    return line, "ok"


def site_section() -> dict:
    lines, statuses, slow, cold = [], [], [], []
    for path in PROBES:
        code, ms = probe(path)
        if code != 200:
            lines.append(f"{path} answered {code}")
            statuses.append("fail")
        elif ms > SLOW_PAGE_MS:
            time.sleep(3)
            code2, ms2 = probe(path)
            text, warn = slow_verdict(path, ms, ms2 if code2 == 200 else None)
            (slow if warn else cold).append(text)
    if slow:
        lines.append("Slow: " + ", ".join(slow))
        statuses.append("warn")
    if cold:
        lines.append("Slow only on the first load: " + ", ".join(cold))
    try:
        c = cert_days("permtracker.app")
        lines.append(f"HTTPS certificate: {c} days left")
        if c < 14:
            statuses.append("warn")
    except Exception as e:  # noqa: BLE001
        lines.append(f"HTTPS certificate: could not read ({type(e).__name__})")
    try:
        dd = domain_days("permtracker.app")
        if dd is not None:
            lines.append(f"Domain registration: {dd} days left")
            if dd < 30:
                statuses.append("warn")
    except Exception as e:  # noqa: BLE001
        lines.append(f"Domain registration: could not read ({type(e).__name__})")
    try:
        from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

        line, st = data_rule_line(read_doc(Database(), "cf_data_rule"), dt.datetime.now(ET).date().isoformat())
        lines.append(line)
        statuses.append(st)
    except Exception as e:  # noqa: BLE001
        lines.append(f"Cloudflare's browser check on the data routes: could not read ({type(e).__name__})")
        statuses.append("warn")
    bad = sum(1 for s in statuses if s == "fail")
    return section("site", "The site", worst(statuses),
                   f"{len(PROBES) - bad} of {len(PROBES)} pages answered" + (", some slowly" if slow else ""),
                   lines)


# ── the data: what moved ──────────────────────────────────────────────────


def bulletin_wait_line(waiting: tuple | list | None, read_at_ms, now_ms: int) -> str | None:
    """A visa bulletin past our estimate of its release day, as a plain line, or None while none is.

    `waiting` is the oldest open release-day prediction, (case_number "bulletin:YYYY-MM", predicted "YYYY-MM-DD");
    `read_at_ms` is when the bulletin read last checked State's page. Never an alarm: nobody here can act on State
    being late, and a stopped read is the browser timer's own warning (Nov 23 2026)."""
    if not waiting:
        return None
    try:
        y, m = (int(x) for x in str(waiting[0]).split(":", 1)[1].split("-")[:2])
        month = dt.date(y, m, 1).strftime("%B %Y")
        predicted = dt.date.fromisoformat(str(waiting[1]))
    except (IndexError, ValueError):
        return None
    today = dt.datetime.fromtimestamp(now_ms / 1000, ET).date()
    late = (today - predicted).days
    if late < 1:
        return None
    if read_at_ms:
        read = dt.datetime.fromtimestamp(int(read_at_ms) / 1000, ET).strftime("%a %b %-d, %-I:%M %p %Z")
        seen = f"State hadn't posted it when the bulletin read last checked, {read}."
    else:
        seen = "the bulletin read has never checked State's page."
    return (f"{month}'s visa bulletin is {late} day{'s' if late != 1 else ''} past our estimate "
            f"({predicted.strftime('%a %b %-d')}); {seen}")


def blog_slugs() -> set[str]:
    """Every post on the blog, by its file's name."""
    return {p.stem for p in (HERE.parent / "content" / "blog").glob("*.mdx")}


def month_post_line(newest_month: str | None, slugs: set[str]) -> str | None:
    """USCIS's newest monthly report with no write-up on the blog, as a line to act on, or None once it has one."""
    if not newest_month or f"uscis-monthly-report-{newest_month}" in slugs:
        return None
    month = dt.date(int(newest_month[:4]), int(newest_month[5:7]), 1).strftime("%B %Y")
    return (f"USCIS's report for {month} is loaded and has no write-up yet: "
            f"python3 scripts/new_uscis_month_post.py --month {newest_month}, then write what stands out")


QUARTER_FILE = re.compile(r"quarterly_all_forms_fy(20\d\d)_q([1-4])")


def guide_quarters() -> dict[str, tuple[int, int]]:
    """Each guide that links USCIS's all-forms quarterly file, with the newest quarter it links."""
    found = {}
    for p in sorted((HERE.parent / "content" / "guides").glob("*.mdx")):
        quarters = [(int(y), int(q)) for y, q in QUARTER_FILE.findall(p.read_text())]
        if quarters:
            found[p.stem] = max(quarters)
    return found


def older_quarter_line(newest: tuple[int, int] | None, guides: dict[str, tuple[int, int]]) -> str | None:
    """Guides still quoting an older quarter than the newest one loaded: a guide is kept current, where a blog post
    keeps its own day. (Three stayed on April to June after July to September was on every form's page.)"""
    behind = [g for g, quarter in guides.items() if newest and quarter < newest]
    if not behind:
        return None
    return (f"USCIS's quarterly file for FY{newest[0]} Q{newest[1]} is loaded and {len(behind)} "
            f"guide{'s' if len(behind) != 1 else ''} still quote{'' if len(behind) != 1 else 's'} an older one: " + ", ".join(behind))


def tps_record_numbers() -> set[str]:
    """Every Federal Register document the TPS record was read from (convex/lib/tpsDesignations.ts), by its number."""
    text = (HERE.parent / "convex" / "lib" / "tpsDesignations.ts").read_text()
    return set(re.findall(r"\b20\d\d-\d{5}\b", text))


def tps_notice_lines(notices: list | None, held: set[str]) -> list[str]:
    """TPS designation notices the Federal Register has printed and our TPS record hasn't read: each moves a day people
    plan around, so each is a line to act on. `notices` is (publication date, document number, title), newest first."""
    return [f"The Federal Register printed \"{title}\" on {published} and convex/lib/tpsDesignations.ts doesn't have it: "
            f"read federalregister.gov/d/{number} and that country's USCIS page, then enter its days"
            for published, number, title in notices or [] if number not in held]


CLOSINGS_URL = ("https://www.federalregister.gov/api/v1/documents.json?conditions%5Bterm%5D=%22closing+of+executive+departments%22"
                "&conditions%5Bpresidential_document_type%5D%5B%5D=executive_order&order=newest&per_page=20"
                "&fields%5B%5D=title&fields%5B%5D=executive_order_number&fields%5B%5D=signing_date&fields%5B%5D=html_url")


def closing_order_lines(docs: list[dict], held: dict) -> list[str]:
    """Executive orders closing the whole government that scripts/data/federal_closings.json doesn't have. The premium
    processing clock skips those days, so a missing one ends a period, and says a fee is owed back, a day early. A
    half-day closing still counts as a business day, so it's no line."""
    known = {c["order"] for c in held["closings"]}
    return [f"Executive Order {d.get('executive_order_number')} ({d.get('title')}) isn't in scripts/data/federal_closings.json: "
            f"read {d.get('html_url')}, enter its whole days, then deploy Convex and the site"
            for d in docs
            if (d.get("signing_date") or "") >= held["from"] and str(d.get("executive_order_number")) not in known
            and "closing of executive departments" in (d.get("title") or "").lower() and "half-day" not in (d.get("title") or "").lower()]


def closing_orders() -> list[str]:
    """closing_order_lines of the Federal Register's own list, or that it couldn't be read."""
    held = json.loads((HERE / "data" / "federal_closings.json").read_text())
    docs = http_json(CLOSINGS_URL).get("results") or []
    if not docs:
        raise ValueError("the Register's list came back empty")
    return closing_order_lines(docs, held)


# How near the whole a coverage figure's months together come to read as nearly all, and how many of its newest
# months count (NEARLY_ALL and TOGETHER_MONTHS in figureScores.ts). Only the newest: the sample barely holds the
# I-751 before it reached the online numbers (Nov 2022 to May 2023, 30% of USCIS's), and those months took its share
# from 100% to 91% on Dec 14 2026, though no month since Sep 2023 had changed.
NEARLY_ALL = 0.05
TOGETHER_MONTHS = 12


def official_score_lines(rows: list | None) -> list[str]:
    """Our figures against the agency's own, DOL's and USCIS's (figure_scores, D11, score_official_figures.py): the
    newest row per figure and scope, one plain line each. Never amber: counting every open case sits outside DOL's
    scope by design, the USCIS sample dates only online numbers by month, and a gap is a reading for a person, not a
    fault anyone can fix this morning."""
    newest: dict[tuple[str, str], tuple] = {}
    # Each coverage figure's newest months together, ours over the agency's: within NEARLY_ALL of 1, the sample reads
    # nearly every one, and a single month above the whole isn't a check (src/lib/figureScores.ts).
    months: dict[tuple[str, str], list[tuple[str, float, float]]] = {}
    for row in rows or []:
        figure, scope, as_of = str(row[0]), str(row[1]), str(row[2])
        # A row read before the kind column existed (or without it) is a score.
        kind = str(row[9]) if len(row) > 9 and row[9] not in (None, "") else "score"
        if kind == "coverage":
            months.setdefault((figure, scope), []).append((as_of, float(row[4]), float(row[5])))
        if (figure, scope) not in newest or as_of > newest[(figure, scope)][2]:
            newest[(figure, scope)] = (figure, scope, as_of, *row[3:9], kind)
    together = {}
    for key, got in months.items():
        recent = sorted(got, reverse=True)[:TOGETHER_MONTHS]
        whole = sum(w for _, _, w in recent)
        if whole > 0:
            together[key] = (sum(o for _, o, _ in recent) / whole, len(recent))
    lines = []
    for figure, scope, as_of, unit, ours, theirs, gap, gap_pct, within, kind in sorted(newest.values()):
        mean = re.fullmatch(r"perm\.analyst_review_mean_(\d+)d", figure)
        receipts = re.fullmatch(r"uscis\.receipts\.(.+)", figure)
        pending = re.fullmatch(r"uscis\.pending\.(.+)", figure)
        share = re.fullmatch(r"uscis\.(denied_share|pending_6mo_share)\.(.+)", figure)
        months = re.fullmatch(r"uscis\.processing_months\.(.+)", figure)
        agency = "USCIS" if figure.startswith("uscis.") else "DOL"
        when = dt.date.fromisoformat(as_of).strftime("%b %-d %Y")
        if figure == "perm.pending":
            name = f"PERM pending ({scope})"
        elif figure == "pwd.pending_perm":
            name = f"PERM wage requests waiting ({scope})"
        elif mean:
            name = f"PERM analyst review, mean of the last {mean.group(1)} days"
        elif receipts:
            # A month's receipts: dated by the month, not its last day.
            name, when = f"{receipts.group(1)} receipts ({scope})", dt.date.fromisoformat(as_of).strftime("%B %Y")
        elif pending:
            name = f"{pending.group(1)} pending at the month's end ({scope})"
        elif share:
            # The month estimates (R4, Dec 8 2026): a share of the month, dated by the month.
            what = ("denials among the month's decisions" if share.group(1) == "denied_share"
                    else "pending over six months at the month's end")
            name, when = f"{share.group(2)} {what} ({scope})", dt.date.fromisoformat(as_of).strftime("%B %Y")
        elif months:
            name, when = (f"{months.group(1)} months from receipt to decision ({scope})",
                          dt.date.fromisoformat(as_of).strftime("%B %Y"))
        else:
            name = f"{figure} ({scope})"
        unit = str(unit)
        percent = unit == "percent"
        tenths = unit in ("days", "months", "percent")
        show = (lambda x: f"{float(x):,.1f}") if tenths else (lambda x: f"{round(float(x)):,}")
        mark = "%" if percent else ""
        g = float(gap)
        side = "over" if g > 0 else "under" if g < 0 else "level"
        # A share's gap is in points: a percent of a percent would read as nonsense.
        pct = f" ({abs(float(gap_pct)):.2f}%)" if gap_pct not in (None, "") and not percent else ""
        if kind == "coverage":
            # Ours is a known part of the agency's count: the share it covers is the reading, never a pass or fail.
            whole = float(theirs)
            share, count = together.get((figure, scope), (None, 0))
            if share is not None and abs(share - 1) <= NEARLY_ALL:
                lines.append(f"Against {agency}: {name}, {when}: ours {show(ours)} of {agency}'s {show(theirs)}, covering "
                             f"nearly all ({share:.0%} over its newest {count} months together; a single month can "
                             f"read above or below {agency}'s)")
            elif whole > 0 and float(ours) > whole:
                lines.append(f"Against {agency}: {name}, {when}: ours {show(ours)} of {agency}'s {show(theirs)}, above "
                             f"{agency}'s whole count, which a part can't be: needs a check")
            elif whole > 0:
                lines.append(f"Against {agency}: {name}, {when}: ours {show(ours)} of {agency}'s {show(theirs)}, covering "
                             f"{float(ours) / whole:.0%} (paper filings and other number series aren't in ours)")
            continue
        verdict = ("wider than DOL's count by design" if kind == "context"
                   else f"{'inside' if str(within) in ('1', 'True') else 'outside'} tolerance")
        lines.append(f"Against {agency}: {name}, {when}: ours {show(ours)}{mark}{' ' + unit if unit in ('days', 'months') else ''}, "
                     f"{agency}'s {show(theirs)}{mark}, {show(abs(g))}{' points' if percent else ''} {side}{pct}, "
                     f"{verdict}")
    return lines


# The figures that can't score yet (figure_score_waits), named by their family: the figure id without its form.
WAIT_NAMES = {
    "uscis.pending": "pending at the month's end",
    "uscis.denied_share": "the denial share",
    "uscis.pending_6mo_share": "the share pending over six months",
    "uscis.processing_months": "average processing time",
}


def official_wait_lines(rows: list | None) -> list[str]:
    """The figures the scorer names that can't score yet, each with why (figure_score_waits, written by
    score_official_figures.py): one plain line per figure and reason, its forms listed. Never amber: each waits on
    something nobody can do this morning (an agency's next report, a month of dated decisions)."""
    groups: dict[tuple[str, str], list[str]] = {}
    for figure, _scope, reason in rows or []:
        family, _, form = str(figure).rpartition(".")
        groups.setdefault((family, str(reason)), []).append(form)
    lines = []
    for (family, reason), forms in groups.items():
        agency = "USCIS" if family.startswith("uscis.") else "DOL"
        lines.append(f"Not scored yet against {agency}: {WAIT_NAMES.get(family, family)} "
                     f"({', '.join(sorted(forms))}): {reason}")
    return lines


def data_section(now_ms: int) -> dict:
    from lib_db import Database, query_rows  # noqa: PLC0415 - only needed here

    db = Database()

    def one(sql, args=()):
        rows = query_rows(db, sql, list(args))
        return rows[0] if rows else None

    day_ago = now_ms - 86_400_000
    moved = one("SELECT COUNT(*) FROM perm_case_events WHERE changed_at >= ?", [day_ago])
    frontier = one("SELECT json FROM perm_docs WHERE key = 'discovery_frontier'")
    score = one("SELECT json FROM perm_docs WHERE key = 'scorecard_summary'")
    rivals = one("SELECT json FROM perm_docs WHERE key = 'scorecard_rivals'")
    lines = [f"PERM status changes recorded in 24 h: {int(moved[0]) if moved else 0:,}"]
    # The other programs on the same counter, one line: a program whose sweep
    # stopped writing shows here as a zero beside the others.
    others = []
    for label, table in (("wage requests", "pwd_case_events"), ("LCAs", "lca_case_events"),
                         ("H-2A and H-2B", "seasonal_case_events")):
        try:
            got = one(f"SELECT COUNT(*) FROM {table} WHERE changed_at >= ?", [day_ago])
            others.append(f"{label} {int(got[0]) if got else 0:,}")
        except Exception:  # noqa: BLE001 - a missing table is a line, not a crash
            others.append(f"{label} unreadable")
    lines.append("Other programs, status changes in 24 h: " + ", ".join(others))
    status = "ok"
    if frontier and frontier[0]:
        f = json.loads(frontier[0])
        moved_at = et_time(f.get("updated_at"))
        lines.append(f"Discovery frontier: {f.get('shape')}" + (f", moved {moved_at}" if moved_at else ""))
    if score and score[0]:
        ours = (json.loads(score[0]).get("perm") or {}).get("bySource", {}).get("ours", {}).get("all", {})
        rec, graded, miss = ours.get("recorded"), ours.get("graded"), ours.get("typicalMissDays")
        if rec is not None:
            lines.append(f"Estimate scorecard: {rec} predictions recorded, {graded or 0} graded"
                         + (" (grading starts 30 days after the first)" if miss is None else miss_words(graded, miss)))
    # The verdicts the admin page prints, written by the site with the summary
    # (src/lib/scorecard/verdict.ts), so the email and the page say the same.
    if rivals and rivals[0]:
        priv = json.loads(rivals[0])
        readings = priv.get("readings") or {}
        for r in readings.get("rivals") or []:
            points = r.get("points") or []
            lines.append(f"Scorecard, {r.get('name')}: {r.get('headline')}. " + " ".join(points))
        for line in (readings.get("ours") or [])[:2]:
            lines.append(f"Scorecard, ours: {line}")
        # Priority dates: the first tested gap that has come current, after
        # the line that says what is compared.
        for line in (readings.get("priorityDate") or [])[:2]:
            lines.append(f"Scorecard, priority dates: {line}")
        for line in (readings.get("nextCutoff") or [])[:1]:
            lines.append(f"Scorecard, next month's cutoff: {line}")
        # The other estimates, from the same doc. Wage requests are read per
        # method, without the retired ones: their sum had carried the 144
        # predictions recorded with the Oct 3 2026 bug and read "typical miss
        # 83 days" while the method in use missed by 8 (Oct 11 2026).
        lines.extend(estimate_lines(priv))
        # The alarms the site works out with the summaries (scorecard/alarms.ts):
        # each needs a person, so each turns the section amber.
        for alarm in priv.get("alarms") or []:
            lines.append(f"Scorecard alarm: {alarm}")
            status = "warn"
    # Our figures against DOL's and USCIS's own, one plain line each (figure_scores, made by its first run).
    try:
        cols = "figure, scope, as_of, unit, ours, theirs, gap, gap_pct, within"
        try:
            score_rows = query_rows(db, f"SELECT {cols}, kind FROM figure_scores")
        except Exception:  # noqa: BLE001 - a table from before the kind column (Dec 9 2026): every row is a score
            score_rows = query_rows(db, f"SELECT {cols} FROM figure_scores")
        lines.extend(official_score_lines(score_rows))
    except Exception as e:  # noqa: BLE001 - said in the report, never a crash
        lines.append(f"Our figures against the agencies' own couldn't be read ({type(e).__name__})")
        status = "warn"
    # And the figures that can't score yet, each with why (figure_score_waits, a few dozen rows at most).
    try:
        lines.extend(official_wait_lines(query_rows(
            db, "SELECT figure, scope, reason FROM figure_score_waits ORDER BY figure")))
    except Exception as e:  # noqa: BLE001 - said in the report, never a crash
        lines.append(f"The figures still waiting for a score couldn't be read ({type(e).__name__})")
        status = "warn"
    # A bulletin State hasn't published past our estimate: nobody here can act on it, so the routing list keeps it a
    # plain line, never amber. Read by idx_ep_open.
    try:
        waiting = one("SELECT case_number, MIN(predicted) FROM estimate_predictions WHERE outcome IS NULL "
                      "AND program = 'bulletin' AND source = 'ours' GROUP BY case_number ORDER BY 2 LIMIT 1")
        read = one("SELECT finished_at FROM ingest_runs WHERE script = 'browser-timer:bulletin-read' "
                   "ORDER BY finished_at DESC LIMIT 1")
        line = bulletin_wait_line(waiting, read[0] if read else None, now_ms)
        if line:
            lines.append(line)
            if needs_look("report.bulletin-late"):
                status = "warn"
    except Exception as e:  # noqa: BLE001 - an unread line is said, never a crash of the section
        lines.append(f"The visa bulletin's wait couldn't be read ({type(e).__name__})")
    # A new month of USCIS's report to Congress is written up on the blog the day it's found.
    try:
        newest = one("SELECT MAX(month) FROM uscis_monthly_forms")
        line = month_post_line(newest[0] if newest else None, blog_slugs())
        if line:
            lines.append(line)
            status = "warn"
    except Exception as e:  # noqa: BLE001 - an unread line is said, never a crash of the section
        lines.append(f"USCIS's newest monthly report couldn't be read ({type(e).__name__})")
    # A new quarterly file moves every guide that quotes the one before it.
    try:
        q = one("SELECT fy, quarter FROM uscis_form_quarters ORDER BY fy DESC, quarter DESC LIMIT 1")
        line = older_quarter_line((int(q[0]), int(q[1])) if q else None, guide_quarters())
        if line:
            lines.append(line)
            status = "warn"
    except Exception as e:  # noqa: BLE001 - an unread line is said, never a crash of the section
        lines.append(f"USCIS's newest quarterly file couldn't be read ({type(e).__name__})")
    # A TPS country's end or extension is entered the day its notice prints (Sudan's sat in the feed for five days).
    try:
        printed = query_rows(db, "SELECT publication_date, document_number, title FROM policy_notices "
                       "WHERE publication_date >= '2026-12-01' AND document_number GLOB '20[0-9][0-9]-[0-9]*' "
                       "AND title LIKE '%esignation of % for Temporary Protected Status%' ORDER BY publication_date DESC LIMIT 20", [])
        unread = tps_notice_lines(printed, tps_record_numbers())
        if unread:
            lines.extend(unread)
            status = "warn"
    except Exception as e:  # noqa: BLE001 - an unread line is said, never a crash of the section
        lines.append(f"The TPS notices couldn't be read ({type(e).__name__})")
    # A day the government is closed by order moves every premium processing deadline across it.
    try:
        missing = closing_orders()
        if missing:
            lines.extend(missing)
            status = "warn"
    except Exception as e:  # noqa: BLE001 - an unread line is said, never a crash of the section
        lines.append(f"The Federal Register's closing orders couldn't be read ({type(e).__name__})")
    if not moved or int(moved[0]) == 0:
        status = "warn"
        lines.append("No PERM status change recorded in 24 h: the sweep may not have written")
    return section("data", "The data", status, lines[0], lines[1:])


def newsworthy_verdict(lines: list[str]) -> dict | None:
    """The day's moves, from lib_newsworthy: never a fault, so always ok. It's
    first in the report so it reads before the machinery. A day with none has no
    section: an empty part is left out, never announced."""
    title = "Newsworthy (24 h)"
    if not lines:
        return None
    n = len(lines)
    return section("newsworthy", title, "ok", f"{n} {'move' if n == 1 else 'moves'} worth telling in 24 h", lines)


def newsworthy_section(now_ms: int) -> dict:
    from lib_db import Database  # noqa: PLC0415 - only needed here
    import lib_newsworthy as nw  # noqa: PLC0415
    import lib_policy_figures  # noqa: PLC0415

    since = now_ms - 86_400_000
    items = nw.newsworthy(nw.read_inputs(Database(), since), since, now_ms)
    lines = [nw.line(i) for i in items]
    # A new policy item our own figures answer, said beside the moves; an item none answers adds nothing.
    try:
        lines += lib_policy_figures.lines_for(Database(), since, dt.datetime.fromtimestamp(now_ms / 1000, tz=ET).date().isoformat())
    except Exception as e:  # noqa: BLE001 - an unread match is said, never a crash of the section
        lines.append(f"New policy items couldn't be matched to our figures ({type(e).__name__})")
    return newsworthy_verdict(lines)


# ── the API and the assistants ─────────────────────────────────────────────


def api_lines(rows: list, today: str) -> tuple[str, list[str]]:
    """Pure: (summary, lines) from api_usage rows of (day, account, key_id, calls).
    Keyed calls are an account's; "anonymous" is the MCP server and the keyless
    lookup, by the bucket they're counted under."""
    days = sorted({r[0] for r in rows})
    yday = max((d for d in days if d < today), default=None)
    def calls(pred):
        return sum(int(r[3]) for r in rows if pred(r))
    keyed_y = calls(lambda r: r[0] == yday and r[1] != "anonymous")
    anon_y = {k: calls(lambda r, k=k: r[0] == yday and r[1] == "anonymous" and r[2] == k)
              for k in sorted({r[2] for r in rows if r[1] == "anonymous"})}
    accounts_y = len({r[1] for r in rows if r[0] == yday and r[1] != "anonymous"})
    week = [d for d in days if d < today][-7:]
    keyed_w = calls(lambda r: r[0] in week and r[1] != "anonymous")
    accounts_w = len({r[1] for r in rows if r[0] in week and r[1] != "anonymous"})
    summary = (f"{keyed_y:,} keyed calls from {accounts_y} account{'s' if accounts_y != 1 else ''} yesterday"
               if yday else "No API calls recorded yet")
    lines = []
    if anon_y:
        lines.append("Without a key yesterday: " + ", ".join(f"{k} {v:,}" for k, v in anon_y.items()))
    if week:
        lines.append(f"Last {len(week)} days: {keyed_w:,} keyed calls from {accounts_w} account{'s' if accounts_w != 1 else ''}")
    return summary, lines


def tool_lines(rows: list, today: str, top: int = 8) -> list[str]:
    """Pure: yesterday's busiest tools and endpoints, from api_tool_calls rows of (day, door, tool, calls,
    found_nothing), each with how many of its calls found nothing."""
    yday = max((r[0] for r in rows if r[0] < today), default=None)
    out = []
    for door, label in (("mcp", "Assistant tools"), ("v1", "API endpoints"), ("keyless", "Keyless endpoints")):
        mine = sorted(((int(r[3]), int(r[4]), r[2]) for r in rows if r[0] == yday and r[1] == door), key=lambda t: (-t[0], t[2]))
        if mine:
            out.append(f"{label} on {yday}: " + ", ".join(
                f"{tool} {n:,}" + (f" ({none:,} found nothing)" if none else "") for n, none, tool in mine[:top])
                + (f", and {len(mine) - top} more" if len(mine) > top else ""))
    return out


# Live DOL lookups a UTC day for every API account together; the API enforces
# it (convex/lib/apiPlans.ts API_LIVE_DAILY_CAP), and the test holds the two equal.
API_LIVE_DAILY_CAP = 20_000


def live_lookup_line(doc, ceiling: int) -> tuple[str, bool]:
    """Pure: the line for yesterday's live lookups from perm_docs['api_live_<day>']
    ({"all": n, "<account>": n, ...}), and whether it's near the ceiling (80%)."""
    if not doc or not int(doc.get("all") or 0):
        return "No live DOL lookups through the API yesterday", False
    asked = int(doc.get("all") or 0)
    accounts = sum(1 for k, v in doc.items() if k != "all" and int(v or 0) > 0)
    line = (f"Live DOL lookups yesterday: {asked:,} of the {ceiling:,} a day every account shares, "
            f"from {accounts} account{'s' if accounts != 1 else ''}")
    return line, asked >= ceiling * 0.8


def api_section() -> dict:
    from lib_db import Database, query_rows  # noqa: PLC0415

    db = Database()
    rows = query_rows(db, "SELECT day, account, key_id, calls FROM api_usage WHERE day >= date('now', '-8 day')", [])
    today = dt.datetime.now(dt.timezone.utc).date()
    summary, lines = api_lines(rows, today.isoformat())
    try:
        lines += tool_lines(query_rows(
            db, "SELECT day, door, tool, calls, found_nothing FROM api_tool_calls WHERE day >= date('now', '-2 day')", []), today.isoformat())
    except Exception as err:  # noqa: BLE001  # the site makes the table on its first counted call
        if "no such table" not in str(err).lower():
            raise
    status = "ok"
    live = query_rows(db, "SELECT json FROM perm_docs WHERE key = ?", [f"api_live_{(today - dt.timedelta(days=1)).isoformat()}"])
    try:
        doc = json.loads(live[0][0]) if live and live[0][0] else None
    except (ValueError, TypeError):
        doc = None
    line, near = live_lookup_line(doc, API_LIVE_DAILY_CAP)
    lines.append(line)
    if near:
        status = "warn"
    return section("api", "The API and assistants", status, summary, lines)


# ── traffic ───────────────────────────────────────────────────────────────


# The assistants that send people here, by the domain a visit arrives from.
# ChatGPT also marks its links `utm_source=chatgpt.com`, which survives when the
# browser drops the referrer.
AI_ASSISTANTS = {
    "chatgpt.com": "ChatGPT",
    "chat.openai.com": "ChatGPT",
    "perplexity.ai": "Perplexity",
    "gemini.google.com": "Gemini",
    "copilot.microsoft.com": "Copilot",
    "claude.ai": "Claude",
    "chat.deepseek.com": "DeepSeek",
    "grok.com": "Grok",
    "meta.ai": "Meta AI",
    "you.com": "You.com",
}


def assistant_of(referring_domain: str | None, url: str | None) -> str | None:
    """Pure: the assistant a visit came from, by its referring domain or its utm_source; None for anything else."""
    host = (referring_domain or "").lower()
    host = host[4:] if host.startswith("www.") else host
    if host in AI_ASSISTANTS:
        return AI_ASSISTANTS[host]
    if url:
        src = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query).get("utm_source", [""])[0].lower()
        src = src[4:] if src.startswith("www.") else src
        if src in AI_ASSISTANTS:
            return AI_ASSISTANTS[src]
    return None


def ai_referral_lines(rows, yday: str) -> tuple[str, list[str]]:
    """Pure: rows of (day, referring domain, url, landing path, visitors) -> the summary and lines.
    Counts visits AI assistants sent, so the work on being quoted by them can be measured."""
    ai = [(d, assistant_of(rd, url), path, int(n)) for d, rd, url, path, n in rows]
    ai = [r for r in ai if r[1]]
    if not ai:
        return "No visits from AI assistants in 8 days", []
    week = sum(r[3] for r in ai)
    y = [r for r in ai if r[0] == yday]
    by_ai: dict[str, int] = {}
    by_page: dict[str, int] = {}
    for _d, who, path, n in y:
        by_ai[who] = by_ai.get(who, 0) + n
        by_page[path] = by_page.get(path, 0) + n
    total = sum(by_ai.values())
    parts = ", ".join(f"{k} {v:,}" for k, v in sorted(by_ai.items(), key=lambda kv: (-kv[1], kv[0])))
    summary = (f"About {total:,} visits from AI assistants yesterday ({parts}); {week:,} in 8 days" if total
               else f"No visits from AI assistants yesterday; about {week:,} in 8 days")
    lines = []
    if by_page:
        top = sorted(by_page.items(), key=lambda kv: (-kv[1], kv[0]))[:6]
        lines.append("Landing pages yesterday: " + ", ".join(f"{p} {n:,}" for p, n in top))
    return summary, lines


# The most rows the AI query asks for. A HogQL query with no LIMIT gets 100 rows, which on Nov 18 2026 cut 1,501
# (day, assistant, page) rows to an arbitrary sample: the report printed 27 ChatGPT visits for a day that had about 340.
AI_ROWS_CAP = 10_000


def ai_answer_line(doc: dict | None, today: str) -> str:
    """Pure: perm_docs['ai_answer_checks'] (scripts/check_ai_answers.py, Mondays) -> one line: how many of the fixed
    questions' answers from Gemini with Google Search cite this site, and the questions where it isn't cited."""
    if not doc:
        return "AI answers: not checked yet (check_ai_answers.py runs Mondays)"
    day = str(doc.get("day") or "")
    age = (dt.date.fromisoformat(today) - dt.date.fromisoformat(day)).days if day else 99
    head = f"AI answers ({doc.get('model')} with Google Search, {day}): this site cited in {doc.get('cited', 0)} of {doc.get('asked', 0)}"
    missed = [r["q"] for r in doc.get("results") or [] if r.get("status") == "ok" and not r.get("cited")]
    line = head + (f"; not cited for: {'; '.join(missed[:4])}" if missed else "")
    off = [r["q"] for r in doc.get("results") or [] if str(r.get("figure") or "").startswith("not on the page")]
    if off:
        line += f"; a figure to read against our page for: {'; '.join(off[:4])}"
    return line + (f" (the newest check is {age} days old)" if age > 8 else "")


def assistant_fetch_line(doc: dict | None, yday: str) -> str:
    """Pure: perm_docs['assistant_fetches'] (the server's daily count from nginx's log, permtracker-perf) -> one line:
    how many pages people's AI assistants fetched yesterday to answer someone, by assistant, and the pages they read
    most. Fetches are reads, not visits: an assistant reads the page and answers with it."""
    if not doc:
        return "Pages fetched by people's AI assistants: not counted yet (the server's speed job counts each day)"
    if doc.get("day") != yday:
        return f"Pages fetched by people's AI assistants: the newest count is for {doc.get('day')}, not yesterday"
    total = int(doc.get("total") or 0)
    if not total:
        return "No pages fetched by people's AI assistants yesterday"
    parts = ", ".join(f"{k} {int(v):,}" for k, v in (doc.get("byAgent") or {}).items())
    top = ", ".join(f"{p} {int(n):,}" for p, n in (doc.get("topPages") or [])[:4])
    return f"{total:,} pages fetched by people's AI assistants yesterday ({parts}); most: {top}"


def ai_referrals(key: str) -> tuple[str, list[str]]:
    """Visitors whose first pageview came from an assistant, by day, assistant and landing page (PostHog)."""
    # Page loads are sampled (src/lib/analyticsSample.ts), so a person counts as many as their load stood for. Without it
    # the week of Dec 14 2026 read as a fall from 2,532 visits to 523, and nothing had changed but the sampling.
    q = ("SELECT d, rd, url, p, sum(w) AS n FROM ("
         "SELECT toDate(toTimeZone(timestamp, 'America/New_York')) AS d, properties.$referring_domain AS rd, "
         "if(position(properties.$current_url, 'utm_source=') > 0, properties.$current_url, '') AS url, "
         "properties.$pathname AS p, person_id, max(coalesce(toInt(properties.sampled_one_in), 1)) AS w FROM events "
         "WHERE event = '$pageview' AND timestamp > now() - INTERVAL 8 DAY "
         "AND (properties.$referring_domain IN (" + ", ".join(f"'{d}'" for d in AI_ASSISTANTS) + ", "
         + ", ".join(f"'www.{d}'" for d in AI_ASSISTANTS) + ") OR position(properties.$current_url, 'utm_source=') > 0) "
         f"GROUP BY d, rd, url, p, person_id) GROUP BY d, rd, url, p LIMIT {AI_ROWS_CAP}")
    d = http_json(f"https://us.posthog.com/api/projects/{POSTHOG_PROJECT}/query/",
                  {"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                  json.dumps({"query": {"kind": "HogQLQuery", "query": q}}).encode())
    rows = [(str(r[0])[:10], r[1], r[2] or None, r[3] or "/", r[4]) for r in d.get("results", [])]
    yday = (dt.datetime.now(ET).date() - dt.timedelta(days=1)).isoformat()
    summary, lines = ai_referral_lines(rows, yday)
    if len(rows) >= AI_ROWS_CAP:
        lines.append(f"The AI query reached its row cap ({AI_ROWS_CAP:,} rows), so these counts are low: raise AI_ROWS_CAP.")
    return summary, lines


# PostHog's free plan: a million events in each billing period, which ran Oct 22 2026 12:39 UTC to
# Nov 21 12:39 UTC (the organization's billing overview, read Nov 4 2026: 30 days). Past the
# million the free plan drops events, so the report warns while a projection can still be acted on.
POSTHOG_FREE_EVENTS = 1_000_000
POSTHOG_PERIOD_ANCHOR = dt.datetime(2026, 10, 22, 12, 39, 55, tzinfo=dt.timezone.utc)
POSTHOG_PERIOD = dt.timedelta(days=30)
POSTHOG_WARN_SHARE = 0.9


def posthog_period(now: dt.datetime) -> tuple[dt.datetime, dt.datetime]:
    """The billing period `now` falls in, in UTC."""
    n = (now - POSTHOG_PERIOD_ANCHOR) // POSTHOG_PERIOD
    start = POSTHOG_PERIOD_ANCHOR + n * POSTHOG_PERIOD
    return start, start + POSTHOG_PERIOD


def period_days_left(now: dt.datetime, end: dt.datetime) -> tuple[float, float]:
    """The days left before `end`, as (weekdays, weekend days), each counted by the Eastern calendar."""
    t, stop = now.astimezone(ET), end.astimezone(ET)
    weekdays = weekend = 0.0
    while t < stop:
        midnight = dt.datetime.combine(t.date() + dt.timedelta(days=1), dt.time(), ET)
        step = min(midnight, stop)
        share = (step - t).total_seconds() / 86400
        if t.weekday() >= 5:
            weekend += share
        else:
            weekdays += share
        t = step
    return weekdays, weekend


def day_paces(days: dict[dt.date, int]) -> tuple[int, int] | None:
    """(events a weekday, events a weekend day) for the rest of the period, from whole Eastern days.

    Yesterday sets the pace, so a change to what the site sends shows the next morning (Nov 5 2026); the days before it
    set only the weekend's share of a weekday, so Monday's report, reading a Sunday, doesn't project a quiet week, and a
    weekday's report doesn't project busy weekends (Dec 2 2026). A holiday among those days makes weekends read a
    little busier, which errs toward warning. With no weekend day or no weekday to compare, every day at yesterday's."""
    if not days:
        return None
    last = max(days)
    yesterday = days[last]
    rest = [(d, n) for d, n in days.items() if d != last]
    weekdays = [n for d, n in rest if d.weekday() < 5]
    weekends = [n for d, n in rest if d.weekday() >= 5]
    if not weekdays or not weekends or not sum(weekdays) or not sum(weekends):
        return yesterday, yesterday
    share = (sum(weekends) / len(weekends)) / (sum(weekdays) / len(weekdays))
    if last.weekday() < 5:
        return yesterday, round(yesterday * share)
    return round(yesterday / share), yesterday


def posthog_projection(used: int, now: dt.datetime, days: dict[dt.date, int]) -> float | None:
    """The period's events by its end: `used` plus each day left at its kind's pace (`day_paces`)."""
    paces = day_paces(days)
    if paces is None:
        return None
    _, end = posthog_period(now)
    weekdays, weekend = period_days_left(now, end)
    return used + paces[0] * weekdays + paces[1] * weekend


def posthog_allowance_line(used: int, now: dt.datetime, last_day: int | None = None,
                           days: dict[dt.date, int] | None = None) -> tuple[str, bool]:
    """The month's events against the free million, and whether to warn.

    With `days` (events per whole Eastern day, yesterday the newest) the rest is projected weekday by weekend
    (`day_paces`). With only `last_day` (the events of the last 24 hours), every day at that pace: a change to what the
    site sends shows the next morning, where the period's own average would warn for weeks after a fix (Nov 5 2026).
    With neither, the period's average pace."""
    start, end = posthog_period(now)
    elapsed = max((now - start).total_seconds(), 3600) / 86400
    total = (end - start).total_seconds() / 86400
    left = max(total - elapsed, 0)
    paces = day_paces(days) if days else None
    if paces is not None:
        projected = int(posthog_projection(used, now, days) or used)
        per_day = (projected - used) / left if left else 0
        pace = f"yesterday's pace, {paces[0]:,} a weekday and {paces[1]:,} a weekend day"
    else:
        per_day = last_day if last_day is not None else (used / elapsed)
        projected = int(used + per_day * left)
        pace = ("the last day's pace" if last_day is not None else "this period's pace") + f" ({int(per_day):,} a day)"
    warn = projected >= POSTHOG_WARN_SHARE * POSTHOG_FREE_EVENTS
    line = (f"PostHog events this billing period (from {start:%b} {start.day}): {used:,} of the free "
            f"{POSTHOG_FREE_EVENTS:,}, on course for about {projected:,} by {end:%b} {end.day} at {pace}")
    if projected >= POSTHOG_FREE_EVENTS:
        over = POSTHOG_FREE_EVENTS - used
        days = over / per_day if per_day else 0
        line += f"; at that pace the free plan stops recording in about {days:.0f} days"
    return line, warn


# A script's page views, left out of the counts (the admin's Analytics tab reads the same rule).
SCRIPTED_VIEW = json.loads((HERE / "data" / "scripted_visits.json").read_text())["sql"]


def traffic_unusual(views: float, prior: list[float], usual: str) -> tuple[str | None, bool]:
    """A line when yesterday's pageviews were far from the usual, and whether it warns.

    A fall warns: the site may have stopped answering, or a page stopped being found. A rise is news only: what a
    crawler's surge costs shows in the server section (busy pages, CPU) and in PostHog's allowance line, which warn
    on their own (Nov 16 2026: a busy Sunday of single-page crawler visits was a morning's "to watch")."""
    note = spike_note(views, prior, "pageviews", drop=True, usual=usual)
    if not note:
        return None, False
    base = statistics.median([p for p in prior if p is not None])
    if views > base:
        return "Busier than usual: " + note, False
    return "Unusual: " + note, True


# The week's funnel, a lookup to a saved case (requirements row P4). Each step counts its PostHog events; a sampled
# event carries sampled_one_in and counts that many (src/lib/analyticsSample.ts). A case is saved three ways: the case
# manager's add page (case_created), a number added to the waiting side's road (road_number_added) and a road started
# from dates (road_started_from_dates, both src/components/dashboard/RoadNumberForm.tsx). Every one of them counts.
FUNNEL_EVENTS = {"lookups": ("case_lookup_submitted",), "alerts": ("alert_signup",), "accounts": ("signup_verified",),
                 "cases": ("case_created", "road_number_added", "road_started_from_dates")}


def funnel_line(this: dict, last: dict | None) -> str:
    """The last 7 days' funnel, with alert sign-ups per 100 lookups, and the 7 days before when known."""
    def per100(a: int, n: int) -> str:
        return f"{100 * a / n:.1f} per 100" if n else ""
    share = per100(this["alerts"], this["lookups"])
    line = (f"The week's funnel: {this['lookups']:,} case lookups, {this['alerts']:,} alert sign-ups"
            f"{f' ({share} lookups)' if share else ''}, {this['accounts']:,} new accounts, {this['cases']:,} saved cases")
    if last:
        was = per100(last["alerts"], last["lookups"])
        line += (f". The week before: {last['lookups']:,}, {last['alerts']:,}{f' ({was})' if was else ''}, "
                 f"{last['accounts']:,}, {last['cases']:,}")
    return line


def funnel_counts(key: str) -> tuple[dict, dict]:
    """The last 7 whole Eastern days and the 7 before, per funnel step."""
    events = ", ".join(f"'{e}'" for step in FUNNEL_EVENTS.values() for e in step)
    q = ("SELECT event, dateDiff('day', toDate(toTimeZone(timestamp, 'America/New_York')), "
         "toDate(toTimeZone(now(), 'America/New_York'))) <= 7 AS recent, "
         "sum(coalesce(toInt(properties.sampled_one_in), 1)) FROM events "
         f"WHERE event IN ({events}) AND timestamp > now() - INTERVAL 16 DAY "
         "AND dateDiff('day', toDate(toTimeZone(timestamp, 'America/New_York')), "
         "toDate(toTimeZone(now(), 'America/New_York'))) BETWEEN 1 AND 14 GROUP BY event, recent")
    d = http_json(f"https://us.posthog.com/api/projects/{POSTHOG_PROJECT}/query/",
                  {"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                  json.dumps({"query": {"kind": "HogQLQuery", "query": q}}).encode())
    step_of = {e: k for k, step in FUNNEL_EVENTS.items() for e in step}
    this = {k: 0 for k in FUNNEL_EVENTS}
    last = {k: 0 for k in FUNNEL_EVENTS}
    for event, recent, n in d.get("results", []):
        if event in step_of:
            (this if recent else last)[step_of[event]] += int(n)
    return this, last


def traffic_section() -> dict:
    key = os.environ.get("POSTHOG_PERSONAL_API_KEY")
    if not key:
        return section("traffic", "Traffic", "off", "set the POSTHOG_PERSONAL_API_KEY secret to read visits")
    # HogQL's toDate takes one argument, so the zone is shifted first.
    # "Likely people" are visitors who were on a phone or read more than one
    # page: about half of all visitors are single-page desktop visits from
    # crawlers wearing browser user agents, so the raw count overstates the
    # audience. An estimate, and labelled as one in the report.
    # Page views come from one page load in a few and are multiplied back by sampled_one_in; people can't be (one
    # person's loads are drawn apart), so on a sampled day the people lines say what they were counted from.
    q = ("SELECT d, sum(v) AS views, count() AS visitors, countIf(seen > 1 OR m > 0) AS people, "
         "max(v / seen) AS one_in FROM ("
         "SELECT toDate(toTimeZone(timestamp, 'America/New_York')) AS d, person_id, count() AS seen, "
         "sum(coalesce(toInt(properties.sampled_one_in), 1)) AS v, "
         "countIf(properties.$device_type = 'Mobile') AS m FROM events WHERE event = '$pageview' "
         f"AND NOT {SCRIPTED_VIEW} "
         "AND timestamp > now() - INTERVAL 36 DAY GROUP BY d, person_id) GROUP BY d ORDER BY d")
    d = http_json(f"https://us.posthog.com/api/projects/{POSTHOG_PROJECT}/query/",
                  {"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                  json.dumps({"query": {"kind": "HogQLQuery", "query": q}}).encode())
    rows = d.get("results", [])
    yday = (dt.datetime.now(ET).date() - dt.timedelta(days=1)).isoformat()
    by = {str(r[0])[:10]: (r[1], r[2], r[3], r[4]) for r in rows}
    if yday not in by:
        return section("traffic", "Traffic", "unknown", "no pageviews recorded for yesterday")
    views, visitors, people, one_in = by[yday]
    prior, usual = usual_prior({k: v[0] for k, v in by.items()}, yday)
    lines = [f"Yesterday: {views:,} pageviews by {visitors:,} visitors",
             f"About {people:,} of them likely people (on a phone, or read more than one page); "
             "most of the rest are single-page crawler visits"]
    of = f", counted from 1 page load in {one_in:.0f}" if one_in > 1 else ""
    if of:
        lines.append(f"The visitor and people counts are low{of}; the pageviews are scaled back up to the whole")
    status = "ok"
    note, warn = traffic_unusual(views, prior, usual)
    if note:
        lines.append(note)
    if warn:
        status = "warn"
    # Its own query: a failure here says so in a line and leaves the counts above standing.
    try:
        start, _ = posthog_period(dt.datetime.now(dt.timezone.utc))
        q = ("SELECT count(), countIf(timestamp >= now() - INTERVAL 1 DAY) FROM events "
             f"WHERE timestamp >= toDateTime('{start:%Y-%m-%d %H:%M:%S}')")
        used, last_day = http_json(f"https://us.posthog.com/api/projects/{POSTHOG_PROJECT}/query/",
                                   {"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                                   json.dumps({"query": {"kind": "HogQLQuery", "query": q}}).encode())["results"][0][:2]
        # The last 15 whole Eastern days, yesterday the newest, so weekends are projected as weekends.
        today = dt.datetime.now(ET).date()
        q = ("SELECT toString(toDate(toTimeZone(timestamp, 'America/New_York'))) AS d, count() FROM events "
             "WHERE timestamp > now() - INTERVAL 17 DAY GROUP BY d")
        rows = http_json(f"https://us.posthog.com/api/projects/{POSTHOG_PROJECT}/query/",
                         {"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                         json.dumps({"query": {"kind": "HogQLQuery", "query": q}}).encode()).get("results", [])
        days = {dt.date.fromisoformat(str(d)[:10]): int(n) for d, n in rows}
        days = {d: n for d, n in days.items() if today - dt.timedelta(days=15) <= d < today}
        if today - dt.timedelta(days=1) not in days:
            days = {}
        line, over = posthog_allowance_line(int(used), dt.datetime.now(dt.timezone.utc), int(last_day), days or None)
        lines.append(line)
        if over:
            status = "warn"
    except Exception as e:  # noqa: BLE001
        lines.append(f"PostHog's event allowance could not be read ({type(e).__name__})")
    try:
        lines.append(funnel_line(*funnel_counts(key)))
    except Exception as e:  # noqa: BLE001
        lines.append(f"The week's funnel could not be read ({type(e).__name__})")
    try:
        ai_summary, ai_lines = ai_referrals(key)
        lines.append(ai_summary)
        lines.extend(ai_lines)
    except Exception as e:  # noqa: BLE001
        lines.append(f"Visits from AI assistants could not be read ({type(e).__name__})")
    try:
        from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

        yday = (dt.datetime.now(ET).date() - dt.timedelta(days=1)).isoformat()
        db = Database()
        lines.append(assistant_fetch_line(read_doc(db, "assistant_fetches"), yday))
        lines.append(ai_answer_line(read_doc(db, "ai_answer_checks"), dt.datetime.now(ET).date().isoformat()))
    # lib_db exits when no database is configured (SystemExit): the report names the failed read and goes on.
    except (Exception, SystemExit) as e:  # noqa: BLE001
        lines.append(f"Pages fetched by AI assistants could not be read ({type(e).__name__})")
    return section("traffic", "Traffic", status,
                   f"{views:,} pageviews, about {people:,} people ({visitors:,} visitors{of}) yesterday", lines)


# ── Sentry ────────────────────────────────────────────────────────────────


def sentry_section() -> dict:
    tok = os.environ.get("SENTRY_AUTH_TOKEN")
    if not tok:
        return section("sentry", "Errors (Sentry)", "off", "set the SENTRY_AUTH_TOKEN secret to read new issues")
    def read(query: str) -> list[dict]:
        q = urllib.parse.quote(query)
        return http_json(f"https://sentry.io/api/0/organizations/perm-tracker/issues/?query={q}&statsPeriod=24h&limit=25",
                         {"Authorization": f"Bearer {tok}"})
    issues = read("is:unresolved firstSeen:-24h")
    # An issue resolved earlier that came back (Sentry's "regressed") or one past its
    # usual volume ("escalating") was first seen long ago, so the new-issue read
    # above never lists it (Sentry's own terms: docs.sentry.io/product/issues/states-triage).
    seen = {i.get("id") for i in issues}
    back = [i for q in ("is:regressed lastSeen:-24h", "is:escalating lastSeen:-24h") for i in read(q)]
    back = [i for i in {i.get("id"): i for i in back}.values() if i.get("id") not in seen]
    # A stored page that fails to redraw keeps its old copy and tries again on a later visit, so only a message
    # of its own (src/instrumentation.ts) says it happened, and one seen before isn't new.
    return sentry_verdict(issues, back, read("has:redraw lastSeen:-24h"))


# The message src/instrumentation.ts sends when a stored page fails to redraw.
KEPT_COPY = "PageKeptOldCopy"


def sentry_verdict(issues: list[dict], back: list[dict], redraws: list[dict] | None = None) -> dict:
    lines = [f"{i.get('shortId')}: {str(i.get('title'))[:90]} ({i.get('count')} events)" for i in issues[:8]]
    lines += [f"Seen again, {i.get('shortId')}: {str(i.get('title'))[:90]} ({i.get('count')} events)" for i in back[:8]]
    lines += [f"A page kept its old copy, {i.get('shortId')}: {str(i.get('title'))[:90]} (last {et_time(i.get('lastSeen'))})" for i in (redraws or [])[:8]]
    summary = f"{len(issues)} new issue{'s' if len(issues) != 1 else ''} in 24 h"
    if back:
        summary += f", {len(back)} resolved earlier and seen again"
    # A page that kept its old copy recovered by itself: its issue is read, never a thing to act on alone.
    broke = [i for i in [*issues, *back] if not str(i.get("title")).startswith(KEPT_COPY)]
    return section("sentry", "Errors (Sentry)", "warn" if broke else "ok", summary, lines)


# ── browser errors (PostHog) ──────────────────────────────────────────────


def browser_errors_section() -> dict:
    """Errors in visitors' browsers. They go to PostHog, not Sentry (the
    Sentry client runs only on the sign-in pages and in the app), so this is
    the only place the report sees them.

    Every kind of error in the last 24 hours is counted, none dropped: the
    lines list the ones seen in 2+ sessions and the ones never seen in the 14
    days before (NEW) first, then say how many more there were. Known noise
    from in-app browsers and extensions is dropped at the source (before_send),
    so what arrives is worth a look; a kind seen in 2+ sessions warns. If
    PostHog can't be read the section says "unknown", never "ok"."""
    key = os.environ.get("POSTHOG_PERSONAL_API_KEY")
    if not key:
        return section("browser", "Errors in visitors' browsers", "off",
                       "set the POSTHOG_PERSONAL_API_KEY secret to read browser errors")
    # Errors from before the Sep 30 2026 fix deploy (10:42 PM EDT) are fixed or
    # filtered at the source. This floor stops mattering once the 24-hour window
    # passes it, and can then be deleted with its test.
    recent = ("timestamp > now() - INTERVAL 24 HOUR "
              "AND timestamp > toDateTime('2026-10-01 02:42:00')")
    q = ("SELECT substring(toString(properties.$exception_values), 1, 140) AS msg, "
         f"countIf({recent}) AS n, uniqIf(properties.$session_id, {recent}) AS sessions, "
         "min(timestamp) > now() - INTERVAL 24 HOUR AS is_new, "
         f"anyIf(properties.$pathname, {recent}) AS path FROM events "
         "WHERE event = '$exception' AND timestamp > now() - INTERVAL 14 DAY "
         "GROUP BY msg HAVING n > 0 ORDER BY sessions DESC, n DESC LIMIT 500")
    d = http_json(f"https://us.posthog.com/api/projects/{POSTHOG_PROJECT}/query/",
                  {"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                  json.dumps({"query": {"kind": "HogQLQuery", "query": q}}).encode())
    rows = [(str(r[0]), int(r[1]), int(r[2]), bool(r[3]), r[4]) for r in d.get("results", [])]
    total = sum(r[1] for r in rows)
    repeated = [r for r in rows if r[2] >= 2]
    new = [r for r in rows if r[3]]
    shown = [r for r in rows if r[2] >= 2 or r[3]][:12]
    lines = []
    for msg, n, sessions, is_new, path in shown:
        text = msg.strip("[]").strip('"')[:110] or "(no message)"
        lines.append(f"{'NEW ' if is_new else ''}{text}: {n} event{'s' if n != 1 else ''}, "
                     f"{sessions} session{'s' if sessions != 1 else ''}, e.g. {path}")
    rest = len(rows) - len(shown)
    if rest:
        lines.append(f"and {rest} more kind{'s' if rest != 1 else ''}, each seen in one session")
    summary = f"{total} error event{'s' if total != 1 else ''} in 24 h, {len(rows)} kind{'s' if len(rows) != 1 else ''}"
    if repeated:
        summary += f", {len(repeated)} seen in 2+ sessions"
    if new:
        summary += f", {len(new)} new"
    return section("browser", "Errors in visitors' browsers", "warn" if repeated else "ok", summary, lines)


# ── the Oracle server ─────────────────────────────────────────────────────

# Oracle reclaims an idle Always Free A1 instance: CPU (95th percentile),
# network AND memory all under 20% for 7 days. Memory is what keeps this one
# above it (the database is locked in RAM), so a low reading is the warning.
IDLE_LINE = 20.0
IDLE_MARGIN = 25.0
SERVER_STALE_MIN = 45
BACKUP_WARN_H, BACKUP_FAIL_H = 30, 54
R2_WARN_GB, R2_FAIL_GB = 8.0, 9.5
R2_FREE_BYTES = 10e9


def r2_pace(history: list[dict]) -> tuple[float, dt.date | None] | None:
    """(bytes a day, the day the bucket passes the free 10 GB at that pace) over the last 7 days of its size, or
    None with under three readings across two days. The day is None when the bucket isn't growing. `history` is
    permtracker-health's bucketHistory: [{"day": "YYYY-MM-DD", "bytes": n}, ...]."""
    pts = []
    for r in history or []:
        try:
            pts.append((dt.date.fromisoformat(str(r["day"])), int(r["bytes"])))
        except (KeyError, TypeError, ValueError):
            continue
    pts.sort()
    if not pts:
        return None
    pts = [p for p in pts if (pts[-1][0] - p[0]).days <= 6]
    span = (pts[-1][0] - pts[0][0]).days
    if len(pts) < 3 or span < 2:
        return None
    rate = (pts[-1][1] - pts[0][1]) / span
    if rate <= 0:
        return rate, None
    days = max(0, -(-(R2_FREE_BYTES - pts[-1][1]) // rate))
    return rate, pts[-1][0] + dt.timedelta(days=int(days))
DISK_COPY_FREE = 5  # Oracle's Always Free allowance of volume backups
RESTORE_WARN_D = 40  # the restore test runs monthly; a missed month shows in about ten days
MUST_RUN = ["permtracker-db", "nginx", "cloudflared"]
# sqld's two growing parts, each held to the rule sqld itself follows (read
# from libsql-server's source, src/replication/primary/logger.rs and
# snapshot.rs, for sqld 0.24.33, Oct 11 2026). The replication log is
# compacted into a snapshot once it passes --max-log-size (4096 on the
# server's permtracker-db.service; sqld counts it as millions of bytes). The
# snapshots are merged into one once they add up to twice the database's
# pages or number more than 32, checked when a new one arrives. So they can sit
# just under twice the data file, plus the snapshot that tips them over (at
# most one log's worth), plus the merged copy being written beside them
# (at most the data file): three times the data file plus one log. Past that,
# sqld isn't merging. A fixed "3x the data file" for the whole folder fired on
# a healthy engine (Oct 11 2026: 6.1 GB of data, 2.3 GB of log, 11 GB of
# snapshots).
SQLD_LOG_CAP_BYTES = 4096 * 1_000_000
def usual_prior(views_by_day: dict[str, float], day: str) -> tuple[list[float], str]:
    """What a day's traffic is judged against: the same weekday over the four
    weeks before (a Sunday runs at about half a weekday, so against every day
    each Sunday read as a drop: Oct 19 2026, "48% of the usual day"), or the
    seven days before when fewer than three of that weekday are held."""
    wd = dt.date.fromisoformat(day).weekday()
    same = [v for k, v in sorted(views_by_day.items()) if k < day and dt.date.fromisoformat(k).weekday() == wd][-4:]
    if len(same) >= 3:
        return same, dt.date.fromisoformat(day).strftime("%A")
    return [v for k, v in sorted(views_by_day.items()) if k < day][-7:], "day"


SQLD_LOG_SLACK = 1.25
# The page-cache cap (permtracker-prune) runs every 30 minutes; two hours
# without a run means it stopped, and the disk fills at crawl speed without it.
PAGE_CACHE_STALE_MIN = 120
# People shown "busy for a moment" (the whole server was full). A few on a
# rare day is a crawler burst the limits absorbed; this many in one day, or
# some on three days running, means the server is too small for its traffic,
# which is the time to add CPUs (the limits protect it, they can't add room).
BUSY_PEOPLE_WARN = 10
BUSY_STREAK_DAYS, BUSY_STREAK_MIN = 3, 3
# Memory the machine can still hand out. Under 1 GB, the next big render or a
# job's burst reaches swap or the out-of-memory killer.
MEM_AVAILABLE_WARN_MB = 1024
# Swap is judged by use, not by what it holds. Linux leaves pages in swap
# until something needs them, so after one tight hour the figure can sit at a
# gigabyte for days with memory to spare (Oct 11 2026: 1,253 MB held, 7 GB
# free, 2 pages moved in a minute), which read as "to watch" every morning.
# It warns when pages are moving (over 100 a second, about 400 KB a second,
# averaged over the sampler's 10 minutes) or when it holds over 1 GB while
# memory is short too.
SWAP_WARN_MB = 1024
SWAP_ACTIVE_PAGES_S = 100
SWAP_SHORT_MEM_MB = 2048


def repo_timers() -> list[str]:
    """The timer units the repo installs on the server (scripts/oracle/systemd)."""
    d = pathlib.Path(__file__).resolve().parent / "oracle" / "systemd"
    return sorted(p.name for p in d.glob("*.timer"))


# Timers kept in the repo but switched off on the server on purpose. Since Nov 7 2026 the
# flag.dol.gov sweeps they sent to GitHub run on the server's own permtracker-sweep@ timers;
# these stay so the jobs can go back to GitHub in one step. One of them enabled again would
# run its sweep twice against DOL, so that fails too.
RETIRED_TIMERS = frozenset({
    "permtracker-cron@dispatch-case-status-full.timer",
    "permtracker-cron@dispatch-case-status-midday.timer",
    "permtracker-cron@dispatch-case-status-pending.timer",
    "permtracker-cron@dispatch-ingest-health.timer",
    "permtracker-cron@dispatch-pwd-active.timer",
    "permtracker-cron@dispatch-pwd-daily.timer",
    "permtracker-cron@dispatch-pwd-weekly-full.timer",
})


# Timers built but waiting on something named here, so they're off on purpose: the report says why instead of failing.
# A held timer found enabled fails, so the entry is removed once it's on.
HELD_TIMERS: dict[str, str] = {}


def expected_timers() -> list[str]:
    """The repo's timers that must be enabled on the server."""
    return [t for t in repo_timers() if t not in RETIRED_TIMERS and t not in HELD_TIMERS]


HOUR_MS = 3_600_000


def busy_line(doc: dict, now_ms: int, warns: list, lines: list, switches: list[int] | None = None) -> None:
    """People turned away with a refusal page, counted by the server from the
    1-pixel image those pages carry (only a browser that draws the page asks
    for it). Absent from a doc written before the count existed: says nothing.
    Present but unreadable: says so, never zero."""
    if "busySeen" not in doc:
        return
    bs = doc.get("busySeen")
    if not bs:
        warns.append("the count of people shown a busy page can't be read on the server")
        return
    last = bs.get("last24h") or {}
    by_day = {d["day"]: d for d in bs.get("days") or []}
    today = dt.datetime.fromtimestamp(now_ms / 1000, dt.timezone.utc).date()
    week = [(today - dt.timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    series = [(by_day.get(d) or {}).get("busyPeople", 0) for d in week]
    busy, slow = last.get("busyPeople", 0), last.get("people", 0) - last.get("busyPeople", 0)
    lines.append(f"People shown \"busy\" (server full): {busy} in 24 h; by day, oldest first: "
                 + ", ".join(str(n) for n in series)
                 + (f". Shown \"one moment\" (their own address too fast): {slow}" if slow else ""))
    hours = [h for h in (bs.get("busyHours") or []) if h.get("busyPeople")]
    near = 0
    if hours:
        def at(h):
            return dt.datetime.fromisoformat(h["hour"].replace("Z", "+00:00"))
        lines.append("By hour (Eastern): " + ", ".join(
            f"{at(h).astimezone(ET).strftime('%a %-I %p')} {h['busyPeople']}" for h in hours))
        # An hour of people turned away within an hour of a deploy's switch: a
        # deploy empties the page cache, and every page is built again.
        # The hour holding the switch, or one starting within the hour after it.
        near = sum(h["busyPeople"] for h in hours
                   if any(-HOUR_MS <= s - at(h).timestamp() * 1000 < HOUR_MS for s in (switches or [])))
    if busy >= BUSY_PEOPLE_WARN:
        if switches is not None and hours and near * 2 >= busy:
            # The page cache refilling after a release: over within the hour, and nothing to change.
            lines.append(f"{busy} people were shown \"busy\" in 24 h, {near} of them within an hour of a deploy "
                         "(each deploy empties the page cache)")
        elif hours:
            peak = max(hours, key=lambda h: h["busyPeople"])
            when = at(peak).astimezone(ET).strftime("%a %-I %p")
            tail = "" if switches is None else (" (none near a deploy)" if near == 0 else f" ({near} near a deploy)")
            warns.append(f"{busy} people were shown \"busy\" in 24 h, the most around {when}{tail}: "
                         "the server is too small for its traffic at its busiest")
        else:
            warns.append(f"{busy} people were shown \"busy\" in 24 h: the server is too small for its traffic")
    elif all(n >= BUSY_STREAK_MIN for n in series[-BUSY_STREAK_DAYS:]):
        warns.append(f"people shown \"busy\" {BUSY_STREAK_DAYS} days running: the server is getting too small")


# Disk filling: fail when it would be full within a day, warn within three.
DISK_FULL_FAIL_H = 24
DISK_FULL_WARN_H = 72
DISK_FLOOR_WARN_DAYS = 14
DISK_FREE_AT_CAP_GB = 25   # the alarm's DISK_LOW_GB (bin/permtracker-alarm)
DISK_PACE_DAYS, DISK_PACE_MIN_DAYS = 7, 3
DISK_PACE_MIN_GB = 0.1     # under this a day, the files aren't growing
# The monthly restore test (bin/permtracker-restore-test) loads a dump into a scratch database beside the floor it
# keeps free, and refuses without the room.
RESTORE_NEEDS_GB = 40
RESTORE_DAY, RESTORE_HOUR = 2, 5



def db_folder_warnings(n: dict) -> list[str]:
    """What the database folder says about sqld's own housekeeping (see
    SQLD_LOG_CAP_BYTES). Reports written before Oct 11 2026 carry only the
    folder's total, judged against the same ceiling summed."""
    data = n.get("dbDataBytes")
    if not data:
        return []
    out = []
    snap_cap = 3 * data + SQLD_LOG_CAP_BYTES
    log_cap = SQLD_LOG_SLACK * SQLD_LOG_CAP_BYTES
    snaps, log = n.get("dbSnapshotBytes"), n.get("dbLogBytes")
    if snaps is None and log is None:
        total = n.get("dbBytes") or 0
        if total > data + log_cap + snap_cap:
            out.append(f"database folder is {total / data:.1f}x its data file, past what sqld's own "
                       "log and snapshot rules allow")
        return out
    if snaps is not None and snaps > snap_cap:
        out.append(f"database snapshots hold {snaps / 1e9:.1f} GB, {snaps / data:.1f}x the data file: "
                   "sqld merges them at 2x, so it isn't merging")
    if log is not None and log > log_cap:
        out.append(f"database replication log is {log / 1e9:.1f} GB, past its "
                   f"{SQLD_LOG_CAP_BYTES / 1e9:.1f} GB cap: sqld isn't compacting it")
    return out


# The H-1B LCA filings' database may lag its newest backup this long: it's
# dumped nightly when it changed, and DOL's LCA file can land between dumps.
LCA_BACKUP_LAG_H = 30


# The case index's write-ahead log may reach this before the report warns. Each write's pages wait there until a
# checkpoint copies them into the file, which happens on its own after each write; a log this big means checkpoints
# stopped (a reader holding the file open for hours), and it shares the disk with the page caches.
SEARCH_WAL_CAP_BYTES = 1_000_000_000


def search_db_checks(doc: dict) -> tuple[list[str], list[str], list[str]]:
    """(fails, warns, lines) for the case index's own file (Dec 2 2026, no database server). Says nothing for a server
    that doesn't have one; whether it's current is the ingest health check's (check_case_index_fresh)."""
    n = doc.get("now") or {}
    data = n.get("searchDataBytes")
    if not data:
        return [], [], []
    wal = n.get("searchWalBytes") or 0
    lines = [f"Search index file: {data / 1e9:.1f} GB, its write-ahead log {wal / 1e6:.0f} MB"]
    warns = []
    if wal > SEARCH_WAL_CAP_BYTES:
        warns.append(f"the search index's write-ahead log is {wal / 1e9:.1f} GB: checkpoints have stopped "
                     "(scripts/oracle/README.md, the case index)")
    return [], warns, lines


def lca_db_checks(doc: dict, now_ms: int) -> tuple[list[str], list[str], list[str]]:
    """(fails, warns, lines) for the H-1B LCA filings' own database
    (permtracker-db-lca, since Oct 19 2026). Says nothing for a server that
    doesn't have one."""
    svc = doc.get("services") or {}
    n = doc.get("now") or {}
    if "permtracker-db-lca" not in svc and not n.get("lcaDataBytes"):
        return [], [], []
    fails, warns, lines = [], [], []
    if svc.get("permtracker-db-lca") != "active":
        fails.append(f"not running: permtracker-db-lca (the H-1B LCA database) is {svc.get('permtracker-db-lca')}")
    if n.get("lcaDataBytes"):
        folder = {"dbDataBytes": n["lcaDataBytes"], "dbSnapshotBytes": n.get("lcaSnapshotBytes"),
                  "dbLogBytes": n.get("lcaLogBytes")}
        warns.extend("LCA " + w for w in db_folder_warnings(folder))
        lines.append(f"LCA database parts: data {n['lcaDataBytes'] / 1e9:.1f} GB, snapshots "
                     f"{(n.get('lcaSnapshotBytes') or 0) / 1e9:.1f} GB, log {(n.get('lcaLogBytes') or 0) / 1e9:.1f} GB")
    ok = (doc.get("backup") or {}).get("lcaOk") or {}
    if not ok.get("at"):
        warns.append("no backup of the H-1B LCA database on record")
    else:
        age_h = (now_ms / 1000 - dt.datetime.fromisoformat(ok["at"].replace("Z", "+00:00")).timestamp()) / 3600
        if not ok.get("current") and age_h > LCA_BACKUP_LAG_H:
            warns.append(f"the H-1B LCA database changed after its newest backup ({et_time(ok['at'])})")
        lines.append(f"LCA database backup: {et_time(ok['at'])}" + ("" if ok.get("current") else ", changed since"))
    # The monthly restore test loads the newest LCA copy too, since Oct 24 2026:
    # until then nothing had proved that copy restores.
    rest = (doc.get("backup") or {}).get("lcaRestoreOk") or {}
    if not rest.get("at"):
        warns.append("the H-1B LCA database's off-site copy has never been restore-tested")
    else:
        rest_d = (now_ms / 1000 - dt.datetime.fromisoformat(rest["at"].replace("Z", "+00:00")).timestamp()) / 86400
        if rest_d > RESTORE_WARN_D:
            warns.append(f"last LCA restore test {rest_d:.0f} days ago")
        lines.append(f"LCA restore test: {rest.get('rows', 0):,} filings, {et_time(rest['at'])}")
    return fails, warns, lines


# Methods the case page no longer uses: the keys of RETIRED_METHODS in
# src/lib/scorecard/verdict.ts (test_daily_monitor.py holds the two equal).
RETIRED_METHODS = {"dol-average", "pwd-queue-request-month", "pwd-day", "decision-pace", "decision-pace-calendar"}
# The wage-request methods in use, in the words the report prints.
WAGE_METHODS = (("pwd-workday", "wage-request days"), ("pwd-queue", "wage-request months"))


# Held equal to MIN_GRADED in src/lib/scorecard/score.ts by the test.
MIN_GRADED = 30


def miss_words(graded: int | None, miss: float) -> str:
    """A typical miss, or that there are too few grades to read one from."""
    return ", too early to read" if (graded or 0) < MIN_GRADED else f", typical miss {miss} days"


def seasonal_line(ours: dict) -> str | None:
    """The H-2A, H-2B and CW-1 dates: how many are recorded, then each method's grades over the recordings nearly all
    decided (completeGrades in src/lib/scorecard/score.ts). Their total grades are DOL's fastest cases, so they're
    never printed. The first H-2A rule, last recorded Oct 15 2026, is left out."""
    recorded = (ours.get("all") or {}).get("recorded")
    if not recorded:
        return None
    said = []
    for model, cell in sorted((ours.get("byModel") or {}).items()):
        done = cell.get("complete") or {}
        if done.get("graded") and model != "H-2A-start-first-rule":
            said.append(f"{model}, {done['graded']} graded{miss_words(done['graded'], done.get('typicalMissDays'))}")
    return (f"Scorecard, H-2A, H-2B and CW-1 dates: {recorded} recorded"
            + ("; " + "; ".join(said) if said else ", none old enough to grade"))


def estimate_lines(priv: dict) -> list[str]:
    """One line per estimate besides PERM's: each wage-request method in use,
    then the seasonal dates, and the bulletin release days as a whole."""
    def line(label: str, cell: dict) -> str | None:
        if not cell.get("recorded"):
            return None
        miss = cell.get("typicalMissDays")
        return (f"Scorecard, {label}: {cell['recorded']} recorded, {cell.get('graded') or 0} graded"
                + (miss_words(cell["graded"], miss) if miss is not None and cell.get("graded") else ""))

    def ours(key: str) -> dict:
        return ((priv.get(key) or {}).get("bySource") or {}).get("ours") or {}

    out = [line(label, (ours("pwd").get("byModel") or {}).get(model) or {})
           for model, label in WAGE_METHODS if model not in RETIRED_METHODS]
    out += [seasonal_line(ours("seasonal")),
            line("visa bulletin release days", ours("bulletin").get("all") or {})]
    return [x for x in out if x]

def pct_word(x) -> str:
    """'85% ' for a share, '' when it's unknown."""
    return "" if x is None else f"{x:.0f}% "


def alarm_event_lines(doc: dict, warns: list[str], lines: list[str]) -> None:
    """What the server's alarm kept out of the email in the last day, from its events (bin/permtracker-alarm, copied
    by bin/permtracker-health): a timed job's one failed run (alarm.job-once), unless its next run failed too, which
    went by email and phone as alarm.job-twice. An unreadable record warns; a report written before the events
    existed says nothing."""
    if "alarmEvents24h" not in doc:
        return
    events = doc["alarmEvents24h"]
    if events is None:
        warns.append("the server alarm's record of the last day couldn't be read, so a job's single failure "
                     "wouldn't show here")
        return
    twice = {e.get("key") for e in events if e.get("route") == "alarm.job-twice"}
    streaks: list[list[dict]] = []      # failed runs with none that passed between them: one ends as the next starts
    for e in sorted(events, key=lambda e: (str(e.get("key") or ""), float(e.get("at") or 0))):
        if e.get("route") != "alarm.job-once" or e.get("key") in twice:
            continue
        last = streaks[-1][-1] if streaks else {}
        if last.get("key") == e.get("key") and last.get("over") is not None and float(last["over"]) == float(e.get("at") or 0):
            streaks[-1].append(e)
        else:
            streaks.append([e])
    for runs in streaks:
        unit = str(runs[0].get("key") or "").removeprefix("unit:")
        at = dt.datetime.fromtimestamp(float(runs[0].get("at") or 0), ET).strftime("%-I:%M %p %a")
        over = runs[-1].get("over")
        failed = f"failed one run at {at}" if len(runs) == 1 else f"failed {len(runs)} runs in a row from {at}"
        if over:
            lines.append(f"{unit} {failed}, and its next run passed by "
                         f"{dt.datetime.fromtimestamp(float(over), ET).strftime('%-I:%M %p')}")
        else:
            routed("alarm.job-once", f"{unit} {failed}, and it hasn't run cleanly since", warns, lines)


def disk_pace(hourly_files: list | None, now_ms: int) -> float | None:
    """GB a day the database and search files have grown over the last seven Eastern days, or None with fewer than
    three of them on record. The slope of a straight line through each day's smallest total: sqld's snapshots and log
    rise and fall between merges, so two end points alone would swing with them. Free room isn't used: the page cache
    is cut to make way, so it reads flat while the databases grow."""
    today = lib_days.today_et(dt.datetime.fromtimestamp(now_ms / 1000, dt.timezone.utc))
    lows: dict[int, float] = {}
    for t, gb in hourly_files or []:
        day = lib_days.today_et(dt.datetime.fromtimestamp(t, dt.timezone.utc))
        if 0 <= (today - day).days < DISK_PACE_DAYS:
            lows[day.toordinal()] = min(gb, lows.get(day.toordinal(), gb))
    if len(lows) < DISK_PACE_MIN_DAYS:
        return None
    mean_day, mean_gb = sum(lows) / len(lows), sum(lows.values()) / len(lows)
    return (sum((day - mean_day) * (gb - mean_gb) for day, gb in lows.items())
            / sum((day - mean_day) ** 2 for day in lows))


def next_restore_test(now_ms: int) -> dt.datetime:
    """The next monthly restore test (permtracker-restore-test.timer: the 2nd, 5:00 AM Eastern)."""
    now = dt.datetime.fromtimestamp(now_ms / 1000, ET)
    test = now.replace(day=RESTORE_DAY, hour=RESTORE_HOUR, minute=0, second=0, microsecond=0)
    if test > now:
        return test
    return test.replace(year=test.year + test.month // 12, month=test.month % 12 + 1)


def disk_room(n: dict, page_cache: dict | None, now_ms: int) -> tuple[str, bool] | None:
    """(the line on how long the disk lasts, whether it needs doing something about), or None for a report with no
    free figure. The page cache gives way down to its own floors before free room falls."""
    free = n.get("diskFreeGB")
    if not isinstance(free, (int, float)):
        return None
    spare = (page_cache or {}).get("givesBackGB") or 0
    pace = disk_pace(n.get("diskHourlyFiles"), now_ms)
    lows = [gb for t, gb in n.get("diskHourlyLows") or [] if t >= now_ms / 1000 - 86_400]
    line = f"Disk: {free:.0f} GB free" + (f" (lowest {min(lows):.0f} in the last 24 hours)" if lows else "")
    warn = False
    if pace is None:
        line += "; not enough days yet to say how fast it's filling"
    elif pace < DISK_PACE_MIN_GB:
        line += "; the databases and search file haven't grown over the last 7 days"
    else:
        days = max(0.0, free + spare - DISK_FREE_AT_CAP_GB) / pace
        line += (f", the databases and search file growing {pace:.1f} GB a day; about {plural(round(days), 'day', 'days')} "
                 f"until it's down to {DISK_FREE_AT_CAP_GB} GB")
        warn = days < DISK_FLOOR_WARN_DAYS
    test = next_restore_test(now_ms)
    away = (test.timestamp() - now_ms / 1000) / 86_400
    then = free - max(0.0, max(pace or 0.0, 0.0) * away - spare)
    if away < DISK_FLOOR_WARN_DAYS and then < RESTORE_NEEDS_GB:
        line += (f"; the restore test on {test:%a %b %-d} needs about {RESTORE_NEEDS_GB} GB free and would have "
                 f"about {then:.0f}, so it would refuse")
        warn = True
    return line, warn


DISK_ACTION = ". Shrink the search file or add disk"


def server_verdict(doc: dict | None, now_ms: int, switches: list[int] | None = None) -> dict:
    """Judge perm_docs['server_health'], which the server writes every 10 minutes."""
    title = "The server (Oracle)"
    if not doc:
        return section("server", title, "off", "not reporting: it writes into its own database, "
                                               "which the report reads from switch day on")
    fails, warns, lines = [], [], []
    try:
        age_min = (now_ms / 1000 - dt.datetime.fromisoformat(doc["at"].replace("Z", "+00:00")).timestamp()) / 60
    except (KeyError, ValueError):
        age_min = None
    if age_min is None or age_min > SERVER_STALE_MIN:
        fails.append("the server has stopped reporting" + (f" ({age_min / 60:.1f} h ago)" if age_min else ""))

    svc = doc.get("services") or {}
    slot = (doc.get("slot") or {}).get("active")
    must = MUST_RUN + ([f"permtracker-web@{slot}"] if slot else [])
    down = [u for u in must if svc.get(u) != "active"]
    if down:
        fails.append("not running: " + ", ".join(down))
    # The live release normally runs twice, one copy per CPU. One copy still
    # serves everything, so a missing second copy warns rather than fails.
    second = f"permtracker-web@{slot}2" if slot else None
    if second and second in svc and svc.get(second) != "active":
        warns.append(f"the site is running on one copy: {second} is {svc.get(second)}")
    if doc.get("failedUnits"):
        warns.append("failed units: " + ", ".join(doc["failedUnits"][:5]))
    # A restart that worked and the defense acting on a scraper fixed themselves: the routing list keeps them on the
    # admin page, as lines.
    if doc.get("repairCount24h"):
        routed("report.watchdog", f"the watchdog restarted something {doc['repairCount24h']} time(s) in 24 h",
               warns, lines)
        lines.extend("Repair: " + r for r in (doc.get("repairs24h") or [])[-3:])
    if doc.get("underAttack24h"):
        routed("defense.attack", f"the automatic defense turned on Under Attack Mode {doc['underAttack24h']} time(s) "
               "in 24 h (every visitor passes Cloudflare's check while it's on)", warns, lines)
    elif doc.get("defenseCount24h"):
        routed("defense.rule", f"the automatic defense acted {doc['defenseCount24h']} time(s) in 24 h", warns, lines)
    lines.extend("Defense: " + r for r in (doc.get("defense24h") or [])[-3:])
    alarm_event_lines(doc, warns, lines)

    idle = doc.get("idle") or {}
    cpu, mem = idle.get("cpuP95"), idle.get("memP95")
    if mem is not None and (idle.get("hours") or 0) >= 24:
        low = mem < IDLE_LINE and (cpu is None or cpu < IDLE_LINE)
        near = mem < IDLE_MARGIN and (cpu is None or cpu < IDLE_MARGIN)
        if low:
            fails.append("under Oracle's idle line: memory and CPU both under 20%, the instance can be reclaimed")
        elif near:
            warns.append("near Oracle's idle line (memory and CPU both under 25%)")

    b = doc.get("backup") or {}
    last = (b.get("lastOk") or {}).get("at")
    if not last:
        fails.append("no backup on record")
    else:
        age_h = (now_ms / 1000 - dt.datetime.fromisoformat(last.replace("Z", "+00:00")).timestamp()) / 3600
        if age_h > BACKUP_FAIL_H:
            fails.append(f"last backup {age_h:.0f} h ago")
        elif age_h > BACKUP_WARN_H:
            warns.append(f"last backup {age_h:.0f} h ago")
        lines.append(f"Backups: {b.get('count', 0)} kept, newest {et_time(last)}")

    # The off-site copy in Cloudflare R2 and the monthly restore test. A server
    # that has never uploaded one fails, so a missing key cannot read as fine.
    off = (b.get("offsiteOk") or {}).get("at")
    if not off:
        fails.append("no off-site backup on record (R2)")
    else:
        off_h = (now_ms / 1000 - dt.datetime.fromisoformat(off.replace("Z", "+00:00")).timestamp()) / 3600
        if off_h > BACKUP_FAIL_H:
            fails.append(f"off-site backup {off_h:.0f} h old")
        elif off_h > BACKUP_WARN_H:
            warns.append(f"off-site backup {off_h:.0f} h old")
        lines.append(f"Off-site copy (R2): {et_time(off)}")
        used = (b.get("offsiteOk") or {}).get("bucketBytes")
        if used is not None:
            gb = used / 1e9
            # When the bucket passes the free 10 GB at the last week's pace (permtracker-health keeps its size by
            # day): one reading a day can't show a slope, and "8.4 GB" alone doesn't say whether that's days or
            # months away (Nov 23 2026: about Nov 29).
            pace = r2_pace((b.get("offsiteOk") or {}).get("bucketHistory") or [])
            when = ""
            if pace and pace[1]:
                when = f", on course to pass 10 GB around {pace[1].strftime('%a %b %-d')}"
            # R2's free tier is 10 GB-month. Old copies go only after a newer one
            # lands (oracle/bin/permtracker-r2-prune: newest 15 + 3 monthly).
            if gb > R2_FAIL_GB:
                fails.append(f"R2 holds {gb:.1f} GB, about to pass the free 10 GB{when}")
            elif gb > R2_WARN_GB:
                routed("report.backups-filling", f"R2 holds {gb:.1f} GB of the free 10 GB{when}", warns, lines)
            if pace is None:
                lines.append(f"R2 bucket: {gb:.1f} GB used of the free 10 GB")
            elif pace[1] is None:
                lines.append(f"R2 bucket: {gb:.1f} GB used of the free 10 GB, not growing over the last week")
            else:
                lines.append(f"R2 bucket: {gb:.1f} GB used of the free 10 GB, growing about {pace[0] / 1e9:.2f} GB "
                             f"a day{when}")
    rest = b.get("restoreOk") or {}
    if not rest.get("at"):
        warns.append("the off-site backup has never been restore-tested")
    else:
        rest_d = (now_ms / 1000 - dt.datetime.fromisoformat(rest["at"].replace("Z", "+00:00")).timestamp()) / 86400
        if rest_d > RESTORE_WARN_D:
            warns.append(f"last restore test {rest_d:.0f} days ago")
        lines.append(f"Restore test: {rest.get('tables')} tables, {rest.get('rows', 0):,} rows, {et_time(rest['at'])}")

    # The two sealed copies: the server's secrets and config, and
    # the Convex export. Absent from a doc written before they existed means
    # "not set up", which is itself worth a warning, never a pass.
    for key, what in (("serverOk", "sealed server copy (secrets and config)"),
                      ("convexOk", "sealed Convex copy (accounts and cases)")):
        at = (b.get(key) or {}).get("at")
        if not at:
            warns.append(f"no {what} on record")
            continue
        h = (now_ms / 1000 - dt.datetime.fromisoformat(at.replace("Z", "+00:00")).timestamp()) / 3600
        if h > BACKUP_FAIL_H:
            fails.append(f"{what} {h:.0f} h old")
        elif h > BACKUP_WARN_H:
            warns.append(f"{what} {h:.0f} h old")
        lines.append(f"{what[0].upper() + what[1:]}: {et_time(at)}")

    # The daily copy of the boot disk in Oracle (oracle/bin/permtracker-disk-copies),
    # held inside Oracle's free five. A copy Oracle didn't mark free is billed.
    disk = b.get("diskCopy") or {}
    if not disk.get("at"):
        warns.append("no Oracle disk copy on record (permtracker-disk-copies)")
    else:
        h = (now_ms / 1000 - dt.datetime.fromisoformat(disk["at"].replace("Z", "+00:00")).timestamp()) / 3600
        if h > BACKUP_FAIL_H:
            fails.append(f"Oracle disk copy {h:.0f} h old")
        elif h > BACKUP_WARN_H:
            warns.append(f"Oracle disk copy {h:.0f} h old")
        if disk.get("free") != "yes":
            fails.append("the newest Oracle disk copy isn't marked Always free, so Oracle bills it")
        if (disk.get("count") or 0) > DISK_COPY_FREE:
            fails.append(f"Oracle holds {disk['count']} disk copies, over the free {DISK_COPY_FREE}")
        lines.append(f"Oracle disk copies: {disk.get('count')} held, newest {et_time(disk['at'])}"
                     + (", all free" if disk.get("free") == "yes" else ""))

    n = doc.get("now") or {}
    warns.extend(db_folder_warnings(n))
    lca_fails, lca_warns, lca_lines = lca_db_checks(doc, now_ms)
    fails.extend(lca_fails)
    warns.extend(lca_warns)
    search_fails, search_warns, search_lines = search_db_checks(doc)
    fails.extend(search_fails)
    warns.extend(search_warns)
    if doc.get("stoppedUnits"):
        warns.append("stopped after an error and not restarted: " + ", ".join(doc["stoppedUnits"][:5]))
    # Every timer the repo defines must be enabled on the server: the backups,
    # the page-cache cap and the cron clock are all timers, and a disabled one
    # just stops, with nothing else to say so.
    # An empty or missing list is the server failing to list them, which
    # used to read as every timer enabled.
    listed = doc.get("timers")
    if not listed:
        fails.append("the server's report lists no timers, so whether they run can't be read")
    else:
        missing_timers = sorted(set(expected_timers()) - set(listed))
        if missing_timers:
            fails.append("timers not enabled on the server: " + ", ".join(missing_timers))
        back_on = sorted(RETIRED_TIMERS & set(listed))
        if back_on:
            fails.append("retired timers enabled again, so their sweeps run twice: " + ", ".join(back_on))
        held_on = sorted(set(HELD_TIMERS) & set(listed))
        if held_on:
            fails.append("held timers are on, so take them off the held list in daily_monitor.py: " + ", ".join(held_on))
        for name in sorted(set(HELD_TIMERS) - set(listed)):
            lines.append(f"Held on purpose: {name} ({HELD_TIMERS[name]})")
    pc = doc.get("pageCache")
    if not pc:
        warns.append("the page-cache cap has no result on record (permtracker-prune)")
    else:
        try:
            pc_min = (now_ms / 1000 - dt.datetime.fromisoformat(pc["at"].replace("Z", "+00:00")).timestamp()) / 60
        except (KeyError, ValueError):
            pc_min = None
        if pc_min is None or pc_min > PAGE_CACHE_STALE_MIN:
            warns.append("the page-cache cap has not run for over 2 hours (permtracker-prune)")
        if pc.get("tight"):
            fails.append("free disk fell below 20 GB: the page-cache cap is on its tight budgets")
    avail = n.get("memAvailableMb")
    if avail is not None and avail < MEM_AVAILABLE_WARN_MB:
        warns.append(f"only {avail:,} MB of memory available")
    swap, swap_rate = n.get("swapUsedMb"), n.get("swapPagesPerS")
    if swap_rate is not None and swap_rate > SWAP_ACTIVE_PAGES_S:
        warns.append(f"swap is in use: {swap_rate:,.0f} pages a second moving, {swap or 0:,} MB held")
    elif swap is not None and swap > SWAP_WARN_MB and avail is not None and avail < SWAP_SHORT_MEM_MB:
        warns.append(f"{swap:,} MB of swap held with only {avail:,} MB of memory available")
    elif swap is not None and swap > SWAP_WARN_MB:
        moving_now = "" if swap_rate is None else f", {swap_rate:g} pages a second moving"
        lines.append(f"Swap: {swap:,} MB holds pages set aside earlier; {avail or 0:,} MB of memory is "
                     f"available{moving_now}")
    disk = n.get("diskPct")
    # When the disk will be full at the last six hours' rate (the sampler
    # computes it). Oct 10 2026: the disk filled overnight from 50%, which a
    # once-a-day percentage cannot see coming; the rate can.
    hours = n.get("diskHoursToFull")
    # A fall the page-cache cap will stop isn't the disk filling: after a
    # deploy the new copies' caches refill toward their budgets and no further.
    # The alarm's rule (bin/permtracker-alarm): with every cache at its budget
    # and 25 GB still free, the trend alone is no warning. Oct 12 2026: this
    # report warned "full in about 47 hours" with 81 GB free and 45 GB of
    # headroom. Unknown headroom keeps the plain trend.
    free, headroom = n.get("diskFreeGB"), (pc or {}).get("headroomGB")
    if (isinstance(hours, (int, float)) and isinstance(free, (int, float)) and isinstance(headroom, (int, float))
            and free - headroom >= DISK_FREE_AT_CAP_GB):
        lines.append(f"Disk: {free:.0f} GB free and falling as the page caches refill; they may grow "
                     f"{headroom:.0f} GB more before their cap stops them, which leaves about {free - headroom:.0f} GB")
        hours = None
    soon = hours if isinstance(hours, (int, float)) and hours < DISK_FULL_WARN_H else None
    # The disk is 150 GB of Oracle's free 200 on purpose, and the page-cache cap keeps DISK_FREE_AT_CAP_GB free, so
    # the warning is the cap's line, not a share: 80% full is 30 GB free, which is fine (Nov 23 2026). A report
    # without the free figure keeps the share.
    if disk is not None and disk > 90:
        fails.append(f"disk {disk:.0f}% full")
    elif isinstance(free, (int, float)):
        if free < DISK_FREE_AT_CAP_GB:
            warns.append(f"disk {pct_word(disk)}full, {free:.0f} GB free: under the {DISK_FREE_AT_CAP_GB} GB the "
                         "page-cache cap keeps")
    elif disk is not None and disk > 80:
        warns.append(f"disk {disk:.0f}% full")

    # One line for the disk: the room it has, the next restore test's need and the day's fall, with what to do.
    line, short = disk_room(n, pc, now_ms) or ("", False)
    if soon is not None:
        line = (f"{line}; " if line else "Disk: ") + f"at the last six hours' rate it's full in about {soon:.0f} hours"
    if soon is not None and soon < DISK_FULL_FAIL_H:
        fails.append(line + DISK_ACTION)
    elif soon is not None or short:
        warns.append(line + DISK_ACTION)
    elif line:
        lines.append(line)

    def pct(x):
        return "not measured yet" if x is None else f"{x}%"

    lines.insert(0, f"Now: memory {pct(n.get('memPct'))}, CPU {pct(n.get('cpuPct'))}, disk {pct(disk)}, "
                    f"database {(n.get('dbBytes') or 0) / 1e9:.1f} GB")
    if mem is not None:
        lines.insert(1, f"Idle-rule window ({idle.get('hours')} h): CPU p95 {pct(cpu)}, memory p95 {pct(mem)}, "
                        f"memory low {pct(idle.get('memMin'))}")
    if n.get("dbSnapshotBytes") is not None and n.get("dbDataBytes"):
        lines.append(f"Database parts: data {n['dbDataBytes'] / 1e9:.1f} GB, snapshots "
                     f"{n['dbSnapshotBytes'] / 1e9:.1f} GB (merged at 2x the data), log "
                     f"{(n.get('dbLogBytes') or 0) / 1e9:.1f} GB (compacted at {SQLD_LOG_CAP_BYTES / 1e9:.1f} GB)")
    lines.extend(lca_lines)
    lines.extend(search_lines)
    if slot:
        lines.append(f"Live copy: {slot} ({(doc.get('slot') or {}).get('release')})")
    busy_line(doc, now_ms, warns, lines, switches)
    return judged("server", title, fails, warns, lines, f"all services up, memory {n.get('memPct')}%")


def server_section(now_ms: int) -> dict:
    from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

    db = Database()
    return server_verdict(read_doc(db, "server_health"), now_ms, DEPLOY_SWITCH_MS if DEPLOY_SWITCH_MS or SPEED_READ else None)



# ── the owner's Mac (scripts/store_mac_health.py, sent after the Mac's own check) ──

MAC_STALE_MS = 12 * HOUR_MS
MAC_TITLE = "The Mac's own jobs"


def mac_verdict(doc: dict | None, now_ms: int) -> dict:
    """Judge perm_docs['mac_health']: the Mac's scheduled jobs and its free space.

    The Mac checks itself every two hours and pushes its own problems to the phone; this is the morning's summary of
    the last check. A Mac that's off or asleep sends nothing, so a late check warns with its time and never fails."""
    if not doc:
        return section("mac", MAC_TITLE, "off", "The Mac hasn't sent a check yet")
    try:
        at = dt.datetime.fromisoformat(str(doc.get("at")))
        at_ms = int(at.timestamp() * 1000) if at.tzinfo else None
    except ValueError:
        at_ms = None
    warns: list[str] = []
    if at_ms is None:
        warns.append("The Mac's last check has no time it can be read by")
    elif now_ms - at_ms > MAC_STALE_MS:
        when = dt.datetime.fromtimestamp(at_ms / 1000, ET).strftime("%-I:%M %p %a")
        warns.append(f"The Mac's last check was {when}: it may be off or asleep")
    problems = [str(p) for p in doc.get("problems") or []]
    warns += problems
    if doc.get("ok") is not True and not problems:
        warns.append("The Mac's check wasn't clean and named no problem")
    lines = [str(n) for n in doc.get("notes") or []]
    free = doc.get("freeGb")
    return judged("mac", MAC_TITLE, [], warns, lines,
                  "Every job on the Mac ran" + (f"; {free} GB free" if free is not None else ""))


def mac_section(now_ms: int) -> dict:
    from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

    return mac_verdict(read_doc(Database(), "mac_health"), now_ms)


# ── page speed (bin/permtracker-perf on the server, hourly) ───────────────

PERF_STALE_MS = 3 * HOUR_MS


def dur(seconds) -> str:
    if seconds is None:
        return "n/a"
    return f"{seconds * 1000:.0f} ms" if seconds < 1 else f"{seconds:.1f} s"


def perf_verdict(doc: dict | None, now_ms: int) -> dict:
    """Judge perm_docs['server_perf']: page build times, pre-loads, the
    database's hour and a CPU profile, written by the server every hour. Its
    day rollup carries the busy hours a 7:30 AM report would otherwise miss."""
    title = "Page speed (the server's own readings)"
    if not doc:
        return section("perf", title, "warn", "no speed readings yet: the hourly permtracker-perf job hasn't written any")
    fails: list[str] = []
    warns: list[str] = []
    lines: list[str] = []
    age = now_ms - int(doc.get("computedAt") or 0)
    if age > PERF_STALE_MS:
        fails.append(f"The speed readings are {age // HOUR_MS} hours old: the hourly job has stopped "
                     "(systemctl status permtracker-perf on the server).")
    day = doc.get("day") or {}
    warns.extend(day.get("warnings") or [])
    errors = doc.get("errors") or {}
    if errors:
        warns.append("The last run couldn't read: " + "; ".join(f"{k} ({v})" for k, v in sorted(errors.items())))
    if day.get("failedRuns"):
        lines.append(f"{day['failedRuns']} of the day's {day.get('runs', 0)} runs missed a reading.")
    pages = doc.get("pages") or {}
    eb = pages.get("entityBuilds") or {}
    cached = pages.get("cached") or {}
    lines.append(f"Last hour: employer, law firm and job pages built in {dur(eb.get('p50'))} typically "
                 f"({dur(eb.get('p90'))} at the slow end, {eb.get('n', 0)} builds); cached pages answered in "
                 f"{dur(cached.get('p50'))}.")
    if day.get("worstEntityBuildP50") is not None and day.get("worstHour"):
        at = et_time(dt.datetime.fromtimestamp(day["worstHour"] / 1000, dt.timezone.utc).isoformat())
        lines.append(f"Slowest hour of the day: {dur(day['worstEntityBuildP50'])} a build, at {at}.")
    pre = doc.get("preloads") or {}
    if pre.get("share") is not None:
        lines.append(f"Background pre-loads: {pre['share']:.0%} of {pre.get('requests', 0):,} requests.")
    prof = doc.get("profile") or {}
    if prof and not prof.get("error") and prof.get("busyShare") is not None:
        top = (prof.get("self") or [{}])[0]
        ours = (prof.get("ours") or [{}])[0]
        lines.append(f"The live copy was busy {prof['busyShare']:.0%} of a {prof.get('seconds', 30)}-second profile. "
                     f"Most of that: {top.get('what', 'n/a')} ({top.get('share', 0):.0%}). Our busiest file: "
                     f"{ours.get('what', 'none')} ({ours.get('share', 0):.0%}).")
    db = doc.get("database") or {}
    if db.get("top"):
        t = db["top"][0]
        # A reading in a new hourly window of the database's stats covers that window alone (permtracker-perf).
        since = et_time(dt.datetime.fromtimestamp(db["since"] / 1000, dt.timezone.utc).isoformat()) if db.get("since") else None
        span = f"since {since}" if since else "in the hour"
        lines.append(f"Database: {db.get('totalSeconds')} s of statements {span}. Costliest: {t['runs']:,} runs "
                     f"at {t['meanMs']} ms: {t['sql'][:80]}")
    for name, s in sorted((doc.get("sqld") or {}).items(), reverse=True):
        said = [f"{s[k]:,.0f} {what}" for k, what in (("writes_count", "writes"), ("reads_count", "reads"),
                ("cpu_s", "s of processor time"), ("concurrent_connections", "connections open"),
                ("wal_mb", "MB in its write log")) if k in s]
        if said:
            lines.append(f"The {'LCA' if name == 'lca' else name} database server since the last reading: {', '.join(said)}.")
    # The site's own reads, straight from the database files (src/lib/db/readTally.ts).
    for name, f in sorted((doc.get("reads") or {}).items(), key=lambda kv: -kv[1]["heldS"]):
        t = f["top"][0]
        lines.append(f"The site's reads of the {name} file: {f['reads']:,} in the hour, {dur(f['heldS'])} reading, "
                     f"{dur(f['waitedS'])} waiting. Costliest: {t['runs']:,} runs at {t['meanMs']} ms, "
                     f"{dur(t['worstS'])} at worst: {t['sql'][:80]}")
    return judged("perf", title, fails, warns, lines,
                  f"pages build in {dur(eb.get('p50'))} and cached ones answer in {dur(cached.get('p50'))}")


def with_computed_at(doc: dict | None, column_ms) -> dict | None:
    """The speed job stores its time in perm_docs' computed_at column, not in the
    document (scripts/oracle/bin/permtracker-perf), and the judge reads
    doc["computedAt"]: without this the report called fresh readings 497,963
    hours old (Oct 22 2026). A time inside the document wins when there is one."""
    if doc is None or doc.get("computedAt"):
        return doc
    try:
        return {**doc, "computedAt": int(float(column_ms))} if column_ms not in (None, "") else doc
    except (TypeError, ValueError):
        return doc


def perf_section(now_ms: int) -> dict:
    from lib_db import Database, query_rows, read_doc  # noqa: PLC0415 - only needed here

    db = Database()
    rows = query_rows(db, "SELECT computed_at FROM perm_docs WHERE key = ?", ["server_perf"])
    return perf_verdict(with_computed_at(read_doc(db, "server_perf"), rows[0][0] if rows else None), now_ms)


# ── the chat's AI models (scripts/check_chat_models.py) ───────────────────

# The server asks every model the chat and summarizer use once a day at 6:40 AM
# Eastern (permtracker-uscis chat-models). Older than this, the check stopped.
CHAT_MODELS_STALE_MS = 30 * HOUR_MS
CHAT_BAD = ("gone", "refused", "unfit")


# What a checked model does when it isn't one of the chat's own (check_chat_models.py's roles), said in its line: the
# summary counted "2 of 2 chat models" over three lines, and nothing said which one wasn't in the chain.
CHAT_ROLES = {"summary": "the conversation summarizer"}


def chat_role_words(role) -> str:
    """'' for a chat model, ' (the conversation summarizer, outside the chat's chain)' for the others."""
    if role in (None, "chat"):
        return ""
    return f" ({CHAT_ROLES.get(role, f'the {role} model')}, outside the chat's chain)"


def chat_models_verdict(doc: dict | None, now_ms: int) -> dict:
    """Judge perm_docs['chat_models']. A model gone or refused with others still
    answering is a warning: the chat works, the chain needs a swap. No chat model
    answering, or no check for a day, fails."""
    key, title = "chat", "The chat's AI models"
    if not doc:
        return section(key, title, "warn", "No model check yet: permtracker-uscis chat-models hasn't written one.")
    age = now_ms - int(doc.get("checkedAt") or 0)
    models = doc.get("models") or []
    chat = [m for m in models if m.get("role") == "chat"]
    ok = [m for m in chat if m.get("verdict") == "ok"]
    bad = [m for m in models if m.get("verdict") in CHAT_BAD]
    lines = [f"{m.get('name')}{chat_role_words(m.get('role'))}: {m.get('verdict')}, {m.get('reason')}." for m in models]
    if age > CHAT_MODELS_STALE_MS:
        return section(key, title, "fail", f"The model check is {age // HOUR_MS} hours old: the daily job has "
                       "stopped (systemctl status permtracker-uscis@chat-models on the server).", lines)
    if not ok:
        return section(key, title, "fail", f"None of the chat's {len(chat)} models answered: every reply fails.",
                       lines)
    if bad:
        return section(key, title, "warn", f"{len(ok)} of {len(chat)} chat models answered. " + " ".join(
            f"{m.get('name')} is {m.get('verdict')}: {m.get('reason')}." for m in bad), lines)
    return section(key, title, "ok", f"{len(ok)} of {len(chat)} chat models answered.", lines)


def chat_models_section(now_ms: int) -> dict:
    from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

    return chat_models_verdict(read_doc(Database(), "chat_models"), now_ms)


# ── the site audit (scripts/site_audit.py, nightly on the server) ────────

# The job starts at 9:30 PM Eastern and stops reading by 12:45 AM. A night missed is a line; two missed, it stopped.
SITE_AUDIT_STALE_MS = 50 * HOUR_MS


# A night that read under this share of its plan didn't run: nothing compares, and the week can't complete.
SITE_AUDIT_NIGHT_MIN = 0.01
# What held a night up (site_audit.Quiet's reasons), in words.
SITE_AUDIT_PAUSES = {"sweep": "a DOL sweep", "deploy": "a deploy", "load": "the server's load"}
# Counts that need every page read: while the week is incomplete they count what wasn't read, not a defect.
SITE_AUDIT_WHOLE_WEEK = ("orphan", "unread")


def site_audit_verdict(doc: dict | None, now_ms: int) -> dict:
    """Judge perm_docs['site_audit']. A week that grew, or that read too little of the sitemap to compare, warns, and
    so does an alert email that couldn't go; a job that stopped fails. Every count is a line with its examples."""
    from site_audit import FAMILIES, examples_text  # noqa: PLC0415 - one list of families, the script's own

    key, title = "siteaudit", "Site audit (every page, weekly)"
    if not doc:
        return section(key, title, "warn", "The site audit hasn't run yet: permtracker-site-audit.timer isn't "
                       "installed on the server, or hasn't fired.")
    night = doc.get("night") or {}
    lines: list[str] = []
    if night:
        todo = int(night.get("planned") or 0) + int(night.get("behind") or 0)
        ln = f"Last night ({night.get('weekday')}): read {int(night.get('read') or 0):,} of {todo:,} pages"
        if night.get("stoppedBy") == "deadline" and night.get("left"):
            ln += f", stopped at the window's end with {int(night['left']):,} left"
        elif night.get("stoppedBy") not in (None, "done", "deadline"):
            ln += f", stopped early because {night['stoppedBy']}"
        if night.get("refused"):
            ln += f", {int(night['refused']):,} refused by the front door"
        if int(night.get("pausedSeconds") or 0) >= 60:
            ln += f", waited {int(night['pausedSeconds']) // 60} minutes for a busy server"
        lines.append(ln + ".")
    age = now_ms - int(night.get("finishedAt") or 0)
    if age > SITE_AUDIT_STALE_MS:
        return section(key, title, "fail", f"The site audit last finished {age // HOUR_MS} hours ago: the nightly job "
                       "has stopped (systemctl status permtracker-site-audit.timer on the server).", lines)
    warns: list[str] = []
    fails: list[str] = []
    if night:
        todo = int(night.get("planned") or 0) + int(night.get("behind") or 0)
        read = int(night.get("read") or 0)
        if todo and read < todo * SITE_AUDIT_NIGHT_MIN:
            held = [SITE_AUDIT_PAUSES.get(k, k) for k, n in (night.get("pauseReasons") or {}).items() if n]
            short = f"Last night the site audit read {read:,} of {todo:,} pages, under 1% of its plan"
            if held:
                # A busy server is why the audit waits; the next nights read what was left, and a week that comes up
                # short is its own warning.
                lines.append(f"{short}: it waited on {' and '.join(held)}. The next nights read what was left.")
            else:
                why = (f"it stopped early because {night['stoppedBy']}"
                       if night.get("stoppedBy") not in (None, "done", "deadline") else "no reason was recorded")
                warns.append(f"{short}: {why}. Read the night's run (systemctl status permtracker-site-audit).")
    mail = doc.get("mail") or {}
    if mail.get("pending"):
        warns.append(f"The site audit's email to the owner wasn't sent ({mail.get('lastError') or 'no reason given'}); "
                     "it's tried again each night.")
    week = doc.get("latestWeek")
    if not week:
        cur = doc.get("current") or {}
        return judged(key, title, fails, warns, lines,
                      f"The first week is still being read: {int(cur.get('read') or 0):,} of "
                      f"{int(cur.get('sitemap') or 0):,} planned pages so far.")
    when = dt.date.fromisoformat(week["week"]).strftime("%A, %b %-d")
    counts = week.get("counts") or {}
    before = week.get("before") or {}
    grew = {r["family"]: r for r in week.get("rises") or []}
    for fam, label in FAMILIES.items():
        if fam not in counts or (fam in SITE_AUDIT_WHOLE_WEEK and not week.get("complete")):
            continue
        r = grew.get(fam)
        change = (", new this week" if r["new"] else f", up from {r['before']:,}") if r else (
            f" (last week {int(before.get(fam) or 0):,})" if before else "")
        lines.append(f"{label}: {counts[fam]:,}{change}.{examples_text(fam, week)}")
    if not week.get("complete"):
        warns.insert(0, f"The week ending {when} read only {float(week.get('coverage') or 0):.0%} of the audit's plan "
                        f"({int(week.get('read') or 0):,} of {int(week.get('sitemap') or 0):,} pages), so it "
                        "wasn't compared with the week before: find what held the nights up.")
    if grew:
        # The week's growth is the routing list's audit.weekly: the morning report carries it (the audit's own email
        # goes only when the list sends it by email).
        grew_line = (f"{len(grew)} problem{'s' if len(grew) != 1 else ''} grew in the week ending {when}: "
                     + ", ".join(FAMILIES[f].lower() for f in grew) + ".")
        if needs_look("audit.weekly"):
            warns.insert(0, grew_line)
        else:
            lines.insert(0, grew_line)
    return judged(key, title, fails, warns, lines,
                  f"The week ending {when} read {int(week.get('read') or 0):,} of the audit's "
                  f"{int(week.get('sitemap') or 0):,} planned pages; nothing grew.")


def gsc_verdict(doc: dict | None, now_ms: int) -> dict:
    """Judge perm_docs['gsc_weekly'] (scripts/gsc_pull.py): Google's impressions this week against last, the pages and
    searches that lost the most, searches grouped by what the person wants, and first-page pages few people click. A week down by a fifth or more warns; a read
    older than four days fails (the timer stopped)."""
    key, title = "gsc", "Google Search (Search Console, weekly)"
    if not doc:
        return section(key, title, "warn", "The Search Console pull hasn't run yet: permtracker-gsc.timer isn't "
                       "installed on the server, or hasn't fired.")
    age = now_ms - int(doc.get("computedAt") or 0)
    if age > 4 * 24 * HOUR_MS:
        return section(key, title, "fail", f"The Search Console pull last ran {age // HOUR_MS} hours ago: "
                       "systemctl status permtracker-gsc.timer on the server.")
    before, after = (doc.get("impressions") or [0, 0])[:2]
    cb, ca = (doc.get("clicks") or [0, 0])[:2]
    change = (after - before) / before if before else 0.0
    week = doc.get("week") or ["?", "?"]
    summary = (f"Week {week[0]} to {week[1]}: {after:,} impressions ({change:+.0%}), {ca:,} clicks "
               f"({(ca - cb) / cb if cb else 0:+.0%}).")
    lines = [summary] + [f"Lost: {m['page']} {m['before']:,} to {m['after']:,} impressions" for m in (doc.get("lost") or [])[:5]]
    lines += [f"Gained: {m['page']} {m['before']:,} to {m['after']:,}" for m in (doc.get("gained") or [])[:3]]
    ai = doc.get("ai")
    if ai and ai["allClicks"][1]:
        lines += [f"From Google's AI answers: {ai['clicks'][1]:,} clicks (week before {ai['clicks'][0]:,}), "
                  f"{ai['clicks'][1] / ai['allClicks'][1]:.0%} of every click, {ai['impressions'][1]:,} impressions"]
        lines += [f"AI answers sent {p['clicks']:,} to {p['page']} (week before {p['before']:,})" for p in ai["pages"][:5]]
    lines += [f"Search that lost: \"{m['query']}\" {m['before']:,} to {m['after']:,} impressions"
              for m in (doc.get("queriesLost") or [])[:5]]
    lines += [f"On Google's first page, few clicks: {m['page']} at position {m['position']}, {m['ctr']:.1%} of "
              f"{m['impressions']:,} impressions clicked (our pages at that position: {m['typicalCtr']:.1%})"
              for m in (doc.get("lowClickThrough") or [])[:5]]
    at = lambda p: "no position" if p is None else f"position {p}"  # noqa: E731
    lines += [f"Searching for {g['intent']}: {g['clicks'][1]:,} clicks (week before {g['clicks'][0]:,}), "
              f"{g['impressions'][1]:,} impressions ({g['impressions'][0]:,}), {at(g['position'][1])} "
              f"({at(g['position'][0])})" for g in (doc.get("intents") or [])]
    lines += [f"Worth moving up: \"{q['query']}\" at position {q['position']}, {q['impressions']:,} impressions, "
              f"{q['clicks']:,} clicks" for q in (doc.get("nearWins") or [])[:6]]
    return section(key, title, "warn" if before and change <= -0.2 else "ok", summary, lines)


def gsc_section(now_ms: int) -> dict:
    from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

    return gsc_verdict(read_doc(Database(), "gsc_weekly"), now_ms)


def gsc_index_verdict(doc: dict | None, now_ms: int) -> dict:
    """Judge perm_docs['gsc_index'] (scripts/gsc_inspect.py): how many of our own pages Google has indexed. A page that
    left the index on its latest inspection, or one Google files under another address, warns; an old read warns."""
    key, title = "gscindex", "Google's index (URL Inspection)"
    if not doc:
        return section(key, title, "warn", "The index check hasn't run yet: it runs after the Search Console pull "
                       "(permtracker-gsc.service).")
    age = now_ms - int(doc.get("computedAt") or 0)
    if age > 4 * 24 * HOUR_MS:
        return section(key, title, "warn", f"The index check last ran {age // HOUR_MS} hours ago: "
                       "journalctl -u permtracker-gsc on the server.")
    routes = doc.get("routes") or {}
    dropped, canonical = doc.get("dropped") or [], doc.get("canonical") or []
    summary = (f"Our own pages indexed: {routes.get('indexed', 0):,} of {routes.get('inspected', 0):,} inspected; "
               f"{doc.get('pages', 0):,} pages checked in all, {doc.get('inspectedToday', 0):,} today.")
    lines = [summary] + [f"Left the index: {d['url']} ({d.get('coverage') or 'no reason given'})" for d in dropped[:10]]
    lines += [f"Filed under another address: {d['url']} as {d['google']}" for d in canonical[:5]]
    lines += [f"Not indexed: {d['url']} ({d.get('coverage') or 'no reason given'})" for d in (doc.get("notIndexed") or [])[:10]]
    return section(key, title, "warn" if dropped or canonical else "ok", summary, lines)


def gsc_index_section(now_ms: int) -> dict:
    from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

    return gsc_index_verdict(read_doc(Database(), "gsc_index"), now_ms)


#: Google was handed the list again at KEEP_DAYS (scripts/gsc_sitemap.py); unread this long after that, something is wrong.
SITEMAP_UNREAD_DAYS = 10


def gsc_feeds_verdict(doc: dict | None, now_ms: int) -> dict:
    """Judge perm_docs['gsc_feeds'] (scripts/gsc_sitemap.py --keep-read): Google reads each of our sitemaps by itself or
    after being handed it again. One still unread SITEMAP_UNREAD_DAYS on means new pages aren't being found."""
    key, title = "gscfeeds", "Google's reading of our sitemaps"
    if not doc:
        return section(key, title, "warn", "The sitemap check hasn't run yet (permtracker-gsc.service).")
    age = now_ms - int(doc.get("checkedAt") or 0)
    if age > 4 * 24 * HOUR_MS:
        return section(key, title, "warn", f"The sitemap check last ran {age // HOUR_MS} hours ago: "
                       "journalctl -u permtracker-gsc on the server.")
    feeds = doc.get("feeds") or []
    name = lambda url: (url or "").removeprefix("https://permtracker.app")  # noqa: E731
    ago = lambda n: "never" if n is None else "today" if n == 0 else f"{n} day{'s' if n != 1 else ''} ago"  # noqa: E731
    late = [f for f in feeds if f.get("readDaysAgo") is None or f["readDaysAgo"] >= SITEMAP_UNREAD_DAYS]
    lines = [f"{name(f['url'])}: read {ago(f.get('readDaysAgo'))}, {f.get('addresses', 0):,} addresses"
             + (", handed to Google again last night" if f.get("handedBack") else "") for f in feeds]
    stale = doc.get("stale") or []
    if stale:
        lines.append(f"Not read lately: {len(stale)} of the index's {doc.get('lists', 0)} lists, the longest "
                     f"{name(stale[0]['url'])} ({ago(stale[0].get('readDaysAgo'))})")
    summary = (f"Google hasn't read {' or '.join(name(f['url']) for f in late)} for {SITEMAP_UNREAD_DAYS} days or more, "
               "though it was handed over again: check its status in Search Console, Sitemaps." if late else lines[0] if lines else "")
    return section(key, title, "warn" if late or not feeds else "ok", summary, lines)


def gsc_feeds_section(now_ms: int) -> dict:
    from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

    return gsc_feeds_verdict(read_doc(Database(), "gsc_feeds"), now_ms)


# The GA4 pull runs each morning; a doc this old means it stopped. Traffic itself never warns here: the PostHog
# section above judges a strange day.
GA4_STALE_MS = 2 * 24 * HOUR_MS
GA4_TZ = "America/New_York"


def _vs(now: int, avg: float) -> str:
    """How a day's figure sits against an average, ending in the word the average follows: "up 12% on", "down 3% on"
    or "level with"."""
    if not avg:
        return "against"
    change = (now - avg) / avg
    return "level with" if round(change * 100) == 0 else f"{'up' if change > 0 else 'down'} {abs(change):.0%} on"


def _seconds(s: float) -> str:
    s = int(round(s))
    return f"{s} seconds" if s < 60 else f"{s // 60} min {s % 60} s"


def ga_verdict(doc: dict | None, now_ms: int, last_failure: str | None = None) -> dict:
    """Judge perm_docs['ga4_daily'] (scripts/ga4_pull.py): yesterday's people, sessions and page views against the
    week before's daily average, then its channels, countries, devices, most viewed pages and key events. Warns only
    when the doc is missing or older than GA4_STALE_MS, saying why the newest run failed when it did."""
    key, title = "ga", "Google Analytics (GA4)"
    why = [f"Its newest run failed: {last_failure}"] if last_failure else []
    if not doc:
        return section(key, title, "warn", "The GA4 pull hasn't written yet: it runs after the Search Console pull "
                       "(permtracker-gsc.service).", why)
    age = now_ms - int(doc.get("computedAt") or 0)
    if age > GA4_STALE_MS:
        return section(key, title, "warn", f"The GA4 pull last wrote {age // HOUR_MS} hours ago: journalctl -u "
                       "permtracker-gsc on the server.", why)
    y, w = doc.get("yesterday") or {}, doc.get("week") or {}
    n = int(w.get("daysWithData") or 0)
    when = dt.date.fromisoformat(doc["day"]).strftime("%A, %b %-d")
    people, sessions, views = (int(y.get(m) or 0) for m in ("activeUsers", "sessions", "screenPageViews"))
    if n:
        avg = {m: int(w.get(m) or 0) / n for m in ("activeUsers", "sessions", "screenPageViews")}
        span = "the week's daily average" if n == 7 else f"the daily average of the {n} days before"
        summary = (f"{when}: {people:,} people ({_vs(people, avg['activeUsers'])} {span}, "
                   f"{avg['activeUsers']:,.0f}), {sessions:,} sessions ({_vs(sessions, avg['sessions'])} "
                   f"{avg['sessions']:,.0f}) and {views:,} page views ({_vs(views, avg['screenPageViews'])} "
                   f"{avg['screenPageViews']:,.0f}).")
    else:
        summary = f"{when}: {people:,} people, {sessions:,} sessions and {views:,} page views."
    engaged = (f"{int(y.get('newUsers') or 0):,} new people; {float(y.get('engagementRate') or 0):.0%} of sessions "
               f"engaged; {_seconds(float(y.get('averageEngagementTime') or 0))} of engagement per person")
    if n:
        engaged += (f" (the days before: {float(w.get('engagementRate') or 0):.0%} engaged, "
                    f"{_seconds(float(w.get('averageEngagementTime') or 0))})")
    lines = [summary, engaged + "."]

    def listed(label: str, rows: list[dict], metric: str, unit: str, top: int) -> None:
        if rows:
            lines.append(f"{label}: " + ", ".join(
                f"{r['name']} {int(r.get(metric) or 0):,}{f' {unit}' if i == 0 else ''}" for i, r in enumerate(rows[:top]))
                + ".")
    listed("Channels", doc.get("channels") or [], "sessions", "sessions", 6)
    listed("Countries", doc.get("countries") or [], "activeUsers", "people", 10)
    listed("Devices", doc.get("devices") or [], "activeUsers", "people", 3)
    lines += [f"Most viewed: {p['path']}, {int(p.get('screenPageViews') or 0):,} views by "
              f"{int(p.get('activeUsers') or 0):,} people" for p in (doc.get("pages") or [])[:5]]
    if doc.get("keyEvents"):
        lines.append("Key events: " + ", ".join(f"{e['name']} {int(e.get('keyEvents') or 0):,}"
                                                for e in doc["keyEvents"][:8]) + ".")
    tz = doc.get("timeZone")
    if tz and tz != GA4_TZ:
        lines.append(f"GA4 counts its days in {tz}, not Eastern time: set the property's time zone to {GA4_TZ} in "
                     "GA4's property settings so its days match the site's.")
    if doc.get("thresholded"):
        lines.append("GA4 held back small rows from these figures (thresholding), so the breakdowns can add up to "
                     "less than the totals.")
    return section(key, title, "ok", summary, lines)


def ga_section(now_ms: int) -> dict:
    from lib_db import Database, query_rows, read_doc  # noqa: PLC0415 - only needed here

    db = Database()
    doc = read_doc(db, "ga4_daily")
    last_failure = None
    try:
        # The newest run only, read back from the end of the log.
        run = query_rows(db, "SELECT status, note FROM ingest_runs WHERE script = 'ga4_pull.py' ORDER BY id DESC LIMIT 1")
        if run and str(run[0][0]) != "ok":
            last_failure = str(run[0][1] or "no reason recorded")
    except Exception:  # noqa: BLE001 - the run log is extra detail; the doc decides the section
        pass
    return ga_verdict(doc, now_ms, last_failure)


# ── the nine figures (one place for what the other sections hold apart) ────

KPI_TITLE = "The nine figures"


def kpi_lines(gsc: dict | None, ga: dict | None, score: dict | None, ai: dict | None,
              funnel: tuple[dict, dict] | None, links: dict | None = None) -> list[str]:
    """Pure: the nine figures the site is judged by, always nine lines in one order, each with its days and the figure
    before it. One that couldn't be read, or that nothing measures, says so on its own line."""
    def moved(pair: list | tuple, what: str = "") -> str:
        return f"{int(pair[1]):,}{what and ' ' + what} (week before {int(pair[0]):,})"

    unread = "couldn't be read"
    gsc = gsc or {}
    week = " to ".join(gsc.get("week") or [])
    groups = gsc.get("intents") or []
    # The searches Google names: it keeps rare ones back, so these add up to less than all impressions.
    ours = next((g["impressions"] for g in groups if g["intent"] == "our name"), [0, 0])
    named = [sum(g["impressions"][i] for g in groups) for i in (0, 1)]
    other = [named[i] - ours[i] for i in (0, 1)]
    top = gsc.get("topThree")
    y = (ga or {}).get("yesterday") or {}
    people, new = int(y.get("activeUsers") or 0), int(y.get("newUsers") or 0)
    perm = ((((score or {}).get("perm") or {}).get("bySource") or {}).get("ours") or {}).get("all") or {}
    graded, miss = perm.get("graded") or 0, perm.get("typicalMissDays")
    held = (links or {}).get("reads") or []
    linking = "no count kept yet (scripts/keep_link_count.py)"
    if held:
        linking = f"{held[-1]['sites']:,} sites, {held[-1]['links']:,} links, read {held[-1]['day']}"
        if len(held) > 1:
            linking += f" ({held[-2]['sites']:,} sites on {held[-2]['day']})"
    return [
        f"Google impressions and clicks, {week}: {moved(gsc['impressions'], 'impressions')}, {moved(gsc['clicks'], 'clicks')}"
        if gsc.get("impressions") and gsc.get("clicks") else f"Google impressions and clicks: {unread}",
        f"Impressions without our name, of the searches Google names, {week}: {moved(other)}"
        if groups else f"Impressions without our name: {unread}",
        f"Searches for our name, {week}: {moved(ours, 'impressions')}" if groups else f"Searches for our name: {unread}",
        f"Searches we rank in the top 3 for, {week}: {moved(top)}" if top else "Searches we rank in the top 3 for: "
        + ("not counted until the next Search Console pull" if gsc else unread),
        f"Cited by AI: {ai.get('cited', 0)} of {ai['asked']} fixed questions, checked {ai.get('day')}"
        if ai and ai.get("asked") else f"Cited by AI: {unread}",
        f"Sites linking to us (referring domains): {linking}",
        f"Alert sign-ups, last 7 days: {moved((funnel[1]['alerts'], funnel[0]['alerts']))}"
        if funnel else f"Alert sign-ups: {unread}",
        f"Returning people, {ga['day']}: {max(people - new, 0):,} of {people:,}"
        if ga and people else f"Returning people: {unread}",
        f"PERM estimates: {graded:,} graded{miss_words(graded, miss)}"
        if graded and miss is not None else "PERM estimates: " + ("none graded yet" if perm else unread),
    ]


def kpi_section() -> dict:
    from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

    db = Database()

    def soft(fn, *args):
        try:
            return fn(*args)
        except Exception:  # noqa: BLE001 - its own line says it couldn't be read; the other figures stand
            return None

    docs = [soft(read_doc, db, k) for k in ("gsc_weekly", "ga4_daily", "scorecard_summary", "ai_answer_checks")]
    key = os.environ.get("POSTHOG_PERSONAL_API_KEY")
    lines = kpi_lines(*docs, soft(funnel_counts, key) if key else None, soft(read_doc, db, "gsc_links"))
    return section("kpi", KPI_TITLE, "ok", lines[0], lines)


def site_audit_section(now_ms: int) -> dict:
    from lib_db import Database, read_doc  # noqa: PLC0415 - only needed here

    return site_audit_verdict(read_doc(Database(), "site_audit"), now_ms)


# ── the live pages, checked (scripts/page_checks.py) ──────────────────────

# The browser flows are what a reader does (look a case up, run a calculator):
# one failing is the site broken, so it fails the section. Any other check's
# findings are defects to fix, a warning. A check that didn't run, and results
# that are missing or old, fail: a check nobody ran must never read as a pass.
PAGE_CHECKS_MAX_AGE_H = 6


def page_checks_verdict(doc: dict | None, now_ms: int) -> dict:
    key, title = "pagechecks", "The live pages, checked"
    if doc is None:
        return section(key, title, "fail", "The page checks didn't run this morning: no results.")
    checks = doc.get("checks") or []
    if not checks:
        return section(key, title, "fail", "The page checks ran nothing.")
    age_h = (now_ms - int(doc.get("checkedAt") or 0)) / 3_600_000
    if age_h > PAGE_CHECKS_MAX_AGE_H:
        return section(key, title, "fail", f"The newest page checks are {round(age_h)} hours old.")
    failed = [c for c in checks if not c.get("ok")]
    names = ", ".join(str(c.get("title", c.get("key"))).split(" (")[0].lower() for c in checks)
    # Warnings the report names even from a check that passed (a page near its weight budget).
    near = [f"{c.get('title')}: {w.removeprefix('warn: ')}" for c in checks if c.get("report_warns") for w in c.get("warns") or []]
    if not failed:
        return section(key, title, "warn" if near else "ok", f"All {len(checks)} checks passed: {names}.", near)
    status = "warn"
    lines = []
    for c in failed:
        code = c.get("exit")
        if code == -1:
            why, status = "timed out", "fail"
        elif code == -2:
            why, status = "couldn't start", "fail"
        else:
            why = "found problems"
            if c.get("key") == "flows":
                status = "fail"
        # The check's own findings when it names them (which flow failed, and
        # how), else its last line (most checks end on their own count).
        found = [t for t in (c.get("findings") or []) if t.strip()][:3]
        last = "; ".join(found) or next((t for t in reversed(c.get("tail") or []) if t.strip()), "")
        lines.append(f"{c.get('title')}: {why}." + (f" {last}" if last else ""))
    summary = f"{len(failed)} of {len(checks)} checks failed: " + ", ".join(
        str(c.get("title")).split(" (")[0].lower() for c in failed) + "."
    return section(key, title, status, summary, lines + near)


def page_checks_section(now_ms: int) -> dict:
    path = os.environ.get("PAGE_CHECKS_FILE")
    if not path:
        return section("pagechecks", "The live pages, checked", "off", "Not run here (PAGE_CHECKS_FILE unset).")
    try:
        doc = json.loads(pathlib.Path(path).read_text())
    except (OSError, ValueError):
        doc = None
    return page_checks_verdict(doc, now_ms)


# ── assembly ──────────────────────────────────────────────────────────────


def guarded(key: str, title: str, fn, *args) -> dict | None:
    """Run one section. A failure costs that section, never the report; None is a part with nothing to say."""
    try:
        return fn(*args)
    except urllib.error.HTTPError as e:
        # The status code says who to look at (429 a limit, 5xx their side);
        # it goes in the report, never to stdout.
        return section(key, title, "unknown", f"could not be read (HTTP {e.code})")
    except Exception as e:  # noqa: BLE001
        return section(key, title, "unknown", f"could not be read ({type(e).__name__})")


def build(now: dt.datetime) -> dict:
    now_ms = int(now.timestamp() * 1000)
    since = now - dt.timedelta(hours=24)
    sections = [
        guarded("newsworthy", "Newsworthy (24 h)", newsworthy_section, now_ms),
        guarded("health", "Ingests and data freshness", health_section),
        guarded("github", "GitHub Actions", github_section, since),
        guarded("security", "Security alerts and updates", security_section,
                dt.datetime.now(dt.timezone.utc)),
        guarded("speed", "How long things take (24 h)", speed_section, since),
        guarded("site", "The site", site_section),
        guarded("pagechecks", "The live pages, checked", page_checks_section, now_ms),
        guarded("siteaudit", "Site audit (every page, weekly)", site_audit_section, now_ms),
        guarded("gsc", "Google Search (Search Console, weekly)", gsc_section, now_ms),
        guarded("gscindex", "Google's index (URL Inspection)", gsc_index_section, now_ms),
        guarded("gscfeeds", "Google's reading of our sitemaps", gsc_feeds_section, now_ms),
        guarded("ga", "Google Analytics (GA4)", ga_section, now_ms),
        guarded("kpi", KPI_TITLE, kpi_section),
        guarded("data", "The data", data_section, now_ms),
        guarded("traffic", "Traffic", traffic_section),
        guarded("api", "The API and assistants", api_section),
        guarded("sentry", "Errors (Sentry)", sentry_section),
        guarded("browser", "Errors in visitors' browsers", browser_errors_section),
        guarded("server", "The server (Oracle)", server_section, now_ms),
        guarded("mac", MAC_TITLE, mac_section, now_ms),
        guarded("perf", "Page speed (the server's own readings)", perf_section, now_ms),
        guarded("chat", "The chat's AI models", chat_models_section, now_ms),
    ]
    return {"day": now.astimezone(ET).date().isoformat(), "generatedAt": now_ms, "sections": [s for s in sections if s]}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", default="report.json")
    args = ap.parse_args()
    report = build(dt.datetime.now(dt.timezone.utc))
    pathlib.Path(args.out).write_text(json.dumps(report))
    # Status words only: the Actions log is public.
    print(" ".join(f"{s['key']}={s['status']}" for s in report["sections"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
