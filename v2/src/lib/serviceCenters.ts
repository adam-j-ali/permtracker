/**
 * USCIS's service centers and the National Benefits Center: the pages that answer "which center has my case" and
 * "nebraska service center processing times" (/uscis-service-centers and /uscis-service-centers/<center>).
 *
 * Every fact about what a center does is USCIS's own, read on uscis.gov on the day in CENTER_FACTS_READ, and nothing
 * USCIS doesn't say is here. The places and their codes are the one list in uscisOffices.ts, and the letters a
 * receipt starts with are the one list in uscis/receipt.ts. Pure and client-safe.
 */

import { postedAtOffices, postedSpan } from "@/lib/postedOffices";
import { RECEIPT_PREFIXES } from "@/lib/uscis/receipt";
import { isCenter, officeByCode, officeBySlug, officeKey, USCIS_OFFICES, type UscisOffice } from "@/lib/uscisOffices";
import type { PostedRow, UscisPosted } from "@/lib/uscisPosted";
import { formatAsOf } from "@/lib/dolFormat";
import { andWords } from "@convex/lib/format";

export const SERVICE_CENTERS_PATH = "/uscis-service-centers";
/** USCIS's code for Service Center Operations, which posts one time for every center together. */
export const ALL_CENTERS_CODE = "SCD";

/** The five service centers and the National Benefits Center, as the quarterly I-485 file lists them. */
export const CENTERS: readonly UscisOffice[] = USCIS_OFFICES.filter(isCenter);

export const centerBySlug = (slug: string): UscisOffice | undefined => {
  const o = officeBySlug(slug);
  return o && isCenter(o) ? o : undefined;
};

/** A center's own page, from any code a source writes for it; null for anything that isn't one of them. */
export function centerHref(code: string): string | null {
  const o = officeByCode(officeKey(code));
  return o && isCenter(o) ? `${SERVICE_CENTERS_PATH}/${o.slug}` : null;
}

/** The three letters a receipt from this center starts with. */
export const centerLetters = (center: UscisOffice): string[] =>
  Object.entries(RECEIPT_PREFIXES).flatMap(([letters, p]) => (p.name === center.name ? [letters] : []));

/** The center in a table or a list beside others: "Nebraska", "National Benefits Center". */
export const shortCenterName = (name: string): string => name.replace(/ Service Center$/, "");

export interface CenterSource {
  title: string;
  href: string;
  /** USCIS's own day on the page: when it says it last reviewed it, or released it. */
  dated: string;
}

/** The day every USCIS page below was read. */
export const CENTER_FACTS_READ = "2026-12-29";

export const CENTER_SOURCES = {
  scops: { title: "Service Center Operations Directorate", href: "https://www.uscis.gov/about-us/organization/directorates-and-program-offices/service-center-operations-directorate", dated: "last reviewed July 17, 2026" },
  contact: { title: "Contact us", href: "https://www.uscis.gov/about-us/contact-us", dated: "last reviewed December 9, 2026" },
  fod: { title: "Field Operations Directorate", href: "https://www.uscis.gov/about-us/organization/directorates-and-program-offices/field-operations-directorate", dated: "last reviewed May 9, 2025" },
  glossary: { title: "Glossary", href: "https://www.uscis.gov/tools/glossary", dated: "receipt numbers and service centers" },
  letters: { title: "Congressional Inquiries Refresher", href: "https://www.uscis.gov/sites/default/files/document/guides/Congressional-Inquiries-Refresher.pdf", dated: "revised April 29, 2021" },
  potomac: { title: "Potomac Service Center will no longer accept paper responses", href: "https://www.uscis.gov/newsroom/alerts/uscis-potomac-service-center-will-no-longer-accept-paper-responses", dated: "released November 6, 2023, since archived" },
  hart: { title: "USCIS opens the HART Service Center", href: "https://www.uscis.gov/sites/default/files/document/notices/USCISOpenstheHumanitarianAdjustmentRemovingConditionsandTravelDocumentsHARTServiceCenter.pdf", dated: "announced in 2023" },
} as const satisfies Record<string, CenterSource>;

export interface CenterFacts {
  /** What the center does, in USCIS's words. */
  does: string;
  /** Names USCIS says it went by before. */
  formerly?: string;
  /** A move USCIS announced, with its day. */
  moved?: string;
  sources: readonly CenterSource[];
}

const SERVICE_CENTER_DOES =
  "USCIS says its service centers decide applications and petitions that need no interview, and don't take visitors, interviews or walk-in questions.";

const { scops, contact, fod, letters, potomac, glossary } = CENTER_SOURCES;

const OWN_FACTS: Readonly<Record<string, Omit<CenterFacts, "does" | "sources">>> = {
  ESC: { formerly: "the Eastern Adjudication Center and the Eastern Service Center" },
  WSC: { formerly: "the Western Adjudication Center and the Western Service Center" },
  NSC: { formerly: "the Lincoln Service Center" },
  SSC: { formerly: "the Southern Regional Center and the Southern Service Center" },
  YSC: {
    moved:
      "USCIS said the Potomac Service Center began moving to Camp Springs, Maryland, on August 21, 2023. Since November 13, 2023 it takes no mailed responses: upload them to your USCIS online account for an IOE receipt, or mail them to the Texas Service Center.",
  },
};

export function centerFacts(center: UscisOffice): CenterFacts {
  if (center.code === "NBC") {
    return {
      does: "USCIS says the National Benefits Center isn't a service center. It does the first processing of applications that need a field office interview, mainly family-based I-485s, and decides some forms itself, the I-765 and I-131 among them.",
      formerly: "the Missouri Service Center",
      sources: [fod, contact, letters],
    };
  }
  const own = OWN_FACTS[center.code] ?? {};
  return { does: SERVICE_CENTER_DOES, ...own, sources: [scops, glossary, contact, letters, ...(own.moved ? [potomac] : [])] };
}

/** USCIS's answer time for a question its Contact Center sends to a center (its Contact us page). */
export const CENTER_REPLY =
  "If the USCIS Contact Center sends your question to this center, USCIS says to expect an answer within 30 days, or 15 days for an expedite request.";

/** Where a receipt notice can name the center, in USCIS's words (its Contact us page). */
export const NOTICE_ADDRESS = "A receipt notice (Form I-797C) can list a service center's address in its bottom left corner.";

/** Every row of USCIS's newest posting at one center, form by form. */
export function centerRows(doc: UscisPosted | null, code: string): PostedRow[] {
  if (!doc) return [];
  return doc.newest
    .filter((r) => officeKey(r.office) === code)
    .sort((a, b) => a.form.localeCompare(b.form, "en", { numeric: true }) || a.subtype.localeCompare(b.subtype));
}

/** "10 months (by category)": one form's posted figures among these rows as one span, or null where none has a figure. */
export function formSpan(doc: UscisPosted | null, code: string, form: string): string | null {
  return doc ? (postedSpan(postedAtOffices({ ...doc, newest: centerRows(doc, code) }, [form]))?.text ?? null) : null;
}

/** The forms people look for at a center, most asked first; a center's other forms follow in number order. */
const ASKED_FORMS = ["I-140", "I-485", "I-129", "I-129F", "I-130", "I-765", "I-539", "I-131", "I-751"];
/** A sentence names this many forms at most, so the first screen stays short. */
const LEAD_FORMS = 2;

/** The forms with a figure among these rows, most asked first. */
export function askedForms(rows: readonly PostedRow[]): string[] {
  const held = [...new Set(rows.flatMap((r) => (r.posted === null ? [] : [r.form])))];
  const rank = (f: string) => {
    const at = ASKED_FORMS.indexOf(f);
    return at < 0 ? ASKED_FORMS.length : at;
  };
  return held.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "en", { numeric: true }));
}

/**
 * The first sentence of a center's page: "The Nebraska Service Center posts 6 months for the I-129F and 5 to 12 months
 * for the I-765, as of December 15, 2026." Null when its newest posting prints no figure there.
 */
export function centerLead(doc: UscisPosted | null, center: UscisOffice): string | null {
  const forms = askedForms(centerRows(doc, center.code)).slice(0, LEAD_FORMS);
  if (!doc || forms.length === 0) return null;
  const parts = forms.map((f) => `${formSpan(doc, center.code, f)!} for the ${f}`);
  return `The ${center.name} posts ${andWords(parts)}, as of ${formatAsOf(doc.published) ?? doc.published}.`;
}

/** USCIS's one I-140 time for every center together, "4 to 36 months"; null while this center posts its own or none is posted. */
export const sharedI140 = (doc: UscisPosted | null, code: string): string | null =>
  formSpan(doc, code, "I-140") === null ? formSpan(doc, ALL_CENTERS_CODE, "I-140") : null;

/** The two centers that decide I-140s under their own receipt letters. */
const I140_CENTERS: ReadonlySet<string> = new Set(["NSC", "SSC"]);

/**
 * The first screen's answer: the center's own times, or, where its newest posting prints none, the one time USCIS posts
 * for every center together (the I-140's at the two I-140 centers).
 */
export function centerAnswer(doc: UscisPosted | null, center: UscisOffice): string {
  const own = centerLead(doc, center);
  if (own) return own;
  if (!doc) return `USCIS's posted times for the ${center.name} couldn't be read.`;
  const on = formatAsOf(doc.published) ?? doc.published;
  const i140 = I140_CENTERS.has(center.code) ? sharedI140(doc, center.code) : null;
  return i140
    ? `USCIS posts no time for the ${center.name} alone. For the I-140 at all centers together it posts ${i140}, as of ${on}.`
    : `USCIS posts no time for the ${center.name} alone, only one for all service centers together, as of ${on}.`;
}
