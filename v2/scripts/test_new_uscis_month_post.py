#!/usr/bin/env python3
"""The monthly USCIS post's generator swaps the month everywhere and types no figure. Run: python3 scripts/test_new_uscis_month_post.py"""
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import new_uscis_month_post as gen  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


text = gen.post_text("2026-11", "2026-12-20")
check("every part reads the new month", 'month="2026-11"' in text and 'month="2026-10"' not in text)
check("the title names the month", 'title: "What USCIS\'s report for November 2026 shows"' in text)
check("no October 2026 is left", "October 2026" not in text)
check("its own header path", "/images/content/heroes/blog/uscis-monthly-report-2026-11.webp" in text)
check("its own date", 'date: "2026-12-20"' in text)
body = text.split("---", 2)[2]
typed = [n for n in re.findall(r"\b\d{1,3}(?:,\d{3})+\b|\b\d+%", body)]
check("the post types no figure", typed == [], str(typed))
check("the slug", gen.slug_of("2027-01") == "uscis-monthly-report-2027-01")
check("October's observations don't carry over", "moved in two directions" not in text and "## What stands out in November 2026" in text,
      text[text.find("## What stands out"):text.find("## What stands out") + 200])
check("the forms explained do carry over", "## What each form is" in text)
prev = "line one\n"
check("the month before links forward", gen.link_forward(prev, "2026-11").endswith("(/blog/uscis-monthly-report-2026-11).\n"))
check("and only once", gen.link_forward(gen.link_forward(prev, "2026-11"), "2026-11").count("2026-11)") == 1)
print(f"\n{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
