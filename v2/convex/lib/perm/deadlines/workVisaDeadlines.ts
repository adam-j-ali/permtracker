/**
 * An H-1B or H-2 case's dates ahead: when each filing may go in, the windows that close, the stay's end and the limit
 * on time in status. Every day comes from the regulations' rules in calculators/h1b.ts and h2.ts; this only decides
 * which apply to the case as it stands.
 *
 * A filing's opening stays listed until the filing is made, even once it has passed (the window is open then). A day
 * with nothing that marks it done (the stay's end, the recruitment report, the limit) stays listed until it passes. A
 * request for evidence on the petition is due the day its notice prints and stays listed, late too, until it's answered.
 * A denied H-1B petition lists none of its own days (the stay it asked for, an extension, a request): only the six years.
 * USCIS's last day on a premium petition (calculators/casePremium.ts) is USCIS's to meet, so it's listed until it passes.
 *
 * The central deadline list (extractActiveDeadlines) reads this for an H-1B or H-2 case, so the dashboard, both
 * calendars, the reminders and the weekly summary list these dates by these names.
 */

import { daysBetween } from "../../time";
import { calendarDay, extensionFilingOpens, gracePeriodEnd, h1bPetitionFilingOpens, lcaFilingOpens, sixYearEnd, timelyExtensionWorkThrough } from "../calculators/h1b";
import { casePremium, premiumDeadlineLabel } from "../calculators/casePremium";
import type { PremiumForm } from "../calculators/premiumClock";
import { cw1ApplicationOpens, cw1GraceEnd, h2aApplicationDue, h2aJobOrderWindow, h2bApplicationWindow, h2DeficiencyResponseDue, h2AppealDue, h2ThreeYearEnd } from "../calculators/h2";
import { requestDueLabel, requestNoticeOf, rfeEntriesOn, WORK_VISA_RFE_FORMS, type RequestNotice, type RfeEntryForm } from "../rfeForms";
import { requestsLeft } from "../openRequests";
import { caseTypeOf, h1bDeniedOn, type CaseType, type WorkVisaTextField } from "../workVisa";

export const WORK_VISA_DEADLINE_TYPES = [
  "lca_filing_opens",
  "h1b_petition_filing_opens",
  "h1b_extension_filing_opens",
  "h1b_stay_ends",
  "h1b_extension_work_ends",
  "h1b_six_years_end",
  "h2_job_order_opens",
  "h2_job_order_closes",
  "h2_application_opens",
  "h2_application_closes",
  "h2a_application_due",
  "h2_recruitment_report_due",
  "h2_deficiency_response_due",
  "h2_appeal_due",
  "h2_three_years_end",
  "work_visa_grace_ends",
] as const;
export type WorkVisaDeadlineType = (typeof WORK_VISA_DEADLINE_TYPES)[number];

/** What each date is called wherever it's listed: the case page, the dashboard, the calendars and the reminders. */
export const WORK_VISA_DEADLINE_LABELS: Record<WorkVisaDeadlineType, string> = {
  lca_filing_opens: "LCA filing opens",
  h1b_petition_filing_opens: "H-1B petition filing opens",
  h1b_extension_filing_opens: "H-1B extension filing opens",
  h1b_stay_ends: "H-1B stay ends",
  h1b_extension_work_ends: "Work on a pending H-1B extension ends",
  h1b_six_years_end: "Six years in H-1B end",
  h2_job_order_opens: "H-2A job order window opens",
  h2_job_order_closes: "H-2A job order window closes",
  h2_application_opens: "Labor certification filing opens",
  h2_application_closes: "H-2B application window closes",
  h2a_application_due: "H-2A application due",
  h2_recruitment_report_due: "Recruitment report due",
  h2_deficiency_response_due: "Answer to the notice of deficiency due",
  h2_appeal_due: "Appeal of DOL's decision due",
  h2_three_years_end: "Three years in H-2 end",
  work_visa_grace_ends: "Grace period after the job ends",
};

/**
 * The days a filing may first go in. Each is a day to act from, never one a person can miss: once it has passed the
 * window is open, so no list shows it as late and no reminder is sent for it (as with the ETA 9089 window's opening).
 */
export const WORK_VISA_OPENINGS: ReadonlySet<WorkVisaDeadlineType> = new Set<WorkVisaDeadlineType>([
  "lca_filing_opens",
  "h1b_petition_filing_opens",
  "h1b_extension_filing_opens",
  "h2_job_order_opens",
  "h2_application_opens",
]);

/** Whether a deadline type is one of an H-1B or H-2 case's. */
export function isWorkVisaDeadlineType(type: string): type is WorkVisaDeadlineType {
  return (WORK_VISA_DEADLINE_TYPES as readonly string[]).includes(type);
}

/** Every date an H-1B or H-2 case can have ahead: its own kinds, and those it shares with a green card case. */
export type WorkVisaCaseDeadlineType = WorkVisaDeadlineType | "rfe_due" | "premium_action_due";

export interface WorkVisaDeadline {
  type: WorkVisaCaseDeadlineType;
  label: string;
  /** YYYY-MM-DD */
  date: string;
  /** Days from today; negative once it has passed. */
  daysUntil: number;
  /** A request for evidence's own entry, and the form it's on. */
  entryId?: string;
  requestForm?: RfeEntryForm;
  /** It's a notice of intent to deny or revoke instead. */
  requestNotice?: RequestNotice;
  /** The form USCIS's premium day is on. */
  premiumForm?: PremiumForm;
}

/** A request for evidence as the case holds it (rfeForms.ts). */
interface HeldRequest {
  id?: string;
  form?: string | null;
  notice?: string | null;
  receivedDate?: string;
  responseDueDate?: string;
  responseSubmittedDate?: string;
}

export type WorkVisaDeadlineCase = Partial<Record<WorkVisaTextField, string | null>> & {
  caseType?: CaseType | null;
  h1bRecapturedDays?: number | null;
  rfeEntries?: readonly HeldRequest[] | null;
  /** The day USCIS received the I-907, on an H-1B or H-2B petition with premium processing. */
  premiumStartDate?: string | null;
};

/** A rule's answer, or nothing while a date it needs is missing or isn't a real day. */
function ruled<T>(rule: () => T): T | null {
  try {
    return rule();
  } catch {
    return null;
  }
}

/**
 * The last day work may go on while an extension waits: only one filed on time, between the day the extension's window
 * opens and the stay's last day (8 CFR 274a.12(b)(20)). A filing from before that window belongs to an earlier stay.
 */
function extensionWorkEnds(filed: string | null, stayEnds: string | null): string | null {
  if (!filed || !stayEnds || filed > stayEnds || filed < extensionFilingOpens(stayEnds)) return null;
  return timelyExtensionWorkThrough(stayEnds);
}

/**
 * An H-1B that ends, or is about to, while the same person's I-140 waits: a pending petition doesn't extend the stay, and
 * an extension has to be filed before the stay ends (8 CFR 214.1(c)(4)). From the day the extension's own window opens;
 * null once an extension is filed on time, the I-140 is decided, or a date it needs is missing.
 */
export function h1bEndsWhileI140Waits(
  h1b: { h1bEndDate?: string | null; h1bExtensionFilingDate?: string | null; h1bApprovalDate?: string | null; h1bDenialDate?: string | null },
  i140: { i140FilingDate?: string | null; i140ReceiptDate?: string | null; i140ReceiptNumber?: string | null; i140ApprovalDate?: string | null; i140DenialDate?: string | null },
  today: string,
): { ends: string; ended: boolean } | null {
  const real = (date: string | null | undefined) => (date ? ruled(() => (calendarDay(date, "date"), date)) : null);
  const ends = real(h1b.h1bEndDate);
  const filed = real(i140.i140FilingDate) ?? real(i140.i140ReceiptDate);
  // USCIS gives the receipt number once the petition is in, so one with no day typed waits too.
  const waits = filed ? filed <= today : !!i140.i140ReceiptNumber;
  if (!ends || !waits || i140.i140ApprovalDate || i140.i140DenialDate || h1bDeniedOn(h1b) !== null) return null;
  if (today < extensionFilingOpens(ends) || extensionWorkEnds(real(h1b.h1bExtensionFilingDate), ends)) return null;
  return { ends, ended: ends < today };
}

/** The dates ahead for an H-1B or H-2 case, soonest first; none for a green card case. */
export function workVisaDeadlines(c: WorkVisaDeadlineCase, today: string): WorkVisaDeadline[] {
  const kind = caseTypeOf({ caseType: c.caseType ?? undefined });
  const out: WorkVisaDeadline[] = [];
  const denied = kind === "h1b" && h1bDeniedOn(c) !== null;
  const put = (type: WorkVisaDeadlineType, date: string | null, keep: boolean) => {
    if (date && keep) out.push({ type, label: WORK_VISA_DEADLINE_LABELS[type], date, daysUntil: daysBetween(today, date) });
  };
  const notPast = (date: string | null) => !!date && date >= today;
  /** A day the case holds as it is, once it's a real day. */
  const held = (date: string | null | undefined, field: string) => (date ? ruled(() => (calendarDay(date, field), date)) : null);

  /**
   * The grace period after the job ends, 60 days or the end of the stay, whichever comes first: an H-1B's by 8 CFR
   * 214.1(l)(2), an H-2's by 8 CFR 214.2(h)(13)(i)(C). A CW-1's is 30 days (cw1GraceEnd). Unsaid until the case holds that end, which can be the sooner.
   */
  const grace = (jobEnded: string | null | undefined, field: string, validityEnd: string | null) => {
    const last = held(jobEnded, field);
    const ends = last && validityEnd ? (kind === "cw1" ? cw1GraceEnd(last, validityEnd) : gracePeriodEnd({ jobEnded: last, validityEnd })) : null;
    put("work_visa_grace_ends", ends, notPast(ends));
  };

  if (kind === "h1b") {
    const lcaStart = c.lcaStartDate;
    const start = c.h1bStartDate;
    const end = c.h1bEndDate;
    const first = c.h1bFirstStatusDate;
    // DOL and USCIS each give a filing its number once it's in, so a case holding one has nothing left to open. Nor does
    // one whose stay or LCA has begun: neither starts before it was granted (h1bSteps reads the same).
    const begun = (day: string | null | undefined) => !!day && day <= today;
    const petitionFiled = !!c.h1bFilingDate || !!c.h1bApprovalDate || !!c.h1bReceiptNumber || begun(start);
    const lcaFiled = !!c.lcaFilingDate || /^I-\d/i.test(c.lcaCaseNumber ?? "") || begun(lcaStart);
    put("lca_filing_opens", lcaStart ? ruled(() => lcaFilingOpens(lcaStart)) : null, !lcaFiled);
    put("h1b_petition_filing_opens", start ? ruled(() => h1bPetitionFilingOpens(start)) : null, !petitionFiled && !denied);
    const endDay = held(end, "h1bEndDate");
    const workEnds = extensionWorkEnds(held(c.h1bExtensionFilingDate, "h1bExtensionFilingDate"), endDay);
    put("h1b_extension_filing_opens", end ? ruled(() => extensionFilingOpens(end)) : null, notPast(endDay) && !denied && !workEnds);
    put("h1b_stay_ends", endDay, notPast(endDay) && !denied);
    put("h1b_extension_work_ends", workEnds, notPast(workEnds) && !denied);
    grace(c.h1bJobEndedDate, "h1bJobEndedDate", denied ? null : endDay);
    const sixYears = first ? ruled(() => sixYearEnd({ firstStatusDay: first, recapturedDays: c.h1bRecapturedDays ?? 0 })) : null;
    put("h1b_six_years_end", sixYears, notPast(sixYears));
  } else if (kind === "h2a" || kind === "h2b" || kind === "cw1") {
    const need = c.h2DateOfNeed;
    // DOL gives the application its own number when it's filed, so a case holding one has no window left to file in.
    const filed = !!c.h2ApplicationDate || /^[HC]-\d/i.test(c.h2CaseNumber ?? "");
    if (kind === "h2a") {
      const jobOrder = need ? ruled(() => h2aJobOrderWindow(need)) : null;
      put("h2_job_order_opens", jobOrder?.opens ?? null, !c.h2JobOrderDate && !filed);
      put("h2_job_order_closes", jobOrder?.closes ?? null, !c.h2JobOrderDate && !filed);
      put("h2a_application_due", need ? ruled(() => h2aApplicationDue(need)) : null, !filed);
    } else if (kind === "cw1") {
      // A CW-1 application has a first day and no last one (20 CFR 655.420(b)).
      put("h2_application_opens", need ? ruled(() => cw1ApplicationOpens(need)) : null, !filed);
    } else {
      const window = need ? ruled(() => h2bApplicationWindow(need)) : null;
      put("h2_application_opens", window?.opens ?? null, !filed);
      put("h2_application_closes", window?.closes ?? null, !filed);
    }
    // Late, it stays: DOL denies an application whose notice goes unanswered (20 CFR 655.32(a), 655.432(a)), so a miss is a real one.
    const notice = c.h2DeficiencyDate;
    put(
      "h2_deficiency_response_due",
      notice ? ruled(() => h2DeficiencyResponseDue(kind, notice)) : null,
      !c.h2DeficiencyResponseDate && !c.h2CertificationDate && !c.h2PetitionFilingDate && !c.h2DenialDate,
    );
    // Late, it stays too: the decision is final with no appeal. A certification after it means it was reversed, one on
    // its own day is the part DOL granted, and a petition filed on that part leaves the appeal open until its last day.
    const denial = c.h2DenialDate;
    const appealDue = denial ? ruled(() => h2AppealDue(denial)) : null;
    const reversed = !!denial && !!c.h2CertificationDate && c.h2CertificationDate > denial;
    put("h2_appeal_due", appealDue, !c.h2ReviewRequestDate && !reversed && (!c.h2PetitionFilingDate || notPast(appealDue)));
    const report = held(c.h2RecruitmentReportDue, "h2RecruitmentReportDue");
    put("h2_recruitment_report_due", report, notPast(report));
    grace(c.h2JobEndedDate, "h2JobEndedDate", held(c.h2EndDate, "h2EndDate"));
    // The three years are an H-2's; a CW-1 is limited by its petitions, not by years (8 CFR 214.2(w)(18)(v)).
    const first = kind === "cw1" ? null : c.h2FirstStatusDate;
    const threeYears = first ? ruled(() => h2ThreeYearEnd(first)) : null;
    put("h2_three_years_end", threeYears, notPast(threeYears));
  }

  if (kind !== "green-card") {
    const premium = ruled(() => casePremium({ ...c, caseType: kind }, today));
    const by = premium?.clock.phase === "running" ? premium.clock.deadline : null;
    if (premium && by && notPast(by)) {
      out.push({ type: "premium_action_due", label: premiumDeadlineLabel(premium.form), date: by, daysUntil: daysBetween(today, by), premiumForm: premium.form });
    }
    for (const form of WORK_VISA_RFE_FORMS) {
      const open = requestsLeft(c, rfeEntriesOn(c.rfeEntries, form)).find((e) => e.receivedDate && !e.responseSubmittedDate);
      const due = held(open?.responseDueDate, "responseDueDate");
      if (open && due && !denied) {
        const notice = requestNoticeOf(open);
        out.push({ type: "rfe_due", label: requestDueLabel(notice, kind === "cw1" ? "I-129CW" : form), ...(notice ? { requestNotice: notice } : {}), date: due, daysUntil: daysBetween(today, due), ...(open.id ? { entryId: open.id } : {}), requestForm: form });
      }
    }
  }

  return out.sort((a, b) => a.date.localeCompare(b.date));
}
