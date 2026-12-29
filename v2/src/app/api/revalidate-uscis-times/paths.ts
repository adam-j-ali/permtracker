import { BADGE_DEFS } from "@/lib/badge";
import { VISA_TIMES_PAGE, VISA_TIME_PAGES } from "@/lib/siteMap";

/**
 * The pages that print USCIS's posted processing times (`lib/db/uscisPosted`), expired the run the posted-times
 * loader finishes, so a new USCIS posting shows the day it's copied instead of waiting out a page's weekly window.
 *
 * IN ITS OWN MODULE BECAUSE A `route.ts` MAY NOT EXPORT ANYTHING ELSE (see `revalidate-dol/paths.ts`).
 * `route.test.ts` re-derives the list from the app tree.
 */
export const USCIS_TIMES_PAGES = [
  // Every program at a glance: the NIW and O-1 tiles print the posted times.
  "/perm-by-the-numbers",
  "/green-card-timelines",
  // The field office index opens on the employment-based I-485 time posted for every field office.
  "/i485-by-field-office",
  "/n400-by-field-office",
  "/eb-1-green-card",
  "/h-4-visa",
  "/opt-tracker",
  "/niw-processing-time",
  VISA_TIMES_PAGE.href,
  ...Object.values(VISA_TIME_PAGES).map((p) => p.href),
  // The OPT employers page opens with the OPT work permit's posted time.
  "/opt-employers",
  // TPS prints the I-821 and TPS work permit times by country, DACA the renewal time.
  // The badge catalogue and the DACA renewal badge print the renewal time.
  "/badges",
  "/badge/daca-renewal.svg",
  ...BADGE_DEFS.filter((d) => d.optional).map((d) => `/badge/${d.id}.svg`),
  "/tps",
  "/daca",
  "/tools/ead-extension",
  "/tools/uscis-case-inquiry",
  "/uscis-processing-times",
  "/uscis-service-centers",
  // The reported timelines embed other sites carry prints the posted times beside the reported ones.
  "/embed/reported-timelines",
  "/embed/i485-by-field-office",
] as const;

/**
 * Each form's own page prints the posting's figures for its categories, and each USCIS office's page prints the
 * one employment-based I-485 time posted for field offices, the office's own family-based time, and the work permit
 * and advance parole times; /green-card-timelines prints those two as well. One pattern expires a whole family, and an expired page
 * costs one render on its next visit.
 *
 * THE PATTERN IS THE FILE PATH, ROUTE GROUPS INCLUDED (see `revalidate-bulletin/paths.ts`): without the groups the
 * call matches nothing and says nothing, so the test checks it against a real `page.tsx`.
 */
export const USCIS_TIMES_PAGE_FAMILIES = [
  "/(site)/(public)/i485-by-field-office/[office]",
  "/(site)/(public)/n400-by-field-office/[office]",
  "/(site)/(public)/immigration-by-state/[state]",
  "/(site)/(public)/uscis-service-centers/[center]",
  // Each form's decisions page sets the time posted when a month was filed beside what became of it.
  "/(site)/(public)/uscis-decisions/[form]",
  "/(site)/(public)/uscis-processing-times/[form]",
  // Each form's month page prints that month's posting beside the reported cases.
  "/(site)/(public)/uscis-processing-times/[form]/[month]",
] as const;

/** The article parts that print a posted time; every article using one is expired too, read from the articles. */
export const USCIS_TIMES_PARTS = ["H4PostedNow"] as const;
