/**
 * Whether a pasted case's wait is normal, set against everyone who filed the same form the same month, by our receipt
 * sample (filedWithYou.ts): the share decided already is the measure, so nobody's average has to fit.
 */
import type { FiledWithYou } from "@/lib/filedWithYou";
import { outlookView, type OutlookSet } from "@/lib/monthAhead";
import { longDate, monthYear } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

export interface GroupFigures {
  filedWithYou: FiledWithYou | null;
  outlooks: Readonly<Record<string, OutlookSet>>;
}

export interface CaseWait {
  headline: string;
  /** Days in, and what the group has done. */
  line: string;
  /** When the rest are likely decided, where the sum holds for the form. */
  ahead: string | null;
  href: string;
  linkWords: string;
}

/** The verdict by how many of 100 filed with the case are decided while it waits. */
export function waitVerdict(decided: number): string {
  if (decided < 45) return "Yes, so far";
  if (decided <= 55) return "Yes: about half filed with you are still waiting";
  return decided < 90 ? "Longer than most filed with you" : "Longer than nearly everyone filed with you";
}

/** Null where we hold no figure for the form or the month it was filed. */
export function caseWait(form: string | null, filed: string | null, today: string, group: GroupFigures | null): CaseWait | null {
  if (!form || !filed || filed > today || !group) return null;
  const month = filed.slice(0, 7);
  const held = group.filedWithYou?.forms[form];
  const share = held?.shares[month];
  if (!group.filedWithYou || !held || !share) return null;
  const outlooks = group.outlooks[form];
  const view = outlooks?.all ? outlookView(outlooks.all, month) : null;
  const days = daysBetween(filed, today);
  return {
    // "Under 1%" reads as none decided.
    headline: waitVerdict(Number.parseInt(share, 10) || 0),
    line: `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"} in. ${share} of the ${form}s filed in ${monthYear(month) ?? month} are decided on the receipts we check as of ${longDate(group.filedWithYou.asOf.slice(0, 10)) ?? group.filedWithYou.asOf}.`,
    ahead: view?.headline ?? null,
    href: held.officesHref ?? held.monthHref.replace("{month}", month),
    linkWords: held.officesHref ? "When does your field office reach you?" : "See everyone who filed that month",
  };
}
