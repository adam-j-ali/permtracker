/**
 * USCIS's newest posted processing times as the server reads them (perm_docs 'uscis_posted_times', the document the
 * site's getUscisPosted reads), cut to what the case inquiry rule needs (src/lib/caseInquiry.ts): the Monday email and
 * the inquiry reminder read one posting the same way.
 */
import { v, type Infer } from "convex/values";

import { parseUscisPosted, type UscisPosted } from "../../src/lib/uscisPosted";
import { one } from "./publicMirror";

/** The forms the inquiry rule asks about (inquiryAsks). */
const INQUIRY_FORMS = new Set(["I-130", "I-131", "I-140", "I-360", "I-485", "I-526", "I-526E", "I-589", "I-765"]);

export const inquiryPostingValidator = v.object({
  published: v.string(),
  newest: v.array(
    v.object({
      form: v.string(),
      subtype: v.string(),
      office: v.string(),
      requestDate: v.union(v.string(), v.null()),
      officeLabel: v.union(v.string(), v.null()),
    }),
  ),
});
export type InquiryPosting = Infer<typeof inquiryPostingValidator>;

/** The newest posting, whole. A failed read throws. */
export async function readUscisPosted(): Promise<UscisPosted | null> {
  const row = await one("SELECT json FROM perm_docs WHERE key = ?", ["uscis_posted_times"]);
  return row && typeof row.json === "string" ? parseUscisPosted(row.json) : null;
}

/** The newest posting, only the rows and fields the inquiry rule reads, small enough to hand each query. */
export function inquiryPostingOf(doc: UscisPosted | null): InquiryPosting | null {
  if (!doc) return null;
  const compact = {
    published: doc.published,
    newest: doc.newest
      .filter((r) => INQUIRY_FORMS.has(r.form))
      .map((r) => ({ form: r.form, subtype: r.subtype, office: r.office, requestDate: r.requestDate, officeLabel: r.officeLabel })),
  };
  // Handed to one query per person: past a megabyte it's not the posting we know, and the notes are left out.
  return JSON.stringify(compact).length > 1_000_000 ? null : compact;
}
