/**
 * The one thing to do now on the person's own road, shown at the top of their home ("To do now"). The soonest deadline
 * first: a request for information or evidence, or DOL's audit, by its due day, filing the I-140 before the PERM certification runs out
 * (calculateI140FilingDeadline, the one rule), or asking for a denied PERM to be reviewed within its 30 days
 * (denialReviewDeadline, the one rule), or filing the PERM by its last day, once it can be filed. With no deadline: fixing two saved dates that can't both be right, then asking USCIS about a case once it's outside normal processing
 * (caseInquiry's answer), then filing the I-485 once USCIS takes one for the priority date. Nothing when there's nothing to do.
 * The deadlines alone (`roadDeadlines`) are what the case page and the calendar show too. Pure, so the tests read it
 * directly.
 */
import { i539AnswerDue } from "@convex/lib/i539";
import { calculateI140FilingDeadline, daysBetween, denialReviewDeadline, dolRequestsLeft, greenCardPathOf, REQUEST_NOTICE_NAMES, requestNoticeOf, requestsLeft, RFE_FORM_WORDS, rfeFormOf } from "@convex/lib/perm";
import { i140Filed, i485Filed, type FiledInput } from "@convex/lib/perm/filed";
import { auditAsOne, openAudit } from "@convex/lib/perm/deadlines/auditAnswer";
import { longDate } from "@convex/lib/months";
import { permFilingDays } from "@convex/lib/road/recruitmentDays";
import type { DolReviewStanding } from "@convex/lib/perm/calculators/denialReview";

import type { StepInquiry } from "@/lib/caseInquiry";
import { immediateRelative } from "@/lib/caseRoadView";
import { isoDayOrNull } from "@convex/lib/dateValidation";

export interface DoNow {
  label: string;
  href: string;
}

// An RFE names its form (rfeForms.ts): the line names the I-485, the work permit or the travel document for one on it;
// the petition's stays plain, its form being the I-140, an I-360 or an I-526 (petitionFormOf).
type Entry = { form?: string | null; notice?: string | null; responseDueDate?: string | null; responseSubmittedDate?: string | null };

/** The parts of the person's own case the action reads. */
export interface DoNowCase extends Omit<FiledInput, "caseBasis"> {
  _id: string;
  eta9089AuditDate?: string | null;
  eta9089AuditDueDate?: string | null;
  eta9089AuditResponseDate?: string | null;
  eta9089CertificationDate?: string | null;
  eta9089DenialDate?: string | null;
  eta9089ReconsiderationDate?: string | null;
  eta9089ReconsiderationDeniedDate?: string | null;
  eta9089BalcaRequestDate?: string | null;
  caseNumber?: string | null;
  liveStatus?: string | null;
  dolReview?: DolReviewStanding | null;
  greenCardPath?: "adjustment" | "consular" | null;
  rfiEntries?: readonly Entry[] | null;
  rfeEntries?: readonly Entry[] | null;
  i539RfeDueDate?: string | null;
  i539RfeAnsweredDate?: string | null;
  i539ApprovalDate?: string | null;
  i539DenialDate?: string | null;
  familyCategory?: string | null;
  /** The day an I-485 for the case's priority date can go in (src/lib/visaAvailability.ts withVisaCurrent). */
  i485OpensOn?: string | null;
}

/** A dated thing to do on the road: what, and the last day for it. */
export interface RoadDeadline {
  due: string;
  what: string;
}

export function inDays(due: string, today: string): string {
  const n = daysBetween(today, due);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
}

/** Every deadline still ahead on the road (today included), soonest first. */
export function roadDeadlines(c: Omit<DoNowCase, "_id">, today: string): RoadDeadline[] {
  const deadlines: RoadDeadline[] = [];
  const open = (entries: readonly Entry[] | null | undefined, what: (e: Entry) => string) => {
    for (const e of entries ?? []) {
      const due = isoDayOrNull(e.responseDueDate);
      if (due && !e.responseSubmittedDate && due >= today) deadlines.push({ due, what: what(e) });
    }
  };
  // DOL's audit, by the one rule (openAudit): a letter also logged as a request is said once, as the audit.
  const audit = openAudit(c as Parameters<typeof openAudit>[0], today);
  if (audit && audit.due >= today) deadlines.push({ due: audit.due, what: "Your employer has to answer DOL's audit" });
  // Without a request its form's decision ended (openRequests.ts), answered or not.
  open(dolRequestsLeft(c, [...((auditAsOne(c as Parameters<typeof auditAsOne>[0]).rfiEntries ?? []) as readonly Entry[])]), () => "Your employer has to answer DOL's request for information");
  open(requestsLeft(c, [...(c.rfeEntries ?? [])]), (e) => {
    const form = rfeFormOf(e);
    const notice = requestNoticeOf(e);
    const sent = notice ? REQUEST_NOTICE_NAMES[notice] : "request for evidence";
    return form === "I-140" ? `Answer USCIS's ${sent}` : `Answer USCIS's ${sent} on your ${RFE_FORM_WORDS[form]}`;
  });
  // The person's own I-539 keeps its request apart from the case's (convex/lib/i539.ts).
  const i539Due = isoDayOrNull(i539AnswerDue(c));
  if (i539Due && i539Due >= today) deadlines.push({ due: i539Due, what: "Answer USCIS's request for evidence on your I-539" });
  // Before the first day it can be filed there's nothing to do yet: the road shows both days.
  const filing = permFilingDays(c);
  if (filing?.opens && filing.closes && filing.opens <= today && filing.closes >= today) deadlines.push({ due: filing.closes, what: "Your employer has to file your PERM" });
  const certified = isoDayOrNull(c.eta9089CertificationDate);
  if (certified && !i140Filed(c)) {
    const due = calculateI140FilingDeadline(certified);
    if (due >= today) deadlines.push({ due, what: "File your I-140" });
  }
  // A denied PERM: the employer asks DOL to reconsider, or BALCA to review, within 30 days of the letter (or of
  // reconsideration upholding it). The employer files it, so it's said as theirs to do.
  const review = denialReviewDeadline({
    eta9089CertificationDate: isoDayOrNull(c.eta9089CertificationDate),
    eta9089DenialDate: isoDayOrNull(c.eta9089DenialDate),
    eta9089ReconsiderationDate: isoDayOrNull(c.eta9089ReconsiderationDate),
    eta9089ReconsiderationDeniedDate: isoDayOrNull(c.eta9089ReconsiderationDeniedDate),
    eta9089BalcaRequestDate: isoDayOrNull(c.eta9089BalcaRequestDate),
    // DOL's record can show the request already made, which ends the deadline.
    caseNumber: c.caseNumber,
    liveStatus: c.liveStatus,
    dolReview: c.dolReview,
  });
  if (review && review.date >= today) {
    deadlines.push({
      due: review.date,
      what: review.kind === "review" ? "Your employer can ask DOL to reconsider your PERM" : "Your employer can ask BALCA to review your PERM",
    });
  }
  return deadlines.sort((a, b) => a.due.localeCompare(b.due));
}

/** A deadline as one line: what, by when, and how far off. */
export function deadlineLine(d: RoadDeadline, today: string): string {
  return `${d.what} by ${longDate(d.due) ?? d.due}, ${inDays(d.due, today)}`;
}

/** `petitionDone`: the road is past its petition, at the visa or the I-485. */
export function doNowOf(c: DoNowCase, today: string, inquiries: readonly StepInquiry[], petitionDone: boolean, datesClash: string | null = null): DoNow | null {
  const href = `/cases/${c._id}`;
  const soonest = roadDeadlines(c, today)[0];
  if (soonest) return { label: deadlineLine(soonest, today), href };
  // Nothing past this point can be trusted, or dated, while two saved dates can't both be right.
  if (datesClash) return { label: `Fix a date on this case: ${datesClash}`, href };

  const askable = inquiries.find(
    (q) => q.kind === "answer" && (q.answer.kind === "now" || (q.answer.kind === "default" && q.answer.now)),
  );
  if (askable) return { label: `You can ask USCIS about your ${askable.form} now`, href: "/tools/uscis-case-inquiry" };

  const filing = petitionDone ? i485FilingLine(c, today) : null;
  return filing ? { label: filing.replace(/\.$/, ""), href } : null;
}

/** When a case past its petition can file its I-485, in one sentence; null once it's filed or while no day is known. */
export function i485FilingLine(c: DoNowCase, today: string): string | null {
  // A consular case never files an I-485: its documents go to NVC, and the consulate issues the visa.
  const path = greenCardPathOf(c as never);
  // An immediate relative has no line, so nothing opens or closes.
  const opens = immediateRelative(c as never) ? today : isoDayOrNull(c.i485OpensOn);
  if (!opens || path === "consular" || i485Filed(c)) return null;
  // Until the case says US or consulate, the I-485 is only for someone in the United States.
  return `${path ? "You" : "If you're in the United States, you"} can file your I-485 ${opens <= today ? "now" : `from ${longDate(opens)}`}.`;
}
