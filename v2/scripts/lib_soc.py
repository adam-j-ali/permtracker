"""An occupation, as every loader keys and names it.

DOL prints one job two ways, `15-2011` (the older form, and the SOC's own spelling) and `15-2011.00` (O*NET's), and now
and then without its dash (`132011.01`). Keyed as printed, 472 jobs held two pages each with their filings, medians and
wage ladders split between them (Dec 22 2026). `canonical_soc` is the one spelling: O*NET's, `15-2011.00`. A specialty
(`.01` and up) is its own job. A code only the 2010 list held (`15-1132`) stays its own job too, spelled `15-1132.00`,
never moved to a 2018 code.

The dotted form is the one kept because five of every six stored rows already carry it.
"""
from __future__ import annotations

import json
import pathlib
import re
from collections import Counter

_SOC = re.compile(r"^(\d{2})-?(\d{4})(?:\.(\d{1,2}))?$")
# A title that starts with its own code: "132011.01, Accountants".
_CODE_LEAD = re.compile(r"^\d{2}-?\d{4}(?:\.\d{1,2})?\s*[,:-]?\s*")
_NO_NAME = re.compile(r"^\W*(n\s*/?\s*a|none|unknown)?\W*$", re.I)
CROSSWALK = pathlib.Path(__file__).resolve().parent / "data" / "soc_2010_to_2018.json"


def canonical_soc(code) -> str:
    """The one spelling of a SOC code. Anything that isn't one comes back as printed, cut to 10 characters."""
    raw = str(code or "").strip()
    m = _SOC.match(raw)
    if not m:
        return raw[:10]
    return f"{m.group(1)}-{m.group(2)}.{(m.group(3) or '').ljust(2, '0')}"


def job_name(printed) -> str:
    """An occupation title as a filing prints it, without a leading code; "" when it names no job ("N/A")."""
    s = _CODE_LEAD.sub("", " ".join(str(printed or "").split()))[:80].strip()
    return "" if _NO_NAME.match(s) else s


def most_filed(names: Counter) -> str:
    """The spelling most filings used; a tie goes to the alphabetically first, so a rebuild can't flip a name."""
    return min(names.items(), key=lambda kv: (-kv[1], kv[0]))[0] if names else ""


def crosswalk_titles() -> dict[str, str]:
    """BLS's titles for the 2010 codes its 2018 crosswalk names (scripts/data/soc_2010_to_2018.json):
    the name a code like 15-1132 had, which O*NET's current release no longer carries."""
    out: dict[str, str] = {}
    for preds in json.loads(CROSSWALK.read_text()).get("codes", {}).values():
        for p in preds:
            if p.get("code") and p.get("title"):
                out.setdefault(p["code"], p["title"])
    return out


def official_titles(onet_rows) -> dict[str, str]:
    """canonical code -> its official title: O*NET's current list (`onet_occupations` as (code, title)), then BLS's
    2010 titles for the codes that list dropped."""
    out = {canonical_soc(c): str(t) for c, t in onet_rows if c and t}
    for code, title in crosswalk_titles().items():
        out.setdefault(canonical_soc(code), title)
    return out


def named_pages_by_group(entities) -> dict[str, tuple[str, str]]:
    """Each SOC group's (`15-2051`) occupation page, as (slug, name), among (code, slug, name, total): the job's own
    page first, then its busiest specialty. O*NET splits a code into finer jobs (15-2051.01, Business Intelligence
    Analysts), and a page named "N/A" is nobody's."""
    best: dict[str, tuple[tuple[int, int], str, str]] = {}
    for code, slug, name, total in entities:
        c = canonical_soc(code)
        if not _SOC.match(c) or not slug or not job_name(name):
            continue
        rank = (1 if c.endswith(".00") else 0, int(total or 0))
        if c[:7] not in best or rank > best[c[:7]][0]:
            best[c[:7]] = (rank, str(slug), " ".join(str(name).split()))
    return {g: (slug, name) for g, (_, slug, name) in best.items()}


def pages_by_group(entities) -> dict[str, str]:
    """`named_pages_by_group`, the slugs alone."""
    return {g: slug for g, (slug, _) in named_pages_by_group(entities).items()}
