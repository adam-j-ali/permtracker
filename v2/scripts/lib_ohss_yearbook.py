"""Readers for the Office of Homeland Security Statistics yearbook workbooks and its state data file.

Each workbook function takes a sheet's rows as tuples of cell values, so the tests need no workbook. Figures are
rounded to the nearest 10 by the office; a cell it withheld or left empty is None."""
from __future__ import annotations

import csv
import io
import re

BROAD = ("Immediate relatives of U.S. citizens", "Family-sponsored preferences", "Employment-based preferences", "Diversity")


class OhssError(ValueError):
    """A table didn't read the way it must; the message says which."""


def name_of(cell: object) -> str:
    """A label without its footnote number."""
    return re.sub(r"(?<=[A-Za-z)\]])\d+$", "", str(cell).strip()).strip()


def number(cell: object) -> int | None:
    return int(cell) if isinstance(cell, (int, float)) else None


def _head(rows: list[tuple], label: str) -> int:
    for i, row in enumerate(rows):
        if row and str(row[0]).strip().startswith(label):
            return i
    raise OhssError(f"no '{label}' heading")


def countries(rows: list[tuple]) -> dict:
    """{years, total: [..], countries: [{name, values}]} from a by-country-of-birth table, newest year last."""
    at = _head(rows, "Region and country of birth")
    years = [int(y) for y in rows[at][1:] if y is not None]
    start = _head(rows, "COUNTRY")
    total: list | None = None
    out = []
    for row in rows[start + 1:]:
        if not row or row[0] is None:
            continue
        values = [number(v) for v in row[1:1 + len(years)]]
        if all(v is None for v in values):
            continue
        name = name_of(row[0])
        if name == "Total":
            total = values
        else:
            out.append({"name": name, "values": values})
    if total is None or len(out) < 150:
        raise OhssError(f"the country table has {len(out)} countries and {'a' if total else 'no'} total")
    for i, year in enumerate(years):
        parts = sum(c["values"][i] or 0 for c in out)
        if abs(parts - total[i]) > total[i] * 0.005:
            raise OhssError(f"FY{year}: the countries add to {parts:,}, the total is {total[i]:,}")
    return {"years": years, "total": total, "countries": out}


def classes(rows: list[tuple]) -> dict:
    """{years, total, classes: [{name, values}]} from the class of admission table's first block (every type)."""
    at = _head(rows, "Type and class of admission")
    years = [int(y) for y in rows[at][1:] if y is not None]
    found: dict[str, list] = {}
    for row in rows[at + 1:]:
        if not row or row[0] is None:
            continue
        name = name_of(row[0])
        if name in ("Total", *BROAD, "Refugees", "Asylees") and name not in found:
            found[name] = [number(v) for v in row[1:1 + len(years)]]
    missing = [n for n in ("Total", *BROAD, "Refugees", "Asylees") if n not in found]
    if missing:
        raise OhssError(f"the class table lacks {', '.join(missing)}")
    out = [{"name": n, "values": found[n]} for n in BROAD]
    out.append({"name": "Refugees and asylees",
                "values": [(r or 0) + (a or 0) for r, a in zip(found["Refugees"], found["Asylees"])]})
    out.append({"name": "Other", "values": [t - sum(c["values"][i] or 0 for c in out) for i, t in enumerate(found["Total"])]})
    if any(v < -100 for v in out[-1]["values"]):
        raise OhssError("the broad classes add to more than the total")
    return {"years": years, "total": found["Total"], "classes": out}


def classes_by_country(rows: list[tuple]) -> dict:
    """{names, countries: {country: [..]}} from the newest year's broad class by country of birth table."""
    at = _head(rows, "Region and country of birth")
    names = [name_of(c) for c in rows[at][2:] if c is not None]
    start = _head(rows, "COUNTRY")
    out = {}
    for row in rows[start + 1:]:
        if not row or row[0] is None or name_of(row[0]) == "Total":
            continue
        values = [number(v) for v in row[2:2 + len(names)]]
        if any(v is not None for v in values):
            out[name_of(row[0])] = values
    if len(names) != 6 or len(out) < 150:
        raise OhssError(f"the class by country table has {len(names)} classes and {len(out)} countries")
    return {"names": names, "countries": out}


def series(rows: list[tuple], column: int, width: int) -> dict[int, int]:
    """{fiscal year: figure} from a long table: `width` cells a block, blocks side by side, the year first and the
    figure `column` cells after it. A year may carry a footnote number after it."""
    out: dict[int, int] = {}
    for row in rows:
        for at in range(0, len(row), width):
            year = re.fullmatch(r"((?:18|19|20)\d\d)(?: \d)?", str(row[at]).strip()) if row[at] is not None else None
            figure = number(row[at + column]) if at + column < len(row) else None
            if year and figure is not None:
                out[int(year.group(1))] = figure
    years = sorted(out)
    if len(years) < 100 or years != list(range(years[0], years[-1] + 1)):
        raise OhssError(f"the yearly series has {len(years)} years with a gap or too few")
    return out


STATE_COLUMNS = {
    "greenCards": "Lawful Permanent Residents Total",
    "adjustments": "Adjustments Total",
    "newArrivals": "New Arrivals Total",
    "naturalizations": "Naturalizations Total",
    "refugees": "Refugees Total",
    "asylees": "Combined Asylees Total",
}


def states(text: str) -> list[dict]:
    """[{state, fy, greenCards, ...}] from the state data flat file."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    missing = [c for c in ("State", "Year", *STATE_COLUMNS.values()) if c not in (reader.fieldnames or [])]
    if missing:
        raise OhssError(f"the state file lacks {', '.join(missing)}")
    out = []
    for row in reader:
        figures = {k: int(float(row[c].replace(",", ""))) if row[c].strip() else None for k, c in STATE_COLUMNS.items()}
        out.append({"state": row["State"].strip(), "fy": int(row["Year"]), **figures})
    if len({r["state"] for r in out}) < 51:
        raise OhssError("the state file has under 51 states")
    return sorted(out, key=lambda r: (r["state"], r["fy"]))
