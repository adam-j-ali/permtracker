#!/usr/bin/env python3
"""The health check's one write (bin/permtracker-health, store): a database busy for a moment is asked again, a refusal
isn't. Run: python3 scripts/oracle/test_health_store.py"""
import importlib.machinery
import importlib.util
import io
import json
import pathlib
import sys
import urllib.error

HERE = pathlib.Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("pt_health", str(HERE / "bin" / "permtracker-health"))
spec = importlib.util.spec_from_loader("pt_health", loader)
health = importlib.util.module_from_spec(spec)
loader.exec_module(health)

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


OK = {"results": [{"type": "ok"}]}
LOCKED = {"results": [{"type": "error", "error": {"message": "SQLite error: database is locked", "code": "SQLITE_BUSY"}}]}
REFUSED = {"results": [{"type": "error", "error": {"message": "no such table: perm_docs", "code": "SQLITE_ERROR"}}]}


def run(answers: list) -> tuple[str, int, list[float]]:
    """(what store said, how many times it asked, its waits)."""
    left, asked, slept = list(answers), [], []

    def opener(req, timeout=None):
        asked.append(req)
        a = left.pop(0)
        if isinstance(a, Exception):
            raise a
        return io.BytesIO(json.dumps(a).encode())

    real_open, real_sleep = health.urllib.request.urlopen, health.time.sleep
    health.urllib.request.urlopen, health.time.sleep = opener, slept.append
    try:
        health.store({"at": 1}, 1.0, "token")
        said = "stored"
    except SystemExit as e:
        said = str(e)
    finally:
        health.urllib.request.urlopen, health.time.sleep = real_open, real_sleep
    return said, len(asked), slept


print("the health row's write:")
r = run([OK])
check("stores it at once", r == ("stored", 1, []), str(r))
r = run([LOCKED, urllib.error.URLError(ConnectionResetError("reset")), OK])
check("asks again while the database is busy or the line drops", r == ("stored", 3, [5, 20]), str(r))
r = run([LOCKED, LOCKED, LOCKED])
check("gives up after the third try, naming why", r[0].startswith("server_health not written") and "locked" in r[0] and r[1] == 3, str(r))
r = run([REFUSED])
check("never repeats a refusal", "no such table" in r[0] and r[1] == 1, str(r))

r = run([urllib.error.HTTPError("http://x", 401, "Unauthorized", None, None)])
check("never repeats a refused key", "401" in r[0] and r[1] == 1, str(r))

print("FAILED: " + ", ".join(failures) if failures else "all good")
sys.exit(1 if failures else 0)
