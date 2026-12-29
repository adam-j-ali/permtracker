/**
 * Which answer the case tool leads with, and the one thing it asks the server for. Our answers look at the people still
 * waiting: the field office's own line for an N-400, then the months ahead for a form whose sum holds. Where neither
 * applies, USCIS's posted time leads. The filing day is worked out in the browser and is never part of a request.
 *
 * Plain module.
 */
import { outlookView, type FormOutlook, type OutlookView } from "@/lib/monthAhead";
import { estimateN400Line, type N400Line } from "@/lib/n400Line";
import { countryMonths, officeQuarters, type N400Counts } from "@/lib/n400Offices";
import { nearlyAllDecided } from "@/lib/n400Words";

export const N400_OFFICE_ROUTE = "/api/uscis-n400-office";

/** The request for one office's counts: its code and nothing about the reader. */
export const officeCountsHref = (office: string): string => `${N400_OFFICE_ROUTE}?${new URLSearchParams({ office }).toString()}`;

export type CaseLead =
  | { kind: "office"; line: N400Line }
  | { kind: "months"; view: OutlookView }
  /** `allButDone` where the office has decided nearly everyone who filed then. */
  | { kind: "posted"; allButDone: boolean };

export function caseLead({ filed, office, counts, outlook }: {
  /** The filing day, "YYYY-MM-DD". */
  filed: string;
  /** The N-400 field office's code, null for any other case. */
  office: string | null;
  counts: N400Counts | null;
  outlook: FormOutlook | null;
}): CaseLead {
  if (office && counts) {
    // A day before the country's months begin is one nearly everyone of has a decision.
    if (filed < `${counts.country.first}-01`) return { kind: "posted", allButDone: true };
    const line = estimateN400Line(officeQuarters(counts, office), countryMonths(counts.country), filed);
    if (line) return nearlyAllDecided(line) ? { kind: "posted", allButDone: true } : { kind: "office", line };
  }
  const view = outlook && outlookView(outlook, filed.slice(0, 7));
  return view ? { kind: "months", view } : { kind: "posted", allButDone: false };
}
