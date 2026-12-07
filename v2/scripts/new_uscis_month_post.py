#!/usr/bin/env python3
"""Write the blog post for a month of USCIS's monthly report to Congress: content/blog/uscis-monthly-report-<month>.mdx.

Run once a month, after scripts/ingest_uscis_monthly_forms.py has loaded that month. The post types no figure: every
number is a `<UscisMonthNow />` part reading the report. It reuses the naturalization ceremony photo's record in
scripts/article-heroes.json for its header (make it with make_article_heroes.py and make_hero_crops.py), unless a
better photo for the month is recorded instead.

Usage:
    python3 scripts/new_uscis_month_post.py --month 2026-11 [--date 2026-12-20]
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December"]
ROOT = pathlib.Path(__file__).resolve().parent.parent
TEMPLATE_KEY = "blog/uscis-monthly-report-2026-10"


def words(month: str) -> str:
    return f"{MONTHS[int(month[5:7]) - 1]} {month[:4]}"


def slug_of(month: str) -> str:
    return f"uscis-monthly-report-{month}"


def post_text(month: str, date: str) -> str:
    """The post for `month`, from the October 2026 post with its month and date swapped (the parts read the month)."""
    base = (ROOT / "content" / "blog" / f"{slug_of('2026-10')}.mdx").read_text()
    text = base.replace('month="2026-10"', f'month="{month}"').replace("October 2026", words(month))
    text = text.replace(f"/{slug_of('2026-10')}.webp", f"/{slug_of(month)}.webp")
    return re.sub(r'^date: "[^"]*"$', f'date: "{date}"', text, count=1, flags=re.M)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--month", required=True, help="YYYY-MM")
    ap.add_argument("--date", default=None, help="the post's date, YYYY-MM-DD (default: today, Eastern)")
    a = ap.parse_args(argv)
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", a.month):
        sys.exit("--month is YYYY-MM")
    sys.path.insert(0, str(ROOT / "scripts"))
    from lib_days import today_et
    date = a.date or today_et().isoformat()
    out = ROOT / "content" / "blog" / f"{slug_of(a.month)}.mdx"
    if out.exists():
        sys.exit(f"{out.relative_to(ROOT)} exists already")
    out.write_text(post_text(a.month, date))
    heroes_path = ROOT / "scripts" / "article-heroes.json"
    heroes = json.loads(heroes_path.read_text())
    heroes.setdefault(f"blog/{slug_of(a.month)}", heroes[TEMPLATE_KEY])
    heroes_path.write_text(json.dumps(heroes, indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {out.relative_to(ROOT)}; header: make_article_heroes.py and make_hero_crops.py blog/{slug_of(a.month)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
