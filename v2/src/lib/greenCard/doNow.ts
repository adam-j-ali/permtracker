/**
 * The one thing to do now on the person's own road, shown at the top of their home ("To do now"). The soonest deadline
 * first: a request for information or evidence by its due day, then filing the I-140 before the PERM certification
 * runs out (calculateI140FilingDeadline, the one rule). With no deadline: asking USCIS about a case once it's outside
 * normal processing (caseInquiry's answer), then filing the I-485 once the priority date is current. Nothing when
 * there's nothing to do. Pure, so the tests read it directly.
 */
import { calculateI140FilingDeadline, daysBetween } from "@convex/lib/perm";
import { longDate } from "@convex/lib/months";

import type { StepInquiry } from "@/lib/caseInquiry";

export interface DoNow {
  label: string;
  href: string;
}

type Entry = { responseDueDate?: string | null; responseSubmittedDate?: string | null };

/** The parts of the person's own case the action reads. */
export interface DoNowCase {
  _id: string;
  eta9089CertificationDate?: string | null;
  i140FilingDate?: string | null;
  i485FilingDate?: string | null;
  i485ReceiptDate?: string | null;
  rfiEntries?: readonly Entry[] | null;
  rfeEntries?: readonly Entry[] | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const iso = (v: unknown): string | null => (typeof v === "string" && ISO.test(v) ? v : null);

function inDays(due: string, today: string): string {
  const n = daysBetween(today, due);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
}

export function doNowOf(c: DoNowCase, today: string, inquiries: readonly StepInquiry[], lineCurrent: boolean): DoNow | null {
  const href = `/cases/${c._id}`;
  const deadlines: { due: string; what: string }[] = [];
  const open = (entries: readonly Entry[] | null | undefined, what: string) => {
    for (const e of entries ?? []) {
      const due = iso(e.responseDueDate);
      if (due && !e.responseSubmittedDate && due >= today) deadlines.push({ due, what });
    }
  };
  open(c.rfiEntries, "Answer DOL's request for information");
  open(c.rfeEntries, "Answer USCIS's request for evidence");
  const certified = iso(c.eta9089CertificationDate);
  if (certified && !iso(c.i140FilingDate)) {
    const due = calculateI140FilingDeadline(certified);
    if (due >= today) deadlines.push({ due, what: "File your I-140" });
  }
  const soonest = [...deadlines].sort((a, b) => a.due.localeCompare(b.due))[0];
  if (soonest) return { label: `${soonest.what} by ${longDate(soonest.due) ?? soonest.due}, ${inDays(soonest.due, today)}`, href };

  const askable = inquiries.find(
    (q) => q.kind === "answer" && (q.answer.kind === "now" || (q.answer.kind === "default" && q.answer.now)),
  );
  if (askable) return { label: `You can ask USCIS about your ${askable.form} now`, href: "/tools/uscis-case-inquiry" };

  if (lineCurrent && !iso(c.i485FilingDate) && !iso(c.i485ReceiptDate)) {
    return { label: "Your priority date is current: you can file your I-485", href };
  }
  return null;
}
