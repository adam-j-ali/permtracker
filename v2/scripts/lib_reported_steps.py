"""The reported cases as the master search reads them: what each listed case is, in words a reader can filter by, and one
row for each step it finished (the form, the step, its days, where, which category and country, premium or not).

A listed case is one people posted in public. A timeline or a consulate report shared on this site is never a row here:
the Privacy Policy says a list never shows its exact dates, so those stay on /green-card-timelines, by month. The steps
and their words are scripts/data/reported_steps.json, read by the search's own list too; each step is timed by
lib_reported_summary.spans, the one rule every other figure over these reports uses."""
from __future__ import annotations

import datetime as dt
import functools
import json
import os
import re

import lib_reported_summary as rs

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "data", "reported_steps.json"), encoding="utf-8") as _f:
    _WORDS = json.load(_f)
STEPS: list[dict] = _WORDS["steps"]
CATEGORIES: dict[str, str] = _WORDS["categories"]
#: The figures' own names for a kind of a step, as the search's fields (src/lib/stepPlaces.ts stepSearchHref).
ALSO_CALLED: dict[str, dict] = _WORDS["alsoCalled"]
with open(os.path.join(HERE, "..", "src", "lib", "uscisOffices.json"), encoding="utf-8") as _f:
    OFFICES = {o["code"]: f"{o['name']}, {o['state']}" if o.get("state") else o["name"] for o in json.load(_f)}

#: Shared on this site, so counted in the figures and never a row with its dates.
OWN_SOURCES = frozenset({"timeline", "consular-report", "app", "after-card"})
#: What a case is, beside its own fields: the search's columns on `reported_cases`.
DERIVED = ("listed", "kind", "category_code", "country", "office_name", "post_name", "found_in")
TABLE = "reported_steps"
COLUMNS = ("row_id", "case_id", "step", "form", "started", "finished", "days", "premium", "kind", "category_code", "country",
           "status_held", "office_name", "center", "post_name", "found_in")
INTS = {"days"}

_COUNTRY = {"india": "India", "china": "China", "mexico": "Mexico", "philippines": "Philippines", "row": "Rest of the world",
            "rest of the world": "Rest of the world", "rest of world": "Rest of the world", "not from 75. not from 39": "Rest of the world", "korea": "South Korea"}
_NO_COUNTRY = {"", "none", "nrow", "unknown", "n/a", "na"}
_SMALL = {"de", "of", "and", "the"}
_FOUND = (("telegram", "Telegram"), ("reddit", "Reddit"), ("discord", "Discord"), ("whatsapp", "WhatsApp"), ("facebook", "Facebook"))


def country_of(raw: object) -> str | None:
    """A chargeability as one name: the four long lines, the rest of the world, a pause list, or the country itself."""
    s = re.sub(r"\s+", " ", str(raw or "")).strip()
    low = s.lower()
    if low in _NO_COUNTRY:
        return None
    if low in _COUNTRY:
        return _COUNTRY[low]
    name = re.sub(r"\s*\(.*\)$", "", s)
    if re.search(r"\d", name):
        if "75" in name:
            return "On the 75-country visa pause list"
        return "On the travel ban list" if re.search(r"\b(39|19)\b", name) else None
    if len(name) < 4 or not re.fullmatch(r"[A-Za-z][A-Za-z .'-]+", name):
        return None
    return " ".join(w if w.lower() in _SMALL and i else w[:1].upper() + w[1:].lower() for i, w in enumerate(name.split(" ")))


def category_of(case: dict) -> str:
    c = str(case.get("category") or "").strip()
    if c == "Family":
        line = f"family-{str(case.get('family_line') or '').lower()}"
        return line if line in CATEGORIES else "family"
    code = re.sub(r"[^a-z0-9]+", "-", c.split(" - ")[0].lower().replace("eb-", "eb")).strip("-")
    return code if code in CATEGORIES else "unsaid"


def post_name(slug: object) -> str | None:
    """A consulate's name from its slug, as convex/lib/consularReport.ts postNameFromSlug writes it."""
    s = str(slug or "")
    if not s:
        return None
    if s == "port-au-prince":
        return "Port-au-Prince"
    return " ".join(w if i and w in _SMALL else w[:1].upper() + w[1:] for i, w in enumerate(s.split("-")))


def found_in(names: list[str]) -> str:
    """Where people posted it, by kind of place, never a sheet's or a group's own name."""
    out = {next((w for k, w in _FOUND if n.startswith(k)), "Community sheet") for n in names}
    return ", ".join(sorted(out))


def shown_sources(case: dict) -> list[str]:
    return sorted({s["source"] for s in case["sources"] if s.get("shows", True)})


def listed(case: dict) -> bool:
    """Whether the case may be a row with its dates: posted in public, no repeat, nothing of this site's own in it, and
    never an asylum case."""
    if rs.case_basis(case) == "asylum":
        return False
    names = shown_sources(case)
    return bool(case["shows"]) and not case["adds_nothing"] and bool(names) and not OWN_SOURCES & set(names)


#: A visa class typed with or without its hyphens ("H1b", "H-1B1", "L1 A/B"). Not "C9" (a work card category), "I9" or "EB2".
_VISA = re.compile(r"\b([BEFGHJKLOPQR])-?([1-9])(?:-?(B1|[ABS]))?(?![A-Za-z0-9])", re.IGNORECASE)


def held_words(raw: str | None) -> str | None:
    """The status a person held, each visa written the way USCIS writes it ("H-1B", "F-1 STEM OPT"). Sentences stay."""
    if not raw:
        return raw
    words = _VISA.sub(lambda m: f"{m[1]}-{m[2]}{m[3] or ''}".upper(), raw)
    return words.replace("-STEM", " STEM").replace("-OPT", " OPT").replace("-CPT", " CPT")


def derived(case: dict) -> dict:
    """The DERIVED columns of one merged case."""
    return {"listed": int(listed(case)), "kind": rs.case_basis(case) or "unclear", "category_code": category_of(case),
            "country": country_of(case.get("chargeability")), "office_name": OFFICES.get(str(case.get("office") or "")),
            "post_name": post_name(case.get("post")), "found_in": found_in(shown_sources(case))}


def _defs(step: dict) -> list[dict]:
    """The figures' own definitions of this step, premium ones first."""
    return _defs_between(step["from"], step["to"], bool(step.get("denied")))


@functools.cache
def _defs_between(start: str, end: str, denied: bool) -> list[dict]:
    same = [d for d in (*rs.STEPS, *rs.SIDE_STEPS) if d["from"] == start and d["to"] == end
            and bool(d.get("denied")) == denied]
    return sorted(same, key=lambda d: d["premium"] is None)


def timed(case: dict, step: dict) -> tuple[dt.date, int, str | None] | None:
    """(the day the step finished, its days, premium or regular or None) for one case, or None when it can't be timed:
    the figures' own rule first (an upgrade to premium starts its own clock), else the two dates as given."""
    if step.get("when") and case.get(step["when"][0]) != step["when"][1]:
        return None
    defs = _defs(step)
    for d in defs:
        if d["premium"]:
            got = rs.spans([case], d)
            if got:
                return (*got[0], d["premium"])
    first = defs[0]
    kind = rs._premium(case, first.get("premium_field", "premium"), first.get("premium_since", "i140_premium_on")) if first["premium"] else None
    bare = {"from": step["from"], "to": step["to"], "premium": None, "denied": bool(step.get("denied"))}
    if kind == "premium" and first.get("from_first"):
        bare["from_first"] = first["from_first"]
    if first.get("max_days"):
        bare["max_days"] = first["max_days"]
    got = rs.spans([case], bare)
    return (*got[0], kind) if got else None


def step_rows(cases: list[dict], today: dt.date) -> list[dict]:
    """Every finished step of every listed case, one row each; a step with kinds (an H-4 work permit's two routes) is
    one row under the kind the case gives. A finish after today is a planned date and isn't one."""
    out = []
    for case in cases:
        if not listed(case):
            continue
        what = derived(case)
        (whole,) = rs.prepared([case])
        done: set[tuple[str, str]] = set()
        for step in STEPS:
            pair = (step["from"], step["to"])
            if pair in done or not whole.get(step["to"]):
                continue
            got = timed(whole, step)
            if not got or got[0] > today:
                continue
            done.add(pair)
            end, days, premium = got
            out.append({"row_id": f"{case['id']}:{step['id']}", "case_id": case["id"], "step": step["id"], "form": step["form"],
                        "started": (end - dt.timedelta(days=days)).isoformat(), "finished": end.isoformat(), "days": days,
                        "premium": premium, "status_held": held_words(case.get("nonimmigrant_status")), "center": case.get("center"),
                        **{k: what[k] for k in ("kind", "category_code", "country", "office_name", "post_name", "found_in")}})
    return out


def write_rows(db, table: str, columns: tuple[str, ...], ints: set[str], indexes: dict[str, str], rows: list[dict]) -> int:
    """Bring a table keyed by `row_id` (the first of `columns`) to these rows, sending only the ones that changed;
    returns how many statements went. `indexes`: each index's suffix and its columns."""
    from lib_db import add_missing_columns, stmt, table_dicts
    kinds = {c: ("INTEGER" if c in ints else "TEXT") for c in columns if c != "row_id"}
    cols = ", ".join(f"{c} {kind}" for c, kind in kinds.items())
    # Table and column names are the callers' constants, never input.
    db.execute(f"CREATE TABLE IF NOT EXISTS {table} (row_id TEXT PRIMARY KEY, {cols})")  # nosemgrep
    add_missing_columns(db, table, kinds)
    for suffix, on in indexes.items():
        db.execute(f"CREATE INDEX IF NOT EXISTS {table}_{suffix} ON {table} ({on})")  # nosemgrep

    def same(r: dict) -> tuple:
        return tuple(None if r.get(c) is None else str(r[c]) for c in columns)

    held = {r["row_id"]: same(r) for r in table_dicts(db, table, ("row_id",))}
    ids = {r["row_id"] for r in rows}
    sql = f"INSERT OR REPLACE INTO {table} ({', '.join(columns)}) VALUES ({', '.join('?' * len(columns))})"  # nosemgrep
    reqs = [stmt(sql, [r[c] for c in columns]) for r in rows if held.get(r["row_id"]) != same(r)]
    reqs += [stmt(f"DELETE FROM {table} WHERE row_id = ?", [i]) for i in held if i not in ids]  # nosemgrep
    for i in range(0, len(reqs), 200):
        db.pipeline(reqs[i:i + 200])
    return len(reqs)


def write_steps(db, rows: list[dict]) -> int:
    """Bring the stored steps to this build."""
    return write_rows(db, TABLE, COLUMNS, INTS, {"step": "step, finished", "office": "office_name, step"}, rows)
