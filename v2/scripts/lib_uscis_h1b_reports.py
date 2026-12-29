"""USCIS's two yearly H-1B reports to Congress, read strictly.

"H-1B Petitions" counts petitions filed and approved by quarter, each report five fiscal years. "Characteristics of
H-1B Specialty Occupation Workers" describes the approved ones: the beneficiary's country of birth, age, education,
occupation and pay. Both are PDFs; the text comes from pdfplumber, one string with the pages joined.

Every table is checked against its own total (and the petitions rows against their quarters); a table that doesn't
add up raises H1bReportError, since a guessed number is worse than none. The reports' layout changed in FY2020 and
again in FY2025, and the reports of FY2015 and FY2016 are scans with no text, so they aren't read."""

from __future__ import annotations

import re

NUM = r"\d{1,3}(?:,\d{3})+|\d+"
TOKEN = rf"(?:{NUM})(?:\.\d+)?%?|\.\d+|-+"


def squash(text: str) -> str:
    return " ".join(text.split())


class H1bReportError(ValueError):
    """A table didn't read the way it must; the message says which."""


def _int(s: str) -> int:
    return 0 if set(s) == {"-"} else int(s.rstrip("%").replace(",", "").split(".")[0] or 0)


def clean(text: str) -> str:
    """The typing slips the old reports' text carries: page breaks, "H-lB" for "H-1B", two words run together, a
    thousands comma typed as a period ("124.326"; no share in these tables has three decimals), and a number split
    after its comma ("91 ,962", "97,41 8"; no whole figure ends in a comma group of one or two digits)."""
    text = text.replace("\f", "").replace("H-lB", "H-1B").replace("H-1 B", "H-1B").replace("ofBeneficiary", "of Beneficiary")
    text = re.sub(r"(?<![\d.,])(\d{1,3})\.(\d{3})(?![\d.])", r"\1,\2", text)
    text = re.sub(r"(?<=\d) ?, ?(?=\d{3}(?![\d,]))", ",", text)
    # The FY2018 report's own slips: "51 .01", "O.Q3", "IO ------" and a stray middle dot in a run of dashes.
    text = text.replace("O.Q3", "0.03").replace("51 .01", "51.01").replace("·", "")
    text = re.sub(r"\bIO(?= -)", "10", text)
    text = re.sub(r"(?<=\d) (?=000(?![\d,]))", ",", text)
    return re.sub(r",(\d\d) (\d)(?!\d)|,(\d) (\d\d)(?!\d)", lambda m: "," + "".join(x for x in m.groups() if x), text)


def tidy(text: str) -> str:
    """The petitions reports also split the first digit off ("7 1,337"). Only for Table 1: in a table of small counts
    the same shape is two figures."""
    text = clean(text)
    return re.sub(r"(?<![\d,.])(\d) (\d,\d{3})(?!\d)", r"\1\2", text)


# --- the petitions report -------------------------------------------------
def parse_petitions(text: str) -> dict[int, dict]:
    """{fiscal year: {"filed": {"q": [...], "total": n}, "approved": {...}}} from Table 1. Its rows come as five
    years filed then five approved."""
    text = tidy(text)
    start = re.search(r"^Table 1[.:] Number ?of ?H-[1l]B Petitions Filed", text, re.M | re.I)
    if not start:
        raise H1bReportError("no Table 1")
    body = text[start.end():]
    end = re.search(r"^Table 2[.:] ", body, re.M)
    body = body[:end.start()] if end else body[:4000]
    rows = []
    for m in re.finditer(rf"(20\d\d)\*? +({NUM}) +({NUM}) +({NUM}) +({NUM}) +({NUM})\s*$", body, re.M):
        year, quarters, total = int(m.group(1)), [_int(m.group(i)) for i in range(2, 6)], _int(m.group(6))
        rows.append((year, quarters, total))
    years = sorted({y for y, _, _ in rows})
    if not years or len(rows) != 2 * len(years) or [r[0] for r in rows] != years * 2:
        raise H1bReportError(f"Table 1 rows aren't {years} filed then approved: {[r[0] for r in rows]}")
    out: dict[int, dict] = {y: {} for y in years}
    for name, half in (("filed", rows[: len(years)]), ("approved", rows[len(years):])):
        for year, quarters, total in half:
            if sum(quarters) != total:
                raise H1bReportError(f"FY{year} {name}: quarters add to {sum(quarters):,}, not {total:,}")
            out[year][name] = {"q": quarters, "total": total}
    return out


# --- the characteristics report -------------------------------------------
def _section(text: str, heading: str, number: str = r"\d+[A-Z]?") -> str:
    """One table, from its heading to the next table with another number. Repeated headings ("Continued") stay in."""
    found = [m for m in re.finditer(rf"^TABLE ({number})\b.{{0,8}}{heading}.*$", text, re.M | re.I)]
    if not found:
        raise H1bReportError(f"no table headed like '{heading}'")
    start = found[0]
    rest = text[start.end():]
    other = next((m for m in re.finditer(r"^Table (\d+[A-Za-z]?)\b[.:]", rest, re.M)
                  if m.group(1).lower() != start.group(1).lower()), None)
    return rest[: other.start()] if other else rest


def _data_rows(section: str, columns: int, wide: bool = False) -> list[tuple]:
    """Every line ending in `columns` figures, with the label words before them, the wrapped ones above and below.
    `wide` gives (label, figures, words above, words below) instead: every word since the row before and until the next,
    for labels wrapped over three lines."""
    lines = section.split("\n")
    pattern = re.compile(rf"^(.*?)((?:(?<=\s)|^)(?:{TOKEN})(?:\s+(?:{TOKEN})){{{columns - 1}}})\s*$")
    hits = []
    for i, line in enumerate(lines):
        m = pattern.match(line.strip())
        if m:
            hits.append((i, m.group(1).strip(), [_int(x) for x in m.group(2).split()]))
    out = []
    for n, (i, label, figures) in enumerate(hits):
        if not label:
            above = lines[i - 1].strip() if i and (not n or hits[n - 1][0] != i - 1) else ""
            below = lines[i + 1].strip() if i + 1 < len(lines) and (n + 1 == len(hits) or hits[n + 1][0] != i + 1) else ""
            label = squash(f"{above} {below}")
        if wide:
            start = hits[n - 1][0] + 1 if n else max(0, i - 4)
            stop = hits[n + 1][0] if n + 1 < len(hits) else i + 3
            out.append((label, figures, squash(" ".join([*lines[start:i], hits[n][1]])), squash(" ".join(lines[i + 1:stop]))))
        else:
            out.append((label, figures))
    return out


COUNTRY_NAMES = {"Korea, South": "South Korea",
                 "Korea, Republic of": "South Korea", "Korea, Republic Of": "South Korea", "South Korea": "South Korea"}
TOP_COUNTRIES = 20
NEAR = 0.002

EDUCATION = ("No bachelor's degree", "Bachelor's", "Master's", "Doctorate", "Professional", "Unknown")
AGES = ("Under 20", "20-24", "25-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59", "60-64", "65 and over",
        "Unknown")
# The major occupation groups, by a word only that group's name holds, checked in this order.
OCCUPATIONS = (
    ("Computer", "Computer-related"), ("Architecture", "Architecture, engineering and surveying"),
    ("Administrative", "Administrative specializations"), ("Education", "Education"),
    ("Medicine", "Medicine and health"), ("Mathematics", "Mathematics and physical sciences"),
    ("Life Sci", "Life sciences"), ("Managers", "Managers and officials"),
    ("Miscellaneous Professional", "Other professional, technical and managerial"),
    ("Social Sci", "Social sciences"), ("Unknown", "Unknown"), ("Law", "Law"), ("in Art", "Art"),
    ("Writing", "Writing"), ("Museum", "Museum, library and archival sciences"),
    ("Religion", "Religion and theology"), ("Entertainment", "Entertainment and recreation"),
    ("Fashion", "Fashion models"), ("Sale", "Sale promotion"), ("Miscellaneous", "Miscellaneous"),
)


def _name(label: str) -> str:
    plain = squash(label)
    if plain.isupper():
        plain = plain.title().replace(" And ", " and ")
    return "China" if plain.startswith("China") else COUNTRY_NAMES.get(plain, plain)


def _countries(section: str, columns: int, pick: int) -> tuple[int, list[list]]:
    """The total approved and the top countries: the figure at `pick` in each row is every beneficiary's."""
    rows = _data_rows(section, columns)
    total = next((f[pick] for label, f in rows if label.startswith("Total")), None)
    if total is None:
        raise H1bReportError("no Total row in the country table")
    named = [[_name(label), f[pick]] for label, f in rows
             if not re.match(r"(?i)total|other|unknown|place|country|all |fy |table|source", label)]
    top = named[:TOP_COUNTRIES]
    if len(top) < 10 or top[0][0] != "India" or [n for _, n in top] != sorted((n for _, n in top), reverse=True):
        raise H1bReportError(f"the country table's first rows don't read as a ranking: {top[:4]}")
    if sum(n for _, n in top) > total:
        raise H1bReportError("the top countries add up to more than the total")
    return total, top


def _near(figure: int, total: int) -> bool:
    """A table's own total: USCIS's tables of one year differ by a few petitions."""
    return abs(figure - total) <= total * NEAR


def _bands(section: str, columns: int, pick: int, names: tuple[str, ...], total: int, what: str) -> list[list]:
    """A table of fixed rows in a fixed order (ages, degrees): the first run of them after the table's
    all-beneficiaries total, checked to add up to it."""
    rows = _data_rows(section, columns)
    start = next((i for i, (_, f) in enumerate(rows) if _near(f[pick], total)), None)
    if start is None:
        raise H1bReportError(f"no {what} total near {total:,}")
    row_total = rows[start][1][pick]
    got = rows[start + 1: start + 1 + len(names) + 2]
    # The old reports print an "… known" row (the total less the unknown) before the bands.
    if got and re.search(r"(?i)known", got[0][0]) and not re.search(r"(?i)unknown", got[0][0]):
        got = got[1:]
    got = got[: len(names)]
    figures = [f[pick] for _, f in got]
    # The row found may be the old reports' "… known" one, which leaves the last band, unknown, out.
    if len(figures) != len(names) or row_total not in (sum(figures), sum(figures[:-1])) or not _near(sum(figures), total):
        raise H1bReportError(f"{what} rows add to {sum(figures):,}, not {total:,}")
    return [[n, v] for n, v in zip(names, figures)]


def _occupations(section: str, columns: int, pick: int, total: int) -> list[list]:
    rows = _data_rows(section, columns, wide=True)
    out: list[list] = []
    started = False
    for label, f, above, below in rows:
        if not started:
            started = _near(f[pick], total)
            total = f[pick] if started else total
            continue
        if re.search(r"(?i)occupation known|total", label):
            continue
        used = {x for x, _ in out}
        name = next((n for words in (above, below, f"{above} {below}") for key, n in OCCUPATIONS
                     if re.search(rf"(?i)\b{key}", words) and n not in used), None)
        if name is None:
            raise H1bReportError(f"an occupation row this doesn't know: '{above} / {below}'")
        out.append([name, f[pick]])
        if sum(v for _, v in out) >= total:
            break
    # Some years' tables leave a small row out or misprint one: they still have to come within the tables' own gap.
    if not _near(sum(v for _, v in out), total):
        raise H1bReportError(f"occupation rows add to {sum(v for _, v in out):,}, not {total:,}")
    return out


def _median(section: str, columns: int, pick: int, label_pattern: str) -> int:
    for label, f in _data_rows(section, columns):
        if re.match(label_pattern, label):
            return f[pick]
    raise H1bReportError("no all-occupations pay row")


def parse_characteristics(text: str, fy: int) -> dict:
    """{approved, country, age?, education, occupation, pay: {all, initial?, continuing?}} for one report's year."""
    text = clean(text)
    if fy >= 2025:
        total, country = _countries(_section(text, r"H-1B Petitions by Place of Birth"), 2, 0)
        education = _bands(_section(text, r"H-1B Petitions Approved by Level of Education"), 2, 0, EDUCATION, total, "education")
        occupation = _occupations(_section(text, r"H-1B Petitions Approved by Major Occupation"), 6, 4, total)
        pay = {key: _median(_section(text, "Annual Compensation", number), 5, 1, r"Total|All Occ")
               for key, number in (("all", "5a"), ("initial", "5b"), ("continuing", "5c"))}
        return {"approved": total, "country": country, "education": education, "occupation": occupation, "pay": pay}
    if fy >= 2020:
        total, country = _countries(_section(text, r"H-1B Petitions by Place of Birth"), 8, 6)
        age = _bands(_section(text, r"H-1B Petitions Approved by Age"), 8, 6, AGES, total, "age")
        education = _bands(_section(text, r"H-1B Petitions Approved by Level of Education"), 8, 6, EDUCATION, total, "education")
        occupation = _occupations(_section(text, r"H-1B Petitions Approved by Major Occupation"), 6, 4, total)
        pay = {key: _median(_section(text, "Annual Compensation", number), 5, 1, r"Total|All Occ")
               for key, number in (("all", "9a"), ("initial", "9b"), ("continuing", "9c"))}
        return {"approved": total, "country": country, "age": age, "education": education, "occupation": occupation, "pay": pay}
    return _old(text, fy)


def _old(text: str, fy: int) -> dict:
    """The FY2011 to FY2019 layout: country figures side by side for two years, the rest one year."""
    section = _section(text, r"H-1B Petitions Approved by (?:Country|Place) of Birth")
    header = re.search(r"FY ?(\d{4}) +FY ?(\d{4})", section)
    if not header:
        raise H1bReportError("no year columns in the country table")
    pick = 0 if int(header.group(1)) == fy else 1
    total, country = _countries(section, 6, pick)
    age = _bands(_section(text, r"H-1B Petitions Approved by Age"), 6, 0, AGES, total, "age")
    education = _bands(_section(text, r"H-1B Petitions Approved by Level of Education of"), 6, 0,
                       ("No high school diploma", "High school graduate", "Less than 1 year of college",
                        "1 or more years of college", "Associate's", "Bachelor's", "Master's", "Doctorate",
                        "Professional", "Unknown"), total, "education")
    below = sum(v for _, v in education[:5])
    education = [["No bachelor's degree", below], *education[5:]]
    occ_section = _section(text, r"H-1B Petitions Approved by Major Occupation")
    occupation = _occupations(occ_section, 6, pick, total)
    pay = {}
    for key, words in (("all", "All"), ("initial", "H-1B Beneficiaries for Initial"),
                       ("continuing", "H-1B Beneficiaries for Continuing")):
        heading = r"Annual Compensation.*All H-1B" if key == "all" else rf"Annual Compensation.*{words}"
        if key != "all" and not re.search(rf"^Table \d+.{{0,8}}{heading}", text, re.M | re.I):
            continue  # the FY2018 report prints the all-petitions table alone
        pay[key] = _median(_section(text, heading), 5, 2, r"Total")
    return {"approved": total, "country": country, "age": age, "education": education, "occupation": occupation, "pay": pay}
