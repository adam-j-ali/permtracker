#!/usr/bin/env python3
"""The morning check of each page's date against the database's (check_page_dates.py), against a stub of the site.

What must hold: the stamps DataProvenance writes are read whatever their attribute order; a page a day or more
behind is named and fails the run (its exit code, not its words); a month or a quarter is compared at its own grain;
a page the check couldn't read fails it too; a page that's current, or a dataset with no readable date, passes; and
the datasets no page showed are named in the note.

    python3 scripts/test_check_page_dates.py
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import check_page_dates as cpd  # noqa: E402

FAILS: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    print(("ok   " if ok else "FAIL ") + label + ("" if ok else f": {detail}"))
    if not ok:
        FAILS.append(label)


# What DataProvenance renders: the dataset's name in a span carrying its stamp (React writes the attributes in order).
def provenance(*stamps: tuple[str, str]) -> str:
    spans = ", ".join(f'<span class="font-semibold text-soft" data-dataset="{d}" data-as-of="{a}">{d}</span> through x'
                      for d, a in stamps)
    return f"<html><body><h1>Page</h1><div data-provenance><p>{spans}.</p></div></body></html>"


PAGES = {
    "/fresh": provenance(("processing-times", "2026-12-01"), ("visa-bulletin", "2027-01")),
    "/stale": provenance(("uscis-h1b-hub", "2026-06-30"), ("debarments", "2026-12-01")),
    "/reordered": '<p><b data-as-of="2026Q2" data-dataset="uscis-form-quarters">q</b></p>',
}


class Site(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 - the handler's own name
        body = PAGES.get(self.path)
        if body is None:
            self.send_response(404)
            self.end_headers()
            return
        data = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_a):
        pass


HELD = {
    "processing-times": "2026-12-01",
    "visa-bulletin": "2027-01",
    "uscis-h1b-hub": "2026-09-30",
    "debarments": "2026-12-02",
    "uscis-form-quarters": "2026Q3",
    "nvc-waiting-list": "2026-11-01",
}


def served(path: str) -> bool:
    """Whether a page.tsx under src/app serves the path: route groups dropped, a bracketed folder takes one segment."""
    app = HERE.parent / "src" / "app"
    want = [x for x in path.split("/") if x]
    for page in app.rglob("page.tsx"):
        segs = [x for x in page.parent.relative_to(app).parts if not (x.startswith("(") and x.endswith(")"))]
        if len(segs) == len(want) and all(s == w or (s.startswith("[") and not s.startswith("[[")) for s, w in zip(segs, want)):
            return True
    return False


def run(base: str, pages: list[str]) -> tuple[int, str]:
    with tempfile.TemporaryDirectory() as tmp:
        held = pathlib.Path(tmp) / "held.json"
        held.write_text(json.dumps(HELD))
        done = subprocess.run([sys.executable, str(HERE / "check_page_dates.py"), "--base", base, "--freshness-file",
                               str(held), "--no-record", "--pages", *pages], capture_output=True, text=True, timeout=300)
        return done.returncode, done.stdout + done.stderr


def main() -> int:
    check("the stamps are read in either attribute order",
          cpd.stamps_of(PAGES["/fresh"]) == [("processing-times", "2026-12-01"), ("visa-bulletin", "2027-01")]
          and cpd.stamps_of(PAGES["/reordered"]) == [("uscis-form-quarters", "2026Q2")])
    check("a day, a month and a quarter are each compared at their own grain",
          cpd.behind("2026-11-30", "2026-12-01") == 1 and cpd.behind("2026-11", "2026-12") == 31
          and cpd.behind("2026Q2", "2026Q3") == 92 and cpd.behind("2026-12-01", "2026-12-01") == 0)
    check("a date that can't be read is no verdict either way", cpd.behind("", "2026-12-01") is None
          and cpd.behind("2026-12-01", "soon") is None)
    late, seen = cpd.compare({"/stale": cpd.stamps_of(PAGES["/stale"])}, HELD)
    check("a page behind names its dataset, its date and the database's; a day's lag is the page's own window",
          [(x["dataset"], x["days"]) for x in late] == [("uscis-h1b-hub", 92)], str(late))
    # Dec 8 2026, 6:02 AM: /debarments and Google's page showed the day before, the stamps having moved at 3:16 and
    # 5:27 AM (a daily "checked" date and the morning sweep): within each page's one-day window, never a missed refresh.
    check("one day behind is within a page's daily window: not named", cpd.BEHIND_DAYS == 2
          and not cpd.compare({"/p": [("debarments", "2026-12-07")]}, {"debarments": "2026-12-08"})[0]
          and cpd.compare({"/p": [("debarments", "2026-12-06")]}, {"debarments": "2026-12-08"})[0] != [])
    note = cpd.note_of(late, ["/gone (503)"], 1, seen, HELD)
    check("the note leads with the pages behind, then the unread, then what no page showed",
          note.startswith("1 page date(s) behind the database: /stale shows uscis-h1b-hub 2026-06-30, the database holds 2026-09-30")
          and "1 page(s) not read: /gone (503)" in note and "nvc-waiting-list" in note.split("no page in the list shows")[1], note)
    unserved = [p for p in cpd.SAMPLES if not served(p)]
    check("every sample it reads is a page the site serves", not unserved, str(unserved))
    listed = cpd.pages()
    check("every public page is read, once", {"/today", "/perm-queue", "/", *cpd.SAMPLES} <= set(listed) and len(listed) == len(set(listed)) > 200,
          str(len(listed)))
    check("a page that stamps a dataset twice is judged by its older stamp, wherever it stands",
          all(cpd.compare({"/p": pair}, {"dol": "2026-12-20"})[0][0]["days"] == 10
              for pair in ([("dol", "2026-12-10"), ("dol", "2026-12-20")], [("dol", "2026-12-20"), ("dol", "2026-12-10")])))

    # The probe: the real script, its exit code, against a stub of the site.
    server = HTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        code, out = run(base, ["/fresh"])
        check("current pages pass: exit 0", code == 0, out[-400:])
        code, out = run(base, ["/fresh", "/stale"])
        check("a page two days or more behind fails: exit 1, and names it",
              code == 1 and "BEHIND /stale: uscis-h1b-hub 2026-06-30 on the page, 2026-09-30 in the database" in out, out[-400:])
        code, out = run(base, ["/reordered"])
        check("a quarter behind fails too", code == 1 and "uscis-form-quarters" in out, out[-400:])
        code, out = run(base, ["/fresh", "/gone"])
        check("a page it couldn't read fails the run: never read as current", code == 1 and "NOT READ /gone" in out, out[-400:])
    finally:
        server.shutdown()
    print(f"\n{len(FAILS)} failure(s)" if FAILS else "\nall passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
