#!/usr/bin/env python3
"""check_ai_answers.py: reading an answer's sources and whether this site is among them.

    python3 scripts/test_check_ai_answers.py   (exit 1 on any failure)
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_ai_answers as ca  # noqa: E402

failures: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        failures.append(what)


def answer(*chunks: dict) -> dict:
    return {"candidates": [{"content": {"parts": [{"text": "An answer."}]},
                            "groundingMetadata": {"groundingChunks": list(chunks)}}]}


def test_sources() -> None:
    # Google's grounding gives each source a redirect address and the site's domain as its title.
    got = ca.sources_of(answer(
        {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", "title": "permtracker.app"}},
        {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/def", "title": "www.dol.gov"}},
        {"web": {"uri": "https://flag.dol.gov/processingtimes", "title": "Processing Times"}},
        {"web": {"uri": "https://vertexaisearch.cloud.google.com/x", "title": "dol.gov"}},
        {"retrievedContext": {"uri": "gs://nothing"}},
    ))
    check(got == ["permtracker.app", "dol.gov", "flag.dol.gov"], f"domains from titles or addresses, once each, www off ({got})")
    check(ca.cited(got), "this site among them is a citation")
    check(not ca.cited(["dol.gov", "notpermtracker.app.example.com"]), "a lookalike domain isn't this site")
    check(ca.cited(["blog.permtracker.app"]), "a subdomain of this site counts")
    check(ca.sources_of({"candidates": [{}]}) == [] and ca.sources_of({}) == [], "an answer with no sources gives none")


def test_doc() -> None:
    rows = [
        {"q": "How long does PERM take?", "status": "ok", "cited": True, "sources": ["permtracker.app", "dol.gov"]},
        {"q": "How do I check my PERM case?", "status": "ok", "cited": False, "sources": ["dol.gov"]},
        {"q": "Which block is USCIS on?", "status": "error 429", "cited": False, "sources": []},
    ]
    doc = ca.make_doc(rows, day="2026-11-30", model="gemini-2.5-flash")
    check(doc["asked"] == 2 and doc["cited"] == 1, f"answered questions counted, a failed one apart ({doc})")
    check(doc["failed"] == 1 and doc["day"] == "2026-11-30", "the failed ask and the day are kept")
    check(ca.all_failed(rows) is False and ca.all_failed([rows[2]]) is True, "the run fails only when nothing answered")


def test_named_and_weeks() -> None:
    def says(text: str) -> bool:
        return ca.names_us({"candidates": [{"content": {"parts": [{"text": "x" * 600}, {"text": text}]}}]})
    check(says(" PERM Tracker shows it.") and says(" see permtracker.app") and not says(" Use a PERM tracker."),
          "an answer names us by our name or address anywhere in it, and not by the common words")
    row = {"q": "a", "status": "ok", "cited": True, "named": False}
    held = {"day": "2026-11-30", "asked": 9, "cited": 4}
    doc = ca.make_doc([row], day="2026-12-07", model="m", held=held)
    check(doc["weeks"] == [held, {"day": "2026-12-07", "asked": 1, "cited": 1, "named": 0}],
          f"the week before is kept, with no count of names it never made: {doc['weeks']}")
    again = ca.make_doc([row], day="2026-12-07", model="m", held=doc)
    check(again["weeks"] == doc["weeks"], "a second run on a day replaces that day")


def test_questions() -> None:
    check(len(ca.QUESTIONS) >= 8 and len(set(ca.QUESTIONS)) == len(ca.QUESTIONS), "a fixed set of distinct questions")
    check(not any("permtracker" in q.lower() for q in ca.QUESTIONS), "no question names this site (that would lead the answer)")


def test_first_model_with_search() -> None:
    """Dec 7 2026: Google stopped answering 2.5 Flash's search-grounded requests on the free tier (429 on every
    question) while 2.5 Flash-Lite kept its 500 a day. The check tries each model on the first question and keeps the
    first that answers, so a model losing its free search costs nothing; it names the model it used."""
    calls: list[str] = []

    def fake(answers: dict):
        def ask(question: str, key: str, model: str):
            calls.append(model)
            return answers.get(model, ("error 404", {}))
        return ask

    was = ca.ask
    try:
        ca.ask = fake({"gemini-2.5-flash": ("error 429", {}), "gemini-2.5-flash-lite": ("ok", answer())})
        model, first = ca.pick_model("q", "k")
        check(model == "gemini-2.5-flash-lite" and first[0] == "ok", f"the first model that answers is kept: {model}")
        check(calls == ["gemini-2.5-flash", "gemini-2.5-flash-lite"], f"in the list's order, stopping there: {calls}")
        calls.clear()
        ca.ask = fake({})
        model, first = ca.pick_model("q", "k")
        check(model is None and first[0].startswith("error") and calls == list(ca.MODELS),
              f"none answering: every model tried, the last error kept: {model} {first[0]} {calls}")
    finally:
        ca.ask = was


def test_others_and_figures() -> None:
    check(ca.others(["permtracker.app", "dol.gov", "blog.permtracker.app"]) == ["dol.gov"], "the other sites, ours left out")
    got = ca.figures_in("Form I-140 and ETA-9089 cases: 300 days, 7.8 months, 75,564 waiting, since May 1, 2024, in 4 steps.")
    check(got == ["300", "7.8", "75,564", "May 1, 2024"], f"figures, not form numbers or lone digits: {got}")
    resp = {"candidates": [{"groundingMetadata": {
        "groundingChunks": [{"web": {"uri": "https://x/redirect/1", "title": "permtracker.app"}},
                            {"web": {"uri": "https://x/redirect/2", "title": "dol.gov"}}],
        "groundingSupports": [{"segment": {"text": "DOL averages 300 days."}, "groundingChunkIndices": [0]},
                              {"segment": {"text": "DOL says 400 days."}, "groundingChunkIndices": [1]}]}}]}
    claims = ca.site_claims(resp)
    check(claims == [("https://x/redirect/1", "DOL averages 300 days.")], f"only the sentences resting on us: {claims}")
    check(ca.figure_check(claims, read=lambda u: "300 days") == "yes", "every figure on the page")
    check(ca.figure_check(claims, read=lambda u: "281 days") == "not on the page: 300", "a figure the page lacks is named")
    check(ca.figure_check(claims, read=lambda u: None) is None, "a page that can't be read judges nothing")
    check(ca.figure_check([], read=lambda u: "") is None, "nothing resting on us, nothing to check")


def test_pages_and_answer() -> None:
    resp = {"candidates": [{"content": {"parts": [{"text": "PERM takes\n\n" + "x" * 600}]}, "groundingMetadata": {
        "groundingChunks": [{"web": {"uri": "https://x/redirect/1", "title": "permtracker.app"}},
                            {"web": {"uri": "https://x/redirect/2", "title": "dol.gov"}}]}}]}
    check(ca.cited_paths(resp, find=lambda u: "/perm-queue") == ["/perm-queue"], "only this site's cited pages, as paths")
    got = ca.answer_start(resp)
    check(len(got) == 500 and got.startswith("PERM takes x"), f"the first 500 characters on one line: {got[:20]}")
    check(ca.answer_start({}) == "" and ca.cited_paths({}) == [], "an empty answer keeps nothing")


if __name__ == "__main__":
    for t in (test_sources, test_doc, test_questions, test_first_model_with_search, test_others_and_figures, test_named_and_weeks, test_pages_and_answer):
        t()
    print(f"{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
