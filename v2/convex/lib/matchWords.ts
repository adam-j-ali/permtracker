/**
 * What a possible PERM match says, after DOL issues a wage request someone follows (convex/lib/pipelineMatch.ts): the
 * caveat the email's text part carries (convex/pipelineMatches.ts) and the Telegram message repeats
 * (convex/lib/telegramWords.ts), and the browser notification (convex/casePushAlertsSweep.ts). Every channel says it's
 * a possibility, never that the case is theirs: DOL's record of a pending PERM names neither the worker nor the wage
 * request it uses.
 */
import type { PermCandidate } from "./pipelineMatch";
import { SITE_URL } from "./links";
import { longDate } from "./months";
import type { PushMessage } from "./uscisPushWords";

export const MATCH_CAVEAT =
  "While a PERM is pending, DOL's record doesn't name the worker or say which wage request it uses. DOL names the wage request only once it decides the case, so for now we can't tell whether this is yours. The employer, the job title and a filing date after your wage all match. Your employer or attorney can confirm the case number.";

/** The email's subject for one PERM, and the title of each notification and message (one PERM each). */
export const MATCH_TITLE = "A PERM application that may be yours";

/** A body longer than this is cut: phones show about three lines. */
const BODY_MAX = 240;

/** One PERM that may follow a wage request, as the sweeps hand it to the words. */
export interface MatchTold {
  pwdCaseNumber: string;
  /** The day DOL's record showed the wage issued, "YYYY-MM-DD". */
  issuedOn: string;
  /** The wage request's employer and title, from its own record; the PERM's stand in when absent. */
  employerName: string | null;
  jobTitle: string | null;
  candidate: PermCandidate;
}

/** The PERM's page on the site, where the lookup and its watch buttons are. */
export function matchCaseUrl(caseNumber: string): string {
  return `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`;
}

/** The names and days every channel prints, read once. */
export function matchFacts(m: MatchTold) {
  return {
    employerName: m.employerName ?? m.candidate.employerName ?? "The employer",
    issuedOn: longDate(m.issuedOn) ?? m.issuedOn,
    filedOn: longDate(m.candidate.filingDate) ?? m.candidate.filingDate,
    permEmployer: m.candidate.employerName ?? m.employerName ?? "The employer",
    permTitle: m.candidate.jobTitle ?? m.jobTitle ?? "the same job",
  };
}

export function matchPush(m: MatchTold): PushMessage {
  const f = matchFacts(m);
  const body = `DOL issued the wage for ${m.pwdCaseNumber} on ${f.issuedOn}. Since then, ${f.employerName} has filed a PERM application for the same job, on ${f.filedOn}. DOL doesn't say whose it is yet. Tap to open it.`;
  return {
    title: MATCH_TITLE,
    body: body.length <= BODY_MAX ? body : `${body.slice(0, BODY_MAX - 1).trimEnd()}…`,
    tag: `match-${m.candidate.caseNumber}`,
    url: matchCaseUrl(m.candidate.caseNumber),
  };
}
