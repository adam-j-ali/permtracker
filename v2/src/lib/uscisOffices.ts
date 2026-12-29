/**
 * Every USCIS office in the quarterly I-485 file, with the address of its own page.
 *
 * A fixed list (uscisOffices.json), so the sitemap, the search box and the page's static params read it without
 * the database. It was written from USCIS's FY2026 Q3 file (99 rows besides the total). The file names an office
 * by its city and files it under a state; five service centers are named by their state alone ("Texas"), so each
 * carries its full name here.
 *
 * An office USCIS adds later has a row on the index page and no page of its own until it's added to the JSON. The
 * quarterly load reads the same file and ends red, naming the office, for as long as one is missing
 * (`offices_without_a_page` in scripts/ingest_uscis_quarterly.py).
 */

import OFFICES from "./uscisOffices.json";

export interface UscisOffice {
  /** USCIS's three-letter code, the key in the quarterly file. */
  code: string;
  /** The office as a person would say it: "Hartford", "National Benefits Center", "Texas Service Center". */
  name: string;
  /** The state or territory of a field office; empty for the service centers and the National Benefits Center. */
  state: string;
  slug: string;
}

export const USCIS_OFFICES: readonly UscisOffice[] = OFFICES;

const BY_SLUG = new Map(USCIS_OFFICES.map((o) => [o.slug, o]));
const BY_CODE = new Map(USCIS_OFFICES.map((o) => [o.code, o]));

export const officeBySlug = (slug: string): UscisOffice | undefined => BY_SLUG.get(slug);
export const officeByCode = (code: string): UscisOffice | undefined => BY_CODE.get(code);

/** The office's own page, or null for a code this list doesn't hold yet. */
export function officeHref(code: string): string | null {
  const o = BY_CODE.get(code);
  return o ? `/i485-by-field-office/${o.slug}` : null;
}

/** Each office by its name, for the names only one office carries ("Portland" is two). */
const OFFICE_BY_NAME = new Map(
  USCIS_OFFICES.filter((o, _, all) => all.filter((x) => x.name === o.name).length === 1).map((o) => [o.name.toUpperCase(), o.code]),
);

/**
 * A USCIS office's code from a code or an office's exact name ("NEBRASKA SERVICE CENTER", "HARTFORD FIELD OFFICE");
 * null for anything this list doesn't hold, such as the directorates USCIS also writes there ("FOD", "SCD").
 */
export function officeCode(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!s) return null;
  if (officeByCode(s)) return s;
  return OFFICE_BY_NAME.get(s) ?? OFFICE_BY_NAME.get(s.replace(/ FIELD OFFICE$/, "")) ?? null;
}

/** "Hartford, Connecticut" for a field office; the center's own name otherwise. */
export const officePlace = (o: UscisOffice): string => (o.state ? `${o.name}, ${o.state}` : o.name);

/** The one field office a code, a slug or a name ("Chicago", "Portland, Oregon") means; undefined for none, or for a city two offices share. */
export function fieldOfficeFor(asked: string): UscisOffice | undefined {
  const s = asked.trim().toLowerCase();
  const exact = FIELD_OFFICES.find((o) => o.code.toLowerCase() === s || o.slug === s || officePlace(o).toLowerCase() === s);
  if (exact) return exact;
  const named = FIELD_OFFICES.filter((o) => o.name.toLowerCase() === s.replace(/ field office$/, ""));
  return named.length === 1 ? named[0] : undefined;
}

/** The code of an office named as officePlace prints it, or by a code or a name a source uses; anything else as it came. */
export function officeCodeFor(place: string): string {
  const s = place.trim();
  const named = USCIS_OFFICES.find((o) => officePlace(o).toLowerCase() === s.toLowerCase());
  return named?.code || officeCode(s) || s;
}

/** A field office (it holds interviews) or one of the centers that decide cases on paper. */
export const isCenter = (o: UscisOffice): boolean => o.state === "";
export const FIELD_OFFICES: readonly UscisOffice[] = USCIS_OFFICES.filter((o) => !isCenter(o));
/** A field office's name alone; two cities are the name of two offices (Portland, Charleston) and carry their state. */
export const fieldOfficeName = (o: UscisOffice): string => (FIELD_OFFICES.some((x) => x !== o && x.name === o.name) ? officePlace(o) : o.name);

/** A field office's page for the N-400; null for a service center, which holds none. */
export const N400_OFFICES_PATH = "/n400-by-field-office";
export function n400OfficeHref(code: string): string | null {
  const o = BY_CODE.get(code);
  return o && !isCenter(o) ? `${N400_OFFICES_PATH}/${o.slug}` : null;
}

/** The office in a sentence: "the National Benefits Center", "the Hartford field office". */
export const theOffice = (o: UscisOffice): string => (isCenter(o) ? `the ${o.name}` : `the ${o.name} field office`);

/**
 * The one code map. A source may write an office under a code this list doesn't use: USCIS's posted times say CSC and
 * VSC for the California and Vermont centers, people's reports and the receipt checks say TSC for Texas. Every reader
 * of a source's code goes through these, so one place is one page whoever named it.
 */
const ALIASES: Readonly<Record<string, string>> = { CSC: "WSC", VSC: "ESC", TSC: "SSC" };

/** This list's code for a source's code. */
export const officeKey = (code: string): string => ALIASES[code] ?? code;

/** Every code a source may write for one of this list's offices, its own first. */
export const sourceCodes = (code: string): string[] => [code, ...Object.keys(ALIASES).filter((k) => ALIASES[k] === code)];

/**
 * The places USCIS posts times for that aren't in the quarterly I-485 file. Their names are the office names on
 * USCIS's processing-times page (egov.uscis.gov/processing-times); SCOPS is also uscis.gov's Service Center Operations
 * Directorate page, and RIO the office its I-730 page names. None of them is a place to pick for an I-485, so they
 * stay out of USCIS_OFFICES and its pickers.
 */
export const POSTED_PLACES: readonly UscisOffice[] = [
  { code: "SCD", name: "Service Center Operations (SCOPS)", state: "", slug: "service-center-operations" },
  { code: "IPO", name: "Immigrant Investor Program Office", state: "", slug: "immigrant-investor-program-office" },
  { code: "EFC", name: "Eastern Forms Center", state: "", slug: "eastern-forms-center" },
  { code: "IOP", name: "Refugee and International Operations (RIO)", state: "", slug: "refugee-and-international-operations" },
];

export const postedPlaceBySlug = (slug: string): UscisOffice | undefined => POSTED_PLACES.find((o) => o.slug === slug);

/** USCIS's code for every field office together: a posted time, not a place to pick. */
export const ALL_FIELD_OFFICES = "FOD";

/** The page of any place a source names (an office, a posted-only place, all field offices); null for one with none. */
export function placeHref(code: string): string | null {
  const key = officeKey(code);
  if (key === ALL_FIELD_OFFICES) return "/i485-by-field-office#all-field-offices";
  const posted = POSTED_PLACES.find((o) => o.code === key);
  return posted ? `/i485-by-field-office/${posted.slug}` : officeHref(key);
}
