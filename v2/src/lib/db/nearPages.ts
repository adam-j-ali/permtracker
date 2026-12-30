import "server-only";

import { cache } from "react";

import { employerKeys } from "@/lib/nearAddress";
import { isWithheldQuery, withheldBySlug } from "@/lib/privacy/withheld";
import { slugify } from "@/lib/entitySlug";
import { softFail } from "@/lib/softRead";
import { titleKey } from "@/lib/socTitleKey";
import { rows } from "./client";
import { getSocTitle } from "./socTitles";

/**
 * The page a near name means, read only where a page would otherwise answer 404. One indexed read, with a short
 * deadline: a made-up name costs no more than that, and a read that can't answer leaves the 404 as it was.
 */

const DEADLINE_MS = 1_500;

/** A candidate is one page only: two is two meanings. */
const only = (found: string[]): string | null => (new Set(found).size === 1 ? found[0]! : null);

/**
 * The employer page a slug with no page of its own means, by the names `employer_page_map` holds. A withheld name
 * is asked about under every spelling tried, and a withheld page is never the answer.
 */
export const nearEmployerPage = cache(async (slug: string): Promise<string | null> => {
  const keys = employerKeys(slug);
  if (keys.length === 0 || [slug, ...keys].some((words) => isWithheldQuery("employer", words))) return null;
  const found = await rows<{ page_slug: string }>(
    `SELECT DISTINCT page_slug FROM employer_page_map WHERE key IN (${keys.map(() => "?").join(", ")}) LIMIT 2`,
    keys,
    { deadlineMs: DEADLINE_MS, withheld: "drop" },
  ).catch(softFail("nearEmployerPage", []));
  const page = only(found.map((r) => String(r.page_slug)));
  return page === slug || withheldBySlug("employer", page) ? null : page;
});

/** A SOC code written in an address ("17-2071", "39-6012.00", "electricians-47-2111"). */
const CODE_IN_SLUG = /(?<![0-9])([0-9]{2})-?([0-9]{4})(?![0-9])/;

/** A cut or shortened occupation name is read as the start of one only past this length, or at a word's end. */
const CUT_NAME_LENGTH = 40;

/** The occupation page a near name, a code or a job title means. */
export const nearOccupationPage = cache(async (slug: string): Promise<string | null> => {
  const read = (where: string, args: string[]) =>
    rows<{ slug: string }>(`SELECT slug FROM perm_entities WHERE kind = 'occupation' AND ${where} LIMIT 2`, args, { deadlineMs: DEADLINE_MS }).then(
      (found) => only(found.map((r) => String(r.slug))),
    );
  const answer = async (): Promise<string | null> => {
    const code = CODE_IN_SLUG.exec(slug);
    if (code) return read("code >= ? AND code < ?", [`${code[1]}-${code[2]}`, `${code[1]}-${code[2]}~`]);
    // The page's own cut of a long name, then the singular's plural, then the start of one longer name.
    const cut = slugify(slug);
    if (cut.length < 4) return null;
    const exact = await read("slug IN (?, ?)", [cut, `${cut}s`]);
    if (exact) return exact;
    const lo = cut.length >= CUT_NAME_LENGTH ? cut : `${cut}-`;
    const starts = await read("slug >= ? AND slug < ?", [lo, `${lo}~`]);
    return starts ?? jobTitlePage(cut);
  };
  const page = await answer().catch(softFail("nearOccupationPage", null));
  return page === slug ? null : page;
});

/** The codes employers filed the words of an address under, as a job title. */
async function filedUnder(slug: string) {
  const title = await getSocTitle(titleKey(slug.replaceAll("-", " ")));
  return title?.codes.filter((c) => c.filings > 0) ?? [];
}

/** The one occupation page employers filed a job title under. */
async function jobTitlePage(slug: string): Promise<string | null> {
  const filed = await filedUnder(slug);
  return filed.length === 1 ? filed[0]!.slug : null;
}

/** Whether employers filed this job title, so the job code finder answers it though it has no page of its own. */
export async function knownJobTitle(slug: string): Promise<boolean> {
  const filed = await filedUnder(slug).catch(softFail("knownJobTitle", []));
  return filed.length > 0;
}
