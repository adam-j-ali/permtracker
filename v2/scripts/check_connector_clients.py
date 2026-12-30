#!/usr/bin/env python3
"""Reads the client documents of the apps that may sign in, and says when one no longer matches our list.

Each app publishes the addresses it may be answered at. The site keeps its own copy (convex/lib/connectorClients.ts)
and never fetches them while somebody signs in, so a change on their side would only show as people who can't connect.
The morning's page checks run this (scripts/page_checks.py). It exits 1 when a document differs from the list, or
can't be read: a list nobody compared isn't known to be right. ChatGPT's per-connection documents have an id of their
own and can't be read ahead.

    python3 scripts/check_connector_clients.py
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
import time
import urllib.request

LIST = pathlib.Path(__file__).resolve().parent.parent / "convex" / "lib" / "connectorClients.ts"
ENTRY = re.compile(r'name: "(?P<name>[^"]+)",\s*clientId: "(?P<id>https://[^"]+)",\s*redirects: \[(?P<redirects>[^\]]*)\]')
AGENT = "permtracker-check/1.0"


def listed(source: str) -> list[tuple[str, str, set[str]]]:
    """(name, document address, redirect addresses) for each app in the TypeScript list."""
    return [(m["name"], m["id"], set(re.findall(r'"([^"]+)"', m["redirects"]))) for m in ENTRY.finditer(source)]


def read(url: str, attempts: int = 3) -> dict:
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "application/json"})
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.loads(response.read(65536))
        except (OSError, ValueError):
            if attempt == attempts - 1:
                raise
            time.sleep(5 * (attempt + 1))
    raise AssertionError("unreachable")


def differences(url: str, ours: set[str], document: dict) -> list[str]:
    found = []
    if document.get("client_id") != url:
        found.append("its client_id isn't its own address")
    theirs = set(document.get("redirect_uris") or [])
    found += [f"a redirect address we don't allow: {r}" for r in sorted(theirs - ours)]
    found += [f"a redirect address it no longer names: {r}" for r in sorted(ours - theirs)]
    if "none" not in (document.get("token_endpoint_auth_methods_supported") or [document.get("token_endpoint_auth_method")]):
        found.append("it no longer signs in as a public client")
    return found


def main() -> int:
    apps = listed(LIST.read_text())
    if not apps:
        print(f"no apps found in {LIST.name}")
        return 1
    failed = 0
    for name, url, ours in apps:
        try:
            found = differences(url, ours, read(url))
        except (OSError, ValueError) as error:
            found = [f"couldn't read {url}: {type(error).__name__}"]
        failed += bool(found)
        for line in found:
            print(f"{name}: {line}")
    print(f"{len(apps) - failed} of {len(apps)} apps' documents match the list")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
