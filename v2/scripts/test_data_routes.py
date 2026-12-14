#!/usr/bin/env python3
"""The data routes' list (scripts/data/data_routes.json) tells the truth about who reads each route.

A route in the list either sits behind Cloudflare's browser check ("challenge": true) or stays out of it, naming the
callers that can't pass a check and why. Pages on other sites frame our tools (/embed/*), and inside such a frame
Safari never keeps Cloudflare's cookie, so a checked route there would refuse that site's visitors. So:

* the list is sound: every route has paths or prefixes under /api/, and one left out of the check names its callers
  and a reason;
* every route a frame can read (followed through the imports of each /embed/* page, comments left out) is either out
  of the check and names that frame, or is checked and names the frame in "hiddenIn" with why it can't matter there;
* every caller and every "hiddenIn" a route names really reads it, so no reason outlives its cause;
* the Chrome extension reads no checked route;
* the Cloudflare condition built from the list (scripts/lib_data_routes.py) names every checked path, with and without
  a trailing slash (next.config.ts skips the slash redirect, so both answer), and no other.

Run: python3 scripts/test_data_routes.py   (exit 1 on any failure). It probes itself with three broken lists.
"""
from __future__ import annotations

import copy
import functools
import os
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
SRC = ROOT / "src"
sys.path.insert(0, str(HERE))
import lib_data_routes  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


IMPORT = re.compile(
    r"""(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|^import\s+["']([^"']+)["']""",
    re.M | re.S)


def resolve(spec: str, origin: pathlib.Path) -> pathlib.Path | None:
    if spec.startswith("@/"):
        base = SRC / spec[2:]
    elif spec.startswith("@convex/"):
        base = ROOT / "convex" / spec[len("@convex/"):]
    elif spec.startswith("."):
        # Normalised: "../../convex/lib/x" from src/lib/y.ts is convex/lib/x, one file under one name. Left as written,
        # every route through a relative import named the same file anew and the walk never ended.
        base = pathlib.Path(os.path.normpath(origin.parent / spec))
    else:
        return None
    for cand in (base, pathlib.Path(f"{base}.ts"), pathlib.Path(f"{base}.tsx"), base / "index.ts", base / "index.tsx"):
        # Code only: a data file (this list itself, imported by the browser's reader of it) names routes, it asks none.
        if cand.is_file() and cand.suffix in (".ts", ".tsx", ".js", ".mjs"):
            return cand
    return None


@functools.lru_cache(maxsize=None)
def source_of(path: pathlib.Path) -> str:
    return path.read_text()


# Code that never runs in a visitor's browser, so it can't be the frame asking: the backend, the routes themselves and
# the database reads. Leaving it out also keeps the walk to the browser's own few hundred files.
SERVER_SIDE = ("convex/", "src/app/api/", "src/lib/db/")


def reachable(start: pathlib.Path) -> set[pathlib.Path]:
    seen: set[pathlib.Path] = set()
    stack = [start]
    while stack:
        f = stack.pop()
        rel = str(f.relative_to(ROOT))
        if f in seen or rel.startswith(SERVER_SIDE) or rel.endswith(".d.ts"):
            continue
        seen.add(f)
        for m in IMPORT.finditer(source_of(f)):
            target = resolve(m.group(1) or m.group(2) or m.group(3), f)
            if target:
                stack.append(target)
    return seen


@functools.lru_cache(maxsize=None)
def code_of(path: pathlib.Path) -> str:
    """The file without its comments, so a route named in a comment isn't read as a call. Read once a run."""
    text = re.sub(r"/\*.*?\*/", "", path.read_text(), flags=re.S)
    return re.sub(r"(?m)(^|[^:\"'`])//.*$", r"\1", text)


def route_base(route: dict) -> str:
    """The route's fixed first part, as a caller writes it: "/api/soc" for soc(/[^/]+)?."""
    return "/api/" + re.match(r"[a-z0-9/-]+?(?=\(|\[|$)", route["nginx"]).group(0).rstrip("/")


def reads(files: set[pathlib.Path], route: dict) -> list[str]:
    needle = re.compile(re.escape(route_base(route)) + r"(?![a-z0-9-])")
    out = []
    for f in sorted(files):
        rel = str(f.relative_to(ROOT))
        if ".test." not in rel and needle.search(code_of(f)):
            out.append(rel)
    return out


def frames() -> dict[str, set[pathlib.Path]]:
    return {f"embed/{p.parent.name}": reachable(p) for p in sorted((SRC / "app" / "embed").glob("*/page.tsx"))}


def extension_files() -> set[pathlib.Path]:
    return {p for p in (ROOT / "extension" / "src").rglob("*") if p.suffix in (".ts", ".tsx") and ".test." not in p.name}


def run(routes: list[dict], framed: dict[str, set[pathlib.Path]], extension: set[pathlib.Path]) -> None:
    for r in routes:
        name = r.get("nginx", "?")
        has_where = bool(r.get("paths") or r.get("prefixes"))
        under_api = all(p.startswith("/api/") for p in r.get("paths", []) + r.get("prefixes", []))
        check(f"{name}: has paths or prefixes under /api/", has_where and under_api)
        if not r.get("challenge"):
            check(f"{name}: left out of the check, it names its callers and why",
                  bool(r.get("callers")) and len(str(r.get("why", ""))) > 20)
        else:
            check(f"{name}: checked, it names no callers that can't pass", not r.get("callers"))

        read_by = {frame for frame, files in framed.items() if reads(files, r)}
        allowed = set(r.get("callers", [])) if not r.get("challenge") else set(r.get("hiddenIn", {}))
        if r.get("challenge"):
            check(f"{name}: no frame on another site reads it, or the list says why that can't matter",
                  read_by <= allowed, str(sorted(read_by - allowed)))
        named = set(r.get("callers", [])) | set(r.get("hiddenIn", {}))
        check(f"{name}: every frame it names really reads it", named <= read_by, str(sorted(named - read_by)))
        if r.get("challenge"):
            check(f"{name}: the Chrome extension doesn't read it", not reads(extension, r), str(reads(extension, r)))

    clause = lib_data_routes.cloudflare_clause(routes)
    want = [p for r in routes if r.get("challenge") for p in r.get("paths", []) + r.get("prefixes", [])]
    left_out = [p for r in routes if not r.get("challenge") for p in r.get("paths", []) + r.get("prefixes", [])]
    check("the Cloudflare condition names every checked path", all(f'"{p}"' in clause for p in want),
          str([p for p in want if f'"{p}"' not in clause]))
    slashed = [p + "/" for r in routes if r.get("challenge") for p in r.get("paths", [])]
    check("the Cloudflare condition names each checked path with a trailing slash too (the app answers both)",
          all(f'"{p}"' in clause for p in slashed), str([p for p in slashed if f'"{p}"' not in clause]))
    check("the Cloudflare condition names no route left out of the check",
          not any(f'"{p}"' in clause for p in left_out), str([p for p in left_out if f'"{p}"' in clause]))


def probe(routes: list[dict], framed: dict[str, set[pathlib.Path]], extension: set[pathlib.Path]) -> None:
    def flip(rows: list[dict]) -> None:
        row = next(r for r in rows if r["nginx"] == "find-case")
        row["challenge"] = True
        row.pop("callers")

    def stale(rows: list[dict]) -> None:
        # A frame that really doesn't read the route, picked each run: a named one went stale when the visa bulletin
        # frame took the place-in-line page, which does read /api/plan (Dec 13 2026).
        row = next(r for r in rows if r["nginx"] == "plan")
        row["callers"].append(next(f for f, files in sorted(framed.items()) if not reads(files, row)))

    def unexplained(rows: list[dict]) -> None:
        next(r for r in rows if r["nginx"] == "priority-date-cohorts").pop("hiddenIn")

    global failures
    for label, breaker in (("a framed route put behind the check", flip), ("a caller that doesn't read the route", stale),
                           ("a framed checked route with no reason", unexplained)):
        broken = copy.deepcopy(routes)
        breaker(broken)
        saved, failures = failures, []
        print(f"  (probe: {label})")
        run(broken, framed, extension)
        caught = bool(failures)
        failures = saved
        check(f"probe caught: {label}", caught)


if __name__ == "__main__":
    routes = lib_data_routes.load()
    framed = frames()
    extension = extension_files()
    print(f"data routes ({len(routes)}, {sum(1 for r in routes if r.get('challenge'))} behind the check; "
          f"{len(framed)} frames):")
    run(routes, framed, extension)
    print("probes (each must be caught):")
    probe(routes, framed, extension)
    print(f"{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
