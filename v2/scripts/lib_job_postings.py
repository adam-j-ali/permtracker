"""What a job posting says: visa sponsorship, and the state the job is in.

Both rules say nothing rather than guess. A wrong "yes" sends someone after a job they can't take, and a wrong state
hides one they could.
"""
from __future__ import annotations

import html
import re

# ---------------------------------------------------------------- the posting as sentences

BLOCK = re.compile(r"</?(?:p|li|div|h[1-6]|br|hr|ul|ol|tr|td|th|table|section|article|header|footer|dd|dt|blockquote|pre)\b[^>]*>", re.I)


def plain(text: str) -> str:
    """A posting's HTML or text, one line a block. Some systems escape their HTML twice."""
    for _ in range(3):
        once = html.unescape(text or "")
        if once == text:
            break
        text = once
    text = re.sub(r"<(script|style)\b.*?</\1>", " ", text or "", flags=re.I | re.S)
    text = re.sub(r"<[^>]+>", "", BLOCK.sub("\n", text))
    text = re.sub(r"[\u200b-\u200d\u2060\ufeff\u00ad]", "", text).translate({0x2018: "'", 0x2019: "'", 0x201C: '"', 0x201D: '"', 0xA0: " "})
    text = re.sub(r"\bU\.\s?S\.(?:\s?A\.?)?", "US", text)
    text = re.sub(r"\bH-?\s?1-?\s?B(?=\b|s\b)", "H-1B", text, flags=re.I)
    return re.sub(r"[^\S\n]+", " ", text)


def clauses(text: str) -> list[tuple[str, bool]]:
    """(clause, is a question) for each sentence, or part of one set off by a semicolon."""
    out = []
    for line in plain(text).split("\n"):
        for part in re.findall(r"[^.!?;]+(?:[.!?;](?!\s|$)[^.!?;]*)*[.!?;]*", line):
            words = part.strip(" \t*•·-–—|")
            if words:
                out.append((words, words.rstrip("\"') ").endswith("?")))
    return out


# ---------------------------------------------------------------- sponsorship

SPONSOR = re.compile(r"sponsor", re.I)
VISAS = re.compile(r"\bvisas?\b|immigration|green cards?|H-1B|\bOPT\b|work permit|(?:work|employment) authori[sz]|(?:authori[sz](?:ed|ation)|"
                   r"eligib(?:le|ility)|right|permitted) to work|eligible for employment|employment sponsorship|sponsorship for employment", re.I)
# Sponsorship of something else: an event, a licence, a clearance, a deal's executive.
OTHER = re.compile(r"\b(?:events?|conferences?|webinars?|trade ?shows?|executives?|exec|c-suite|stakeholders?|leadership|bin|bank|issuing|brands?|"
                   r"sports?|teams?|athletes?|partners?|partnerships?|clinical|trials?|studies|study|licen[cs]\w*|nmls|finra|series|export|clearances?|"
                   r"tuition|grants?|market(?:ing)?|advertis\w*|booths?|packages?|prospectus|revenue|programs?|projects?|society|communit(?:y|ies))\b", re.I)
SPONSORED = r"sponsor(?:ship|ed|ing|s)?\b"
NEGATED = r"(?:\bnot\b|n't\b|\bcannot\b|\bunable to\b|\bnever\b|\bno longer\b)"
SOON = r"(?:\s+(?:currently|presently|now|be|being|able to|in a position to|at this time|also|yet|going to|looking to))*"
GIVES = (r"(?:offer(?:ed|ing)?|provid(?:e|ed|ing)|support(?:ing)?|consider(?:ing)?|accept(?:ing)?|extend(?:ing)?|take over|transfer|facilitate|"
         r"eligible for|open to|available (?:for|with)|sponsor(?:ing)?|qualify for|have the ability to (?:offer|provide|sponsor))")
GAP = r"(?:(?!\b(?:but|however|though|although|if|unless|need to|require)\b)[^:]){0,90}?"
WHO = r"\b(?:candidates?|applicants?|individuals?|persons?|people|those|anyone|employees|(?:work )?authori[sz]ation|status|must|you)\b"

NO = [re.compile(p, re.I) for p in (
    # "we do not offer visa sponsorship", "this role is not eligible for sponsorship"
    rf"{NEGATED}{SOON}\s+{GIVES}\b(?<!sponsor)(?<!sponsoring){GAP}\b{SPONSORED}",
    # "we will not sponsor work visas", "unable to sponsor applicants"
    rf"{NEGATED}{SOON}\s+sponsor(?:ing)?\b(?=[^.]*(?:visa|H-1B|green card|immigration|work permit|authori[sz]|candidates?|applicants?|employees|individuals?|anyone))",
    # "visa sponsorship is not available", "sponsorship isn't provided for this role"
    rf"\b{SPONSORED}{GAP}(?:{NEGATED}{SOON}\s+(?:available|offered|provided|possible|supported|an option|included|considered|something we)|\bunavailable\b)",
    # "we can't consider candidates who will require sponsorship"
    rf"{NEGATED}{SOON}\s+(?:consider|accept|hire|employ|interview|proceed with|move forward with)(?:ing)?\b[^.]{{0,110}}?\b(?:require|requiring|need|needing)\b[^.]{{0,60}}?\b{SPONSORED}",
    # "no visa sponsorship", "no immigration sponsorship or transfer available"
    r"\bno\s+(?!longer|need|requirement|cost|limit|charge)(?:(?!need|requirement|cost|limit)[\w/,&'-]+\s+){0,6}sponsorship\b(?!\s+(?:fees?|costs?|needed|required))",
    # "Visa sponsorship: no", "Visa sponsorship available: not at this time"
    r"\bsponsorship\b[^:.]{0,40}[:\u2013\u2014-]\s*(?:no\b(?!\s+(?:limit|cost))|none\b|not\b(?! (?:only|limited|guarant))|n/a\b|unavailable\b)",
    r"\bineligible for\b[^.]{0,40}\bsponsorship\b",
    # "authorized to work in the US without sponsorship"
    rf"(?:authori[sz]\w*|eligib\w+|right|permitted|legally|able)\b[^.]{{0,140}}(?<!with or )\bwithout\b[^.]{{0,90}}?\b{SPONSORED}",
    # "candidates must not require sponsorship", "work authorization that does not require sponsorship"
    rf"{WHO}[^.]{{0,140}}?{NEGATED}(?:(?!\b(?:but|if|unless)\b)[^.]){{0,60}}?\b(?:require|requiring|need|needing)\b[^.]{{0,90}}?\b{SPONSORED}",
    # "applicants who require sponsorship will not be considered"
    rf"\b(?:requir|need)\w*\b[^.]{{0,60}}\b{SPONSORED}[^.]{{0,40}}?(?:{NEGATED}\s+(?:be\s+)?(?:considered|eligible|accepted|able to apply)|\bneed not apply)",
)]
# Words that make a refusal something less than one, or not a refusal at all.
HEDGED_NO = re.compile(
    r"guarant|obligat|every (?:role|candidate|position)|not all\b|all (?:roles|positions|candidates)|case[- ]by[- ]case|\bmay,? (?:be able|offer|provide|sponsor|consider|but|or may not)"
    r"|\bmight\b|discriminat|regardless|\bdenied\b|disqualif|penali[sz]|disadvantag|preferred|preference|priorit|typically|generally (?:do|does|not)|usually|normally"
    r"|\bmost (?:roles|positions|cases)|\b(?:some|certain|select|specific) (?:roles?|positions?|cases)|\b(?:new|initial|first-time|cap-subject) (?:H-1B|visa)"
    r"|with or without|whether or not|do and do not|not (?:just|only)|(?<!but )not limited|(?:roles?|positions?|jobs?) (?:does|do)(?: not|n't) require", re.I)
# "but can transfer one", "however, exceptions": the refusal isn't whole.
TAKEN_BACK = re.compile(r"\b(?:but(?! not limited)|however|unless|although|though)\b[^.]{0,90}\b(?:sponsor\w*|transfers?|H-1B|exceptions?)\b|\bexcept\b"
                        r"|\b(?:can|will|do|able to|happy to|open to|welcome|support)\b(?![^.]{0,12}\bnot\b)[^.]{0,40}\btransfer|\bexceptions?\b|case[- ]by[- ]case", re.I)

VISA_KIND = r"(?:visas?|immigration|green cards?|H-1B|OPT|work permits?|employment visas?)"
WILLING = (r"(?:\s+(?:do|does|will|can|is|are|also|gladly|happily|proudly|currently|fully|able to|willing to|happy to|glad to|proud to|pleased to|"
           r"open to|and|offers?|provides?|assistance with))*")
YES = [re.compile(p, re.I) for p in (
    # "H-1B and OPT sponsorship available", "Visa sponsorship is offered"
    rf"\b{VISA_KIND}(?:[\s,/&()+-]+(?:and|or|{VISA_KIND}|work|employment|petition|transfer))*\s+sponsorship\s*(?:is |are )?(?:also |currently |fully )?(?:available|offered|provided)\b",
    rf"\bsponsorship (?:for|of) (?:an? |your |the )?(?:H-1B|work|employment)?\s*{VISA_KIND}(?: [\w-]+){{0,3}} is (?:available|offered|provided)\b",
    r"\bvisa sponsorship\b[^:.]{0,20}:\s*(?:[\w-]+ ){0,2}?(?:yes|available|provided|offered)\b",
)]
OFFERS = (rf"{WILLING}\s+(?:(?:offer|provide)s?\b(?: \w+){{0,2}}? {VISA_KIND}[\w\s,/&()-]{{0,30}}sponsorship"
          rf"|sponsors?\b (?:\w+ ){{0,2}}?{VISA_KIND}|sponsors?\b (?:\w+ ){{0,3}}for (?:\w+ ){{0,2}}?{VISA_KIND})")
# Anything that ties a yes to a condition, a kind of role or a kind of person.
CONDITION = re.compile(
    r"\b(?:if|when|where|whether|may|might|could|would|should|subject to|depend\w*|case[- ]by[- ]case|eligible|qualif\w*|right (?:candidate|person|talent)\w*|exceptional|"
    r"outstanding|high[- ]performing|strong candidates?|some|certain|select|specific|only|except\w*|but|however|unless|although|though|limited|guarant\w*|"
    r"after|once|until|future|typically|generally|usually|normally|opportunit\w+|consider\w*|considerations?|considered|negotiable|discretion|case)\b"
    r"|(?-i:\bin (?:the )?(?!US\b|USA\b|United States|America\b|H-1B)[A-Z])|\bnot\b|n't\b|\bcannot\b|\bno\b|\bunable\b|\bfor (?!this|all|the (?:role|position|job)|our|you|every|H-1B|work|employment)", re.I)
THIS_JOB = re.compile(r"sponsorship is (?:available|offered|provided) for this (?:position|role|job)\b", re.I)
CONDITION_BEFORE = re.compile(r"\b(?:if|when|where|whether|may|might|could|would|should|unless|once|until|not|cannot|no|unable|only|except)\b|n't\b", re.I)
WALKED_BACK = re.compile(r"\b(?:however|but|unfortunately|not|only|except\w*|unless|limited|unable|cannot|ineligible|excluded|excludes|certain|select|exceptions?)\b|n't\b", re.I)

# It speaks of sponsoring, but doesn't settle it.
MAYBE = re.compile(r"\b(?:may|might|could)\b[^.]{0,40}\bsponsor|sponsorship\b[^.]{0,40}\b(?:may|might|could|consider\w*|opportunit\w+|eligible|case[- ]by[- ]case)"
                   r"|\bconsider\w*\b[^.]{0,30}\bsponsor|guarant\w*|obligat\w*|\bsponsor\w*[^.]{0,60}\b(?:eligible|qualif\w+|exceptional|right) (?:candidate|person|talent)", re.I)
# A line about one group of jobs says something only about those.
GROUPS = [(re.compile(said, re.I), re.compile(title, re.I)) for said, title in (
    (r"\bintern(?:s|ships?)?\b|\bco-?ops?\b", r"\bintern(?:s|ship)?\b|\bco-?op\b"),
    (r"\bfellow(?:s|ships?)?\b", r"\bfellow(?:s|ship)?\b"),
    (r"\bnew[- ]grad\w*|\buniversity grad\w*|\bearly[- ]career\b|\brecent grad\w*", r"\bgrad\w*|\buniversity\b|\bearly[- ]career\b|\bcampus\b"),
    (r"\bapprentice\w*|\btrainees?\b", r"\bapprentice\w*|\btrainee\b"),
    (r"\bcontractors?\b|\bcontract (?:roles?|positions?)", r"\bcontract\w*"),
)]
ASKED_OF_US = re.compile(r"\b(?:we|the company|our company|you guys)\b.{0,30}\bsponsor|\bsponsorship\b.{0,20}\b(?:available|offered|provided)\b|^\W*visa sponsorship\W*$|\boffer\b.{0,20}\bsponsorship", re.I)
CONTEXT = re.compile(r"\bthis (?:role|position|job|opening)\b", re.I)


def _own_yes(company: str) -> list[re.Pattern]:
    """An offer by "we", "the company" or the company by name: never by "you will provide" or a job's own duties."""
    first = re.split(r"[\s,.]+", company.strip())[0] if company else ""
    subject = r"(?:\bwe(?:'ll)?\b|\b(?:the|our) (?:company|firm|employer|organi[sz]ation)\b"
    if len(first) > 2 and first.lower() not in ("the", "our", "you", "team"):
        subject += rf"|(?-i:\b{re.escape(first)}\b)"
    subject += ")"
    return [re.compile(rf"{subject}(?P<offer>{OFFERS})", re.I),
            re.compile(rf"{subject}(?:(?!\b(?:you|someone|role|position|specialist|manager|team|who will)\b)[^.]){{0,90}}(?P<offer> and will{OFFERS})", re.I)]


def sponsorship(posting: str, title: str = "", company: str = "") -> str | None:
    """'yes', 'no' or None, from the posting's own sentences.

    A yes is the company offering a visa, with no condition on it. A no is a refusal for this job. A posting that says
    both, says it may, or says it of other jobs says nothing here.
    """
    own = _own_yes(company)
    parts = clauses(posting)
    said: set[str] = set()
    for i, (words, question) in enumerate(parts):
        if not SPONSOR.search(words) or (OTHER.search(words) and not VISAS.search(words)):
            continue
        after = parts[i + 1][0] if i + 1 < len(parts) else ""
        if question:
            answer = re.match(r"\W*(yes|no|not|unfortunately|currently not)\b", after, re.I)
            if answer and ASKED_OF_US.search(words):
                said.add("no" if answer[1].lower() != "yes" and not HEDGED_NO.search(after) else "unsure")
            continue
        group = next((g for g in GROUPS if g[0].search(words)), None)
        if group and not group[1].search(title) and not CONTEXT.search(words):
            continue  # said of interns, in a posting for something else
        refusal = next((m for p in NO if (m := p.search(words))), None)
        if refusal:
            hedged = HEDGED_NO.search(words) or TAKEN_BACK.search(words[refusal.end():]) or TAKEN_BACK.search(after)
            said.add("unsure" if hedged else "no")
            continue
        visas = VISAS.search(words)
        offer = next((m for p in YES if (m := p.search(words))), None)
        ours = None if offer else next((m for p in own if (m := p.search(words))), None)
        if visas and (offer or ours):
            at = offer.start() if offer else ours.start("offer")
            tied = CONDITION_BEFORE.search(words[:at]) or CONDITION.search(words[at:])
        elif THIS_JOB.search(words):
            tied = re.search(r"\b(?:if|may|might|not|only)\b", words, re.I)
        else:
            if visas and MAYBE.search(words):
                said.add("unsure")
            continue
        said.add("unsure" if tied or group or WALKED_BACK.search(after) else "yes")
    return said.pop() if len(said) == 1 and said <= {"yes", "no"} else None


# ---------------------------------------------------------------- the place

STATES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado", "CT": "Connecticut",
    "DE": "Delaware", "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois",
    "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland",
    "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska",
    "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina",
    "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "PR": "Puerto Rico", "RI": "Rhode Island",
    "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia",
    "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}
CODE_OF = {name.lower(): code for code, name in STATES.items()}
# Names that are a state and something else too, so they count only beside a city DOL's filings have in that state.
AMBIGUOUS = {"georgia", "washington"}
# Cities with no state written that can only be one place on an American employer's list.
CITIES = {
    "CA": "san francisco|san francisco bay|bay|san francisco bay area|sf bay area|bay area|sf|silicon valley|los angeles|san diego|palo alto|mountain view|menlo park|"
          "redwood city|sunnyvale|santa monica|south san francisco|sacramento",
    "NY": "new york city|nyc|manhattan|brooklyn", "WA": "seattle", "IL": "chicago", "MA": "boston", "CO": "denver", "GA": "atlanta",
    "TX": "austin|houston|dallas|fort worth|san antonio", "PA": "philadelphia|pittsburgh", "FL": "miami", "MI": "detroit", "MN": "minneapolis",
    "UT": "salt lake city", "NV": "las vegas", "TN": "nashville", "AZ": "phoenix", "NC": "charlotte|raleigh", "HI": "honolulu",
    "WI": "milwaukee", "IN": "indianapolis", "OH": "cincinnati", "LA": "new orleans",
    "DC": "washington dc|washington d.c.|washington, dc|washington, d.c.|d.c.|dc",
}
CITY_STATE = {city: code for code, names in CITIES.items() for city in names.split("|")}
US = re.compile(r"\b(?:United States(?: of America)?|USA?|U\.S\.A?\.?|America)(?=$|[^\w.])", re.I)
# The words round a place that aren't one.
FILLER = re.compile(r"\b(?:office hub|hub|offices?|hq|headquarters?|hybrid|remote|on-?site|in-?office|in-?person|flexible|distributed|virtual|anywhere|nationwide|"
                    r"greater|metro(?:politan)?(?: area)?|area|region|only|preferred|based|locations?|studios?|field|home|your|work from|n/a|multiple|various|"
                    r"or|and|within|the|in|us|usa|united states(?: of america)?)\b|\(|\)", re.I)
FOREIGN = re.compile(r"\b(?:" + "|".join((
    "Argentina|Armenia|Australia|Austria|Bahrain|Bangladesh|Belgium|Brazil|Bulgaria|Cambodia|Canada|Chile|China|Colombia|Costa Rica|Croatia|Cyprus|"
    "Czech(?:ia| Republic)|Denmark|Dominican Republic|Ecuador|Egypt|El Salvador|England|Estonia|Ethiopia|Finland|France|Germany|Ghana|Greece|Guatemala|"
    "Honduras|Hong Kong|Hungary|Iceland|India|Indonesia|Ireland|Israel|Italy|Japan|Jordan|Kazakhstan|Kenya|Korea|Kuwait|Latvia|Lebanon|Lithuania|"
    "Luxembourg|Malaysia|Malta|(?<!New )Mexico|Moldova|Morocco|Netherlands|New Zealand|Nicaragua|Nigeria|Norway|Oman|Pakistan|Panama|Paraguay|Peru|"
    "Philippines|Poland|Portugal|Qatar|Romania|Saudi Arabia|Scotland|Serbia|Singapore|Slovakia|Slovenia|South Africa|Spain|Sri Lanka|Sweden|Switzerland|"
    "Taiwan|Thailand|Tunisia|Turkey|T\u00fcrkiye|Uganda|Ukraine|United Arab Emirates|UAE|United Kingdom|UK|Uruguay|Venezuela|Vietnam|(?<!New South )Wales|"
    "EMEA|APAC|LATAM|Europe|Ontario|Quebec|Qu\u00e9bec|British Columbia|Alberta|Manitoba|Nova Scotia|New South Wales|Queensland|Karnataka|Maharashtra|Telangana|Tamil Nadu",
    # Cities these lists write alone.
    "Amsterdam|Bangalore|Bangkok|Barcelona|Beijing|Bengaluru|Berlin|Bogot[a\u00e1]|Brussels|Bucharest|Budapest|Buenos Aires|Calgary|Chennai|Copenhagen|"
    "Darmstadt|Dubai|European Union|Frankfurt|Gurgaon|Gurugram|Hyderabad|Islamabad|Istanbul|Jakarta|Karachi|King Abdullah Economic City|Krak[o\u00f3]w|Kuala Lumpur|Kyiv|Lahore|Lisbon|London|Madrid|Manila|Melbourne|Mexico City|Milano?|Montr[e\u00e9]al|"
    "Mumbai|Munich|New Delhi|Noida|Oslo|Ottawa|Paris|Prague|Pune|Riyadh|Santiago|S[a\u00e3]o Paulo|Seoul|Shanghai|Shenzhen|Sofia|Stockholm|Stuttgart|Sydney|"
    "Taipei|Tallinn|Tel Aviv|Tokyo|Toronto|Vancouver|Vienna|Vilnius|Warsaw|Yerevan|Zurich",
)) + r")\b", re.I)
PARTS = re.compile(r"\s*(?:[;\u2022|\n]|\s/\s|(?<=[a-z])/(?=[A-Z])|(?<!,)\s(?:or|Or|OR|and|And|AND|&)\s)\s*")


def _pieces(part: str) -> list[str]:
    out = []
    for piece in re.split(r"\s*(?:,|\(|\)|\s[-\u2013\u2014:]\s|(?<=[A-Z]{2})-(?=[A-Z])|(?<=mote)-|:)\s*", part):
        piece = re.sub(r"\s+\d{4,5}(?:-\d{4})?$", "", piece.strip())
        spaced = re.fullmatch(r"([A-Z][a-z.]+(?: [A-Z][a-z.]+){0,2}) ([A-Z]{2})", piece)  # "Berkeley CA"
        if spaced and spaced[2] in STATES:
            out += [spaced[1], spaced[2]]
        elif piece:
            out.append(piece)
    return out


def _state(piece: str) -> str | None:
    word = re.sub(r"\s+", " ", FILLER.sub(" ", piece)).strip(" .-").lower()
    word = re.sub(r"^(?:northern|southern|central|upstate|state of) | state$", "", word)
    if word in ("d.c", "d.c."):
        return "DC"
    return CODE_OF.get(word)


def pairs(place: str) -> set[tuple[str, str]]:
    """The (state, CITY) pairs in a place that have to be looked up before its state counts."""
    found = set()
    for part in PARTS.split(place or ""):
        bits = _pieces(part)
        for i in range(1, len(bits)):
            code, city = bits[i] if bits[i] in STATES else _state(bits[i]), _city(bits[i - 1])
            if code and city and not US.search(bits[i - 1]):
                found.add((code, city))
    return found


def _city(piece: str) -> str:
    """A city as DOL's files write it: "St. Louis" is ST LOUIS, "Chicago Area" is CHICAGO."""
    bare = re.sub(r"\b(?:hybrid|remote|office|hub|hq|on-?site|area|metro)\b|^.*:|(?<=\bSt)\.", " ", piece, flags=re.I)
    return re.sub(r"\s+", " ", bare).strip(" -.").upper()


def states_in(place: str, known: set[tuple[str, str]], us: bool = False) -> tuple[list[str], bool | None]:
    """The states a place names, and whether it's in the United States (None when it doesn't say).

    `known` is the subset of `pairs(place)` found in DOL's own filings: "Newark, CA" is, "Amsterdam, NH" isn't. `us` is
    the list's own field saying the job is in the United States.
    """
    states: list[str] = []
    american = us
    foreign = False
    for part in PARTS.split(place or ""):
        if not part.strip():
            continue
        coded = re.match(r"\W*US-([A-Z]{2})(?:-|\W*$)", part)  # "US-CA-Campbell-254"
        if coded and coded[1] in STATES:
            american = True
            states += [coded[1]] if coded[1] not in states else []
            continue
        named_us = bool(US.search(part))
        american |= named_us
        bits = _pieces(part)
        here: list[str] = []
        for i, bit in enumerate(bits):
            before = _city(bits[i - 1]) if i else ""
            if bit in STATES:  # a two-letter code is also a country's: it needs a city DOL has there, or the US after it
                follows = i + 1 < len(bits) and bool(US.search(bits[i + 1]))
                if (bit, before) in known or (before and not US.search(bits[i - 1]) and follows) or (us and before and not FOREIGN.search(part)):
                    here.append(bit)
                continue
            code = _state(bit)
            if code:
                nxt = bits[i + 1] if i + 1 < len(bits) else ""
                if (nxt in STATES or _state(nxt)) and ((nxt if nxt in STATES else _state(nxt)), _city(bit)) in known and nxt != code:
                    continue  # "California, MD" and "Washington, DC": the city, with its state after it
                if STATES[code].lower() not in AMBIGUOUS or (code, before) in known or (code == "GA" and (named_us or us)):
                    here.append(code)
                continue
            bare = re.sub(r"\s+", " ", FILLER.sub(" ", bit)).strip(" .-").lower()
            if (bare in CITY_STATE or bit.strip().lower() in CITY_STATE) and not any(b in STATES or _state(b) for b in bits[i + 1:i + 2]):
                here.append(CITY_STATE.get(bare) or CITY_STATE[bit.strip().lower()])
        if here and not (FOREIGN.search(part) and not named_us and not any((c, _city(b)) in known for c in here for b in bits)):
            states += [c for c in dict.fromkeys(here) if c not in states]
        elif FOREIGN.search(part) and not named_us:
            foreign = True
    if states:
        return states, True
    return [], True if american else (False if foreign else None)


ONLY_HOW = re.compile(r"^\W*(?:hybrid|remote|on-?site|in-?office|in-?person|flexible|distributed|n/?a|various|multiple(?: locations)?|\W)*\W*$", re.I)
REMOTE = re.compile(r"\bremote\b|\bwork from home\b|\bhome office\b|\bvirtual\b|\banywhere\b", re.I)
AMERICAN = {"us", "usa", "u.s.", "u.s.a", "u.s.a.", "united states", "united states of america", "united states (usa)", "america"}


def places(system: str, job: dict) -> tuple[str, list[tuple[str, bool, str]], bool | None, bool]:
    """(what to print, [(a place as written, whether the list says it's American, the list's own address for it, read
    only when the words name no state)], the list's own answer on the country, whether the job is remote)."""
    if system == "greenhouse":
        name = (job.get("location") or {}).get("name") or ""
        offices = [o.get("location") or "" for o in job.get("offices") or []]
        offices = [o for o in dict.fromkeys(offices) if o]
        if ONLY_HOW.match(name) and 0 < len(offices) <= 6:  # "Hybrid": the place is in the office
            return f"{'; '.join(offices)}{f' ({name.strip().lower()})' if name.strip(' /').lower() not in ('', 'n/a') else ''}", \
                [(o, False, "") for o in offices], None, bool(REMOTE.search(name))
        same = [o for o in offices if name.strip() and "," not in name and o.lower().startswith(name.strip().lower() + ",")]
        # "Dublin", in an office called "Ireland Locations"
        abroad = [o.get("name") or "" for o in job.get("offices") or [] if FOREIGN.search(o.get("name") or "")]
        us = False if abroad and len(abroad) == len(job.get("offices") or []) and "," not in name and not US.search(name) else None
        return name, [(name, False, same[0] if same else "")], us, bool(REMOTE.search(name))
    if system == "lever":
        cats = job.get("categories") or {}
        every = list(dict.fromkeys([cats.get("location") or "", *(cats.get("allLocations") or [])]))
        every = [e for e in every if e]
        country = (job.get("country") or "").upper()
        us = None if not country or len(every) > 1 else country == "US"
        remote = job.get("workplaceType") == "remote" or any(REMOTE.search(e) for e in every)
        return "; ".join(every), [(e, us is True, "") for e in every], us, remote
    listed = [{"location": job.get("location"), "address": job.get("address")}, *(job.get("secondaryLocations") or [])]
    out, answers = [], []
    for where in listed:
        text = (where.get("location") or "").strip()
        post = ((where.get("address") or {}).get("postalAddress") or {})
        country = (post.get("addressCountry") or "").strip().lower()
        us = None if not country else country in AMERICAN
        region, city = (post.get("addressRegion") or "").strip(), (post.get("addressLocality") or "").strip()
        # A remote job's address is the company's, so only its own words count.
        full = ", ".join(x for x in (city, region) if x) if us and region and not REMOTE.search(text) else ""
        out.append((text, us is True, full))
        answers.append(us)
    said = [a for a in answers if a is not None]
    return "; ".join(dict.fromkeys((w.get("location") or "").strip() for w in listed if w.get("location"))), out, \
        (True if any(said) else False if said and len(said) == len(answers) else None), \
        any(REMOTE.search((w.get("location") or "")) for w in listed)


# "Studio Coach - Topeka, KS" and "Analyst (Austin, TX)": the title's last words, after a dash or in brackets.
TITLE_PLACE = re.compile(r"(?:\s[-\u2013\u2014]\s|\()([^()]*,\s*[A-Z]{2})\)?\s*$")


def title_place(title: str) -> str:
    """The city and state a job's title ends with, or "". It counts only where DOL's filings know the pair: the last
    words of "Nurse - Nights, OR" are no place."""
    ends = TITLE_PLACE.search(title or "")
    return re.split(r"\s[-\u2013\u2014]\s", ends[1])[-1].strip() if ends else ""


def read_place(system: str, job: dict, known: set[tuple[str, str]], title: str = "") -> dict:
    """The place to print, the states it names, whether it's American (None when it doesn't say) and whether it's remote.
    A list that names no state for a job may name it in the job's title."""
    text, named, us, remote = places(system, job)
    states: list[str] = []
    answers = [us]
    for where, american, address in named:
        got, there = states_in(where, known, american)
        if not got and address:
            got, there = states_in(address, known, american)
        states += [c for c in got if c not in states]
        answers.append(there)
    if not states and not (False in answers and True not in answers):
        states = states_in(title_place(title), known)[0]
    if states or True in answers:
        us = True
    elif False in answers:
        us = False
    return {"place": text, "states": states, "us": us, "remote": bool(remote)}


def pairs_of(system: str, job: dict, title: str = "") -> set[tuple[str, str]]:
    return set().union(*(pairs(where) | pairs(address) for where, _, address in places(system, job)[1]), pairs(title_place(title)))
