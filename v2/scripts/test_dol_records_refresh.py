#!/usr/bin/env python3
"""The employer page refresh every record loader shares (lib_dol_records.refresh_pages), against a stub of the site.

A loader stores its records and then asks the site to rebuild the pages that print them; those pages keep a render for
30 days otherwise. What must hold: the call carries the employer and law firm pages in one capped request, through
nginx with the site's own Host, and a refresh that didn't happen (no secret, a refusal, no answer) comes back as a
note the loader records as a partial run, never as an exception after the records are written.

    python3 scripts/test_dol_records_refresh.py
"""
from __future__ import annotations

import json
import os
import pathlib
import socket
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import lib_dol_records as dol  # noqa: E402

FAILS: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    print(("ok   " if ok else "FAIL ") + label + ("" if ok else f": {detail}"))
    if not ok:
        FAILS.append(label)


class Stub(BaseHTTPRequestHandler):
    status = 200
    seen: list[dict] = []

    def do_POST(self):  # noqa: N802 - the handler's own name
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        Stub.seen.append({"path": self.path, "host": self.headers.get("Host"),
                          "secret": self.headers.get("x-revalidate-secret"), "body": body})
        self.send_response(Stub.status)
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *_a):
        pass


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main() -> int:
    server = HTTPServer(("127.0.0.1", 0), Stub)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        os.environ.pop("REVALIDATE_SECRET", None)
        note = dol.refresh_pages([], "test")
        check("nothing moved: nothing asked, and not a refusal", note == "no pages to refresh" and not dol.refresh_refused(note), note)
        note = dol.refresh_pages(["acme"], "test")
        check("no secret: said, and read as a refresh that didn't happen", dol.refresh_refused(note), note)

        os.environ["REVALIDATE_SECRET"] = "s3"
        os.environ["REVALIDATE_BASE"] = base
        Stub.status, Stub.seen = 200, []
        note = dol.refresh_pages(["acme", "beta", "acme"], "test", attorneys=["smith-law"])
        sent = Stub.seen[-1] if Stub.seen else {}
        check("one call through nginx with the site's Host, both lists, each slug once",
              sent.get("path") == "/api/revalidate-live-employers" and sent.get("host") == "permtracker.app"
              and sent.get("secret") == "s3" and sent.get("body") == {"slugs": ["acme", "beta"], "attorneys": ["smith-law"]},
              str(sent))
        check("a refresh the site took says how many pages", note == "3 pages refreshed" and not dol.refresh_refused(note), note)

        Stub.seen = []
        dol.refresh_pages([f"e-{i}" for i in range(dol.MAX_REFRESH + 50)], "test", attorneys=["smith-law"])
        body = Stub.seen[-1]["body"] if Stub.seen else {}
        check("capped at the route's own limit, employers first",
              len(body.get("slugs", [])) == dol.MAX_REFRESH and "attorneys" not in body, str({k: len(v) for k, v in body.items()}))

        Stub.status = 403
        note = dol.refresh_pages(["acme"], "test")
        check("a refused refresh is a note the run records as partial", dol.refresh_refused(note) and "403" in note, note)

        os.environ["REVALIDATE_BASE"] = f"http://127.0.0.1:{free_port()}"
        try:
            note = dol.refresh_pages(["acme"], "test")
            check("a site that doesn't answer is a note too, never an exception after the write",
                  dol.refresh_refused(note), note)
        except Exception as e:  # noqa: BLE001 - the failure being tested for
            check("a site that doesn't answer is a note too, never an exception after the write", False, repr(e))
        # The other half: a server job's loaders say they changed what pages print, and the job refreshes only then.
        from lib_db import PAGES_CHANGED_ENV, note_pages_changed  # noqa: PLC0415
        import tempfile  # noqa: PLC0415
        with tempfile.TemporaryDirectory() as tmp:
            flag = os.path.join(tmp, "changed")
            os.environ.pop(PAGES_CHANGED_ENV, None)
            check("run by hand, a change is said and nothing is written", note_pages_changed("x") is False
                  and not os.path.exists(flag))
            os.environ[PAGES_CHANGED_ENV] = flag
            note_pages_changed("uscis quarterly: one\nfile")
            note_pages_changed("uscis rfe: FY2026")
            lines = open(flag, encoding="utf-8").read().splitlines()
            check("under a job, each change is one line in the job's file",
                  lines == ["uscis quarterly: one file", "uscis rfe: FY2026"], str(lines))
            os.environ.pop(PAGES_CHANGED_ENV, None)
    finally:
        server.shutdown()
        for k in ("REVALIDATE_SECRET", "REVALIDATE_BASE"):
            os.environ.pop(k, None)
    print(f"\n{len(FAILS)} failure(s)" if FAILS else "\nall passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
