"""The site's data routes, read from scripts/data/data_routes.json, and the Cloudflare condition for the checked ones.

The list names every /api route the site's own pages read for data. nginx's script gate holds all of them; the ones
marked "challenge" also sit behind Cloudflare's browser check, in the managed-challenge custom rule. This prints the
part of that rule's expression the list owns, so the rule is written from the list and never by hand:

    python3 scripts/lib_data_routes.py            # the routes' condition
    python3 scripts/lib_data_routes.py --rule     # the condition with the audit key's exemption, key as a placeholder
"""
from __future__ import annotations

import json
import pathlib
import sys

LIST = pathlib.Path(__file__).resolve().parent / "data" / "data_routes.json"

# The audit key's header, as the site's own checks send it (scripts/lib_audit.py). The key itself is never written
# here: the rule is shown with this placeholder, and whoever pastes it puts the key in.
AUDIT_HEADER = "x-permtracker-audit"
AUDIT_PLACEHOLDER = "<PERMTRACKER_AUDIT_KEY>"


def load() -> list[dict]:
    return json.loads(LIST.read_text())["routes"]


def checked(routes: list[dict] | None = None) -> list[dict]:
    return [r for r in (routes if routes is not None else load()) if r.get("challenge")]


def cloudflare_clause(routes: list[dict] | None = None) -> str:
    """The checked routes as a Cloudflare expression: exact paths in one set, each prefix a starts_with.

    Each path is named with and without a trailing slash: next.config.ts sets skipTrailingSlashRedirect, so
    /api/perm-cases/ answers with the data itself (measured on the dev server, Nov 30 2026), and nginx's location takes
    both (`/?$`)."""
    rows = checked(routes)
    exact = [form for r in rows for p in r.get("paths", []) for form in (p, p + "/")]
    prefixes = [p for r in rows for p in r.get("prefixes", [])]
    parts = []
    if exact:
        parts.append("http.request.uri.path in {" + " ".join(f'"{p}"' for p in exact) + "}")
    parts += [f'starts_with(http.request.uri.path, "{p}")' for p in prefixes]
    return "(" + " or ".join(parts) + ")"


def cloudflare_rule_part(routes: list[dict] | None = None) -> str:
    """The checked routes, less verified crawlers (robots.txt keeps them off /api, and rule 2 skips them already) and
    the site's own morning checks, which send the audit key on these routes only."""
    return (f"({cloudflare_clause(routes)} and not cf.client.bot and not any(http.request.headers[\"{AUDIT_HEADER}\"][*] eq "
            f"\"{AUDIT_PLACEHOLDER}\"))")


if __name__ == "__main__":
    print(cloudflare_rule_part() if "--rule" in sys.argv[1:] else cloudflare_clause())
