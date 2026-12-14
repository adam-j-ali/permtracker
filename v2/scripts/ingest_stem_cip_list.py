#!/usr/bin/env python3
"""Load DHS's STEM Designated Degree Program List into scripts/data/stem_cip_list.json.

WHAT IT IS. The list of fields of study, by 2020 CIP code, that DHS counts as STEM
for the 24-month STEM OPT extension. 8 CFR 214.2(f)(10)(ii)(C)(2)(ii) says DHS keeps
it "on the Student and Exchange Visitor Program Web site at http://www.ice.gov/sevis",
and (iii) that the degree "must be contained within a category on the STEM
Designated Degree Program List" when the DSO recommends the extension. The cap-gap
and OPT page checks a typed CIP code against the copy this writes.

DISCOVERED, NEVER CONSTRUCTED. ICE's schools page (https://www.ice.gov/sevis/schools)
links the current list as "Current STEM list" and the older ones as "Archived";
the link that says "Current" is the one read. The PDF prints its own date ("Last
Updated: July 22, 2024" on the copy read Dec 14 2026), kept as `lastUpdated`.

WHOLE SERIES. The list designates four series "at the 2-digit CIP code level"
(14 engineering, 26 biological sciences, 27 mathematics, 40 physical sciences) and
says "Any new additions to those areas will automatically be included", so a code
in those series counts even if the PDF doesn't print it. Those four are read from
the PDF's own sentence, never typed here.

HOW A ROW IS READ. The table's titles wrap onto two lines with the code centred
between them, so a text dump puts half a title on the wrong row. Each title line
goes to the code whose vertical centre is nearest on its page; a line nearly as
close to two codes is a refusal. The list must hold 400 to 1,000 codes, each
`dd.dddd`, each once, each with a title, and its two-digit series column must match
the code.

Usage:
    python3 scripts/ingest_stem_cip_list.py            # discover, read, write the JSON
    python3 scripts/ingest_stem_cip_list.py --dry-run  # read and check, write nothing
    python3 scripts/ingest_stem_cip_list.py --local F  # read a downloaded PDF
"""
from __future__ import annotations

import argparse
import io
import json
import os
import pathlib
import re
import sys
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_gov_data import fetch, log  # noqa: E402
from lib_days import today_et  # noqa: E402 - the scripts folder is on the path

PAGE = "https://www.ice.gov/sevis/schools"
HOST = "https://www.ice.gov"
OUT = pathlib.Path(__file__).resolve().parent / "data" / "stem_cip_list.json"
CODE = re.compile(r"^\d{2}\.\d{4}$")
MIN_CODES, MAX_CODES = 400, 1000


class Refusal(Exception):
    """A list that must not be written, with the reason."""


def current_list_url(html: str) -> str:
    """The address the schools page links as the current STEM list."""
    found = []
    for href, text in re.findall(r'<a [^>]*href="([^"]+)"[^>]*>(.*?)</a>', html, re.S):
        words = re.sub(r"<[^>]+>|\s+", " ", text).strip().lower()
        if "current stem list" in words:
            found.append(href.replace("&amp;", "&"))
    if len(found) != 1:
        raise Refusal(f"expected one 'Current STEM list' link on {PAGE}, found {len(found)}")
    href = found[0]
    return href if href.startswith("http") else f"{HOST}{href}"


def last_updated(text: str) -> str:
    """The list's own date, "Last Updated: July 22, 2024", as YYYY-MM-DD."""
    m = re.search(r"Last Updated:\s*([A-Z][a-z]+ \d{1,2}, \d{4})", text, re.I)
    if not m:
        raise Refusal("the PDF prints no 'Last Updated' date")
    return datetime.strptime(m.group(1), "%B %d, %Y").strftime("%Y-%m-%d")


def whole_series(text: str) -> list[str]:
    """The two-digit series the list designates whole, from its own sentence about them."""
    flat = re.sub(r"\s+", " ", text)
    m = re.search(r"four primary CIP series at the 2-digit CIP code level:(.*?)Any new additions", flat)
    if not m:
        raise Refusal("the PDF no longer says which series it designates at the 2-digit level")
    series = re.findall(r"\((\d{2})\)", m.group(1))
    if len(series) != 4:
        raise Refusal(f"expected four whole series, read {series}")
    return series


def rows_from_pages(pages: list[dict]) -> list[dict]:
    """(code, title) rows from each page's words: each title line goes to the nearest code by vertical centre."""
    rows: list[dict] = []
    for page in pages:
        words = page["words"]
        codes = [w for w in words if CODE.match(w["text"])]
        if not codes:
            continue
        code_x1 = max(w["x1"] for w in codes)
        series_x1 = min(w["x0"] for w in codes)
        first_top = min(w["top"] for w in codes)
        last_bottom = max(w["bottom"] for w in codes)
        footer_top = min((w["top"] for w in words if w["text"] == "Last" and w["top"] > last_bottom), default=page["height"])
        centres = sorted(((w["top"] + w["bottom"]) / 2, w["text"]) for w in codes)
        for centre, code in centres:
            # The series column sits left of the code on the same line and must agree with it.
            beside = [w["text"] for w in words if w["x1"] <= series_x1 and abs((w["top"] + w["bottom"]) / 2 - centre) < 2]
            if beside != [code[:2]]:
                raise Refusal(f"{code}: its series column reads {beside}")
        titles: dict[str, list[str]] = {code: [] for _, code in centres}
        lines: dict[int, list[dict]] = {}
        for w in words:
            if w["x0"] > code_x1 + 5 and first_top - 2 <= w["top"] < footer_top:
                lines.setdefault(round(w["top"]), []).append(w)
        for _, ws in sorted(lines.items()):
            centre = (ws[0]["top"] + ws[0]["bottom"]) / 2
            near = sorted((abs(centre - c), code) for c, code in centres)
            if len(near) > 1 and near[1][0] - near[0][0] < 1:
                raise Refusal(f"'{' '.join(w['text'] for w in ws)}' sits as near {near[0][1]} as {near[1][1]}")
            titles[near[0][1]].append(" ".join(w["text"] for w in sorted(ws, key=lambda w: w["x0"])))
        rows.extend({"code": code, "title": " ".join(titles[code]).strip()} for _, code in centres)
    return rows


def check(rows: list[dict]) -> dict[str, str]:
    codes = [r["code"] for r in rows]
    if not MIN_CODES <= len(codes) <= MAX_CODES:
        raise Refusal(f"{len(codes)} codes, outside {MIN_CODES} to {MAX_CODES}")
    if len(set(codes)) != len(codes):
        raise Refusal("a code appears twice")
    untitled = [r["code"] for r in rows if not r["title"]]
    if untitled:
        raise Refusal(f"codes with no title: {untitled[:5]}")
    return {r["code"]: r["title"] for r in sorted(rows, key=lambda r: r["code"])}


def read_pdf(blob: bytes) -> tuple[str, list[dict]]:
    import pdfplumber  # imported here so the parser runs on words without a PDF library

    with pdfplumber.open(io.BytesIO(blob)) as pdf:
        text = "\n".join(p.extract_text() or "" for p in pdf.pages)
        pages = [{"words": p.extract_words(), "height": p.height} for p in pdf.pages]
    return text, pages


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--local", help="a downloaded copy of the list's PDF")
    args = ap.parse_args(argv)

    if args.local:
        url = "local file"
        blob = pathlib.Path(args.local).read_bytes()
    else:
        html = fetch(PAGE)
        url = current_list_url(html if isinstance(html, str) else html.decode("utf-8", "replace"))
        log(f"current list: {url}")
        blob = fetch(url)
        blob = blob if isinstance(blob, bytes) else blob.encode()
    try:
        text, pages = read_pdf(blob)
        codes = check(rows_from_pages(pages))
        doc = {
            "about": "DHS's STEM Designated Degree Program List: the 2020 CIP codes DHS counts as STEM for the 24-month "
            "STEM OPT extension, 8 CFR 214.2(f)(10)(ii)(C)(2). Written by scripts/ingest_stem_cip_list.py from the PDF "
            "ICE's schools page links as the current list; every code in a whole series counts, printed or not.",
            "page": PAGE,
            "file": url,
            "lastUpdated": last_updated(text),
            "read": today_et().isoformat(),
            "wholeSeries": whole_series(text),
            "codes": codes,
        }
    except Refusal as e:
        log(f"REFUSED: {e}")
        return 1
    log(f"{len(codes)} codes, list dated {doc['lastUpdated']}, whole series {', '.join(doc['wholeSeries'])}")
    if args.dry_run:
        return 0
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    log(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
