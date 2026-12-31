/**
 * A policy document's words, apart from the row that draws them: the row is a client component (its props
 * travel as data), and these are read on the server too (the feeds, the search, the archive).
 */

import {
  ANNOUNCEMENT_TYPES,
  awaitsRegister,
  BALCA_TYPE,
  BILL_TYPE,
  billActionDay,
  COURT_TYPE,
  FILING_TYPE,
  commentWindow,
  DECISION_TYPES,
  DOJ_TYPE,
  DOL_TYPE,
  effectiveState,
  ICE_TYPE,
  OIG_TYPE,
  EMBASSY_TYPE,
  OFLC_TYPE,
  PM_TYPE,
  PRESIDENTIAL_TYPE,
  STATE_TYPE,
  FORM_TYPE,
  MEMO_TYPE,
  USCIS_TYPE,
  WH_TYPE,
} from "@/lib/policyFeed";
import type { CommentCount } from "@/lib/db/policyComments";
import type { PolicyNotice } from "@/lib/db/policyNotices";

import { dayLabel } from "./format";

export function typeLabel(type: string): string {
  if (type === "Rule") return "Final rule";
  if (type === "Proposed Rule") return "Proposed rule";
  if (type === PRESIDENTIAL_TYPE) return "Presidential";
  if (type === WH_TYPE) return "White House";
  if (type === OFLC_TYPE) return "OFLC";
  if (type === USCIS_TYPE) return "USCIS";
  if (type === PM_TYPE) return "Policy Manual";
  if (type === MEMO_TYPE) return "USCIS policy memo";
  if (type === FORM_TYPE) return "USCIS form";
  if (type === DOL_TYPE) return "DOL";
  if (type === OIG_TYPE) return "DOL OIG";
  if (type === ICE_TYPE) return "ICE";
  if (type === STATE_TYPE) return "State";
  if (type === DOJ_TYPE) return "DOJ";
  if (type === EMBASSY_TYPE) return "Embassy";
  if (type === BILL_TYPE) return "Bill";
  if (type === COURT_TYPE || type === FILING_TYPE) return "Court";
  if (type === BALCA_TYPE) return "BALCA";
  return "Notice";
}

/** The dot beside a document's type: a final rule is the one that binds. */
/** Each kind's fill, the strip's colours (round 3, Oct 15 2026: no black or
 *  grey): final lime, proposed soft yellow, notice soft blue, OFLC sage. */
export function badgeFill(type: string): string {
  if (type === "Rule") return "border-foreground bg-primary text-black";
  if (type === "Proposed Rule") return "border-foreground bg-chart-yellow text-black";
  if (type === PRESIDENTIAL_TYPE || type === WH_TYPE) return "border-foreground bg-chart-orange text-black";
  if (ANNOUNCEMENT_TYPES.includes(type)) return "border-foreground bg-chart-green text-black";
  // Soft purple carries its own ink in each theme, so the text follows the theme.
  if (type === BILL_TYPE) return "border-foreground bg-soft-purple text-foreground";
  // Sage darkens in dark mode, so its text follows the theme too.
  if (type === COURT_TYPE || type === BALCA_TYPE || type === FILING_TYPE) return "border-foreground bg-chart-sage text-black";
  return "border-foreground bg-chart-blue text-black";
}

/** Where the link goes, in words a reader can trust before clicking. */
export function readOn(doc: PolicyNotice): string {
  if (doc.status === "public-inspection") return "Read the filed copy on the Federal Register";
  if (doc.type === WH_TYPE) return "Read it on whitehouse.gov";
  if (doc.type === USCIS_TYPE || doc.type === PM_TYPE || doc.type === MEMO_TYPE || doc.type === FORM_TYPE) return "Read it on uscis.gov";
  if (doc.type === STATE_TYPE) return "Read it on travel.state.gov";
  if (doc.type === DOJ_TYPE) return "Read it on justice.gov";
  if (doc.type === EMBASSY_TYPE) return "Read it on the embassy's site";
  if (doc.type === BILL_TYPE) return "Read it on congress.gov";
  if (doc.type === COURT_TYPE) return "Read the opinion on CourtListener";
  if (doc.type === FILING_TYPE) return "Read the filing on CourtListener";
  if (doc.type === BALCA_TYPE) return "See it on OALJ's caselist";
  if (doc.type === OIG_TYPE) return "Read it on the Inspector General's site";
  if (doc.type === ICE_TYPE) return "Read it on ice.gov";
  if (doc.type === OFLC_TYPE || doc.type === DOL_TYPE) return "Read it on DOL's page";
  return "Read it on the Federal Register";
}

/**
 * The date line. A rule with a future effective date is UPCOMING, one whose
 * date has passed is IN EFFECT; a comment window is open through its close
 * date. Two states each, never a bare boolean rendered as a past tense.
 */
export function dateLine(doc: PolicyNotice, today: string): string | null {
  if (doc.status === "public-inspection") {
    const publishes = doc.publicationDate > today ? `publishes ${dayLabel(doc.publicationDate)}` : "publication due";
    return doc.piFiled ? `Filed ${dayLabel(doc.piFiled)}, ${publishes}` : `On public inspection, ${publishes}`;
  }
  if (doc.status === "withdrawn") return "Taken off public inspection before it was published";
  // BALCA's caselist names the kind of decision ("En banc decision"); a court opinion carries none.
  if (DECISION_TYPES.includes(doc.type)) return doc.action;
  if (doc.type === BILL_TYPE) {
    const day = billActionDay(doc);
    return doc.action ? `Latest action ${dayLabel(day)}: ${doc.action.replace(/\.$/, "")}` : `Introduced ${dayLabel(doc.publicationDate)}`;
  }
  if (doc.type === WH_TYPE) {
    const signed = `Signed ${dayLabel(doc.signingDate ?? doc.publicationDate)}`;
    // Past the wait an unmatched action may never be printed (most memoranda aren't), so say only what's known.
    return awaitsRegister(doc, today) ? `${signed}, not yet in the Federal Register` : signed;
  }
  // A notice's comment window matters more than its day: the day stands where there's no window.
  const eff = doc.type === "Rule" || (doc.type === "Notice" && !doc.commentsCloseOn) ? effectiveState(doc, today) : null;
  if (eff) return eff.state === "upcoming" ? `Takes effect ${dayLabel(eff.on)}` : `In effect since ${dayLabel(eff.on)}`;
  const w = commentWindow(doc, today);
  if (!w) return null;
  if (w.state === "closed") return `Comments closed ${dayLabel(w.closesOn)}`;
  if (w.daysLeft === 0) return "Comments close today";
  return `Comments close ${dayLabel(w.closesOn)}, ${w.daysLeft} ${w.daysLeft === 1 ? "day" : "days"} left`;
}

/** "26,697 comments posted so far", or null when there's no count or the window is shut. */
export function commentsLine(c: CommentCount | null | undefined, open: boolean): string | null {
  if (!c || !open) return null;
  return `${c.comments.toLocaleString("en-US")} ${c.comments === 1 ? "comment" : "comments"} posted so far`;
}
