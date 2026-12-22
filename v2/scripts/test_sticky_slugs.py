#!/usr/bin/env python3
"""Sticky entity slugs: a URL an entity holds is the URL it keeps.

    python3 scripts/test_sticky_slugs.py

Every scenario runs the planner twice with the volumes changed between
runs, because the defect this guards was a quarterly rebuild reassigning
`-2` and `-3` by volume order and swapping two firms' URLs.
"""
from __future__ import annotations

import pathlib
import sys
from collections import Counter

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_slugs import carry_vanished, plan_aliases, plan_sticky_slugs, with_aliases, with_unique_slugs  # noqa: E402
from db_migrate_public import identity_key, prior_maps  # noqa: E402
from lib_soc import canonical_soc, job_name, most_filed, official_titles  # noqa: E402

FAILURES: list[str] = []
CHECKS = 0


def check(name: str, got, want) -> None:
    global CHECKS
    CHECKS += 1
    if got == want:
        print(f"  ok   {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name}\n         got  {got!r}\n         want {want!r}")


def name_of(item: dict) -> str:
    return item["name"]


def by_volume(items: list[dict]) -> list[dict]:
    return sorted(items, key=lambda r: -r["total"])


def slugs(assigned) -> dict[str, str]:
    return {item["name"]: slug for slug, item in assigned}


def main() -> int:
    print("sticky slugs")
    q1 = [{"name": "Acme Inc", "total": 100}, {"name": "ACME, INC.", "total": 50},
          {"name": "Globex", "total": 30}]
    first, vanished = plan_sticky_slugs(by_volume(q1), name_of, prior={})
    check("first run with no prior: volume order, exactly as with_unique_slugs",
          slugs(first), {"Acme Inc": "acme-inc", "ACME, INC.": "acme-inc-2", "Globex": "globex"})
    check("control: with_unique_slugs agrees on a first run",
          {i["name"]: s for s, i in with_unique_slugs(by_volume(q1), name_of)}, slugs(first))
    check("nothing vanished on a first run", vanished, [])
    prior = slugs(first)

    # THE DEFECT: the second spelling out-files the first next quarter.
    q2 = [{"name": "Acme Inc", "total": 100}, {"name": "ACME, INC.", "total": 400},
          {"name": "Globex", "total": 30}]
    unsticky = {i["name"]: s for s, i in with_unique_slugs(by_volume(q2), name_of)}
    check("with_unique_slugs SWAPS the two URLs (the bug)",
          (unsticky["Acme Inc"], unsticky["ACME, INC."]), ("acme-inc-2", "acme-inc"))
    second, vanished = plan_sticky_slugs(by_volume(q2), name_of, prior)
    check("sticky: both keep their slugs despite the volume swap",
          (slugs(second)["Acme Inc"], slugs(second)["ACME, INC."]), ("acme-inc", "acme-inc-2"))
    check("sticky: assigned order follows the input (volume) order for ranking",
          [i["name"] for _, i in second], ["ACME, INC.", "Acme Inc", "Globex"])
    check("nothing vanished", vanished, [])

    # A newcomer whose base collides takes the next FREE suffix, and never a
    # reserved one even if its owner is gone this quarter.
    q3 = [{"name": "ACME, INC.", "total": 400}, {"name": "Acme-Inc", "total": 10},
          {"name": "Globex", "total": 30}]
    third, vanished = plan_sticky_slugs(by_volume(q3), name_of, prior)
    check("a newcomer sharing the base takes -3, not the absent owner's acme-inc",
          slugs(third)["Acme-Inc"], "acme-inc-3")
    check("the absent owner's slug is reported as vanished", vanished, ["acme-inc"])

    # A brand-new base gets the clean slug even when a prior suffix exists elsewhere.
    q4 = [{"name": "Initech", "total": 5}] + q2
    fourth, _ = plan_sticky_slugs(by_volume(q4), name_of, prior)
    check("a brand-new name gets its clean base", slugs(fourth)["Initech"], "initech")

    # Two occupations sharing a title under two SOC codes: keyed by code.
    occ = [{"title": "Managers, All Other", "code": "11-9199", "total": 500},
           {"title": "Managers, All Other", "code": "11-9198", "total": 200}]
    title = lambda r: r["title"]  # noqa: E731
    key = lambda r: f"{r['code']}|{r['title']}"  # noqa: E731
    first_occ, _ = plan_sticky_slugs(occ, title, {}, key_of=key)
    prior_occ = {key(i): s for s, i in first_occ}
    swapped = sorted(occ, key=lambda r: r["code"])          # the other code first
    again, vanished = plan_sticky_slugs(swapped, title, prior_occ, key_of=key)
    check("two codes under one title keep their slugs when their order flips",
          {i["code"]: s for s, i in again}, {"11-9199": "managers-all-other", "11-9198": "managers-all-other-2"})
    check("nothing vanished", vanished, [])
    by_title_only, _ = plan_sticky_slugs(swapped, title, {title(i): s for s, i in first_occ})
    check("control: keyed by title alone, the pair SWAPS (the occupation defect)",
          {i["code"]: s for s, i in by_title_only}, {"11-9198": "managers-all-other-2", "11-9199": "managers-all-other"})

    print("aliases for vanished slugs")
    prior_key = {"acme": "acme", "acme-2": "acme", "globex": "globex"}
    key_slug = {"acme": "acme-2", "globex": "globex"}   # busiest holder per merge key this run
    aliases, unresolved = plan_aliases(["acme"], prior_key, key_slug)
    check("a vanished spelling redirects to the busiest holder of its merge key",
          aliases, [("acme", "acme-2")])
    check("nothing unresolved", unresolved, [])
    aliases, unresolved = plan_aliases(["globex"], prior_key, {"acme": "acme-2"})
    check("an entity whose merge key is gone entirely is unresolved", (aliases, unresolved), ([], ["globex"]))
    aliases, unresolved = plan_aliases(["zzz-unknown"], prior_key, key_slug)
    check("a slug with no recorded key is unresolved, never guessed", (aliases, unresolved), ([], ["zzz-unknown"]))

    print("old pages are keyed by TODAY'S rule, so a rule change can't strand them")
    # "Amgen Incorporated" was stored under "amgen incorporated"; since Oct 5 2026
    # "incorporated" is a form word, so the rebuild files it under "amgen". Keyed by
    # the stored key, its page had nowhere to go and the whole load refused.
    rows = [("employer", "Amgen Incorporated", "amgen-incorporated", "amgen incorporated", None),
            ("employer", "AMGEN INC.", "amgen-inc", "amgen", None),
            ("occupation", "Software Developers", "software-developers", "15-1252.00|software developers", "15-1252")]
    p_slug, p_key = prior_maps(rows)
    check("an employer's prior key is recomputed from its name", p_key["employer"]["amgen-incorporated"], "amgen")
    check("an occupation's key is its SOC code alone, in the one spelling",
          p_key["occupation"]["software-developers"], "15-1252.00")
    check("prior slugs are found by name as before", p_slug["employer"]["AMGEN INC."], "amgen-inc")
    aliases, unresolved = plan_aliases(["amgen-incorporated"], p_key["employer"], {"amgen": "amgen-inc"})
    check("so the absorbed page redirects instead of blocking the load",
          (aliases, unresolved), ([("amgen-incorporated", "amgen-inc")], []))

    print("alias keys resolve to their canonical page")
    ks = with_aliases({"wal mart associates": "wal-mart-associates-inc"},
                      {"walmart associates": "wal mart associates", "ghost": "not here"})
    check("a variant key takes its canonical key's slug", ks.get("walmart associates"), "wal-mart-associates-inc")
    check("an alias whose canonical has no page adds nothing", "ghost" in ks, False)
    ks2 = with_aliases({"acme": "acme", "acme co": "acme-co"}, {"acme co": "acme"})
    check("a key that already has its own page keeps it", ks2["acme co"], "acme-co")
    # The merged entity takes its NAME from the busiest single spelling, whose key can be
    # the minority key of the group: "BigPanda Inc" names the page while "big panda" holds
    # more cases. Keyed only by the name's key, the old "Big Panda Inc" page (key "big
    # panda") had nowhere to go: 43 pages, and the Oct 5 2026 load refused.
    ks3 = with_aliases({"bigpanda": "bigpanda-inc"}, {"bigpanda": "big panda", "big panda inc": "big panda"})
    check("the canonical key reaches the page named by a minority spelling", ks3.get("big panda"), "bigpanda-inc")
    check("and so does every other spelling of the group", ks3.get("big panda inc"), "bigpanda-inc")

    # An entity whose cases left DOL's newest file keeps its page (Nov 20 2026: 88 employers, each one denied case DOL
    # dropped from FY2026 Q4, would have turned into 404s); a loss past 1% of a kind reads as a matching change and
    # still refuses.
    kept, refused = carry_vanished(["a", "b"], total_prior=1000)
    check("a small loss is kept", (kept, refused), (["a", "b"], []))
    kept, refused = carry_vanished([str(i) for i in range(11)], total_prior=1000)
    check("a loss past 1% refuses", (len(kept), len(refused)), (0, 11))

    # The page's name is its busiest single spelling, so a new quarter can rename it ("T AYTAC INSURANCE SERVICES PLLC"
    # to "T. Aytac Insurance Services, PLLC"). Keyed by the name alone, the renamed employer counted as new: its own
    # URL stayed reserved and it moved to "-2", the old URL redirecting (913 employers and 79 firms by Dec 7 2026;
    # Search Console listed 60 such sitemap URLs). The same merge key keeps the URL.
    print("a renamed entity keeps its URL when its merge key is the same")
    prior = {"T AYTAC INSURANCE SERVICES PLLC": "t-aytac-insurance-services-pllc", "ACME": "acme"}
    merge = {"t aytac insurance services": "t-aytac-insurance-services-pllc", "acme": "acme"}
    mk = lambda r: r["name"].lower().replace(".", "").replace(",", "").replace(" pllc", "")
    renamed = [{"name": "T. Aytac Insurance Services, PLLC", "total": 5}, {"name": "ACME", "total": 3}]
    got, vanished = plan_sticky_slugs(renamed, name_of, prior, merge_of=mk, prior_merge=merge)
    check("the renamed employer keeps its URL", got[0][0], "t-aytac-insurance-services-pllc")
    check("and nothing is left to redirect", vanished, [])
    both = [{"name": "T AYTAC INSURANCE SERVICES PLLC", "total": 1}, {"name": "T. Aytac Insurance Services, PLLC", "total": 9}]
    got, _ = plan_sticky_slugs(both, name_of, prior, merge_of=mk, prior_merge=merge)
    check("a URL's own holder keeps it when a second spelling appears beside it",
          dict((item["name"], slug) for slug, item in got)["T AYTAC INSURANCE SERVICES PLLC"], "t-aytac-insurance-services-pllc")
    other = [{"name": "Acme Labs", "total": 2}]
    got, _ = plan_sticky_slugs(other, name_of, prior, merge_of=mk, prior_merge=merge)
    check("another entity never takes a URL by its base", got[0][0], "acme-labs")

    print("one job, one code: DOL's two spellings are one, a specialty and a 2010-only code are their own")
    for printed, want in (("15-2011", "15-2011.00"), ("15-2011.00", "15-2011.00"), ("132011.01", "13-2011.01"),
                          ("15-2051.01", "15-2051.01"), ("15-1132", "15-1132.00"), ("15-2051.1", "15-2051.10"),
                          ("", ""), (None, ""), ("Accountant", "Accountant")):
        check(f"canonical_soc({printed!r})", canonical_soc(printed), want)
    check("a title that starts with its code loses it", job_name("132011.01, Accountants"), "Accountants")
    check("a title that names no job is no title", [job_name(t) for t in ("N/A", "n/a", " ", None)], ["", "", "", ""])
    check("a name is the spelling most filings used", most_filed(Counter({"BARBER": 2, "Barbers": 3})), "Barbers")
    titles = official_titles([("13-2011.00", "Accountants and Auditors")])
    check("a 2010-only code keeps its 2010 title", titles["15-1132.00"], "Software Developers, Applications")

    print("a merged pair keeps the busier page's address, whatever its two titles, and the other points to it")
    held = [("occupation", "Accountants and Auditors", "accountants-and-auditors", "x", "13-2011.00"),
            ("occupation", "Validation Engineer", "validation-engineer", "x", "17-2199"),
            ("occupation", "132011.01, Accountants", "132011-01-accountants", "x", "13-2011"),
            ("occupation", "Financial Accountants", "financial-accountants", "x", "13-2011.01"),
            ("occupation", "Engineers, All Other", "engineers-all-other", "x", "17-2199.00"),
            ("occupation", "Retired Job", "retired-job", "x", "99-1111.00"),
            ("occupation", "RETIRED JOB", "retired-job-2", "x", "99-1111")]        # busiest first, as the loader reads
    p_slug, p_key = prior_maps(held)
    code_key = lambda r: identity_key("occupation", r["title"], r["code"])  # noqa: E731
    now = [{"title": "Accountants and Auditors", "code": "13-2011.00"},
           {"title": "Engineers, All Other", "code": "17-2199.00"},
           {"title": "Accountants", "code": "13-2011.01"},
           {"title": "RETIRED JOB", "code": "88-1111.00"}]
    assigned, vanished = plan_sticky_slugs(now, lambda r: r["title"], p_slug["occupation"], key_of=code_key,
                                           retired={"retired-job-3"}, held=set(p_key["occupation"]))
    check("the busier page keeps its address, a specialty its own, and a new job takes no old address",
          [s for s, _ in assigned], ["accountants-and-auditors", "validation-engineer", "financial-accountants",
                                     "retired-job-4"])
    lost = sorted({r[2] for r in held} - {s for s, _ in assigned})
    check("a held address nobody keeps is always accounted for", vanished, lost)
    targets = {code_key(r): s for s, r in assigned}
    for ident, slug in p_slug["occupation"].items():
        targets.setdefault(ident, slug)
    aliases, unresolved = plan_aliases(lost, p_key["occupation"], targets)
    check("each other page points at the one that kept the job", sorted(aliases),
          [("132011-01-accountants", "accountants-and-auditors"), ("engineers-all-other", "validation-engineer"),
           ("retired-job-2", "retired-job")])
    check("a job with no filings left keeps one page", unresolved, ["retired-job"])

    print()
    print(f"{CHECKS} checks")
    if CHECKS < 12:
        print(f"FATAL: only {CHECKS} checks ran; the suite is truncated")
        return 1
    if FAILURES:
        print(f"{len(FAILURES)} failure(s): {', '.join(FAILURES)}")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
