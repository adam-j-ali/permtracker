import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { normaliseFlagCaseNumber } from "@/lib/flagCaseNumber";
import { shownStatus, type ReceiptSeen } from "@/lib/myReceipts";

/**
 * Where each number in an account's own list stands (Settings, "Your numbers"): what the account already knows of it
 * (convex/accountNumbers.ts), else our copies of the agencies' records (/api/account-numbers).
 */

export type AccountNumberList = NonNullable<FunctionReturnType<typeof api.accountNumbers.list>>;
export type AccountNumberRow = AccountNumberList["rows"][number];

/**
 * What /api/account-numbers answers for one page of the list: each number's status in our records, null for a number
 * they don't hold. A number whose read failed is absent, so it's never shown as having no record.
 */
export interface NumberStatusesPayload {
  dol: Record<string, { status: string | null; since: string | null } | null>;
  receipts: Record<string, ReceiptSeen | null>;
}

/** A number's status and its day, or why there's none to show. */
export interface NumberPlace {
  status: string | null;
  /** A receipt's status group, for its badge. */
  grp: string | null;
  since: string | null;
  unread: string;
}

/** What a receipt with no status yet says: an alert is reading it, or it's there to be looked up. */
export const unreadReceipt = (followed: boolean): string => (followed ? "Checking with USCIS" : "Not read yet. Look up the number to see the status");

const LOADING = "Reading its status";
const FAILED = "Its status couldn't be read just now";

export function numberPlace(row: AccountNumberRow, read: NumberStatusesPayload | "loading" | "failed"): NumberPlace {
  const none = (unread: string): NumberPlace => ({ status: null, grp: null, since: null, unread });
  if (row.kind === "case") {
    if (row.live) return { ...row.live, grp: null, unread: "" };
    const number = normaliseFlagCaseNumber(row.number)?.caseNumber;
    if (!number) return none("Not a DOL case number, so it has no status");
    if (read === "loading") return none(LOADING);
    const held = read === "failed" ? undefined : read.dol[number];
    if (held?.status) return { status: held.status, since: held.since, grp: null, unread: "" };
    return none(held === undefined ? FAILED : "DOL shows no record of it yet");
  }
  const seen = typeof read === "object" ? read.receipts[row.number] : undefined;
  const shown = shownStatus(row.watch, seen ?? null);
  if (shown) return { status: shown.status, grp: shown.grp, since: shown.sinceDay, unread: "" };
  if (row.decided) return { status: row.decided.grp === "approved" ? "Approved" : "Denied", grp: row.decided.grp, since: row.decided.day, unread: "" };
  const followed = row.watch?.state === "on" && !row.watch.notFound;
  if (followed) return none(unreadReceipt(true));
  if (read === "loading") return none(LOADING);
  return none(seen === undefined ? FAILED : unreadReceipt(false));
}
