"""The figure this site already holds for a new policy item, for the owner's morning report.

A new rule, notice, announcement or manual update is worth more with the count it touches beside it: how many are
waiting on the form it changes, how long the last ones took. `matches` takes the items first seen in the window and
returns one line for each that a stored figure answers, and nothing for the rest. A list in the report, never a push
or an email of its own.

A MATCH IS THE ITEM'S OWN WORDS. The title must name the form or the thing the figure counts (RULES). The abstract is
left out: a notice on one form lists a dozen others there. An old item loaded late isn't new, so its own day must be
recent too (RECENT_DAYS).
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import re

from lib_newsworthy import day_label

RECENT_DAYS = 10
SITE = "https://permtracker.app"
# Sources that never announce a policy: an embassy's own notice, and a court's rulings, one case at a time.
LEFT_OUT = frozenset({"embassies", "courtlistener", "courtlistener-dockets"})

# (the title's words, the form's lines counted together). The first rule that fits is the item's figure; a form's own
# number beats a word, so the numbers come first.
FORM_NUMBER = re.compile(r"\b(?:Form )?((?:I|N)-\d{2,3}[A-Z]?)\b")
FORM_WORDS: tuple[tuple[str, str], ...] = (
    (r"premium processing", "premium"),
    (r"(?<!foreign )labor certification|\bPERM\b|permanent employment certification", "perm"),
    (r"prevailing wage", "pwd"),
    (r"temporary protected status", "I-821"),
    (r"deferred action for childhood arrivals|\bDACA\b", "I-821D"),
    (r"special immigrant juvenile", "I-360"),
    (r"naturali[sz]ation(?!.*(?:ceremon|voter|revocation))", "N-400"),
    (r"certificates? of citizenship", "N-600"),
    (r"conditional (?:permanent )?residen", "I-751"),
    (r"permanent resident card", "I-90"),
    (r"employment authori[sz]ation|work permits?", "I-765"),
    (r"advance parole|travel documents?", "I-131"),
    (r"immigration judge|immigration court|removal proceedings", "court"),
    (r"affirmative asylum|\basylum (?:application|interview|referral|claim|fee)", "I-589"),
    (r"spousal petition|family-based (?:immigra|petition)", "I-130"),
    (r"adjustment of status|registration of lawful permanent residence", "I-485"),
    (r"immigrant investor|\bEB-5\b", "I-526E"),
)


def form_pages() -> set[str]:
    """The forms with a page of their own, by slug, from the site's own list."""
    text = (pathlib.Path(__file__).resolve().parent.parent / "src" / "lib" / "uscisForms.ts").read_text(encoding="utf-8")
    return set(re.findall(r'^\s+slug: "([a-z0-9-]+)"', text, re.M))


def subject_of(title: str, forms: set[str]) -> str | None:
    """What an item's title is about, as a figure's key; None when no stored figure answers it."""
    for m in FORM_NUMBER.finditer(title):
        if m.group(1).upper() in forms:
            return m.group(1).upper()
    return next((key for words, key in FORM_WORDS if re.search(words, title, re.I)), None)


def form_sentence(form: str, rows: list[dict], pages: set[str]) -> str | None:
    """A form's newest quarter, from USCIS's quarterly file: `rows` are its lines."""
    pending = [int(r["pending"]) for r in rows if r.get("pending") is not None]
    if not rows or len(pending) < len(rows) or sum(pending) == 0:
        return None
    when = f"FY{int(rows[0]['fy'])} Q{int(rows[0]['quarter'])}"
    medians = [float(r["median_months"]) for r in rows if r.get("median_months") is not None and float(r["median_months"]) > 0]
    took = f", and half of those decided took {medians[0]:g} months or less" if len(rows) == 1 and medians else ""
    return f"{sum(pending):,} {form}s were waiting at USCIS at the end of {when}{took}" + (
        f" ({SITE}/uscis-processing-times/{form.lower()})" if form.lower() in pages else "")


def matches(items: list[dict], figures: dict[str, str], today: str) -> list[str]:
    """One line an item that a figure answers, newest first; an item never twice."""
    floor = (dt.date.fromisoformat(today) - dt.timedelta(days=RECENT_DAYS)).isoformat()
    forms = {k for k in figures if re.match(r"^[IN]-\d", k)}
    out, seen = [], set()
    for i in sorted(items, key=lambda x: str(x.get("publication_date") or ""), reverse=True):
        title = " ".join(str(i.get("title") or "").split())
        if i.get("source") in LEFT_OUT or str(i.get("publication_date") or "") < floor or title.lower() in seen:
            continue
        figure = figures.get(subject_of(title, forms) or "")
        if not figure:
            continue
        seen.add(title.lower())
        out.append(f"Our figure for \"{title[:140]}\": {figure}.")
    return out


def read_figures(query) -> dict[str, str]:
    """Every figure an item can be answered with, from rows already stored. `query(sql, args)` returns dict rows."""
    out: dict[str, str] = {}
    by_form: dict[str, list[dict]] = {}
    for r in query("SELECT form, fy, quarter, pending, median_months FROM uscis_form_quarters WHERE (fy, quarter) = "
                   "(SELECT fy, quarter FROM uscis_form_quarters ORDER BY fy DESC, quarter DESC LIMIT 1)", []):
        by_form.setdefault(str(r["form"]).upper(), []).append(r)
    pages = form_pages()
    for form, rows in by_form.items():
        said = form_sentence(form, rows, pages) if re.match(r"^[IN]-\d", form) else None
        if said:
            out[form] = said
    docs = {str(r["key"]): json.loads(r["json"]) for r in query(
        "SELECT key, json FROM perm_docs WHERE key IN ('live_census', 'pwd_live_summary', 'eoir_courts', "
        "'uscis_sample_premium')", [])}
    census = docs.get("live_census") or {}
    waiting = sum(int(c.get("n") or 0) for c in census.get("matrix") or [] if not int(c.get("is_final") or 0))
    if waiting:
        out["perm"] = f"{waiting:,} PERM cases were waiting at DOL on {day_label(census.get('asOf'))} ({SITE}/perm-queue)"
    wages = int(((docs.get("pwd_live_summary") or {}).get("pendingByPrefix") or {}).get("P-100") or 0)
    if wages:
        out["pwd"] = f"{wages:,} PERM wage requests are waiting at DOL ({SITE}/tools/pwd-calculator)"
    courts = docs.get("eoir_courts") or {}
    pending = int((courts.get("national") or {}).get("pending") or 0)
    if pending:
        out["court"] = f"{pending:,} cases were waiting in the immigration courts on {day_label(courts.get('as_of'))} ({SITE}/immigration-courts)"
    timed = [f for f in (docs.get("uscis_sample_premium") or {}).get("forms") or []
             if (f.get("decided_in") or {}).get("days") and int(f["decided_in"].get("decided") or 0) >= 30]
    if timed:
        f = max(timed, key=lambda x: int(x["decided_in"]["decided"]))
        out["premium"] = (f"half of the premium {f['form']}s in our sample were decided within {f['decided_in']['days']} "
                          f"business days ({SITE}/uscis-processing-times/{str(f['form']).lower()}#premium-sample)")
    return out


def lines_for(db, since_ms: int, today: str) -> list[str]:
    from lib_db import query_dicts  # noqa: PLC0415
    from lib_policy_feed import HIDDEN  # noqa: PLC0415

    items = query_dicts(db, "SELECT title, publication_date, source FROM policy_notices WHERE first_seen_at >= ? "
                            f"AND superseded_by IS NULL AND status IS NOT '{HIDDEN}'", [since_ms], typed=True)
    return matches(items, read_figures(lambda q, a: query_dicts(db, q, a, typed=True)), today) if items else []
