/**
 * WHO an entity is: the merge key that joins one real-world employer or law
 * firm across its printed spellings. DOL prints the name that went on the
 * form, so one practice arrives under dozens of spellings.
 *
 * It lives here so Convex's code can read it too: the withheld-names masker
 * (./withheldNames.ts) knows a withheld firm's older spelling by the same key
 * the site joins that spelling to its page by. `src/lib/entitySlug.ts`
 * re-exports both functions for the site.
 *
 * THE RULES ARE MIRRORED IN `scripts/entity_identity.py`. A key computed
 * differently in the writer than in the reader is a detail page that 404s
 * from its own index, so `src/lib/__tests__/entitySlug.test.ts` and
 * `scripts/test_entity_identity.py` assert both against ONE fixture file:
 * `src/lib/__fixtures__/entityIdentity.json`.
 */

import unjoined from "../../scripts/data/unjoined_trade_names.json";

/**
 * Words that say what KIND of thing something is rather than which one.
 * Stripping them is conservative: two names still only merge when every
 * remaining word is identical.
 */
const ENTITY_NOISE = new Set([
  "llp", "lllp", "llc", "inc", "pc", "plc", "pllc", "lp", "ltd", "corp",
  "corporation", "co", "company", "pa", "chartered", "and", "the",
  // The spelled-out forms of "ltd" and "inc" (Oct 5 2026). Without them "INFOSYS LIMITED"
  // (46,988 LCAs) sat on a page apart from "INFOSYS LTD.", whose PERM page showed 0 H-1B.
  "limited", "incorporated",
]);

/** Words that name nobody by themselves (`_GENERIC` in `scripts/entity_identity.py`). */
const GENERIC = new Set([
  "law", "laws", "office", "offices", "firm", "attorney", "attorneys", "associate", "associates", "group",
  "legal", "immigration", "partner", "partners", "at", "of", "practice", "consulting", "consultancy",
  "international", "global", "national", "america", "american", "us", "usa", "health", "healthcare",
  "medical", "technologies", "technology", "systems", "system", "services", "service", "solutions",
  "holdings", "enterprises", "enterprise", "management", "esq", "esquire", "pllc",
]);

/**
 * A merge key for one real-world entity across its printed spellings.
 *
 * The load-bearing step is the re-glue. Punctuation is shredded to spaces
 * first, so `P.C.` arrived as `p` + `c` and the noise list - which has
 * always contained "pc" - never saw it. `Jackson Lewis P.C.` and `Jackson
 * Lewis PC` were two firms with two pages and two ranks, and so were 604
 * other pairs. Gluing runs of consecutive single-letter tokens back into one
 * token before filtering fixes exactly that and nothing else: `l l c` ->
 * `llc` (dropped), `p a` -> `pa` (dropped), `a t t` -> `att` (kept, and
 * correct for AT&T).
 */
export function entityKey(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9 ]+/g, " ");
  const words = cleaned.split(/\s+/).filter(Boolean);
  const glued: string[] = [];
  for (let i = 0; i < words.length; ) {
    if (words[i]!.length === 1) {
      let j = i;
      while (j < words.length && words[j]!.length === 1) j += 1;
      glued.push(words.slice(i, j).join(""));
      i = j;
    } else {
      glued.push(words[i]!);
      i += 1;
    }
  }
  let kept = glued.filter((w) => !ENTITY_NOISE.has(w));
  // Rule E (scripts/entity_identity.py): a name printed twice keys as the name once (Nov 25 2026).
  const half = Math.floor(kept.length / 2);
  if (half >= 3 && kept.length % 2 === 0 && kept.slice(0, half).join(" ") === kept.slice(half).join(" ")) {
    kept = kept.slice(0, half);
  }
  return kept.length > 0 ? kept.join(" ") : cleaned.trim();
}

/**
 * The entities DOL's program files actually carry, plus numeric ones.
 * Python's `html.unescape` knows every HTML5 name; these are the ones a
 * printed employer name has been seen to hold, so the two agree on every
 * name the fixture pins.
 */
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
};

function decodeEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** "Acme Holdings d/b/a Acme Staffing": the legal name is the part before the trade name. */
const TRADE_WORDS = /[\s,(]+(?:d\s*\/\s*b\s*\/\s*a|d\.\s?b\.\s?a\.?|dba|doing business as|a\s*\/\s*k\s*\/\s*a|a\.k\.a\.?|aka)(?![a-z0-9])[\s:)]*/i;
const FORMS = String.raw`(?:inc|incorporated|llc|l\.l\.c|corp|corporation|co|company|ltd|limited|lp|llp|pllc|pc)\b`;
const US = String.raw`\s*\((?:US|USA|U\.S\.|U\.S\.A\.)\)`;
/* eslint-disable security/detect-non-literal-regexp -- built from this file's own words, never input */
const US_TAIL = new RegExp(String.raw`${US}[\s,.]*$`, "i");
/** "Juniper Networks (US), Inc.": the "(US)" sits before the legal form. */
const US_INSIDE = new RegExp(String.raw`${US}(?=[\s,.]*(?:${FORMS}[\s,.]*)+$)`, "i");
const FORM_WORD = new RegExp(String.raw`\b${FORMS}\.?`, "i");
/* eslint-enable security/detect-non-literal-regexp */
const UNJOINED = new Set(unjoined.keys);

/** A cut name without its stray commas, the bracket that closed "(dba Y)", or a trailing "(US)". */
function tidyName(name: string): string {
  let out = name.replace(/^[ ,]+|[ ,]+$/g, "");
  if (out.split(")").length > out.split("(").length) out = out.replace(/\)+$/, "").trim();
  return out.replace(US_TAIL, "").replace(/^[ ,]+|[ ,]+$/g, "");
}

/**
 * The name without a trade name or its "(US)", or the name as printed where the rule refuses (Rule F in
 * `scripts/entity_identity.py`, which says what it refuses and why).
 */
function legalName(name: string): string {
  const cut = TRADE_WORDS.exec(name);
  let head = name;
  if (cut) {
    const before = name.slice(0, cut.index);
    const after = name.slice(cut.index + cut[0].length);
    const partOfName = cut[0].trim().toLowerCase() === "dba" && !FORM_WORD.test(before) && FORM_WORD.test(after);
    head = partOfName ? name : before;
  }
  head = tidyName(head);
  const withoutUs = head.replace(US_INSIDE, "");
  // One word left ("ASE (U.S.) Inc.") is a name other companies hold too.
  if (entityKey(withoutUs).split(" ").length > 1) head = withoutUs;
  if (head === name) return name;
  const words = head.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const key = entityKey(head);
  if (!words.some((w) => !ENTITY_NOISE.has(w)) || GENERIC.has(key) || UNJOINED.has(key.replace(/ /g, ""))) return name;
  return head;
}

/** HTML entities decoded (twice, for "&amp;amp;") and ".com" dropped. */
function readable(raw: string): string {
  return decodeEntities(decodeEntities(raw ?? "")).replace(/\.com\b/gi, "");
}

/**
 * A slug-shaped value (no space, a hyphen) read as words, its "d/b/a" and "a/k/a" put back together, so the
 * trade-name marker in it is seen. Anything else as it is.
 */
function unslug(value: string): string {
  if (value.includes(" ") || !value.includes("-")) return value;
  return value.replace(/-/g, " ").replace(/\b([da]) ([bk]) a\b/gi, "$1$2a");
}

/** Whether a name or a slug carries a trade-name marker. */
export function hasTradeName(value: string): boolean {
  return TRADE_WORDS.test(unslug(value));
}

/**
 * Every key a withheld name is recognised by (./withheldNames.ts): `programKey`, the whole name, and the name before
 * the trade-name marker, plus (`trade`, for a cell's text) each name after it. No refusal of Rule F applies: those
 * decide which pages are joined, never what is hidden. Mirrors `masker_keys` in `scripts/entity_identity.py`.
 */
export function maskerKeys(raw: string, trade = true): string[] {
  const plain = unslug(readable(raw));
  const parts = plain.split(TRADE_WORDS);
  const forms = (trade ? parts : parts.slice(0, 1)).flatMap((part) => {
    const tidy = tidyName(part);
    return [part, tidy, tidy.replace(US_INSIDE, "")];
  });
  return [...new Set([programKey(raw), entityKey(plain), ...forms.map(entityKey)].filter(Boolean))];
}

/**
 * The key that joins a printed employer name to its page across programs.
 *
 * `entityKey` after the three repairs the H-1B and wage-request files need:
 * HTML entities decoded (twice, for "&amp;amp;"), only the legal name
 * (`legalName`), and ".com" dropped. Mirrors `program_key` in
 * `scripts/entity_identity.py`, which builds `employer_page_map.key`; both are
 * asserted against `program_keys` in the shared fixture.
 */
export function programKey(raw: string): string {
  return entityKey(legalName(readable(raw)));
}
