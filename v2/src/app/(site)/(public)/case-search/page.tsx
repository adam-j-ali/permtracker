import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import { openGraphBase } from "@/lib/openGraphBase";
import { MasterSearchPage } from "./MasterSearchPage";

/**
 * One search over every record this site holds: DOL's filings, USCIS receipts, the courts, people's timelines and the
 * agencies' own tables (src/lib/search/recordSets.ts lists them).
 *
 * THE GAP THIS CLOSES. The corpus is three programs across six tables, and
 * until now the only way in was to already know which program you wanted.
 * Somebody told "the wage request is in" does not know that a wage request is
 * a different DOL program from the PERM, with a different form, a different
 * number and a different page. They should not have to. One box, one
 * employer, everything that employer has filed.
 *
 * STATIC. Every control lives in the client component and the results come
 * from `/api/search` (src/lib/search), so no `searchParams` is read here and
 * the page is prerendered. The earlier search (its own route and list) retired
 * in Dec 2026, once the case index found every case it found.
 */

const TITLE = "Search PERM, H-1B, USCIS and Court Cases";
const DESCRIPTION =
  "Search PERM, wage requests, H-1B LCAs, USCIS receipts, court cases and shared timelines by employer, number, city or date. Filter, sort, download.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/case-search" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/case-search",
  },
}, "case-search");

// The counts move after each of the day's sweeps (CASE_CHECKS); the search itself is live
// through the route.
export const revalidate = 86400;

export default function CaseSearchPage() {
  return <MasterSearchPage />;
}
