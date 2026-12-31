"""Account updates, one row a day one person's case moved in their USCIS account: a silent update (the date moved with no
code) or a code, beside the circumstances it came in. `reported_updates` holds them for the search and the pages, and
lib_reported_summary.update_summaries counts them.

Every source's updates are one list of events, {key, on, form, code or None, filed}: the community sheets' silent days
and FTA0 and FTA1 days, VisaStats' I-140 silent days, what a post lists (`updates`), and the account updates on shared
timelines. A case's own dates decide the stage each one came in and what came next (the site's step rule,
lib_reported_summary.spans). A row is a public post only (lib_reported_steps.listed): a timeline shared here, or a saved
case, is counted in the figures and never a row. Asylum cases stay out."""
from __future__ import annotations

import datetime as dt
import json
import re

import lib_reported_cases as rc
import lib_reported_steps as steps
import lib_reported_summary as rs
from lib_reported_cases import DATE_FIELDS

TABLE = "reported_updates"
COLUMNS = ("row_id", "case_id", "on_day", "form", "sort", "code", "kind", "category_code", "country", "status_held",
           "office_name", "center", "post_name", "found_in", "filed", "days_in", "stage", "nth", "gap", "next_step",
           "next_days", "next_code", "next_code_days", "to_approval")
INTS = {"days_in", "nth", "gap", "next_days", "next_code_days", "to_approval"}
#: What a case carries of its own updates, on `reported_cases`.
CASE_COLUMNS = ("updates_n", "silent_n", "last_update")
CASE_INTS = {"updates_n", "silent_n"}
SILENT, CODE = "silent", "code"

DATE = re.compile(r"\d{4}-\d{2}-\d{2}")

# The form an account update belongs to, and the timeline's filing day it's counted from: a work permit and a travel
# document are filed with the I-485, so their updates count from its filing.
EVENT_FILED = {"I-485": "i485FiledOn", "I-765": "i485FiledOn", "I-131": "i485FiledOn", "I-140": "i140FiledOn",
               "I-130": "i130FiledOn", "I-485J": "i485jFiledOn"}

# Each track's dated steps, in the order a case goes: the stage an update came in is the newest one on or before its day,
# and what came next the first one after it. A later entry wins two steps on one day.
_I485 = (("filed", "i485_receipt"), ("biometrics", "biometrics"), ("transfer", "transfer"), ("rfe", "i485_rfe_issued"),
         ("rfe-answered", "i485_rfe_answered"), ("interview", "interview"), ("ead", "ead"), ("approved", "i485_decided"))
_I140 = (("filed", "i140_receipt"), ("rfe", "i140_rfe_issued"), ("rfe-answered", "i140_rfe_answered"),
         ("approved", "i140_decided"))
_I130 = (("filed", "i130_receipt"), ("rfe", "i130_rfe_issued"), ("rfe-answered", "i130_rfe_answered"),
         ("interview", "i130_interview"), ("approved", "i130_decided"))
_N400 = (("filed", "n400_filed"), ("biometrics", "n400_biometrics"), ("rfe", "n400_rfe_issued"),
         ("rfe-answered", "n400_rfe_answered"), ("interview", "n400_interview"), ("approved", "n400_approved"))
_I751 = (("filed", "i751_filed"), ("biometrics", "i751_biometrics"), ("rfe", "i751_rfe_issued"),
         ("interview", "i751_interview"), ("approved", "i751_approved"))
_I821 = (("filed", "i821_filed"), ("biometrics", "i821_biometrics"), ("rfe", "i821_rfe"), ("approved", "i821_approved"))
_I821D = (("filed", "i821d_filed"), ("biometrics", "i821d_biometrics"), ("rfe", "i821d_rfe"), ("approved", "i821d_approved"))
TRACKS = {"I-485": _I485, "I-765": _I485, "I-131": _I485, "I-485J": _I485, "I-140": _I140, "I-130": _I130,
          "N-400": _N400, "I-751": _I751, "I-821": _I821, "I-821D": _I821D}


def form_name(raw: object) -> str | None:
    """A form as USCIS names it ("I-485"), from either spelling ("i485" is what a timeline stores); None for one with no
    track."""
    name = re.sub(r"^([A-Z]+)-?(?=\d)", r"\1-", str(raw or "").strip().upper())
    return name if name in TRACKS else None


def _event(key: str, on: object, form: object, code: object, filed: object, **more) -> dict | None:
    """One event, or None when its day, form or code can't be read."""
    day, name = DATE.match(str(on or "")), form_name(form)
    word = str(code).strip().upper() if code else None
    if not day or (not name and form is not None) or (word and not rc.UPDATE_CODE.fullmatch(word)):
        return None
    return {"key": key, "on": day[0], "form": name, "code": word, "filed": filed, **{k: v for k, v in more.items() if v}}


def timeline_events(timelines: list[dict]) -> list[dict] | None:
    """The account updates people listed on the timelines they shared. None when no row carries the field (a Convex
    deployment older than the export's accountEvents), so the stored figures stay as they were."""
    if not any("accountEvents" in r for r in timelines):
        return None
    out = []
    for r in timelines:
        if r.get("category") == "asylum":
            continue  # these figures are the green card cases' alone
        for e in r.get("accountEvents") or []:
            form = form_name(e.get("form") or "I-485")
            if form in EVENT_FILED:  # the forms a shared timeline takes updates for
                out.append(_event(f"timeline:{r['id']}", e.get("on"), form, e.get("code"), r.get(EVENT_FILED[form])))
    return [e for e in out if e]


def sheet_events(rows: list[dict]) -> list[dict]:
    """The community sheets' columns, all about the I-485: each listed silent day, and the day of the FTA1 and FTA0 the
    person noted ("yes 2026-11-03"). One sheet means the first FTA0 and another the third, so an FTA0 day is `unnumbered`:
    a row and a count, never the first of its code."""
    out = []
    for r in rows:
        key, filed = f"{r['source']}:{r['row_no']}", r.get("receipt_date")
        try:
            silent = json.loads(r.get("silent_updates") or "[]")
        except ValueError:
            silent = []
        told = r.get("valid_as_of")
        out += [_event(key, d, "I-485", None, filed, told=told) for d in (silent if isinstance(silent, list) else [])]
        for column, code, more in (("fta1", "FTA1", {}), ("fta0", "FTA0", {"unnumbered": True})):
            if day := DATE.search(str(r.get(column) or "")):
                out.append(_event(key, day[0], "I-485", code, filed, told=told, **more))
    return [e for e in out if e]


def visastats_events(rows: list[dict]) -> list[dict]:
    """VisaStats' silent update days, on the I-140. A self-petition's filing day is its priority date."""
    out = []
    for r in rows:
        try:
            days = json.loads(r.get("silent_updates") or "[]")
        except ValueError:
            continue
        filed = r.get("priority_date") if (r.get("petition") or "").strip() in rs.SELF_PETITIONS else None
        told = r.get("updated") or r.get("created")
        out += [_event(f"visastats:{r['row_no']}", d, "I-140", None, filed, told=told)
                for d in (days if isinstance(days, list) else [])]
    return [e for e in out if e]


def post_events(rows: list[dict]) -> list[dict]:
    """What a post lists under `updates`: [{"on", "form", "code"}], stored as a list or as its JSON. A person's posts
    are keyed as the merge keys them, by their first; a form the post didn't say stays None until the case is known
    (person_rows)."""
    keys = {(r["source"], r["key"]): rs[0]["key"] for (_s, _p), rs in rc.person_order(rows).items() for r in rs}
    out = []
    for r in rows:
        listed = r.get("updates")
        if isinstance(listed, str):
            try:
                listed = json.loads(listed)
            except ValueError:
                continue
        key = f"{r['source']}:{keys.get((r['source'], r['key']), r['key'])}"
        out += [_event(key, e.get("on"), e.get("form"), e.get("code"), None, told=r.get("as_of"))
                for e in (listed if isinstance(listed, list) else []) if isinstance(e, dict)]
    return [e for e in out if e]


def app_events(rows: list[dict]) -> list[dict]:
    """The updates kept on saved cases, from accounts that agreed to count them (Convex's caseFigures.exportForMerge
    sends no one else's): counted, never a row."""
    return [e for r in rows for u in r.get("updates") or []
            if (e := _event(f"app:{r['id']}", u.get("on"), u.get("form"), u.get("code"), None))]


def events_of(sources: dict[str, list[dict]]) -> tuple[list[dict], bool]:
    """Every source's events as one list, and whether the timelines' were among them (an export older than the field
    sends none)."""
    shared = timeline_events(sources["timelines"]) if sources.get("timelines") else None
    return ([*(shared or []), *sheet_events(sources.get("sheets") or []),
             *visastats_events(sources.get("visastats") or []), *post_events(sources.get("posts") or []),
             *app_events(sources.get("app") or [])],
            shared is not None)


def events_by_person(events: list[dict], cases: list[dict]) -> list[dict]:
    """Each event keyed by the merged case its record joined, so a person seen in a sheet and in a shared timeline
    counts once, and marked `listed` when the search lists that case and the record the update came from is one it shows:
    a private timeline can sit in a listed case, and its updates are on no list."""
    owner = {f"{s['source']}:{s['key']}": (c, s) for c in cases for s in c["sources"]}
    said = lambda c, s: steps.listed(c) and s.get("shows", True) and s["source"] not in steps.OWN_SOURCES  # noqa: E731
    keyed = [{**e, "key": str(m[0]["id"]), "listed": said(*m)} if (m := owner.get(e["key"])) else e for e in events]
    # A day with a code on that form wasn't a silent one (a sheet often lists it in both columns). A code the search
    # doesn't list never takes a listed silent day off a list.
    coded = {(e["key"], e["on"], e["form"], bool(e.get("listed"))) for e in keyed if e.get("code")}
    return [e for e in keyed if e.get("code") or not {(e["key"], e.get("on"), e.get("form"), known)
                                                  for known in (True, bool(e.get("listed")))} & coded]


def _dated(case: dict, field: str) -> dt.date | None:
    """The day a case reached one step, by the figures' own rule: a day given in full, an approval only when approved,
    biometrics only when an appointment was held."""
    got = rs.spans([case], {"from": field, "to": field, "premium": None})
    return got[0][0] if got else None


def _known_through(case: dict, days: list[dt.date], today: dt.date) -> dt.date:
    """The newest day the case's record gives: its "valid as of", any step it dates, or an update."""
    given = [d for f in (*DATE_FIELDS, "as_of") if (d := rs._day(case.get(f)))]
    return max(d for d in (*given, *days) if d <= today)


def _with_forms(case: dict, events: list[dict]) -> list[dict]:
    """Events with a form each. One a post didn't name is on the case's own form when the case has filed exactly one,
    and is left out otherwise; a silent one beside a code of that day and form is that code."""
    filed = [f for f in ("I-485", "I-140", "I-130") if _dated(case, TRACKS[f][0][1])]
    named = [e if e["form"] else {**e, "form": filed[0]} for e in events if e["form"] or len(filed) == 1]
    coded = {(e["on"], e["form"]) for e in named if e["code"]}
    return [e for e in named if e["code"] or (e["on"], e["form"]) not in coded]


def _filed(case: dict, e: dict) -> dt.date | None:
    """The filing day an update counts from: the case's own for its form, else its source's."""
    return rs._day(case.get(TRACKS[e["form"]][0][1])) or rs._day(e["filed"])


def _could_be(case: dict, e: dict, on: dt.date) -> bool:
    """Whether an update's day is possible: from its case's filing day, never before UPDATES_FROM, to the day it was
    reported. Any other day is a priority date, a filing day or a typo listed as an update."""
    first = dt.date.fromisoformat(rc.UPDATES_FROM)
    told = DATE.match(str(e.get("told") or ""))
    return on >= max(_filed(case, e) or first, first) and (not told or on.isoformat() <= told[0])


def person_rows(case_id: str, case: dict, events: list[dict], today: dt.date, what: dict) -> list[dict]:
    """One person's updates as rows, oldest first: one silent update a day, one row a day for each form and code."""
    events = _with_forms(case, events)
    seen: dict[tuple, dict] = {}
    for e in sorted(events, key=lambda e: (e["on"], e["form"], e["code"] or "")):
        if (on := rs._day(e["on"])) and on <= today and _could_be(case, e, on):
            seen.setdefault((on,) if not e["code"] else (on, e["form"], e["code"]), {**e, "day": on})
    updates = sorted(seen.values(), key=lambda e: (e["day"], e["form"], e["code"] or ""))
    if not updates:
        return []
    known = _known_through(case, [e["day"] for e in updates], today)
    out = []
    for form in dict.fromkeys(e["form"] for e in updates):
        track = TRACKS[form]
        dates = [(name, d) for name, field in track if (d := _dated(case, field))]
        approved = next((d for name, d in dates if name == "approved"), None)
        decided = rs._day(case.get(track[-1][1]))
        own = [e for e in updates if e["form"] == form]
        # The stages this case has gone through: each dated step with a later dated one.
        passed = frozenset(name for name, d in dates if any(later > d for _, later in dates))
        days = sorted({e["day"] for e in own})
        coded = [e for e in own if e["code"]]
        for e in own:
            on, nth = e["day"], days.index(e["day"]) + 1
            filed = _filed(case, e)
            since = (on - filed).days if filed else None
            stage, step, next_day = None, None, None
            for name, d in dates:  # in track order, so the later step of one day is kept
                if d <= on and (stage is None or d >= stage[1]):
                    stage = (name, d)
                if d > on and name != "filed" and (next_day is None or d <= next_day):
                    step, next_day = name, d
            coded_next = next((c for c in coded if c["day"] > on), None)
            out.append({
                "row_id": f"{case_id}:{on.isoformat()}:{form}:{e['code'] or SILENT}", "case_id": case_id,
                "on_day": on.isoformat(), "form": form, "sort": CODE if e["code"] else SILENT, "code": e["code"], **what,
                "filed": filed.isoformat() if filed else None,
                "days_in": since if since is not None and 0 <= since <= rs.ACCOUNT_DAYS_MAX else None,
                "stage": stage[0] if stage else None, "nth": nth,
                "gap": (on - days[nth - 2]).days if nth > 1 else None,
                "next_step": step, "next_days": (next_day - on).days if next_day else None,
                "next_code": coded_next["code"] if coded_next else None,
                "next_code_days": (coded_next["day"] - on).days if coded_next else None,
                "to_approval": (approved - on).days if approved and approved >= on else None,
                # For the figures only: how many days after it the record can be followed (a decision ends a case, so one
                # decided is followed to today), and whether the case was already decided by its day.
                "followed": (today if decided else known) - on,
                "approved": approved, "ended": decided is not None and decided <= on, "passed": passed,
            })
    return sorted(out, key=lambda r: (r["on_day"], r["row_id"]))


def people(cases: list[dict], events: list[dict], today: dt.date) -> list[dict]:
    """Everyone with an update, from events keyed by merged case (events_by_person): {key, listed, rows, and the place a
    figure groups them by}. A person with any update the search lists counts by those alone and by the case's public
    dates; anyone else is counted by fives. A repeat of another case is that person again, and asylum stays out."""
    by_key: dict[str, list[dict]] = {}
    for e in events:
        by_key.setdefault(e["key"], []).append(e)
    out = []
    for case in cases:
        own = by_key.get(str(case["id"]))
        if not own or (case["adds_nothing"] and not case.get("lone")) or rs.case_basis(case["figures"]) == "asylum" or rs.case_basis(case) == "asylum":
            continue
        public = [e for e in own if e.get("listed")]
        listed = bool(public) and steps.listed(case)
        (values,) = rs.prepared([case if listed else case["figures"]])
        what = {"kind": rs.case_basis(values) or "unclear", "category_code": steps.category_of(values),
                "country": steps.country_of(values.get("chargeability")), "status_held": steps.held_words(values.get("nonimmigrant_status")),
                "office_name": steps.OFFICES.get(str(values.get("office") or "")), "center": values.get("center"),
                "post_name": steps.post_name(values.get("post")),
                "found_in": steps.found_in(steps.shown_sources(case)) if listed else None}
        rows = person_rows(str(case["id"]), values, public if listed else own, today, what)
        if rows:
            out.append({"key": str(case["id"]), "listed": listed, "rows": rows, "office": values.get("office"), **what})
    return out


def listed_rows(who: list[dict]) -> list[dict]:
    """The rows the table holds: the listed people's alone."""
    return [r for p in who if p["listed"] for r in p["rows"]]


def case_columns(rows: list[dict]) -> dict[str, dict]:
    """CASE_COLUMNS for each case that has a row."""
    out: dict[str, dict] = {}
    for r in rows:
        held = out.setdefault(r["case_id"], {"updates_n": 0, "silent_n": 0, "last_update": r["on_day"]})
        held["updates_n"] += 1
        held["silent_n"] += r["sort"] == SILENT
        held["last_update"] = max(held["last_update"], r["on_day"])
    return out


def write_updates(db, rows: list[dict]) -> int:
    """Bring the stored updates to this build, sending only the rows that changed."""
    return steps.write_rows(db, TABLE, COLUMNS, INTS, {"office": "office_name, on_day", "day": "on_day"}, rows)
