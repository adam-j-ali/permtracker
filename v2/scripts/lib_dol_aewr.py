"""DOL's H-2A adverse effect wage rates by state, read strictly from OFLC's own files.

Before October 2025 the rate was one hourly figure a state for field and livestock work, printed in PDF tables. From
October 2, 2025 DOL's interim rule sets two skill levels, for H-2A and for U.S. workers, printed in workbooks. A table
that doesn't name every state it should, or holds a figure that can't be an hourly rate, raises AewrError."""
from __future__ import annotations

import datetime as dt
import re

# 50 states, the District of Columbia, Guam, Puerto Rico and the Virgin Islands.
PLACES = 54
# Spellings the PDFs and workbooks print otherwise.
NAMES = {"Massachusets": "Massachusetts", "District Of Columbia": "District of Columbia"}


class AewrError(ValueError):
    """A table didn't read the way it must; the message says which."""


def squash(text: str) -> str:
    """Spaces collapsed, and the "ti" a PDF's ligature loses put back."""
    return " ".join((text or "").replace("\ufffd", "ti").split())


def _day(text: str, year: str) -> str:
    return dt.datetime.strptime(f"{text}, {year}", "%B %d, %Y").date().isoformat()


def period_of(title: str) -> tuple[str, str] | None:
    """The (first, last) day a link's words give, or None for a link that gives no period."""
    m = re.search(r"Effective (\w+ \d{1,2})(?:, (\d{4}))? (?:to|through) (\w+ \d{1,2}), (\d{4})", squash(title))
    return (_day(m.group(1), m.group(2) or m.group(4)), _day(m.group(3), m.group(4))) if m else None


def _checked(rates: dict[str, list[float]], what: str) -> dict[str, list[float]]:
    if len(rates) != PLACES:
        raise AewrError(f"{what}: {len(rates)} places, not {PLACES}")
    odd = [name for name, row in rates.items() if not all(5 < value < 60 for value in row)]
    if odd:
        raise AewrError(f"{what}: a figure that can't be an hourly rate for {odd[0]}")
    return dict(sorted(rates.items()))


def state_rates(rows: list[list], what: str = "the table") -> dict[str, list[float]]:
    """{state: [rate]} from a PDF table's rows: state, "$13.67", source, date, with empty cells between."""
    out: dict[str, list[float]] = {}
    split = False
    for row in rows:
        cells = [squash(c) for c in row if c and squash(c)]
        # "District of Columbia" wraps: its figure lands on a row of its own, between the two halves of its name.
        if split and cells and cells[0].startswith("$"):
            cells = ["District of Columbia", *cells]
        split = cells == ["District of"] or (split and not cells)
        if len(cells) >= 2 and re.fullmatch(r"\$\d+\.\d\d", cells[1]):
            out[NAMES.get(cells[0], cells[0])] = [float(cells[1][1:])]
    return _checked(out, what)


def skill_rates(rows: list[tuple], what: str = "the sheet") -> dict[str, list[float]]:
    """{state: [H-2A level I, H-2A level II, U.S. level I, U.S. level II]} from the workbook's statewide sheet, whose
    columns are code, state, U.S. I, U.S. II, H-2A I, H-2A II."""
    out: dict[str, list[float]] = {}
    for row in rows:
        if len(row) < 6 or not re.fullmatch(r"\d\d", str(row[0] or "")):
            continue
        us1, us2, h1, h2 = (row[2], row[3], row[4], row[5])
        if not all(isinstance(v, (int, float)) for v in (us1, us2, h1, h2)):
            raise AewrError(f"{what}: {row[1]} has a cell with no figure")
        name = squash(str(row[1]))
        out[NAMES.get(name, name)] = [round(float(v), 2) for v in (h1, h2, us1, us2)]
    return _checked(out, what)


def range_rates(text: str) -> list[dict]:
    """The one monthly rate for range herding, each with the day it took effect, as a file or the page words it."""
    found = {}
    plain = squash(text)
    for m in re.finditer(r"\$([\d,]+\.\d\d)/month in all States \(Effective (\w+ \d{1,2}), (\d{4})\)", plain):
        found[_day(m.group(2), m.group(3))] = float(m.group(1).replace(",", ""))
    for m in re.finditer(r"increasing to \$([\d,]+\.\d\d)/month, effective (\w+ \d{1,2}), (\d{4})", plain):
        found[_day(m.group(2), m.group(3))] = float(m.group(1).replace(",", ""))
    return [{"from": day, "monthly": found[day]} for day in sorted(found)]
