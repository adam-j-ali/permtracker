/**
 * Where a receipt stands among the cases USCIS received the same month, in a sentence (ReceiptFigures.cohort): said on
 * the home's peer line and on a case's own receipt, so the two never differ.
 */
import { FILED_WITH_WORDS } from "@/lib/i485FiledWith";
import { I485_KINDS_LINE, mixesKinds } from "@/lib/i485Kinds";
import type { ReceiptFigures, ShownStatus } from "@/lib/myReceipts";
import { progressShare } from "@/lib/uscisSample";
import { monthYear } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { isFinalStatus } from "@convex/lib/uscisWatch";
import type { PeerStanding } from "./home";

/** ", yours among them": where the person stands in the group the line is about. */
export function yoursClause(standing: PeerStanding | null, waiting: number, counted: number): string {
  if (standing === null) return "";
  if (standing === "waiting") return waiting > 0 ? ` Yours is among the ${progressShare(waiting, counted)} still waiting.` : " Yours is still waiting.";
  if (standing === "ahead" && waiting > 0) return ` Yours is among them, ahead of the ${progressShare(waiting, counted)} still waiting.`;
  return " Yours is among them.";
}

export const standingOf = (shown: Pick<ShownStatus, "grp" | "status">): PeerStanding =>
  shown.grp === "approved" ? "ahead" : isFinalStatus(shown.grp, shown.status) ? "decided" : "waiting";

/** The month's line for a receipt. `form` names the month's cases, with the kind when the figures are one kind's. */
export function receiptMonthLine(cohort: NonNullable<ReceiptFigures["cohort"]>, form: string, standing: PeerStanding | null): string {
  const month = monthYear(cohort.month) ?? cohort.month;
  const open = 1 - cohort.decided;
  // Somebody already answered has nothing to read into the ones still open.
  const kinds = (standing === "waiting" || standing === null) && open > 0 && mixesKinds(form, cohort.month, cohort.filedWith) ? ` ${I485_KINDS_LINE}` : "";
  return `${progressShare(cohort.decided, cohort.counted)} of the ${withIoeNumbers(`${form}s`)} ${cohort.filedWith ? `${FILED_WITH_WORDS[cohort.filedWith]} in` : "filed in"} ${month} are decided.${yoursClause(standing, open, cohort.counted)}${kinds}`;
}
