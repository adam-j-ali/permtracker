/**
 * A new date under the same status. USCIS's status page prints a day with most statuses ("On November 3, 2026, we
 * scheduled ..."), and it sometimes moves that day on while the status keeps its wording: an appointment set again, or a
 * case somebody has acted on. USCIS doesn't say which, so the alert says only what was printed.
 *
 * Told once per new day, and only for a later day than the one the watcher was last told: a page that prints an older
 * day again says nothing new. While RECEIPT_DATE_ALERT_OPEN is off, no day is kept for this and nothing is owed.
 */
import type { Doc } from "../_generated/dataModel";
import { RECEIPT_DATE_ALERT_OPEN } from "./receiptDateOpen";

type Held = Pick<Doc<"uscisReceipts">, "status" | "uscisOn">;
type Told = Pick<Doc<"uscisWatches">, "lastAlertedStatus" | "lastAlertedOn">;

/** The newest day USCIS has printed under the receipt's current status, once this check is counted. */
export function newestDay(held: Held, r: { status: string; uscisOn?: string }): string | undefined {
  if (!RECEIPT_DATE_ALERT_OPEN) return undefined;
  const before = held.status === r.status ? held.uscisOn : undefined;
  return r.uscisOn && (before === undefined || r.uscisOn > before) ? r.uscisOn : before;
}

/** What a watcher is owed an email about: the status changed, or its date did; null when they've been told it all. */
export function owedChange(told: Told, now: Held): "status" | "date" | null {
  if (now.status === undefined || told.lastAlertedStatus === undefined) return null;
  if (now.status !== told.lastAlertedStatus) return "status";
  return RECEIPT_DATE_ALERT_OPEN && now.uscisOn !== undefined && told.lastAlertedOn !== undefined && now.uscisOn > told.lastAlertedOn ? "date" : null;
}
