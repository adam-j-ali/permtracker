#!/usr/bin/env python3
"""Does an AI answer that searches the web cite this site for the questions people ask? (Batch 9, Nov 25 2026)

Once a week a fixed set of questions people ask about PERM, wage requests, the visa bulletin and USCIS waits goes to
Gemini with Grounding with Google Search, and each answer's sources (groundingMetadata.groundingChunks) are read: is
permtracker.app among them, and which sites are. It stands in for AI answers in general: Google's own grounded model is
the nearest thing to an AI Overview that an API answers. perm_docs['ai_answer_checks'] holds the newest week and the
morning report prints it. No question names the site, which would lead the answer.

Each row keeps the answer's first 500 characters and the paths of this site's pages it cites, for a read by eye.
It also keeps the other sites the answer cites, and, where the answer leans on this site, whether the figures in
those sentences are on the live page it cites ("yes", or the ones that aren't). A figure the answer rounded or worked
out reads as not on the page, so a "no" is a sentence to read, never a proven error. Other sites' names stay in the
stored row and this job's log, never on the site.

The key is read from the app's environment file by name and never printed. Grounded requests are free up to 500 a day
on the free tier (Google's pricing page, read Nov 25 2026); this asks twenty a week. It exits 1, so the alarm emails, only
when no question got an answer.

    python3 scripts/check_ai_answers.py [--dry-run] [--keys-file PATH]
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

SCRIPT = "check_ai_answers.py"
DOC_KEY = "ai_answer_checks"
# The models tried, in order, on the first question; the first that answers with its sources asks the rest. Search
# grounding is free only for the 2.5 Flash family (500 a day, shared; "Not available" free for Gemini 3 and newer,
# Google's pricing page read Dec 7 2026), and on Dec 7 Google refused 2.5 Flash's grounded requests (429) while
# 2.5 Flash-Lite answered.
MODELS = ("gemini-2.5-flash", "gemini-2.5-flash-lite")
SITE = "permtracker.app"
KEYS_FILE = "/srv/permtracker/app/env/production.env"
QUESTIONS = (
    "How long does PERM labor certification take right now?",
    "How do I check the status of my PERM case?",
    "How long is DOL taking to issue prevailing wage determinations?",
    "What does analyst review mean for a pending PERM application?",
    "Which companies sponsor the most green cards through PERM?",
    "Where is the EB-2 India cutoff date in the latest visa bulletin?",
    "How can I get an email when my PERM case status changes?",
    "What does a PERM case number starting with G-100 mean?",
    "Which receipt numbers is USCIS processing now for I-485 cases?",
    "How long does an I-140 take with premium processing?",
    # Since Dec 26 2026: which tracker people are pointed to, and the steps after PERM.
    "What is the best free PERM tracker?",
    "Is there a free app that follows a green card case from PERM to approval?",
    "What can an immigration attorney use for free to track PERM deadlines?",
    "How can I see how many PERM cases are ahead of mine?",
    "Which law firms file the most PERM applications?",
    "How long is the National Visa Center taking to review documents?",
    "Which US consulates have the longest wait for a visa interview?",
    "How often does USCIS send a request for evidence on an I-140?",
    "How long do asylum cases take in immigration court?",
    "Is there a free API for PERM and H-1B case data?",
)


def _domain(text: str) -> str:
    host = urllib.parse.urlparse(text).hostname if "://" in text else text
    host = (host or "").strip().lower().rstrip(".")
    return host[4:] if host.startswith("www.") else host


def sources_of(response: dict) -> list[str]:
    """The domains an answer cites, in order, once each. Google's grounding gives a redirect address and the site's
    domain as the title; where the address is the site's own, it names the site."""
    out: list[str] = []
    for cand in response.get("candidates") or []:
        for chunk in (cand.get("groundingMetadata") or {}).get("groundingChunks") or []:
            web = chunk.get("web") or {}
            uri, title = str(web.get("uri") or ""), str(web.get("title") or "")
            host = _domain(uri)
            name = host if host and "vertexaisearch" not in host else _domain(title)
            if name and "." in name and " " not in name and name not in out:
                out.append(name)
    return out


def cited(domains: list[str]) -> bool:
    return any(d == SITE or d.endswith("." + SITE) for d in domains)


def others(domains: list[str]) -> list[str]:
    """The cited sites that aren't this one."""
    return [d for d in domains if not (d == SITE or d.endswith("." + SITE))]


MONTHS = r"(?:January|February|March|April|May|June|July|August|September|October|November|December)"
# A dated month first (so "May 1, 2024" is one figure), then a number of two or more digits or with a decimal point.
FIGURE = re.compile(rf"{MONTHS}(?: \d{{1,2}},)? \d{{4}}|\d+\.\d+|\d{{1,3}}(?:,\d{{3}})+|\d{{2,}}")
# Form and case numbers are names, not figures: I-485, ETA-9089, G-100-24001.
NAMES = re.compile(r"\b[A-Z]{1,4}-\d+(?:-\d+)*\b")


def figures_in(text: str) -> list[str]:
    return list(dict.fromkeys(FIGURE.findall(NAMES.sub(" ", text))))


def site_claims(response: dict) -> list[tuple[str, str]]:
    """(source address, sentence) for each sentence of the answer that Google says rests on this site."""
    out: list[tuple[str, str]] = []
    for cand in response.get("candidates") or []:
        meta = cand.get("groundingMetadata") or {}
        chunks = meta.get("groundingChunks") or []
        for support in meta.get("groundingSupports") or []:
            text = str((support.get("segment") or {}).get("text") or "")
            for i in support.get("groundingChunkIndices") or []:
                web = (chunks[i].get("web") or {}) if 0 <= i < len(chunks) else {}
                uri, title = str(web.get("uri") or ""), str(web.get("title") or "")
                if text and uri and (cited([_domain(uri)]) or cited([_domain(title)])):
                    out.append((uri, text))
    return out


def answer_start(response: dict, limit: int = 500) -> str:
    """The first `limit` characters of the answer's words."""
    parts = ((response.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
    return " ".join("".join(str(p.get("text") or "") for p in parts).split())[:limit]


def site_sources(response: dict) -> list[str]:
    """The addresses of the sources that are this site, as the answer gives them (Google's redirect addresses)."""
    out: list[str] = []
    for cand in response.get("candidates") or []:
        for chunk in (cand.get("groundingMetadata") or {}).get("groundingChunks") or []:
            web = chunk.get("web") or {}
            uri, title = str(web.get("uri") or ""), str(web.get("title") or "")
            if uri and uri not in out and (cited([_domain(uri)]) or cited([_domain(title)])):
                out.append(uri)
    return out


def path_of(url: str) -> str | None:
    """The path `url` lands on when it lands on this site, else None."""
    req = urllib.request.Request(url, headers={"User-Agent": "permtracker-ai-answers/1"}, method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            final = r.geturl()
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    return (urllib.parse.urlparse(final).path or "/") if cited([_domain(final)]) else None


def cited_paths(response: dict, find=path_of) -> list[str]:
    """This site's pages the answer cites, once each."""
    return list(dict.fromkeys(p for p in map(find, site_sources(response)) if p))


def page_text(url: str) -> str | None:
    """The words of the page at `url` (redirects followed), or None when it isn't this site's or can't be read."""
    req = urllib.request.Request(url, headers={"User-Agent": "permtracker-ai-answers/1"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            if not cited([_domain(r.geturl())]):
                return None
            body = r.read().decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    body = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", body)
    return " ".join(html.unescape(re.sub(r"(?s)<[^>]+>", " ", body)).split())


def figure_check(claims: list[tuple[str, str]], read=page_text) -> str | None:
    """"yes" when every figure in the sentences resting on this site is on the page each cites, else the ones that
    aren't; None when there was nothing to check or no page could be read."""
    missing: list[str] = []
    checked = 0
    pages: dict[str, str | None] = {}
    for url, sentence in claims:
        figures = figures_in(sentence)
        if not figures:
            continue
        if url not in pages:
            pages[url] = read(url)
        page = pages[url]
        if page is None:
            continue
        checked += len(figures)
        missing += [f for f in figures if f not in page and f not in missing]
    if not checked:
        return None
    return "yes" if not missing else "not on the page: " + ", ".join(missing[:5])


def ask(question: str, key: str, model: str) -> tuple[str, dict]:
    body = json.dumps({"contents": [{"parts": [{"text": question}]}], "tools": [{"google_search": {}}]}).encode()
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        body, {"x-goog-api-key": key, "Content-Type": "application/json", "User-Agent": "permtracker-ai-answers/1"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return "ok", json.load(r)
    except urllib.error.HTTPError as e:
        return f"error {e.code}", {}
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
        return f"error {type(e).__name__}", {}


def pick_model(question: str, key: str) -> tuple[str | None, tuple[str, dict]]:
    """The first model in MODELS that answers `question` with search, and that answer; (None, the last error) when
    none does."""
    got: tuple[str, dict] = ("error none tried", {})
    for model in MODELS:
        got = ask(question, key, model)
        if got[0] == "ok":
            return model, got
    return None, got


def names_us(resp: dict) -> bool:
    """Whether the answer's own words name the site, linked or not. Capitals count: "a PERM tracker" is any tracker."""
    return re.search(r"PERM ?Tracker|[Pp]ermtracker", answer_start(resp, limit=100_000)) is not None


#: How many weeks' counts the doc keeps, this one last.
KEEP_WEEKS = 26


def make_doc(rows: list[dict], *, day: str, model: str, held: dict | None = None) -> dict:
    """The week's answers with its counts, and every week's counts so far. `named` is missing from a week checked before
    it was counted."""
    answered = [r for r in rows if r["status"] == "ok"]
    now = {"day": day, "asked": len(answered), "cited": sum(1 for r in answered if r["cited"]),
           "named": sum(1 for r in answered if r.get("named"))}
    held = held or {}
    weeks = held.get("weeks") or ([{k: held[k] for k in ("day", "asked", "cited")}] if held.get("day") else [])
    return {**now, "model": model, "failed": len(rows) - len(answered), "results": rows,
            "weeks": [*(w for w in weeks if w["day"] != day), now][-KEEP_WEEKS:]}


def all_failed(rows: list[dict]) -> bool:
    return not any(r["status"] == "ok" for r in rows)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="ask and print, write nothing")
    ap.add_argument("--keys-file", default=KEYS_FILE)
    args = ap.parse_args()
    started = time.time()
    from check_chat_models import read_keys  # noqa: PLC0415 - the one reader of the app's keys
    from lib_days import today_et  # noqa: PLC0415

    key = read_keys(args.keys_file).get("google", "")
    if not key:
        print("no Google key in the app's environment file")
        return _finish(None, "failed", "no Google key", started, args.dry_run)
    model, first = pick_model(QUESTIONS[0], key)
    if model is None:
        print(f"no model answered with its sources ({', '.join(MODELS)}): {first[0]}")
        return _finish(None, "failed", f"no question got an answer: no model in {', '.join(MODELS)} answered ({first[0]})",
                       started, args.dry_run)
    rows = []
    for i, q in enumerate(QUESTIONS):
        status, resp = first if i == 0 else ask(q, key, model)
        domains = sources_of(resp) if status == "ok" else []
        rows.append({"q": q, "status": status, "cited": cited(domains), "named": names_us(resp), "sources": domains[:8],
                     "others": others(domains)[:8], "figure": figure_check(site_claims(resp)),
                     "pages": cited_paths(resp)[:8], "answer": answer_start(resp)})
        time.sleep(2)
    doc = make_doc(rows, day=today_et().isoformat(), model=model)
    for r in rows:
        print(f"{r['q']} | others: {', '.join(r['others']) or '-'} | our figure: {r['figure'] or '-'}")
    print(f"{doc['cited']} of {doc['asked']} answers cite {SITE}" + (f"; {doc['failed']} failed" if doc["failed"] else ""))
    if all_failed(rows):
        return _finish(None, "failed", f"no question got an answer ({rows[0]['status']})", started, args.dry_run)
    return _finish(doc, "ok", f"{doc['cited']} of {doc['asked']} cite the site", started, args.dry_run)


def _finish(doc: dict | None, status: str, note: str, started: float, dry_run: bool) -> int:
    if dry_run:
        if doc:
            print(json.dumps(doc, indent=1))
        return 0 if status == "ok" else 1
    from lib_db import Database, read_doc, record_run, write_doc  # noqa: PLC0415

    db = Database()
    if doc:
        rows = doc["results"]
        write_doc(db, DOC_KEY, make_doc(rows, day=doc["day"], model=doc["model"], held=read_doc(db, DOC_KEY)))
    record_run(db, SCRIPT, status=status, note=note, started_at=started)
    return 0 if status == "ok" else 1


if __name__ == "__main__":
    sys.exit(main())
