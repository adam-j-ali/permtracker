#!/usr/bin/env python3
"""Every check that reads rendered pages, run against the live site each morning.

These checks existed and nothing ran them: each was run by hand when someone
remembered, so a page could break the day after its last run and stay broken.
Found Oct 25 2026, when the browser flows had gone stale for weeks unnoticed. The
morning report's workflow (daily-monitor.yml) runs this first, after the night
deploy, and the report prints one line per check ("The live pages, checked").

    python3 scripts/page_checks.py --base https://permtracker.app --out checks.json
    python3 scripts/page_checks.py --only glued,headings   # a few, by key
    python3 scripts/page_checks.py --base http://127.0.0.1:3000 --jobs 3   # the deploy build: checks side by side

Against a local copy of the site (the deploy build, Nov 24 2026: 985 s one check after another, axe 420 s and the
phone sweep 289 s of it) --jobs runs that many checks at once, longest first, and axe and the phone sweep each load
LOCAL_WORKERS pages at a time. Against any other host it's one check and one page at a time whatever --jobs says:
the morning run reads the live site, which must never take the checks' load at once.

Each check is a separate command with its own time limit. A check that fails,
times out or can't start is a failure: a check that didn't run never reads as a
pass. The JSON holds, per check, whether it passed, its exit code, how long it
took and the last lines it printed. Everything it reads is public pages, so its
output is safe in the public Actions log.

Which checks run nowhere else, and why some run only by hand, is listed in
scripts/test_check_registry.py, which fails on a check that nothing runs.
"""
from __future__ import annotations

import argparse
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse
import os
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# One page per kind of page, for the browser checks. Each loads in two widths
# (and axe in two themes), so this stays short: never production in bulk.
PAGES = [
    "/",
    "/perm-case-status",
    "/perm-queue",
    "/perm-by-the-numbers",
    "/layoffs",
    "/visa-bulletin",
    "/perm-employers/google-llc",
    # A long job title in the search card's chips: the spill the phone sweep couldn't see past body's clip
    # until Nov 23 2026.
    "/perm-employers/merit-logistics",
    "/tools/perm-deadline-calculator",
    "/h1b-employers",
    "/guides/getting-started",
    "/case-search",
    # The sign-up page's first question: its tiles split a program name at 320px until Dec 21 2026.
    "/signup",
]

# One page per kind of chart, for the touch walk: about half a minute each on the live site.
TOUCHED = [
    "/today",
    "/perm-processing-times",
    "/perm-by-the-numbers",
    "/perm-queue",
    "/uscis-processing-times/i-485",
    "/perm-employers/google-llc",
    "/visa-bulletin",
    "/green-card-timelines",
]


LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}
LOCAL_WORKERS = 3
# Rough seconds each check took on the deploy build (Nov 24 2026): the longest start first, so the slowest one isn't
# left to begin last.
EXPECTED_S = {"controls": 60, "axe": 420, "phone": 289, "headings": 86, "hidden": 48, "trust": 43, "glued": 42, "pages": 36, "places": 30, "flows": 21, "days": 10}


# A local build's axe and phone sweep also read this many of the site's other pages, a different slice for each commit,
# so every page is swept within a few builds (Nov 25 2026: a sweep of all 113 static pages found four the fixed list
# never reached, /badges 271 px past a phone's edge among them). Only a local copy takes the extra loads.
ROTATION = 15


def rotation_pool() -> list[str]:
    """The pages a slice is drawn from: every static public page (one per page.tsx, so a template's hundreds of copies
    count once, through the fixed list's sample) the fixed list doesn't hold."""
    public = ROOT / "src" / "app" / "(site)" / "(public)"
    routes = set()
    for page in public.rglob("page.tsx"):
        parts = [x for x in page.parent.relative_to(public).parts if not x.startswith("(")]
        if any(x.startswith(("[", "_")) for x in parts):
            continue
        routes.add("/" + "/".join(parts) if parts else "/")
    return sorted(routes - set(PAGES))


def rotation(sha: str) -> list[str]:
    """This commit's slice: ROTATION pages in a row from a start the commit picks, wrapping at the end."""
    pool = rotation_pool()
    if not pool:
        return []
    start = int(sha[:8], 16) % len(pool) if re.fullmatch(r"[0-9a-f]{8,}", sha or "") else 0
    return [pool[(start + i) % len(pool)] for i in range(min(ROTATION, len(pool)))]


def head_sha() -> str:
    sha = os.environ.get("GITHUB_SHA", "")
    if sha:
        return sha
    done = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True)
    return done.stdout.strip() if done.returncode == 0 else ""


def is_local(base: str) -> bool:
    return (urlparse(base).hostname or "") in LOCAL_HOSTS


def checks(base: str, extra: list[str] | None = None, sha: str | None = None) -> list[dict]:
    """`extra`: more pages for the checks that read a list (a push's changed pages, before it ships). `sha`: the commit
    whose slice a local build's axe and phone sweep add (the checked-out commit when not given)."""
    py = sys.executable
    pages = list(dict.fromkeys([*PAGES, *(extra or [])]))
    workers = ["--workers", str(LOCAL_WORKERS)] if is_local(base) else []
    swept = list(dict.fromkeys([*pages, *(rotation(sha if sha is not None else head_sha()) if is_local(base) else [])]))
    return [
        {"key": "glued", "title": "Words run together", "cmd": [py, "scripts/audit_glued_text.py", "--base", base], "limit": 600},
        {"key": "hidden", "title": "Content hidden until scripts run", "cmd": [py, "scripts/audit_ssr_visibility.py", "--base", base, "--limit", "150"], "limit": 600},
        {"key": "headings", "title": "Headings", "cmd": [py, "scripts/audit_headings.py", "--base", base, *(["--also", *pages] if extra else [])], "limit": 600},
        {"key": "places", "title": "The places our questions open", "cmd": [py, "scripts/audit_question_places.py", "--base", base], "limit": 600},
        {"key": "days", "title": "The day each source's page names", "cmd": [py, "scripts/check_in_step.py", "--wording", "--base", base], "limit": 300},
        {"key": "pages", "title": "Titles, descriptions, canonicals, dates", "cmd": [py, "scripts/audit_all_pages.py", "--base", base], "limit": 900},
        # Every JSON-LD node against schema.org and Google's required properties, each page's HTML under 1.5 MB (the
        # heaviest page of each family included), and no address with more than three query parameters.
        {"key": "markup", "title": "Structured data, page weight, address parameters", "cmd": [py, "scripts/audit_page_markup.py", "--base", base, *(["--also", *pages] if extra else [])], "limit": 900,
         # Its findings are the indented "/path: ..." lines; its last line is only the count.
         "keep": r"^\s+/\S*: ",
         # A page near its weight budget: named in the report though the check passes.
         "warn": r"^warn: ", "report_warns": True},
        {"key": "links", "title": "Internal links", "cmd": [py, "scripts/audit_internal_links.py", "--base", base, "--pages", "40"], "limit": 900,
         # Pages the busy site never answered: named in the report though a small share of them passes.
         "warn": r"^warn: ", "report_warns": True},
        # Who made each page, when it changed, its sources and how to report a mistake (E-E-A-T).
        {"key": "trust", "title": "Authorship, dates, sources and corrections", "cmd": [py, "scripts/audit_trust.py", "--base", base, *(["--also", *pages] if extra else [])], "limit": 900},
        # Not a page check, but it needs the public database's credentials, which this job has: figures
        # typed into the copy with no date beside them go stale when DOL's next file loads.
        {"key": "figures", "title": "Figures typed into the copy", "cmd": [py, "scripts/audit_staleness.py"], "limit": 300},
        # About 35 page loads, one at a time: the form pages' headline figures against their stored rows.
        {"key": "form-figures", "title": "USCIS form pages' headline figures against their source rows",
         "cmd": [py, "scripts/audit_form_figures.py", "--base", base], "limit": 300},
        # A badge whose read came back empty draws anyway, on other people's sites too, saying it has no figure.
        {"key": "badges", "title": "Badges with no figure", "cmd": [py, "scripts/audit_badges.py", "--base", base], "limit": 60},
        # Not a page check either: a sentence that put a deadline ahead ("comments close November 9") goes wrong
        # by itself the day after, with no push to catch it, so it's read against today's date each morning.
        {"key": "deadlines", "title": "Deadlines written as ahead after the day passed", "cmd": [py, "scripts/audit_passed_deadlines.py"], "limit": 60},
        # The apps that may sign in publish where they're answered; our list is compared with theirs.
        {"key": "connector-clients", "title": "Apps that may sign in", "cmd": [py, "scripts/check_connector_clients.py"], "limit": 180},
        {"key": "axe", "title": "Accessibility (axe, WCAG AA)", "cmd": ["node", "scripts/audit_axe.mjs", base, *swept, *workers], "limit": 900},
        {"key": "phone", "title": "Phone widths (overflow, text size, tap size, split names)", "cmd": ["node", "scripts/phone_sweep.mjs", base, *swept, *workers], "limit": 900,
         # A page with nothing wrong prints a line too; the report keeps the lines with findings.
         "clean": r"overflow=0px\s+(past=0\s+)?small=0\s+taps=0(\s+covered=0)?(\s+split=0)?(\s+pieces=0)?(\s+preload=\d+)?(\s+\([\d.]+ s\))?\s*$",
         # A page whose links pre-load too many others: named in the report though the check passes.
         "warn": r"^warn: ", "report_warns": True},
        # Taps every bar, point and ring at a phone's width and reads back what each one says.
        {"key": "touch", "title": "Charts and folds by touch", "cmd": ["node", "scripts/touch_walk.mjs", "--quick", base, *TOUCHED], "limit": 900,
         "clean": r"\bfaults=0\b"},
        # A figure reading 0, a link that leads nowhere, a long list with no pager, a page far longer on a phone. It
        # warns and never fails a page for them (exit 1 only when a page didn't load).
        {"key": "controls", "title": "Zeros, dead links, long lists, phone length", "cmd": ["node", "scripts/audit_controls.mjs", base, *pages, *workers], "limit": 300,
         "warn": r"^warn: "},
        {
            "key": "flows",
            "title": "Browser flows (Playwright)",
            "cmd": ["pnpm", "exec", "playwright", "test", "--reporter=line"],
            "env": {"BASE_URL": base},
            "limit": 900,
            # Playwright's line reporter ends with its counts ("17 passed"), which
            # was all the report showed on Oct 31 2026 while a flow had failed. The
            # findings are the failing tests' titles and their first error lines.
            "keep": r"^\s*\d+\) \[|^\s*Error: |^\s*\d+ (failed|flaky)\b",
        },
    ]


def run(check: dict) -> dict:
    started = time.monotonic()
    env = {**os.environ, **check.get("env", {})}
    try:
        done = subprocess.run(check["cmd"], cwd=ROOT, env=env, capture_output=True, text=True, timeout=check["limit"])
        code = done.returncode
        out = (done.stdout or "") + (done.stderr or "")
    except subprocess.TimeoutExpired as e:
        code = -1
        out = ((e.stdout or b"").decode(errors="replace") if isinstance(e.stdout, bytes) else (e.stdout or "")) + f"\ntimed out after {check['limit']} s"
    except OSError as e:
        code = -2
        out = f"could not start: {e}"
    lines = [ln.rstrip() for ln in out.splitlines() if ln.strip()]
    # A failing check's report keeps its findings, not merely its last lines:
    # the phone sweep prints a line for every page at both widths, and on Oct 26
    # 2026 its last 12 lines were the clean 320 pass while the problem sat at 390.
    # A check that ran out of time (Nov 3 2026: the phone sweep, 900 s, three 90 s load timeouts) says how far it
    # got and which pages were slowest, since dropping the clean lines also drops every load time.
    timed = sorted(((float(m.group(1)), ln) for ln in lines if (m := re.search(r"\(([\d.]+) s\)\s*$", ln))), reverse=True)
    if code != 0 and check.get("clean"):
        lines = [ln for ln in lines if not re.search(check["clean"], ln)] or lines
        if code == -1 and timed:
            lines += [f"reached {len(timed)} page loads before the limit; the slowest:", *(ln for _s, ln in timed[:5])]
    findings = [ln.strip()[:300] for ln in lines if check.get("keep") and re.search(check["keep"], ln)]
    return {
        "key": check["key"],
        "title": check["title"],
        "ok": code == 0,
        "exit": code,
        "seconds": round(time.monotonic() - started),
        "tail": [ln[:300] for ln in lines[-12:]],
        # A check that warns without failing: its findings, printed whatever its exit.
        **({"warns": [ln[:300] for ln in lines if re.search(check["warn"], ln)][:20]} if check.get("warn") else {}),
        **({"report_warns": True} if check.get("report_warns") else {}),
        # Everything it printed, for a run against a local copy (a release's check): a dozen lines of 27 findings sent
        # one release back to be refused again for the rest.
        "said": [ln[:300] for ln in lines[-400:]],
        # A failing check's own finding lines, first ones first, when it names them.
        **({"findings": findings[:12]} if code != 0 and findings else {}),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="https://permtracker.app")
    ap.add_argument("--out", default=None)
    ap.add_argument("--only", default="", help="comma-separated keys")
    ap.add_argument("--pages-file", default=None, help="more pages for the list checks, one path per line")
    ap.add_argument("--jobs", type=int, default=1, help="checks at once, against a local copy of the site only")
    args = ap.parse_args()
    wanted = {k for k in args.only.split(",") if k}
    extra = []
    if args.pages_file:
        extra = [ln.strip() for ln in Path(args.pages_file).read_text().splitlines() if ln.strip().startswith("/")]
    todo = [c for c in checks(args.base.rstrip("/"), extra) if not wanted or c["key"] in wanted]
    if wanted and len(todo) != len(wanted):
        print(f"unknown check key(s): {sorted(wanted - {c['key'] for c in todo})}", file=sys.stderr)
        return 2
    jobs = max(1, args.jobs) if is_local(args.base) else 1
    if args.jobs > 1 and jobs == 1:
        print(f"one check at a time: {args.base} isn't a local copy of the site", flush=True)
    said = threading.Lock()

    def one(c: dict) -> dict:
        r = run(c)
        everything = r.pop("said", None) or r["tail"]
        with said:  # each check's lines together, whatever finishes first
            print(f"{'pass' if r['ok'] else 'FAIL'}  {r['key']}  ({r['seconds']} s, exit {r['exit']})", flush=True)
            if not r["ok"]:
                for ln in everything if is_local(args.base) else r.get("findings") or r["tail"]:
                    print(f"    {ln}")
            elif r.get("warns"):
                for ln in r["warns"]:
                    print(f"    {ln}")
        return r

    started = time.monotonic()
    if jobs == 1:
        results = [one(c) for c in todo]
    else:
        order = sorted(todo, key=lambda c: -EXPECTED_S.get(c["key"], 60))
        with ThreadPoolExecutor(max_workers=jobs) as pool:
            done = dict(zip((c["key"] for c in order), pool.map(one, order)))
        results = [done[c["key"]] for c in todo]
        print(f"{len(todo)} checks, {jobs} at a time: {round(time.monotonic() - started)} s", flush=True)
    doc = {"base": args.base, "checkedAt": int(time.time() * 1000), "checks": results}
    if args.out:
        Path(args.out).write_text(json.dumps(doc))
    failed = sum(1 for r in results if not r["ok"])
    print(f"{len(results) - failed} of {len(results)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
