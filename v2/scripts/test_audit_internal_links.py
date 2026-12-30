#!/usr/bin/env python3
"""audit_internal_links.py tells a dead page from the site refusing the crawl.

A 404 is a dead link and fails the run. A 429 or 503 is the front door being busy: asked again, and if it's
still refused the page is named as not read, never as dead, failing the run past a small share. Checked against a small site served on this machine.

    python3 scripts/test_audit_internal_links.py
"""
from __future__ import annotations

import contextlib
import http.server
import io
import pathlib
import sys
import threading

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import audit_internal_links as ail  # noqa: E402
from lib_audit import BUSY_TRIES  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, msg: str) -> None:
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok:
        FAILS.append(msg)


class Server(http.server.ThreadingHTTPServer):
    # The audit fetches 8 pages at once; the default listen queue of 5 refused one when the machine was busy
    # (pnpm check, Nov 8 2026), and a refused connection reads as a dead link.
    request_queue_size = 64


def site(missing: str | None, busy: str | None, gated: str | None = None, code: int = 503,
         refusals: int = 99, pages: int = 25) -> http.server.ThreadingHTTPServer:
    """Three source pages linking `pages` good pages, plus one missing, one behind Cloudflare's browser check and one
    that answers `code` the first `refusals` times it's asked."""
    links = "".join(f'<a href="/p{i}">Page {i}</a>' for i in range(pages))
    asked: list[str] = []
    extra = "".join(f'<a href="{p}">Other page</a>' for p in (missing, busy, gated) if p)

    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *_args) -> None:
            pass

        def do_GET(self) -> None:
            port = self.server.server_address[1]
            if self.path == "/sitemaps/pages.xml":
                body = "<urlset>" + "".join(f"<loc>http://127.0.0.1:{port}/s{i}</loc>" for i in range(3)) + "</urlset>"
            elif self.path.startswith("/s"):
                body = f"<html><title>Source</title><h1>Source</h1>{links}{extra}</html>"
            elif self.path == missing:
                self.send_response(404)
                self.end_headers()
                return
            elif self.path == busy and asked.count(busy) < refusals:
                asked.append(busy)
                self.send_response(code)
                self.send_header("Retry-After", "0")
                self.end_headers()
                return
            elif self.path == "/cut":
                # A page that stops half way: more length promised than sent.
                self.send_response(200)
                self.send_header("Content-Length", "1000")
                self.end_headers()
                self.wfile.write(b"<html>")
                return
            elif self.path == gated:
                # Cloudflare's managed challenge: a 403 page with cf-mitigated: challenge.
                self.send_response(403)
                self.send_header("cf-mitigated", "challenge")
                self.end_headers()
                self.wfile.write(b"<html><title>Just a moment...</title></html>")
                return
            else:
                body = f"<html><title>Page</title><h1>Page {self.path[2:]}</h1></html>"
            self.send_response(200)
            self.end_headers()
            self.wfile.write(body.encode())

    srv = Server(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def run(missing: str | None = None, busy: str | None = None, gated: str | None = None, **how) -> tuple[int, str]:
    srv = site(missing, busy, gated, **how)
    ail.NOT_READ.clear()
    ail.GATED.clear()
    sys.argv = ["audit_internal_links.py", "--base", f"http://127.0.0.1:{srv.server_address[1]}"]
    out = io.StringIO()
    try:
        with contextlib.redirect_stdout(out):
            code = ail.main()
    finally:
        srv.shutdown()
    return code, out.getvalue()


code, text = run()
check(code == 0 and "control: crawled 3 pages" in text, "every link answering 200 passes")

code, text = run(missing="/gone")
check(code == 1 and "DEAD  /gone" in text, "a 404 is a dead link and fails")

for refusal in (429, 503):
    code, text = run(busy="/busy", code=refusal)
    check(code == 1 and "DEAD  /busy" not in text, f"a {refusal} that stays is past the share, fails and isn't dead")
    check("NOT READ  1 pages" in text and f"{refusal}  /busy" in text, f"the {refusal} is named as not read, with the page")
    code, text = run(busy="/busy", code=refusal, refusals=BUSY_TRIES - 1)
    check(code == 0 and "not read         : 0" in text, f"a {refusal} that clears is asked again and read")
    code, text = run(busy="/busy", code=refusal, pages=150)
    check(code == 0 and "warn: NOT READ  1 pages" in text, f"a few {refusal}s pass, still named")

code, text = run(gated=None, busy="/cut", refusals=0)
check(code == 1 and "DEAD  /cut" not in text and "no answer  /cut" in text, "a half-sent page is not read, and the crawl goes on")

# Nov 30 2026: each receipt block's numbers page sits behind Cloudflare's browser check for every script, and the
# morning crawl called it dead. A challenge is a page behind the check: named, never dead, and it fails nothing.
code, text = run(gated="/numbers")
check(code == 0 and "DEAD  /numbers" not in text, "a page behind Cloudflare's browser check isn't dead and fails nothing")
check("behind Cloudflare's browser check: 1" in text and "/numbers" in text, "it's named as behind the check, with the page")
code, text = run(missing="/gone", gated="/numbers")
check(code == 1 and "DEAD  /gone" in text, "a dead link beside it still fails")

print(f"\n{len(FAILS)} failure(s)")
sys.exit(1 if FAILS else 0)
