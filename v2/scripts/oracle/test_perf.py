#!/usr/bin/env python3
"""bin/permtracker-perf: the readings it takes and what it calls a regression.

Run: python3 scripts/oracle/test_perf.py   (exit 1 on any failure)
"""
from __future__ import annotations

import importlib.machinery
import importlib.util
import json
import pathlib
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("perf", str(HERE / "bin" / "permtracker-perf"))
spec = importlib.util.spec_from_loader("perf", loader)
perf = importlib.util.module_from_spec(spec)
loader.exec_module(perf)

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


T0 = perf.log_time("21/Oct/2026:13:00:00 +0000")


def line(sec: int, path: str, urt: str, nc: str, method: str = "GET", status: int = 200) -> str:
    m, s = divmod(sec, 60)
    return (f'1.2.3.4 - - [21/Oct/2026:13:{m:02d}:{s:02d} +0000] "{method} {path} HTTP/1.1" {status} 1234 '
            f'"https://permtracker.app" "Mozilla/5.0 (X11) Chrome/150" rt=0.5 urt={urt} nc={nc}')


def test_logs() -> None:
    print("the main log")
    check("nginx time read as UTC epoch", T0 == 1792587600, str(T0))
    check("a time with an offset is moved to UTC", perf.log_time("21/Oct/2026:09:00:00 -0400") == T0)
    check("an employer page is its family's detail page", perf.family("/perm-employers/adobe-inc") == "/perm-employers/*")
    check("an index page is its own", perf.family("/perm-employers?q=adobe") == "/perm-employers")
    check("the homepage", perf.family("/") == "/")
    check("two upstream tries are added", perf.upstream_seconds("0.2, 0.3") == 0.5)
    check("an answer nginx gave itself has no upstream time", perf.upstream_seconds("-") is None)
    lines = [
        line(10, "/perm-employers/a", "0.40", "MISS"),
        line(11, "/perm-employers/b", "0.60", "MISS"),
        line(12, "/perm-employers/a", "0.02", "HIT"),
        line(13, "/perm-employers/a?_rsc=x1", "0.01", "HIT"),
        line(14, "/perm-queue", "0.90", "MISS"),
        line(15, "/perm-queue", "-", ""),
        line(16, "/api/x", "0.30", "", method="POST"),
        line(0, "/perm-employers/c", "9.00", "MISS"),
    ]
    got = perf.page_costs(lines, T0 + 5)
    check("only GETs inside the window with an upstream time are counted", got["requests"] == 5, str(got["requests"]))
    check("employer page builds pooled", got["entityBuilds"]["n"] == 2, str(got["entityBuilds"]))
    check("every page build pooled", got["builds"]["n"] == 3, str(got["builds"]))
    check("navigation data is apart from pages", any(r["kind"] == "data" for r in got["byType"]))
    check("cached answers pooled", got["cached"]["n"] == 2, str(got["cached"]))
    check("the costliest type first", got["byType"][0]["family"] == "/perm-employers/*", str(got["byType"][0]))


def test_tail() -> None:
    print("reading only a log's last hour")
    with tempfile.TemporaryDirectory() as d:
        log = pathlib.Path(d) / "defend.log"
        rows = [f"{T0 + i} 200 13335 1 \"/p{i}\" \"ua\" {1 if i % 4 == 0 else ''}\n" for i in range(0, 7200, 2)]
        log.write_text("".join(rows))
        perf.TAIL_CHUNK = 2000  # small, so the read has to grow
        got, reached = perf.tail_since(log, T0 + 3600, perf.defend_log_time)
        check("exactly the window's lines", len(got) == 1800 and got[0].startswith(str(T0 + 3600)), f"{len(got)} {got[:1]}")
        check("the file's start wasn't needed", reached is False)
        got, reached = perf.tail_since(log, T0 - 10, perf.defend_log_time)
        check("a window older than the file reads it all and says so", len(got) == 3600 and reached is True)
        rotated = pathlib.Path(d) / "defend.log.1"
        rotated.write_text(f"{T0 - 30} 200 1 1 \"/old\" \"ua\" 1\n{T0 - 5} 200 1 1 \"/older\" \"ua\" \n")
        got = perf.read_window(log, T0 - 10, perf.defend_log_time)
        check("the rotated copy's tail is added when the window starts before the file",
              len(got) == 3601 and "/older" in got[0], f"{len(got)} {got[:1]}")
        share = perf.preload_share(got, T0 - 10)
        check("pre-loads are the lines ending in the flag", share["preloads"] == 1800 and share["requests"] == 3601,
              str(share))
        mixed = [f"{T0} 503 1 false \"/a\" \"ua\" -", f"{T0} 503 1 true \"/b\" \"bot\" -",
                 f"{T0} 503 1 false \"/c\" \"ua\" 1", f"{T0} 200 1 false \"/d\" \"ua\" -"]
        check("a turned-away page counts; a crawler's or a pre-load's doesn't",
              perf.preload_share(mixed, T0 - 1)["refusedPages"] == 1, str(perf.preload_share(mixed, T0 - 1)))
        # Since Dec 8 2026 the line ends with the audit field ($pt_audit), so the pre-load flag is no longer last.
        audited = [f"{T0} 200 1 false \"/a\" \"ua\" 1 0", f"{T0} 200 1 false \"/b\" \"ua\" - 0",
                   f"{T0} 503 1 false \"/c\" \"ua\" 1 0", f"{T0} 503 1 false \"/d\" \"ua\" - 1"]
        got = perf.preload_share(audited, T0 - 1)
        check("with the audit field last, pre-loads are still the lines flagged 1, and a refused pre-load isn't a page",
              got["preloads"] == 2 and got["refusedPages"] == 1, str(got))
        perf.TAIL_CHUNK = 4 << 20


def test_db() -> None:
    print("the database's hour")
    # Two readings inside one of sqld's hourly windows.
    same = {perf.WINDOW: {"id": "w0", "since": 0}}
    prev = {"SELECT a": {"count": 10, "ms": 100.0, "rows": 50}, "SELECT b": {"count": 5, "ms": 50.0, "rows": 5}, **same}
    now = {"SELECT a": {"count": 30, "ms": 2100.0, "rows": 150}, "SELECT b": {"count": 5, "ms": 50.0, "rows": 5},
           "SELECT c": {"count": 2, "ms": 10.0, "rows": 2}, **same}
    rows, restarted = perf.db_delta(now, prev)
    by = {r["sql"]: r for r in rows}
    check("the hour's runs and time are the difference", by["SELECT a"]["runs"] == 20 and by["SELECT a"]["totalS"] == 2.0)
    check("a statement that didn't run this hour is left out", "SELECT b" not in by)
    check("a new statement counts whole", by["SELECT c"]["runs"] == 2)
    check("costliest first", rows[0]["sql"] == "SELECT a")
    check("no restart", restarted is False)
    rows, restarted = perf.db_delta({"SELECT a": {"count": 3, "ms": 9.0, "rows": 3}, **same}, prev)
    check("a lower count means the database restarted, and the count is taken whole",
          restarted is True and rows[0]["runs"] == 3)
    # sqld's stats start again each hour: a reading in a new window takes that window whole, never a
    # difference across windows (Nov 1 2026: the hour read -143 s of database time).
    w1 = {**prev, perf.WINDOW: {"id": "w1", "since": 1}}
    w2 = {"SELECT a": {"count": 12, "ms": 30.0, "rows": 12}, perf.WINDOW: {"id": "w2", "since": 2}}
    rows, fresh = perf.db_delta(w2, w1)
    by = {r["sql"]: r for r in rows}
    check("a new window is taken whole, never subtracted from the last",
          fresh is True and by["SELECT a"]["runs"] == 12 and by["SELECT a"]["totalS"] == 0.03)
    w2b = {"SELECT a": {"count": 20, "ms": 50.0, "rows": 20}, perf.WINDOW: {"id": "w2", "since": 2}}
    rows, fresh = perf.db_delta(w2b, w2)
    check("two readings in one window are differenced", fresh is False and rows[0]["runs"] == 8)
    check("no negative time from a window rolling over",
          all(r["totalS"] >= 0 for r in perf.db_delta({"SELECT a": {"count": 30, "ms": 5.0, "rows": 3},
                                                         perf.WINDOW: {"id": "w3", "since": 3}}, w2b)[0]))


def test_site_reads() -> None:
    print("the site's own reads")
    src = (HERE.parents[1] / "src" / "lib" / "db" / "readTally.ts").read_text()
    check("the copies' line starts with the words this job looks for", f'READS_LINE = "{perf.READS_LINE}"' in src)

    def said(file: str, reads: int, held: float, waited: float, *top: tuple) -> str:
        return perf.READS_LINE + json.dumps({"file": file, "minutes": 60, "reads": reads, "heldS": held, "waitedS": waited,
                                             "top": [{"sql": s, "n": n, "heldS": h, "worstS": w, "waitedS": 0} for s, n, h, w in top]})
    got = perf.site_reads([said("main", 10, 4.0, 1.0, ("SELECT a", 6, 3.0, 1.5), ("SELECT b", 4, 1.0, 0.5)),
                           said("main", 5, 9.0, 0.5, ("SELECT b", 4, 9.0, 4.0)),
                           said("search", 6, 12.0, 0.0, ("SELECT words", 6, 12.0, 3.0)), "another line", perf.READS_LINE + "{cut"])
    check("the copies' lines are added up by file", got["main"]["reads"] == 15 and got["main"]["heldS"] == 13.0 and got["search"]["reads"] == 6)
    check("a statement's runs, time and worst are over every copy, costliest first",
          got["main"]["top"][0] == {"sql": "SELECT b", "runs": 8, "totalS": 10.0, "worstS": 4.0, "waitedS": 0, "meanMs": 1250.0}, str(got["main"]["top"][0]))
    w = perf.judge(None, None, [s for f in got.values() for s in f["top"]], None, [])
    check("a slow one is named as any other slow statement", len(w) == 2 and "SELECT b" in w[0] and "SELECT words" in w[1], str(w))


def test_source_maps() -> None:
    print("naming code from source maps")
    check("our file", perf.tidy_source("webpack://v2/./src/lib/content/index.ts") == "src/lib/content/index.ts")
    check("a package", perf.tidy_source(
        "webpack://v2/../node_modules/.pnpm/reading-time@1.5.0/node_modules/reading-time/lib/x.js") == "reading-time")
    check("a scoped package", perf.tidy_source("webpack://v2/./node_modules/@libsql/client/lib/a.js") == "@libsql/client")
    check("Next's own source is not ours", perf.tidy_source(
        "webpack://v2/../../../src/server/lib/patch-fetch.ts") == "next (patch-fetch.ts)")
    check("VLQ: AAAA", perf.vlq("AAAA") == [0, 0, 0, 0])
    check("VLQ: a negative and a two-digit value", perf.vlq("D") == [-1] and perf.vlq("gB") == [16])
    with tempfile.TemporaryDirectory() as d:
        chunk = pathlib.Path(d) / "1.js"
        chunk.write_text("x")
        # Line 0: columns 0 (source 0) and 10 (source 1). Line 1: column 4, still source 1:
        # a map's source index carries over from line to line.
        (pathlib.Path(d) / "1.js.map").write_text(json.dumps({
            "version": 3, "sources": ["webpack://v2/./src/a.ts", "webpack://v2/../node_modules/pkg/i.js"],
            "mappings": "AAAA,UCAA;IAAA"}))
        maps = perf.SourceMaps()
        url = "file://" + str(chunk)
        check("column before the second segment", maps.where(url, 0, 5) == "src/a.ts", str(maps.where(url, 0, 5)))
        check("column at the second segment", maps.where(url, 0, 10) == "pkg", str(maps.where(url, 0, 10)))
        check("second line", maps.where(url, 1, 9) == "pkg", str(maps.where(url, 1, 9)))
        check("a column before any segment has no name", maps.where(url, 1, 0) is None)
        check("a chunk without a map has no name", perf.SourceMaps().where("file:///nope.js", 0, 0) is None)


class FakeMaps:
    def where(self, url: str, line: int, col: int):
        return {1: "src/lib/content/index.ts", 2: "reading-time", 3: "src/app/page.tsx"}.get(col)


def test_profile() -> None:
    print("summing a profile")
    srv = "file:///srv/x/.next/server/chunks/9.js"
    profile = {
        "nodes": [
            {"id": 1, "callFrame": {"functionName": "(root)", "url": ""}, "children": [2, 5, 6]},
            {"id": 2, "callFrame": {"functionName": "render", "url": srv, "lineNumber": 0, "columnNumber": 3}, "children": [3]},
            {"id": 3, "callFrame": {"functionName": "getAllPosts", "url": srv, "lineNumber": 0, "columnNumber": 1}, "children": [4]},
            {"id": 4, "callFrame": {"functionName": "count", "url": srv, "lineNumber": 0, "columnNumber": 2}},
            {"id": 5, "callFrame": {"functionName": "(idle)", "url": ""}},
            {"id": 6, "callFrame": {"functionName": "(garbage collector)", "url": ""}},
        ],
        "samples": [4] * 60 + [3] * 10 + [5] * 100 + [6] * 30,
    }
    s = perf.summarise_profile(profile, FakeMaps())
    check("busy share leaves idle out", s["busyShare"] == 0.5, str(s["busyShare"]))
    top = s["self"][0]
    check("library code is named with the file of ours that called it",
          top["what"] == "reading-time, called from src/lib/content/index.ts" and top["share"] == 0.6, str(top))
    ours = {o["what"]: o["share"] for o in s["ours"]}
    check("our file's share counts everything under it", ours.get("src/lib/content/index.ts") == 0.7, str(ours))
    check("a caller further up counts too", ours.get("src/app/page.tsx") == 0.7, str(ours))
    check("garbage collection is named", any(x["what"] == "garbage collection" for x in s["self"]))


def test_site_audit_is_left_out() -> None:
    """The site's own weekly audit (scripts/site_audit.py) reads long-tail pages cold from 9:30 PM to 12:45 AM
    Eastern. Its requests aren't visitors', so they stay out of the page readings, and a copy it keeps busy isn't
    called short of CPU; visitors' own builds in that window still count, so real harm still shows."""
    print("the site audit's own requests")
    audit_ua = "permtracker-site-audit/1.0 (+https://permtracker.app)"
    lines = [
        line(10, "/perm-employers/a", "0.40", "MISS"),
        line(11, "/perm-employers/b", "9.00", "MISS").replace("Mozilla/5.0 (X11) Chrome/150", audit_ua),
        line(12, "/perm-employers/c", "9.00", "MISS").replace("Mozilla/5.0 (X11) Chrome/150", audit_ua),
    ]
    got = perf.page_costs(lines, T0 + 5)
    check("the audit's requests aren't counted as pages", got["requests"] == 1 and got["entityBuilds"]["n"] == 1,
          str(got))
    check("and are counted on their own", got.get("siteAudit") == 2, str(got.get("siteAudit")))
    busy = {"busyShare": 0.95, "ours": [], "siteAuditRunning": True}
    check("a copy busy while the audit reads isn't called busy",
          not any("busy" in x for x in perf.judge(None, None, None, busy, [])))
    check("a copy busy without it still is", any("busy 95%" in x for x in
                                                 perf.judge(None, None, None, dict(busy, siteAuditRunning=False), [])))
    check("the audit's unit is read as running while it starts or runs",
          perf.site_audit_running(lambda: "activating\n") and perf.site_audit_running(lambda: "active")
          and not perf.site_audit_running(lambda: "inactive") and not perf.site_audit_running(lambda: 1 / 0))


def test_sqld_counters() -> None:
    print("sqld's counters")
    got = perf.counters("\n".join([
        "# TYPE libsql_server_writes_count counter",
        "libsql_server_writes_count 31372",
        'libsql_server_rows_written{namespace="default"} 72664',
        "libsql_server_connection_create_time_sum 367.58291465299845",
        'libsql_server_connection_create_time{quantile="0.5"} 0.004',
        "libsql_server_query_latency 497028",
    ]))
    check("the totals kept are read, labelled or not, and nothing else",
          got == {"writes_count": 31372, "rows_written": 72664, "connection_create_time_sum": 367.6}, str(got))


def test_sqld_hour() -> None:
    print("what each database server did in the hour")
    prev = {"main": {"writes_count": 100, "reads_count": 50, "cpu_s": 10.0}}
    now = {"main": {"writes_count": 130, "reads_count": 20, "cpu_s": 12.5, "wal_mb": 4.1}}
    got = perf.sqld_hour(now, prev)["main"]
    check("differences, and the whole total once a count went down",
          got == {"wal_mb": 4.1, "writes_count": 30, "reads_count": 20, "cpu_s": 2.5}, str(got))
    check("a first reading gives no differences", perf.sqld_hour(now, None) == {"main": {"wal_mb": 4.1}})


def test_judge() -> None:
    print("what counts as a regression")
    fine = {"entityBuilds": {"n": 200, "p50": 0.34, "p90": 0.56}, "cached": {"n": 900, "p50": 0.016, "p90": 0.05}}
    check("a healthy hour says nothing", perf.judge(fine, {"share": 0.2, "requests": 9000}, [], {"busyShare": 0.3, "ours": []}, []) == [])
    slow = {"entityBuilds": {"n": 200, "p50": 2.8, "p90": 8.0}, "cached": {"n": 900, "p50": 1.0, "p90": 2.0}}
    w = perf.judge(slow, None, None, None, [])
    check("Oct 21's morning trips the build, slow-end and cached lines", len(w) == 3, str(w))
    hot = {"busyShare": 0.9, "ours": [{"what": "src/lib/content/index.ts", "share": 0.75}]}
    w = perf.judge(None, None, None, hot, [])
    check("a hot file of ours and a busy copy are named",
          any("src/lib/content/index.ts" in x for x in w) and any("busy 90%" in x for x in w), str(w))
    check("few builds don't count", perf.judge({"entityBuilds": {"n": 3, "p50": 9.0, "p90": 9.0},
                                                "cached": {"n": 3, "p50": 9.0, "p90": 9.0}}, None, None, None, []) == [])
    history = [{"entityBuildP50": 0.3}] * 30
    mid = {"entityBuilds": {"n": 200, "p50": 0.9, "p90": 1.2}, "cached": {"n": 900, "p50": 0.02, "p90": 0.05}}
    w = perf.judge(mid, None, None, None, history)
    check("three times the week's usual is a regression under the fixed lines", len(w) == 1 and "3.0 times" in w[0], str(w))
    w = perf.judge(None, {"share": 0.5, "requests": 9000, "refusedPages": 0}, None, None, [])
    check("pre-loads over 40% alone, with nobody hurt, are not a warning", w == [], str(w))
    w = perf.judge(None, {"share": 0.5, "requests": 9000, "refusedPages": 120}, None, None, [])
    check("pre-loads over 40% in an hour people were turned away are named",
          len(w) == 1 and "120 page requests" in w[0], str(w))
    slow = {"entityBuilds": {"n": 200, "p50": 2.0, "p90": 3.0}, "cached": {"n": 900, "p50": 0.02, "p90": 0.05}}
    w = perf.judge(slow, {"share": 0.5, "requests": 9000, "refusedPages": 0}, None, None, [])
    check("pre-loads over 40% in a slow hour are named beside the slow pages",
          len(w) == 2 and "pages were slow" in w[1], str(w))
    w = perf.judge(None, {"share": 0.3, "requests": 9000, "refusedPages": 500}, None, None, [])
    check("pre-loads under 40% aren't named, whatever else happened", w == [], str(w))
    w = perf.judge(None, None, [{"runs": 6, "meanMs": 1500, "sql": "SELECT slow"}], None, [])
    check("a statement averaging over a second is named", len(w) == 1 and "SELECT slow" in w[0], str(w))
    load = "SELECT case_number,status,received_date,decision_date,days,fiscal_year,employer_name,employer_slug FROM perm_cases WHERE case_number > ? ORDER BY case_number LIMIT ?"
    w = perf.judge(None, None, [{"runs": 19, "meanMs": 3000, "sql": load}], None, [])
    check("a load job's paged read of a whole table isn't a warning", w == [], str(w))
    emap = ("SELECT s.employer_slug, s.employer_name, substr(s.case_number, 1, length(s.case_number) - 12), COUNT(*), "
            "MIN(s.filing_date), MAX(s.filing_date) FROM lca_case_status s WHERE s.employer_slug >= ? GROUP BY 1, 2, 3")
    w = perf.judge(None, None, [{"runs": 61, "meanMs": 1300, "sql": emap}], None, [])
    check("the nightly employer map's group-by isn't a warning", w == [], str(w))
    dev = "/* dev */ SELECT case_number, case_status, received_date, decision_date, employer_name, employer_slug FROM seasonal_cases WHERE employer_slug = ?"
    w = perf.judge(None, None, [{"runs": 8, "meanMs": 1500, "sql": dev}], None, [])
    check("a development server's page check isn't the live site's slow statement", w == [], str(w))
    check("it's named as the page check", perf.bulk_read(dev) == "a development server checking pages against the live data",
          str(perf.bulk_read(dev)))
    w = perf.judge(None, None, [{"runs": 8, "meanMs": 1500, "sql": dev.replace("/* dev */ ", "")}], None, [])
    check("the same statement from the live site still is", len(w) == 1, str(w))
    w = perf.judge(None, None, [{"runs": 6, "meanMs": 1500, "sql": "SELECT s.employer_slug, s.employer_name FROM perm_live_recent s WHERE s.employer_slug = ?"}], None, [])
    check("a page's read that starts the same way still is", len(w) == 1, str(w))
    links = "SELECT p.rowid, p.employer_slug, p.attorney_slug, substr(p.soc_code, 1, 7), p.received_date, w.determined_on FROM perm_cases p"
    finder = "SELECT case_number, employer_slug, soc_code, state, status, wage, days, worksite_city FROM perm_cases WHERE x"
    for load in (links, finder):
        w = perf.judge(None, None, [{"runs": 7, "meanMs": 5900, "sql": load}], None, [])
        check("a nightly load's pages of the PERM file aren't a slow page", perf.bulk_read(load) is not None and len(w) == 0, str(w))
    w = perf.judge(None, None, [{"runs": 9, "meanMs": 2400, "sql": "SELECT source_slug, page_slug FROM employer_page_map WHERE source_slug IN (?, ?)"}], None, [])
    check("the site's own page map read still is", len(w) == 1, str(w))
    page = "SELECT case_number, status, received_date, decision_date, days, fiscal_year, employer_name FROM perm_cases WHERE employer_slug = ?"
    w = perf.judge(None, None, [{"runs": 6, "meanMs": 1500, "sql": page}], None, [])
    check("a page's read of the same columns still is", len(w) == 1, str(w))
    w = perf.judge(None, None, None, {"busyShare": 0.2, "ours": [], "inspectorLeftOpen": True}, [])
    check("an inspector left open is said", len(w) == 1, str(w))


def test_rollup() -> None:
    print("the last day")
    now = 1_800_000_000
    hist = [{"t": now - 3600 * h, "entityBuildP50": 0.3 + h / 100, "busyShare": 0.2, "warnings": ["A"] if h == 2 else [],
             "errors": ["profile"] if h == 3 else []} for h in range(1, 30)]
    r = perf.day_rollup(hist, ["B"], now)
    check("only the last 24 hours, plus this run", r["runs"] == 24, str(r["runs"]))
    check("the worst hour's build time", abs(r["worstEntityBuildP50"] - 0.53) < 1e-9, str(r["worstEntityBuildP50"]))
    check("every distinct warning, this run's too", r["warnings"] == ["A", "B"], str(r["warnings"]))
    check("runs with a failed reading are counted", r["failedRuns"] == 1)


def ua_line(stamp: str, path: str, ua: str) -> str:
    return (f'1.2.3.4 - - [{stamp}] "GET {path} HTTP/1.1" 200 1234 "-" "{ua}" rt=0.1 urt=0.1 nc=HIT')


def test_assistants() -> None:
    day, start, end = perf.eastern_day_bounds(perf.log_time("25/Nov/2026:03:00:00 +0000"))
    check("yesterday is the Eastern day before (10 PM Nov 24 Eastern -> Nov 23)", day == "2026-11-23", day)
    check("an Eastern day starts at 5 AM UTC in November", start == perf.log_time("23/Nov/2026:05:00:00 +0000"))
    _, s2, e2 = perf.eastern_day_bounds(perf.log_time("02/Nov/2026:12:00:00 +0000"))
    check("the day the clocks go back is 25 hours long", e2 - s2 == 25 * 3600, str(e2 - s2))
    lines = [
        ua_line("23/Nov/2026:05:00:00 +0000", "/perm-case-status?case=G-100", "Mozilla/5.0 ChatGPT-User/1.0"),
        ua_line("23/Nov/2026:12:00:00 +0000", "/perm-case-status", "Mozilla/5.0 (compatible; Claude-User/1.0)"),
        ua_line("23/Nov/2026:13:00:00 +0000", "/visa-bulletin", "Perplexity-User/1.0"),
        ua_line("23/Nov/2026:04:59:59 +0000", "/visa-bulletin", "ChatGPT-User/1.0"),   # the day before, Eastern
        ua_line("24/Nov/2026:05:00:00 +0000", "/visa-bulletin", "ChatGPT-User/1.0"),   # the day after
        ua_line("23/Nov/2026:14:00:00 +0000", "/visa-bulletin", "GPTBot/1.1"),          # a crawler, not an assistant
        "a line nginx never writes",
    ]
    got = perf.assistant_fetches(lines, start, end)
    check("only the day's fetches by people's assistants", got["total"] == 3, str(got))
    check("named by assistant, most first", got["byAgent"] == {"ChatGPT": 1, "Claude": 1, "Perplexity": 1}, str(got))
    check("pages without their query, most first", got["topPages"][0] == ("/perm-case-status", 2), str(got["topPages"]))
    conf = (HERE / "nginx" / "permtracker.conf").read_text()
    import re as _re
    m = _re.search(r'"~\*\(([^)]*ChatGPT-User[^)]*)\)"', conf)
    nginx = set(m.group(1).split("|")) if m else set()
    ours = set(perf.ASSISTANT_UA.pattern.strip("()").split("|"))
    check("the same assistants as nginx's map", nginx == ours, f"nginx {sorted(nginx)} vs {sorted(ours)}")
    check("every assistant has a name", set(perf.ASSISTANT_NAMES) == {x.lower() for x in ours})


def test_data_rule() -> None:
    print("Cloudflare's data rule against the route list")
    sys.path.insert(0, str(HERE.parent))
    import lib_data_routes as L
    routes = L.checked()
    checked = [p for r in routes for p in [*r.get("paths", []), *r.get("prefixes", [])]]
    clause = L.cloudflare_clause()
    whole = f"({clause} and not cf.client.bot)"
    got = perf.data_rule_gaps(whole, clause, checked)
    check("a rule written from the list holds it, nothing missing", got == {"ok": True, "missing": [], "extra": []}, str(got))
    older = L.cloudflare_clause([r for r in routes if "/api/consular-scheduling" not in r.get("paths", [])])
    got = perf.data_rule_gaps(f"({older} and not cf.client.bot)", clause, checked)
    check("a rule written from an older list names the route it lacks",
          got["ok"] is False and got["missing"] == ["/api/consular-scheduling"] and got["extra"] == [], str(got))
    retired = whole.replace('"/api/perm-cases"', '"/api/perm-cases" "/api/old-route" "/api/old-route/"')
    got = perf.data_rule_gaps(retired, clause, checked)
    check("a route the list dropped shows as extra, once, without its slash", got["extra"] == ["/api/old-route"], str(got))
    check("the rule is found by a route the list checks", f'"{perf.DATA_RULE_ANCHOR}"' in clause)
    # The deployed list's own code, run as the site's account on the server: the same answers as imported here.
    check("the deployed list is read by running it", perf.deployed_routes(HERE.parent) == (len(routes), checked, clause))


if __name__ == "__main__":
    for t in (test_logs, test_site_audit_is_left_out, test_tail, test_db, test_site_reads, test_source_maps, test_profile, test_judge,
              test_rollup, test_assistants, test_data_rule,
              test_sqld_counters, test_sqld_hour):
        t()
    print(f"{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
