/**
 * The updates the person saved from their own USCIS account (the Chrome extension's reading, or a paste on
 * /uscis-account-reader saved to their case), placed under the receipt they're on, for the case page and the timeline.
 * Convex keeps them (convex/uscisAccountReads.ts) and `updatesMine` gives them back as lines (convex/lib/uscisAccountUpdates.ts).
 *
 * WHICH CASE, WHICH RECEIPT. A receipt's updates go under the field of the case that holds that receipt now
 * (receiptsOfCase, the one list): the number itself says which case and which receipt they belong to. So they never
 * show under another receipt of the same case, nor on a case that no longer holds the number (one corrected since the
 * save), nor on the sample case, whose numbers are never the person's. A number kept in two fields of one case shows
 * once, under the first (the list's order). Light on purpose: every page that draws a road may load it.
 */
import { receiptsOfCase, type CaseReceiptField } from "@convex/lib/caseReceipts";
import type { EstimateNow } from "@convex/lib/uscisAccountReads";
import type { AccountUpdateLine } from "@convex/lib/uscisAccountUpdates";

export type { AccountUpdateLine };

/** One saved receipt as `updatesMine` returns it. */
export interface SavedReceiptUpdates {
  receipt: string;
  lines: readonly AccountUpdateLine[];
  /** When this receipt was last read from the account; none when its updates were all typed in. */
  readAt?: number;
  /** USCIS's newest estimate for it, and a request for evidence open when it was read. */
  estimate?: EstimateNow;
  evidence?: { on: string; dueOn: string | null };
}

/** Which ways in are open to add updates: the extension's reading, a pasted history saved to the case, and one typed in by hand. */
export interface UpdateDoors {
  extension: boolean;
  paste: boolean;
  /** Missing until the server that returns it is deployed. */
  typed?: boolean;
}

/** What was saved for each receipt, by the case field that holds it. */
export type SavedByField = Partial<Record<CaseReceiptField, SavedReceiptUpdates>>;

export type UpdatesByField = Partial<Record<CaseReceiptField, readonly AccountUpdateLine[]>>;

/** What was saved for each receipt a case holds, by the field that holds it, by the rule at the top of this file. */
export function savedForCase(c: Record<string, unknown>, saved: readonly SavedReceiptUpdates[]): SavedByField {
  if (c.isSample === true || saved.length === 0) return {};
  const byReceipt = new Map(saved.map((s) => [s.receipt.trim().toUpperCase(), s] as const));
  const out: SavedByField = {};
  for (const r of receiptsOfCase(c as Record<string, string | undefined>)) {
    const its = byReceipt.get(r.receipt);
    if (its) out[r.field] = its;
  }
  return out;
}

/** What was saved, with what a client shows the firm added to it: one line for one thing that happened on one day. */
export function withShown(
  saved: readonly SavedReceiptUpdates[],
  shown: readonly { receipt: string; account: { updates: readonly { on: string; meaning: string; silent: boolean }[] } }[],
): readonly SavedReceiptUpdates[] {
  const byReceipt = new Map(saved.map((s) => [s.receipt, s] as const));
  for (const { receipt, account } of shown) {
    const held = byReceipt.get(receipt);
    const lines = held?.lines ?? [];
    const known = new Set(lines.map((l) => `${l.on}|${l.meaning}`));
    const added = account.updates.filter((u) => !known.has(`${u.on}|${u.meaning}`)).map((u) => ({ ...u, code: null }));
    byReceipt.set(receipt, { ...held, receipt, lines: [...lines, ...added] });
  }
  return [...byReceipt.values()];
}

/** A case's saved account updates by the receipt field that holds each. */
export function updatesForCase(c: Record<string, unknown>, saved: readonly SavedReceiptUpdates[]): UpdatesByField {
  const out: UpdatesByField = {};
  for (const [field, its] of Object.entries(savedForCase(c, saved))) if (its.lines.length > 0) out[field as CaseReceiptField] = its.lines;
  return out;
}

/** A case with its saved account updates beside it (`accountUpdates`), for its timeline; the case itself without any. */
export function withAccountUpdates<T extends object>(c: T, saved: readonly SavedReceiptUpdates[]): T {
  const byField = updatesForCase(c as Record<string, unknown>, saved);
  return Object.keys(byField).length > 0 ? { ...c, accountUpdates: byField } : c;
}

/** The updates a case carries (`withAccountUpdates`); none when it carries nothing in that shape. */
export function accountUpdatesOn(c: Record<string, unknown>): UpdatesByField {
  const v = c.accountUpdates;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as UpdatesByField) : {};
}

/** A receipt field's road label ("I-485 receipt number", "Work permit receipt number") as the thing it's for. */
export function receiptThing(label: string): string {
  return label.replace(/\s+receipt number$/i, "");
}
