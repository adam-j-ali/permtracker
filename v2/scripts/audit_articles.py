"""Check the article set before any of it ships.

Written after 24 articles were generated in parallel by separate agents, which
is exactly the situation where a shared rule gets followed 23 times. Every
check here corresponds to something that would actually be wrong on the page:
a broken image, a false capability claim, a link to nothing, a house-style
violation the site gates elsewhere.

Prints its counts BEFORE its verdict, and carries a control, so a run that
silently scanned nothing cannot read as a pass.
"""
import json
import math
import pathlib
import re
import sys

ROOT = pathlib.Path(".")
GUIDES = ROOT / "content/guides"
SHOTS = ROOT / "public/images/content/shots"
REQUIRED = ["title", "description", "date", "author", "image", "imageAlt",
            "tags", "category", "seoTitle", "seoDescription", "published"]

# Claims that are false about this product, or that we never make.
# A claim is only a claim when it is ASSERTED. Three shapes are not:
#   "It isn't real time"        - the article denying it, which is what we want
#   "a month of real time"      - ordinary English, not a product claim
#   "you'll read that DOL only exposes decided records"  - debunking the myth
# The first run of this gate reported 8 findings and 6 were these. A detector
# that cannot tell an assertion from its denial punishes the careful writer.
NEGATED = r"(is ?n[o']t|are ?n[o']t|never|not\s+)\s*$"
DEBUNK = r"(you.ll read|widely|myth|isn.t (right|true)|that.s wrong|a lot of places|commonly said|often claimed)"

BANNED = [
    (r"\breal[- ]time\b", "says real-time; DOL data is refreshed daily"),
    (r"only (shows|exposes|returns)[^.]{0,40}decided", "repeats the false 'DOL hides pending PWD' claim"),
    (r"cannot be (tracked|looked up)[^.]{0,30}pending", "says pending cases cannot be tracked"),
    (r"\u2014", "em-dash (house style forbids it)"),
    (r"\bdive into\b|\btapestry\b|\btestament to\b|\bseamless\b|\belevate\b", "marketing filler"),
    (r"!(?!\[)(?![=~])", "exclamation mark"),
    (r"it.s worth noting|\brobust\b|\bunlock(s|ed|ing)?\b|\bleverag(e|es|ed|ing)\b", "filler the house style bans"),
    (r"\bturns? on (your|the|its|whether|how|which|what|nationality)\b(?! (email )?alerts?\b)", "'turns on' for 'depends on' (the Dec 20 2026 review)"),
]

# Article pictures: a photo first (the owner, Nov 2 2026). Every header comes from the photo headers
# (scripts/article-heroes.json writes /images/content/heroes/); a screenshot leads only when the screen itself is the
# point, listed here with its reason.
HERO_SCREENSHOTS: dict[str, str] = {}

# A link in and out (requirements row A10): every published article is linked from another article or page, and links
# to one of ours. A link is a path in a Markdown link or a quoted href, never an image path that contains the slug.
ARTICLE_LINK = re.compile(r"""[("'`]/(?:guides|blog)/([a-z0-9-]+)(?=[)"'`#?/])""")


def inbound_links(slugs: set) -> dict:
    """Each article's links in from any other article or source file."""
    found = {s: set() for s in slugs}
    others = list(ROOT.joinpath("content").rglob("*.mdx")) + [
        p for p in ROOT.joinpath("src").rglob("*") if p.suffix in (".ts", ".tsx", ".json") and p.is_file()]
    for p in others:
        for m in ARTICLE_LINK.finditer(p.read_text(errors="replace")):
            if m.group(1) in found and p.stem != m.group(1):
                found[m.group(1)].add(str(p))
    return found

# Statements that trip a rule and are TRUE, each with the reason it is allowed.
# Classified rather than suppressed: an entry here is a claim that the phrase is
# accurate in that context, not a request for the gate to look away. "Real time"
# applied to a chat reply or to browser-side validation IS real time; the rule
# exists for claims about how fresh DOL's data is.
ALLOWED = [
    ("getting-started.mdx", "regulation questions in real time",
     "the assistant does reply immediately; not a claim about DOL data"),
    ("ultimate-perm-guide-2026.mdx", "Real-time checks for common filing errors",
     "form validation in the browser is immediate; not about DOL data"),
    ("ultimate-perm-guide-2026.mdx", "documenting every step in real time",
     "advice to the reader about their own record-keeping"),
]

def allowed(rel, body, m):
    window = body[max(0, m.start() - 60):m.start() + 60]
    return any(f == rel and frag in window for f, frag, _ in ALLOWED)

def asserted(body, m):
    """True when the match is a claim rather than a denial or a debunking."""
    before = body[max(0, m.start() - 60):m.start()]
    sentence = body[max(0, m.start() - 220):m.end() + 60]
    if re.search(NEGATED, before, re.I):
        return False
    if re.search(DEBUNK, sentence, re.I):
        return False
    # "a month of real time passes" is time, not a product claim.
    if re.search(r"(month|year|week|day|hour)s?\s+of\s+$", before, re.I):
        return False
    if re.search(r"real[- ]time\s+passes", body[m.start():m.start() + 30], re.I):
        return False
    return True

TAG = re.compile(r"<[A-Za-z/][^<>]*>")
#: A drawn figure's own words, in its props; a picture's description, caption and credit aren't the article's text.
FIGURE_WORDS = re.compile(r'(?<!alt=)(?<!caption=)(?<!credit=)(?<!creditHref=)(?<!src=)"([^"]*\s[^"]*)"')


def word_count(body: str) -> int:
    """The words a reader reads: the text, and what the drawn figures say."""
    said = " ".join(w for tag in TAG.findall(body) for w in FIGURE_WORDS.findall(tag))
    return len(re.findall(r"\b\w+\b", f"{TAG.sub(' ', body)} {said}"))


# A drawn figure names its picture, and a name the drawings don't have fails the page's render. The names are read from
# the file that defines them.
PICTURES_SOURCE = ROOT / "src/lib/boldPictures.ts"
PICTURE_USE = re.compile(r"""\bpicture\s*[:=]\s*\{?\s*["']([^"']*)["']""")


def picture_names() -> set:
    block = re.search(r"export const BOLD_PICTURES = \{(.*?)^\} as const", PICTURES_SOURCE.read_text(), re.S | re.M)
    return set(re.findall(r"^  (\w+):", block.group(1), re.M)) if block else set()


def unknown_pictures(body: str, names: set) -> list:
    return sorted({n for n in PICTURE_USE.findall(body) if n not in names})


def frontmatter(text):
    if not text.startswith("---"):
        return None, text
    end = text.find("\n---", 3)
    if end == -1:
        return None, text
    fm = {}
    for line in text[3:end].splitlines():
        m = re.match(r"^(\w+):\s*(.*)$", line)
        if m:
            fm[m.group(1)] = m.group(2).strip().strip('"')
    return fm, text[end + 4:]

# ONE QUESTION, ONE PLACE. Each article, and each page in the question map and the page record, answers one question.
# Two that answer the same one compete for the same search and leave a reader choosing between them. A question is
# read from an article's title and search title, a page's line in scripts/data/question_map.json, and the question
# that opens a page's reason in scripts/data/page_routes.json; each clause counts on its own, and words are weighed
# by how rare they are across all of them. A pair at or over SAME_QUESTION fails unless scripts/data/question_pairs.json
# names it with its reason.
SAME_QUESTION = 0.5
PAIRS = "scripts/data/question_pairs.json"
_STOP = set("""a an and are as at be by can could did do does for from has have how i if in is it its me my of on or our s t
 that the their them there they this to was we what when where which who why will with would you your about after before
 between each every get gets means mean should than then so much many difference happen happens next""".split())
_SAME = {w: to for to, words in {
    "long": "wait waits waiting time times take takes timeline timelines processing",
    "sponsor": "sponsors sponsoring", "employer": "employers company companies", "approve": "approved approval",
    "certify": "certified certification", "deny": "denied denial denials", "file": "filing filed files",
    "wage": "salary pay wages", "fee": "cost fees price prices pricing", "check": "checking track tracking find look",
    "date": "dates", "deadline": "deadlines", "firm": "firms lawyers attorney attorneys", "case": "cases",
}.items() for w in words.split()}


def tokens(text: str) -> frozenset:
    text = text.lower()
    for phrase, one in (("green card", "greencard"), ("visa bulletin", "bulletin"), ("priority date", "prioritydate"),
                        ("prevailing wage", "pwd")):
        text = text.replace(phrase, one)
    out = set()
    for w in re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)*", text):
        if w in _STOP or re.fullmatch(r"20\d\d", w):
            continue
        w = _SAME.get(w, w)
        if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
            w = w[:-1]
        if w not in _STOP:
            out.add(w)
    return frozenset(out)


def clauses(texts: list) -> list:
    """Each title whole, and each of its clauses that still says something alone."""
    out = list(texts)
    for t in texts:
        parts = re.split(r"[:?]\s+|,\s+and\s+|,\s+(?=what|how)", t)
        out += [x for x in parts if len(parts) > 1 and len(tokens(x)) >= 2]
    return [(t, tokens(t)) for t in out]


def asked(files: list, drafts: set) -> list:
    """(kind, path, its questions) for every published article and every page that names its question."""
    items = []
    for f in files:
        if f.stem in drafts:
            continue
        fm, _ = frontmatter(f.read_text())
        items.append(("article", f"/{f.parent.name}/{f.stem}", [fm.get("title", ""), fm.get("seoTitle", "")]))
    for q in json.load(open("scripts/data/question_map.json"))["questions"]:
        items.append(("page", q["page"], [q["question"]]))
    for page, v in json.load(open("scripts/data/page_routes.json"))["added"].items():
        m = re.match(r"^([^.?]{8,}\?)", v["reason"])
        if m and not page.startswith("/embed") and "[" not in page:
            items.append(("page", page, [m.group(1)]))
    return items


def same_questions(items: list) -> dict:
    """{(path, path): (score, question, question)} for every pair that answers the same one."""
    items = [(kind, path, clauses(texts)) for kind, path, texts in items]
    seen: dict = {}
    total = 0
    for _, _, qs in items:
        for _, words in qs:
            total += 1
            for w in words:
                seen[w] = seen.get(w, 0) + 1
    weight = lambda w: math.log(total / seen.get(w, 1))
    found: dict = {}
    for i, (kind, path, qs) in enumerate(items):
        for kind2, path2, qs2 in items[i + 1:]:
            # Two pages are the question map's business; a page and its own section are one place.
            if kind == kind2 == "page" or path.split("#")[0] == path2.split("#")[0]:
                continue
            score, a, b = max(
                (sum(map(weight, x & y)) / (sum(map(weight, x | y)) or 1), s, t) for s, x in qs for t, y in qs2)
            key = tuple(sorted((path, path2)))
            if score >= SAME_QUESTION and score > found.get(key, (0,))[0]:
                found[key] = (score, a, b)
    return found


def question_problems(files: list, drafts: set) -> list:
    items = asked(files, drafts)
    allowed_pairs = {tuple(sorted((e["a"], e["b"]))): e for e in json.load(open(PAIRS))["pairs"]}
    found = same_questions(items)
    places = {path for _, path, _ in items}
    print(f"compared {len(items)} questions: {len(found)} pairs answer the same one, {len(allowed_pairs)} are named")
    problems = [(f"{a} and {b}", f"answer the same question ({score:.2f}): {x!r} / {y!r}. Give each its own job, "
                                 f"or name the pair in {PAIRS} with the reason")
                for (a, b), (score, x, y) in sorted(found.items()) if (a, b) not in allowed_pairs]
    problems += [(PAIRS, f"names a place that isn't there: {p}")
                 for e in allowed_pairs.values() for p in (e["a"], e["b"]) if p not in places]
    problems += [(PAIRS, f"no reason for {e['a']} and {e['b']}")
                 for e in allowed_pairs.values() if not e.get("reason", "").strip()]
    # Control: a question asked twice must be seen.
    twice = [("article", f"/control/{n}", ["How long does a planted control question take to answer?"]) for n in "ab"]
    print(f"control: a doubled question is {'seen (ok)' if same_questions(items + twice).get(('/control/a', '/control/b')) else 'MISSED (DETECTOR BROKEN)'}")
    return problems


# A GUIDE AND THE PAGE IT EXPLAINS LINK EACH OTHER (scripts/data/guide_pages.json names the page).
GUIDE_PAGES = "scripts/data/guide_pages.json"
APP = ROOT / "src/app/(site)/(public)"
IMPORTED = re.compile(r"""from ["'](@/(?:components|lib)/[^"']+|\.{1,2}/[^"']+)["']""")


def page_source(route: str) -> str:
    """A route's page file and what it imports directly: the text a link to its guide would be written in."""
    # A page file of the route's own name wins over a [param] one that would also match it.
    page = APP / route.lstrip("/") / "page.tsx"
    if not page.is_file():
        for page in APP.rglob("page.tsx"):
            shape = "/" + str(page.parent.relative_to(APP))
            if re.fullmatch(re.sub(r"\\\[[^/]+?\\\]", "[^/]+", re.escape(shape)), route):
                break
        else:
            return ""
    texts = [page.read_text()]
    for spec in IMPORTED.findall(texts[0]):
        base = ROOT / "src" / spec[2:] if spec.startswith("@/") else page.parent / spec
        for ext in (".tsx", ".ts"):
            if base.with_name(base.name + ext).is_file():
                texts.append(base.with_name(base.name + ext).read_text())
                break
    return "\n".join(texts)


def guide_link_problems(drafts: set) -> list:
    pages = json.load(open(GUIDE_PAGES))["pages"]
    guides = {p.stem: p.read_text() for p in sorted(GUIDES.glob("*.mdx")) if p.stem not in drafts}
    problems = [(GUIDE_PAGES, f"names a guide that isn't there: {g}") for g in pages if g not in guides]
    for slug, body in guides.items():
        page = pages.get(slug)
        if not page:
            problems.append((slug, f"name the page this guide explains in {GUIDE_PAGES}"))
            continue
        if not re.search(rf"""[("]{re.escape(page)}(?=[)"#?])""", body):
            problems.append((slug, f"doesn't link {page}, the page it explains"))
        source = page_source(page)
        if not source:
            problems.append((slug, f"explains {page}, which has no page file"))
        elif not (re.search(rf"""(/guides/|slug=["']|["']){re.escape(slug)}(?![a-z0-9-])""", source)
                  or re.search(rf"""<GuidesFor page=(["']{re.escape(page)}["']|\{{)""", source)):
            problems.append((slug, f"{page} doesn't link it back: add <GuidesFor page=\"{page}\" />"))
    return problems


def main():
    # Both content sections: six pieces moved guides -> blog on 2026-09-03, and
    # a gate that only knew one of them reported every cross-link as broken.
    files = sorted(GUIDES.glob("*.mdx")) + sorted((ROOT / "content/blog").glob("*.mdx"))
    shots = {p.stem for p in SHOTS.glob("*.webp")}
    # A draft (`published: false`) has no page, so a published article linking
    # to one links to a 404. Drafts may link to each other: they ship together.
    drafts = {p.stem for p in files if re.search(r"^published:\s*false\s*$", p.read_text().split("\n---", 1)[0], re.M)}
    slugs = {p.stem for p in files} - drafts
    # Every internal route the articles may link to, from the live sitemap list
    # plus the guide slugs themselves.
    routes = set(json.load(open("scripts/known-routes.json"))) if pathlib.Path("scripts/known-routes.json").exists() else set()
    # Real routes that are deliberately kept out of the sitemap (noindex).
    routes |= {"/signup", "/login", "/settings", "/dashboard", "/cases"}
    # Changelog posts are articles too (the corrections log among them).
    routes |= {f"/changelog/{p.stem}" for p in (ROOT / "content/changelog").glob("*.mdx")}
    # Pages of a dynamic family (an employer, an occupation, a bulletin month),
    # by the family's shape, from the templates page_dates.mjs lists. A link to
    # one that doesn't exist is caught on the rendered page by
    # audit_internal_links.py; here only the shape can be checked.
    families = [
        re.compile("^" + re.sub(r"\\\[[^/]+?\\\]", "[a-z0-9-]+", re.escape(t)) + "$")
        for t in json.load(open(ROOT / "src/lib/sitemap/page-dates.json"))
        if "[" in t and not t.startswith(("/cases", "/blog", "/guides", "/changelog"))
    ]

    inbound = inbound_links(slugs)
    pictures = picture_names()
    print(f"scanned {len(files)} articles, {len(shots)} screenshots available")
    print(f"{len(ALLOWED)} classified false positive(s), each with a stated reason")
    problems = []
    for f in files:
        text = f.read_text()
        fm, body = frontmatter(text)
        rel = f.name
        if fm is None:
            problems.append((rel, "no frontmatter")); continue
        for k in REQUIRED:
            if k not in fm:
                problems.append((rel, f"frontmatter missing {k}"))
        if len(fm.get("title", "")) > 65:
            problems.append((rel, f"title {len(fm['title'])} chars"))
        if len(fm.get("seoDescription", "")) > 155:
            problems.append((rel, f"seoDescription {len(fm['seoDescription'])} chars (limit 155)"))
        if len(fm.get("description", "")) > 155:
            problems.append((rel, f"description {len(fm['description'])} chars (limit 155, matching content-frontmatter.test.ts)"))

        # Every referenced screenshot must exist on disk.
        for src in re.findall(r'src="/images/content/shots/([\w-]+)\.webp"', text):
            if src not in shots:
                problems.append((rel, f"missing screenshot: {src}.webp"))
        hero = fm.get("image", "")
        if hero.startswith("/images/content/shots/"):
            stem = hero.rsplit("/", 1)[-1].removesuffix(".webp")
            if stem not in shots:
                problems.append((rel, f"missing hero image: {stem}.webp"))

        if f.stem not in drafts:
            if not hero.startswith("/images/content/heroes/") and f.stem not in HERO_SCREENSHOTS:
                problems.append((rel, f"header isn't a photo header ({hero or 'none'}): add it to scripts/article-heroes.json, "
                                      "or list a screenshot that is the point in HERO_SCREENSHOTS with its reason"))
            if not re.search(r"\]\((/[\w\-/#?=&.]*)\)", body):
                problems.append((rel, "links to nothing of ours: name the page or article that does the step"))
            # One closing box an article: the layout draws it, so the body ends on words and a link, never a second box.
            last = body.rfind("<ProductCTA")
            if last != -1 and not re.search(r"^## ", body[last:], re.M):
                problems.append((rel, "ends on a ProductCTA box over the layout's closing box: say it in a sentence with its link"))
            if not inbound.get(f.stem):
                problems.append((rel, "no other article or page links to it: add a sentence in the closest article"))

        # Internal links must point at a route or a guide that exists.
        for href in re.findall(r"\]\((/[\w\-/]*)\)", body):
            h = href.rstrip("/")
            if h.startswith("/guides/") or h.startswith("/blog/"):
                slug = h.rsplit("/", 1)[-1]
                if slug not in slugs and not (f.stem in drafts and slug in drafts):
                    problems.append((rel, f"link to missing article: {href}"))
            elif routes and h not in routes and not any(f.match(h) for f in families):
                problems.append((rel, f"link to unknown route: {href}"))

        for name in unknown_pictures(body, pictures):
            problems.append((rel, f"no picture named {name} in {PICTURES_SOURCE.name}: the page would fail to draw"))

        for pat, why in BANNED:
            for m in re.finditer(pat, body, re.I):
                if not asserted(body, m) or allowed(rel, body, m):
                    continue
                frag = body[max(0, m.start()-40):m.start()+40].replace("\n", " ")
                problems.append((rel, f"{why}: ...{frag.strip()}..."))

        # A guide that answers one question (tagged "situation") is done when the question is: the floor there catches a
        # stub, never a short answer.
        words = word_count(body)
        floor = 250 if '"situation"' in fm.get("tags", "") else 500
        if words < floor:
            problems.append((rel, f"only {words} words (floor {floor})"))

    # Control: the checker must be able to SEE a defect. Feed it one.
    probe = "---\ntitle: x\n---\nThis is a real-time test — with an em-dash!\n"
    fmp, bodyp = frontmatter(probe)
    seen = sum(1 for pat, _ in BANNED if re.search(pat, bodyp, re.I))
    print(f"control: a planted line trips {seen} of {len(BANNED)} rules "
          f"({'ok' if seen >= 3 else 'DETECTOR BROKEN'})")

    drawn = word_count('Two words <Fork ask="Which way back?" ways={[{ when: "Refile" }]} /><Shot alt="a dark page" />')
    print(f"control: a figure's words count and a picture's don't ({'ok' if drawn == 5 else 'COUNTER BROKEN'})")
    if seen < 3 or drawn != 5:
        problems.append(("the check itself", "a control above failed, so its other answers can't be trusted"))

    planted = '<StopsFigure stops={[{ picture: "no-such-picture" }, { picture: "folder" }]} /><Shot picture="month" />'
    caught = unknown_pictures(planted, pictures) == ["no-such-picture"]
    print(f"control: {len(pictures)} picture names read, and a planted unknown one is seen ({'ok' if caught else 'CHECK BROKEN'})")
    if not caught:
        problems.append(("the check itself", "the picture-name control failed"))

    problems += question_problems(files, drafts)
    problems += guide_link_problems(drafts)

    if problems:
        print(f"\n{len(problems)} problem(s):")
        for rel, p in problems:
            print(f"  {rel}: {p}")
        return 1
    print("\nall clear")
    return 0

if __name__ == "__main__":
    sys.exit(main())
