/**
 * A typed case number or receipt, and the page it opens. Alone, so a box that only sends a number to its record
 * doesn't carry the search's record sets with it.
 */
import { watchableReceipt } from "@convex/lib/uscisWatch";
import { caseHref } from "@/lib/caseLinks";
import { normaliseRecordCaseNumber } from "@/lib/flagCaseNumber";

export interface RecordId {
  caseNumber: string;
  kind: "dol" | "receipt";
}

/** A case number or a receipt typed as the words, or null. */
export function idOf(text: string | null): RecordId | null {
  if (!text) return null;
  const receipt = watchableReceipt(text.trim());
  if (receipt) return { caseNumber: receipt, kind: "receipt" };
  const ref = normaliseRecordCaseNumber(text.trim());
  return ref ? { caseNumber: ref.caseNumber, kind: "dol" } : null;
}

/** A typed case number's page, or a receipt's lookup; null for anything else. */
export function targetFor(text: string): string | null {
  const id = idOf(text.trim() || null);
  if (!id) return null;
  return id.kind === "receipt" ? `/uscis-case-status?receipt=${encodeURIComponent(id.caseNumber)}` : caseHref(id.caseNumber);
}
