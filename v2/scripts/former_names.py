"""Employers that changed their name: each pair is two pages of DOL's record that link to each other, never one page.

    python3 scripts/former_names.py            # print the pairs DOL's files give
    python3 scripts/former_names.py --write    # and write them to scripts/data/former_names.json, keeping the hand list

An employer often prints its old name on the form itself ("X Corp. (formerly known as Twitter, Inc.)"), so DOL's own
files are the general source. A name change no filing prints goes in the file's `hand` list, each with the record it
was read from (the SEC keeps a public company's former names with their dates). The site reads both
(src/lib/formerNames.ts). Reads only; it writes that one file.
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

import lib_db
from entity_identity import entity_key

FILE = pathlib.Path(__file__).parent / "data" / "former_names.json"
FORMERLY = re.compile(r"[\s,(]*\b(?:formerly(?:\s+known\s+as)?|f/k/a|f\.k\.a\.?|fka)\b[\s,:/]*", re.I)
# What follows the former name on the form: a trade name, a note, a parent.
AFTER = re.compile(r"\s*(?:\)|;|\bd/?b/?a\b|\bplease see\b|-\s*please\b).*$", re.I)


def split_name(printed: str) -> tuple[str, list[str]] | None:
    """("X Corp.", ["Twitter, Inc."]) from "X Corp. (formerly known as Twitter, Inc.)"; None when it isn't one."""
    parts = FORMERLY.split(printed)
    if len(parts) < 2 or not parts[0].strip():
        return None
    was = [AFTER.sub("", p).strip(" ,()") for p in parts[1:]]
    return parts[0].strip(" ,("), [w for w in was if w]


def pairs(rows: list[dict], page_of: dict[str, dict]) -> list[dict]:
    """One entry per (now, was) that both have a page of their own, quoted from the busiest filing name that says it."""
    out: dict[tuple[str, str], dict] = {}
    for r in sorted(rows, key=lambda r: (-int(r["total"]), r["slug"])):
        got = split_name(r["name"])
        if not got:
            continue
        now = page_of.get(entity_key(got[0]))
        for name in got[1]:
            was = page_of.get(entity_key(name))
            if not now or not was or now["slug"] == was["slug"] or r["slug"] in (now["slug"], was["slug"]):
                continue
            if (was["slug"], now["slug"]) in out:
                continue
            out.setdefault((now["slug"], was["slug"]), {
                "now": now["slug"], "nowName": now["name"], "was": was["slug"], "wasName": was["name"], "printed": r["name"],
            })
    return sorted(out.values(), key=lambda p: (p["now"], p["was"]))


def main() -> int:
    db = lib_db.Database()
    rows = lib_db.query_dicts(db, "SELECT slug, name, total FROM perm_entities WHERE kind = 'employer' AND (name LIKE '%formerly%' "
                                  "OR name LIKE '%f/k/a%' OR name LIKE '%fka %' OR name LIKE '%f.k.a%')")
    keys = sorted({entity_key(n) for r in rows if (g := split_name(r["name"])) for n in [g[0], *g[1]]} - {""})
    page_of: dict[str, dict] = {}
    for i in range(0, len(keys), 100):
        some = keys[i:i + 100]
        for e in lib_db.query_dicts(db, "SELECT slug, name, merge_key FROM perm_entities WHERE kind = 'employer' AND merge_key IN "
                                        f"({','.join('?' * len(some))})", some):
            page_of[e["merge_key"]] = e
    found = pairs(rows, page_of)
    print(f"{len(rows)} names say a former name; {len(found)} pairs have a page each")
    for p in found:
        print(f"  {p['nowName']}  <-  {p['wasName']}   ({p['printed']})")
    if "--write" in sys.argv:
        doc = json.loads(FILE.read_text())
        doc["printed"] = found
        FILE.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
