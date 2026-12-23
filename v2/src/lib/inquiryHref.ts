import type { InquiryAsk } from "@/lib/caseInquiry";

/**
 * The route an ask reads: its form, category and office, never its receipt date. Kept out of caseInquiry.ts, so a page
 * that only borrows its types (an embed on another site) never names the checked route.
 */
export function inquiryHref(ask: Pick<InquiryAsk, "form" | "category" | "office" | "fieldOffice">): string {
  const q = new URLSearchParams({ form: ask.form });
  if (ask.category) q.set("category", ask.category);
  if (ask.office) q.set("office", ask.office);
  if (ask.fieldOffice) q.set("field", ask.fieldOffice);
  return `/api/uscis-inquiry?${q.toString()}`;
}
