/**
 * The H-4 page's figures from USCIS's posted times: the H-4 rows of Form I-539 beside the two I-765 (c)(26) rows, and
 * the page's first sentence.
 */

import { h4EadTimes, isCurrent, postedByCategory, type H4EadTimes, type UscisPosted } from "@/lib/uscisPosted";

/** USCIS's H-4 rows on Form I-539, in its own subtype codes. */
const I539_ROWS = [
  { subtype: "139B-H", name: "H-4 extension of stay (I-539)" },
  { subtype: "139BC-H", name: "H-4 extension filed with a work permit (I-539)" },
  { subtype: "139A-H", name: "Change of status to H-4 (I-539)" },
  { subtype: "139AC-H", name: "Change to H-4 filed with a work permit (I-539)" },
] as const;

/** Those rows' codes. */
export const H4_STAY_SUBTYPES: ReadonlySet<string> = new Set(I539_ROWS.map((r) => r.subtype));

export interface H4Row {
  key: string;
  name: string;
  /** The longest of the offices' figures, which the bar draws. */
  months: number;
  text: string;
}

/** The I-539's H-4 rows in USCIS's newest posting, while it's current; each office's figure, or the span of them. */
export function h4StayRows(doc: UscisPosted | null, today: string): H4Row[] {
  if (!doc || !isCurrent(doc, today)) return [];
  const categories = postedByCategory(doc, "I-539");
  return I539_ROWS.flatMap((r) => {
    const c = categories.find((x) => x.subtype === r.subtype);
    if (!c || c.min === null || c.max === null) return [];
    return [{ key: r.subtype, name: r.name, months: c.max, text: c.min === c.max ? `${c.max} months` : `${c.min} to ${c.max} months` }];
  });
}

export const h4Times = (doc: UscisPosted | null, today: string): { ead: H4EadTimes | null; stay: H4Row[] } => ({
  ead: h4EadTimes(doc, today),
  stay: h4StayRows(doc, today),
});

export function h4Lead(ead: H4EadTimes | null, day: (iso: string) => string): string {
  const together = ead?.rows.find((r) => r.key === "with-i539");
  const alone = ead?.rows.find((r) => r.key === "alone");
  if (!ead || !together || !alone) return "What USCIS posts for an H-4 extension and work permit, and what people reported.";
  return `H-4 work permit: USCIS posts ${together.months} months filed with the extension, ${alone.months} on its own (${day(ead.published)}).`;
}
