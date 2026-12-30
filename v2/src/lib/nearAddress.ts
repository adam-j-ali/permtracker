/**
 * An address that's nearly one of ours, often guessed by an assistant for a person, opens the page it means.
 *
 * `nearAddress` is the whole rule for what a path alone can tell: it reads the records that already hold offices,
 * states, forms and visa lines, and answers one path, or null. `src/proxy.ts` asks it before a page renders. Null
 * means the address is left alone: it's one we answer, or it has two meanings, or none.
 *
 * What needs the database (an employer's or a job's near name) is asked by the page itself, only when it would
 * otherwise be a 404 (src/lib/db/nearPages.ts), with the candidates built here. Fixed renames of one address to
 * another stay in next.config.ts with the other redirects.
 *
 * A rename here carries only what was typed, for a withheld name as for any other: an address that stayed put only
 * for names on that list would say who is on it. What looks a name up (nearPages) refuses a withheld one.
 */
import { TRACKER_FACES } from "@/lib/uscisFormFaces";
import { isStatusAnchor, statusAnchor } from "@/lib/uscis/statusGroups";
import { FORM_PAGES } from "@/lib/uscisForms";
import { VISA_TIME_PAGES } from "@/lib/siteMap";
import { FIELD_OFFICES, officeBySlug, postedPlaceBySlug, type UscisOffice } from "@/lib/uscisOffices";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { stateFromSlug } from "@/lib/h1bRanks";
import { IMMIGRATION_STATES, immigrationStatePath } from "@/lib/immigrationStates";
import { entityKey, programKey, slugify } from "@/lib/entitySlug";
import { CATEGORY_SLUG, lineSlug } from "@convex/lib/bulletinLineNames";
import type { CountryKey } from "@convex/lib/perm/calculators/priorityDate";
import { MONTH_NAMES } from "@convex/lib/months";

const decoded = (part: string): string => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

/** An address's part as a slug: kept when it's already one (a slug may run past `slugify`'s 60 with its "-2"). */
export const asSlug = (part: string): string => (/^[a-z0-9-]+$/.test(part) ? part : slugify(decoded(part)));

// ---------------------------------------------------------------------------
// Employers
// ---------------------------------------------------------------------------

const EMPLOYERS = "/perm-employers";

/** Pages a site keeps under "company" that aren't an employer's. */
const COMPANY_PAGES: ReadonlyMap<string, string | null> = new Map([["about", "/about"], ["team", "/about"], ["careers", null]]);

/** A name under one of the addresses people give an employer's page: that page, where the employer page answers it. */
function employerAt(part: string): string | null {
  const slug = asSlug(part);
  return slug ? `${EMPLOYERS}/${slug}` : null;
}

function companyAt(part: string): string | null {
  const own = COMPANY_PAGES.get(asSlug(part));
  return own === undefined ? employerAt(part) : own;
}

const STATE_CODES = new Set(Object.keys(US_STATE_NAMES).map((c) => c.toLowerCase()));

/** A metro or a city written with its state ("houston-tx"), which is no employer. */
const endsInState = (slug: string): boolean => /-[a-z]{2}$/.test(slug) && STATE_CODES.has(slug.slice(-2));

function h1bEmployersAt(part: string): string | null {
  const slug = asSlug(part);
  if (stateFromSlug(slug)) return null;
  return endsInState(slug) ? "/h1b-employers" : employerAt(slug);
}

/**
 * The keys a near employer slug can be read under, as `employer_page_map.key` writes them (programKey): the name,
 * the name with "com" split off a word or joined back, two neighbouring words run together, and without a "-2".
 */
export function employerKeys(slug: string): string[] {
  const words = slug.split("-").filter(Boolean);
  if (words.length === 0) return [];
  const spellings = [words];
  if (/^[0-9]$/.test(words.at(-1)!) && words.length > 1) spellings.push(words.slice(0, -1));
  // "amazoncom", "amazon-com" and "amazon": the map drops ".com" from a name.
  words.forEach((w, i) => {
    const rest = (word: string[]) => [...words.slice(0, i), ...word, ...words.slice(i + 1)];
    if (w === "com") spellings.push(rest([]));
    else if (w.length > 5 && w.endsWith("com")) spellings.push(rest([w.slice(0, -3)]), rest([w.slice(0, -3), "com"]));
  });
  for (let i = 0; i < words.length - 1; i += 1) spellings.push([...words.slice(0, i), words[i]! + words[i + 1]!, ...words.slice(i + 2)]);
  return [...new Set(spellings.slice(0, MAX_SPELLINGS_TRIED).flatMap((s) => [programKey(s.join(" ")), entityKey(s.join(" "))]))].filter(Boolean);
}

/** A slug is at most 60 characters, so this covers every join of a long one. */
const MAX_SPELLINGS_TRIED = 16;

// ---------------------------------------------------------------------------
// USCIS field offices
// ---------------------------------------------------------------------------

const STATE_ABBR_BY_NAME = new Map(Object.entries(US_STATE_NAMES).map(([code, name]) => [name, code.toLowerCase()]));

/** The offices a city's address can mean: "tampa", "tampa-fl", "washington-dc", "new-york-city". */
function officesFor(slug: string): UscisOffice[] {
  const city = slug.replace(/-city$/, "");
  return FIELD_OFFICES.filter((o) => {
    const name = slugify(o.name);
    const abbr = STATE_ABBR_BY_NAME.get(o.state);
    return city === name || slug === `${name}-${abbr}`;
  });
}

/** An office's page under `base`, the list where the words name several or a whole state, null where they name none. */
function officeAt(base: string, part: string): string | null {
  const slug = asSlug(part);
  if (officeBySlug(slug) || postedPlaceBySlug(slug)) return base === "/uscis-field-offices" ? `/i485-by-field-office/${slug}` : null;
  const found = officesFor(slug);
  const list = base === "/n400-by-field-office" ? base : "/i485-by-field-office";
  // A city named like a state ("washington") may mean either.
  if (stateFromSlug(slug)) return list;
  if (found.length === 1) return `${list}/${found[0]!.slug}`;
  return found.length > 1 ? list : null;
}

// ---------------------------------------------------------------------------
// Forms, statuses and the visa bulletin
// ---------------------------------------------------------------------------

const FORM_SLUGS = new Set(FORM_PAGES.map((p) => p.slug));

/** "i485", "I-485" and "n400" as the form pages write them, or null for a form we have no page for. */
function formSlug(part: string): string | null {
  const s = asSlug(part);
  const dashed = s.replace(/^([ing])(?=[0-9])/, "$1-");
  return FORM_SLUGS.has(dashed) ? dashed : null;
}

/** Forms and petitions people ask for by another name. */
const OTHER_FORM_PAGES: ReadonlyMap<string, string> = new Map([
  ["niw", "/niw-processing-time"],
  ["eb-1a", "/eb-1-green-card"],
  ["eb1a", "/eb-1-green-card"],
  ["l-1", VISA_TIME_PAGES.l1.href],
  ["o-1", VISA_TIME_PAGES.o1.href],
  ["e-2", VISA_TIME_PAGES.e2.href],
  ["tn", VISA_TIME_PAGES.tn.href],
  ["p-1", VISA_TIME_PAGES.p1.href],
  ["r-1", VISA_TIME_PAGES.r1.href],
]);

/** The offices' pages for the two forms that have one. */
const OFFICE_FORM_PAGES: Record<string, string> = { "i-485": "/i485-by-field-office", "n-400": "/n400-by-field-office" };

function processingTimesAt(parts: string[]): string | null {
  const [first, second] = parts.map(asSlug);
  if (!first) return null;
  const form = formSlug(first);
  if (parts.length === 1) {
    if (form) return form === first && parts[0] === first ? null : `/uscis-processing-times/${form}`;
    return OTHER_FORM_PAGES.get(first) ?? null;
  }
  if (!form || !second) return null;
  const visa = form === "i-129" ? OTHER_FORM_PAGES.get(second) : undefined;
  if (visa) return visa;
  const base = OFFICE_FORM_PAGES[form];
  return base ? officeAt(base, second) : null;
}

/** USCIS's status words as an address: the status's place on the list of every status. */
function statusAt(part: string): string | null {
  const slug = asSlug(part);
  const form = formSlug(slug);
  if (form && TRACKER_FACES[form.toUpperCase()]) return null;
  if (form) return `/uscis-processing-times/${form}`;
  const anchor = [statusAnchor(slug), `case-was-${slug.replace(/^case-/, "")}`].find(isStatusAnchor);
  return anchor ? `/uscis-case-statuses#${anchor}` : null;
}

const BULLETIN = "/visa-bulletin";
const COUNTRY_WORDS: Record<string, CountryKey> = {
  india: "india",
  china: "china",
  mexico: "mexico",
  philippines: "philippines",
  "rest-of-world": "worldwide",
  worldwide: "worldwide",
  row: "worldwide",
};
/** A category as typed ("eb-2", "F2A") to its line's slug; EB-5 is several lines, so it's none. */
const CATEGORY_WORDS = new Map(
  Object.entries(CATEGORY_SLUG).flatMap(([code, slug]): [string, string][] => (code.startsWith("EB5") ? [] : [[slug.replaceAll("-", ""), code]])),
);
const MONTH_SLUGS = MONTH_NAMES.map((m) => m.toLowerCase());

/** "january-2027" and "2027-january" as the bulletin's own month address. */
function bulletinMonth(slug: string): string | null {
  const m = /^(?:([a-z]+)-([0-9]{4})|([0-9]{4})-([a-z]+))$/.exec(slug);
  const i = m ? MONTH_SLUGS.indexOf(m[1] ?? m[4]!) : -1;
  return i < 0 ? null : `${BULLETIN}/${m![2] ?? m![3]}-${String(i + 1).padStart(2, "0")}`;
}

function bulletinAt(parts: string[]): string | null {
  const [first, ...rest] = parts.map(asSlug);
  if (!first) return null;
  if (first === "family") return null;
  const words = (first === "categories" ? rest : [first, ...rest]).join("-");
  if (!words) return null;
  if (words.startsWith("uscis-")) return BULLETIN;
  const month = first === "categories" ? null : bulletinMonth(words);
  if (month) return month;
  const country = Object.keys(COUNTRY_WORDS).find((w) => words === w || words.endsWith(`-${w}`));
  const category = (country ? words.slice(0, -country.length - 1) : words).replaceAll("-", "");
  const code = CATEGORY_WORDS.get(category) ?? (category.startsWith("eb5") ? "EB5" : null);
  if (!code) return null;
  const key = country ? COUNTRY_WORDS[country] : undefined;
  // A category with no country, or EB-5 and its several lines, is the list of lines.
  const to = key && code !== "EB5" ? `${BULLETIN}/categories/${lineSlug(code, key)}` : `${BULLETIN}/categories`;
  return to === `${BULLETIN}/${parts.join("/")}` ? null : to;
}

// ---------------------------------------------------------------------------
// States, receipt blocks and consulates
// ---------------------------------------------------------------------------

/** A state's page of what happens there, under a name of ours that never was. */
function stateAt(part: string): string | null {
  const code = stateFromSlug(asSlug(part));
  if (!code) return null;
  return IMMIGRATION_STATES.includes(code) ? immigrationStatePath(code) : "/perm-by-state";
}

const BLOCKS = "/uscis-receipt-blocks";

/** A block's address with more after it, or a form's number where a block goes. */
function receiptBlockAt(parts: string[]): string | null {
  const [block, second] = parts;
  if (parts.length === 1) {
    const form = formSlug(block!);
    return form ? `/uscis-processing-times/${form}` : null;
  }
  if (second === "numbers" && parts.length === 2) return null;
  if (!/^[A-Za-z]{3}[0-9]{5}$/.test(block!)) return null;
  const upper = block!.toUpperCase();
  const numbers = second === "numbers" || /^[A-Za-z]{3}[0-9]{7}/.test(second!);
  return `${BLOCKS}/${upper}${numbers ? "/numbers" : ""}`;
}

/** A post as `nearPost` reads it: its page's address and the country it sits in. */
export interface NearPostChoice {
  slug: string;
  country: string | null;
}

/**
 * The consulate a near address means: its city with the country after it, the city run together, or a country with
 * one post. Null for none, or for a country with several.
 */
export function nearPost(asked: string, posts: readonly NearPostChoice[]): string | null {
  const slug = asSlug(asked);
  if (!slug || posts.some((p) => p.slug === slug)) return null;
  const bare = (s: string) => s.replaceAll("-", "");
  const countryOf = (p: NearPostChoice) => (p.country ? slugify(p.country) : "");
  const only = (found: readonly NearPostChoice[]) => (found.length === 1 ? found[0]!.slug : null);
  return (
    only(posts.filter((p) => bare(p.slug) === bare(slug))) ??
    only(posts.filter((p) => p.country && slug === `${p.slug}-${countryOf(p)}`)) ??
    only(posts.filter((p) => countryOf(p) === slug)) ??
    // Another name after the city ("mumbai-bombay").
    only(posts.filter((p) => slug.startsWith(`${p.slug}-`)))
  );
}

// ---------------------------------------------------------------------------
// The rule
// ---------------------------------------------------------------------------

type Rule = (parts: string[]) => string | null;

const one = (to: (part: string) => string | null): Rule => (parts) => (parts.length === 1 ? to(parts[0]!) : null);

/** The first part of each near address, and how the rest reads. The proxy's matcher lists these (src/proxy.ts). */
const RULES: Record<string, Rule> = {
  employers: one(employerAt),
  employer: one(employerAt),
  company: one(companyAt),
  "perm-sponsors": one((p) => stateAt(p) ?? employerAt(p)),
  "h1b-employers": one(h1bEmployersAt),
  "perm-states": one(stateAt),
  "i485-by-field-office": one((p) => officeAt("/i485-by-field-office", p)),
  "n400-by-field-office": one((p) => officeAt("/n400-by-field-office", p)),
  "uscis-field-offices": one((p) => officeAt("/uscis-field-offices", p)),
  "uscis-case-status": one(statusAt),
  "uscis-processing-times": processingTimesAt,
  "visa-bulletin": bulletinAt,
  "uscis-receipt-blocks": receiptBlockAt,
};

/** Whether the rule reads this address at all: a family's first part with something after it. */
export const isNearFamily = (pathname: string): boolean => {
  const [, family = "", rest] = pathname.split("/");
  return Object.hasOwn(RULES, family) && Boolean(rest);
};

/** The path an asked path means, or null to leave it as it is. */
export function nearAddress(pathname: string): string | null {
  const [, family = "", ...rest] = pathname.replace(/\/+$/, "").split("/");
  if (!Object.hasOwn(RULES, family) || rest.length === 0 || rest.length > 2) return null;
  const to = RULES[family]!(rest);
  return to && to !== pathname ? to : null;
}
