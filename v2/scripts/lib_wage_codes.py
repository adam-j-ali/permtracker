"""What DOL set for each job code employers suggested on a wage request, for /tools/wage-levels.

DOL's prevailing wage file prints both the code the employer suggested (SUGGESTED_SOC_CODE, eight digits with the
O*NET ending) and the one DOL set (PWD_SOC_CODE, always six). ingest_flag_disclosure.py feeds every row it reads to a
`Tally` and stores one document, so a page never counts the table. The document holds counts by code alone: no case
number, no employer, no firm.
"""
from __future__ import annotations

import re
import statistics
from collections import Counter, defaultdict

from lib_wage import comparable_wage

DOC_KEY = "wage_codes_set"

# A code needs this many requests before its record is shown.
CODE_MIN = 50
# The codes DOL set that get a line of their own: at most this many, each with at least this many requests.
SET_MAX = 5
SET_MIN = 10
# A wage difference: requests on each side of one state and level, and how many such pairs.
PAY_SIDE_MIN = 10
PAY_CELLS_MIN = 3
PAY_SOURCE = "OEWS (All Industries)"

# The columns the grouping needs beyond the ones a load keeps. They're read and counted, never stored on a case.
COLUMNS = {
    "suggested_soc": ["SUGGESTED_SOC_CODE"],
    "suggested_title": ["SUGGESTED_SOC_TITLE"],
    "wage_source": ["PWD_WAGE_SOURCE"],
}

_SUGGESTED = re.compile(r"\d{2}-\d{4}\.\d{2}")
_SET = re.compile(r"\d{2}-\d{4}")


def with_columns(cfg: dict) -> dict:
    """The wage-request program's column map with these columns carried on each row."""
    return {**cfg, "columns": {**cfg["columns"], **COLUMNS}, "carry": (*cfg.get("carry", ()), *COLUMNS)}


class Tally:
    """Counts one file's PERM wage requests by the code suggested."""

    def __init__(self) -> None:
        self.set_by: dict[str, Counter] = defaultdict(Counter)
        self.employers: dict[str, Counter] = defaultdict(Counter)
        self.titles: dict[str, Counter] = defaultdict(Counter)
        # Yearly wages by the code DOL set, then by (state, level).
        self.wages: dict[str, dict[tuple, list[float]]] = defaultdict(lambda: defaultdict(list))
        self.through = ""

    def see(self, r: dict) -> None:
        suggested, soc = r.get("suggested_soc") or "", r.get("soc_code") or ""
        if r.get("visa_class") != "PERM" or not _SUGGESTED.fullmatch(suggested) or not _SET.fullmatch(soc):
            return
        self.set_by[suggested][soc] += 1
        self.employers[suggested][r.get("employer_slug")] += 1
        for code, title in ((suggested, r.get("suggested_title")), (soc, r.get("soc_title"))):
            if title:
                self.titles[code][title] += 1
        self.through = max(self.through, r.get("decision_date") or "")
        wage = comparable_wage(r.get("wage"), r.get("wage_unit"))
        if wage and r.get("wage_source") == PAY_SOURCE and r.get("worksite_state") and r.get("wage_level"):
            self.wages[soc][r["worksite_state"], r["wage_level"]].append(wage)

    def _title(self, code: str) -> str:
        found = self.titles[code].most_common(1)
        return found[0][0] if found else ""

    def pay_difference(self, base: str, other: str) -> int | None:
        """How much more `other`'s wage is than `base`'s, in percent: the middle difference over every state and level
        where both have enough requests, each weighted by the smaller side. None when too few can be compared."""
        a, b = self.wages.get(base, {}), self.wages.get(other, {})
        found = sorted(
            (statistics.median(b[cell]) / statistics.median(a[cell]) - 1, min(len(a[cell]), len(b[cell])))
            for cell in a if len(a[cell]) >= PAY_SIDE_MIN and len(b.get(cell, ())) >= PAY_SIDE_MIN)
        if len(found) < PAY_CELLS_MIN:
            return None
        half, seen = sum(w for _, w in found) / 2, 0
        for difference, weight in found:
            seen += weight
            if seen >= half:
                return round(100 * difference)
        return None

    def to_doc(self, file: str, fiscal_year: int) -> dict:
        codes, under = {}, {}
        for code, counts in sorted(self.set_by.items()):
            n = sum(counts.values())
            if n < CODE_MIN:
                under[code] = n
                continue
            shown = [(soc, k) for soc, k in sorted(counts.items(), key=lambda x: (-x[1], x[0])) if k >= SET_MIN][:SET_MAX]
            lines = []
            for soc, k in shown:
                line = {"soc": soc, "title": self._title(soc), "n": k}
                pay = self.pay_difference(shown[0][0], soc) if lines else None
                if pay is not None:
                    line["pay"] = pay
                lines.append(line)
            codes[code] = {"title": self._title(code), "n": n, "kept": counts[code[:7]], "set": lines,
                           "other": n - sum(k for _, k in shown)}
            if max(self.employers[code].values()) > n / 2:
                codes[code]["oneEmployer"] = True
        return {
            "file": file, "fiscalYear": fiscal_year, "through": self.through or None, "floor": CODE_MIN,
            "requests": sum(sum(c.values()) for c in self.set_by.values()),
            "kept": sum(c[code[:7]] for code, c in self.set_by.items()),
            "codes": codes, "under": under,
        }


def replaces(held: dict | None, new: dict) -> bool:
    """Whether a new document takes the stored one's place: the same year's always, a later year's once it holds half
    as many requests (a year's first file covers one quarter), an earlier year's never."""
    if not held or held["fiscalYear"] == new["fiscalYear"]:
        return True
    return new["fiscalYear"] > held["fiscalYear"] and new["requests"] * 2 >= held["requests"]
