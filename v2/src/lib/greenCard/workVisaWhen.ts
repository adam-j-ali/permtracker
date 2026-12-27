/**
 * The one line that says when under an H-1B's, H-2A's, H-2B's or CW-1's road on the home, from what its case page
 * already states: the case's own dates ahead by the names every list calls them (workVisaDeadlines), when a petition
 * can be filed (h1bPetitionWindow), DOL's limit on an LCA and how long the petition took others (H1bWaitNote's lines).
 * An answer somebody is waiting for comes first, then the wait the case is in, then the next day ahead. Null when the
 * case page has no day for where the case stands: an H-2 case waiting on DOL, whose own page has the estimate.
 */
import { petitionRevokedOn } from "@convex/lib/laterDecisions";
import { workVisaDeadlines, WORK_VISA_OPENINGS, type WorkVisaDeadline, type WorkVisaDeadlineCase, type WorkVisaDeadlineType } from "@convex/lib/perm/deadlines/workVisaDeadlines";
import { h1bDeniedOn } from "@convex/lib/perm/workVisa";
import { h1bPetitionWindow } from "@convex/lib/road/h1bPetitionWindow";

import { h1bPaceLead, LCA_LIMIT_LINE, ownH1bPace, visaPetitionWhen, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { lcaClosed } from "@/lib/lcaClosed";

/** What someone has to answer: said first, and late too, since it stays on the case until it's answered. */
const ANSWERS: ReadonlySet<string> = new Set(["rfe_due", "h2_deficiency_response_due", "h2_appeal_due"]);

const isOpening = (d: WorkVisaDeadline) => WORK_VISA_OPENINGS.has(d.type as WorkVisaDeadlineType);

/** A date by its own name, as a sentence: ahead as it's called, an opening that has come as open, a passed one as past. */
function said(d: WorkVisaDeadline, day: (iso: string) => string): string {
  if (isOpening(d) && d.daysUntil <= 0) return `${d.label.replace(/ opens$/, "")} is open now.`;
  const label = d.daysUntil >= 0 ? d.label : d.label.replace(/ closes$/, " closed").replace(/ due$/, " was due");
  return `${label} ${day(d.date)}.`;
}

export interface WorkVisaFacts {
  figures: StepFiguresPayload | null;
  /** Whether a case may keep the day its premium processing started (usePremiumFormsOpen). */
  premiumKept: boolean;
}

export function workVisaWhen(c: Record<string, unknown>, { figures, premiumKept }: WorkVisaFacts, today: string, day: (iso: string) => string): string | null {
  if (petitionRevokedOn(c)) return null;
  // The six-year limit has its own line and bar on the H-1B's card, under the map.
  const dates = workVisaDeadlines(c as WorkVisaDeadlineCase, today).filter((d) => d.type !== "h1b_six_years_end");
  const answer = dates.find((d) => ANSWERS.has(d.type));
  if (answer) return said(answer, day);
  const premium = dates.find((d) => d.type === "premium_action_due");
  if (premium) return said(premium, day);
  const waiting = (c.caseType === "h1b" ? h1bWait(c, figures, premiumKept, today, day) : null) ?? visaPetitionWhen(c, figures, today, day)?.line;
  if (waiting) return waiting;

  const season = typeof c.h2EndDate === "string" && c.h2PetitionApprovalDate && c.h2EndDate >= today ? c.h2EndDate : null;
  const ahead = dates.find((d) => (isOpening(d) ? d.daysUntil > 0 : d.daysUntil >= 0));
  if (season && (!ahead || season <= ahead.date)) return `The season ends ${day(season)}.`;
  if (ahead) {
    const extension = ahead.type === "h1b_stay_ends" ? dates.find((d) => d.type === "h1b_extension_filing_opens") : undefined;
    return extension ? `${said(ahead, day)} ${said(extension, day)}` : said(ahead, day);
  }
  // Nothing ahead: the last window that closed with nothing filed, else a filing that's open with no last day.
  const last = dates.findLast((d) => !isOpening(d)) ?? dates.findLast(isOpening);
  return last ? said(last, day) : missingDate(c);
}

/** What an H-1B is waiting on: DOL's decision on the LCA, the day the petition can go in, or USCIS's on the petition. */
function h1bWait(c: Record<string, unknown>, figures: StepFiguresPayload | null, premiumKept: boolean, today: string, day: (iso: string) => string): string | null {
  const petition = !!(c.h1bFilingDate || c.h1bReceiptNumber || c.h1bApprovalDate) || h1bDeniedOn(c) !== null;
  if (c.lcaFilingDate && !c.lcaCertificationDate && !petition && !lcaClosed(c.liveStatus as string | undefined)) return LCA_LIMIT_LINE;
  const window = h1bPetitionWindow(c, today);
  if (window) return window[0] ?? null;
  const own = ownH1bPace(c, figures?.h1b, premiumKept);
  return own ? `${h1bPaceLead(own, today)} ${day(own.by)}.${own.by < today ? " That day has passed." : ""}` : null;
}

/** The one date the case page asks for to say the days ahead, only while it's missing and still matters. */
function missingDate(c: Record<string, unknown>): string | null {
  if (c.caseType === "h1b") {
    if (h1bDeniedOn(c)) return null;
    if (!c.h1bFilingDate && !c.h1bReceiptNumber && !c.h1bApprovalDate) return c.h1bStartDate || lcaClosed(c.liveStatus as string | undefined) ? null : "Add the day the job starts to see when the petition can be filed.";
    return c.h1bApprovalDate && !c.h1bEndDate ? "Add the day your H-1B ends to see when an extension can be filed." : null;
  }
  const filed = c.h2ApplicationDate || c.h2CaseNumber || c.h2CertificationDate || c.h2PetitionFilingDate || c.h2ReceiptNumber || c.h2PetitionApprovalDate;
  return !c.h2DateOfNeed && !filed ? "Add the date of need to see when each filing opens." : null;
}
