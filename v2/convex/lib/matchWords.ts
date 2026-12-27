/**
 * What a next-step match says, after DOL issues a wage request someone follows, or of a job order they follow
 * (convex/lib/pipelineMatch.ts): the email (convex/pipelineMatches.ts, src/emails/PossiblePermMatch.tsx), the Telegram
 * message (convex/lib/telegramWords.ts), the browser notification (convex/casePushAlertsSweep.ts) and the account's
 * own notification (convex/savedCaseMatches.ts).
 *
 * Every channel says it's a possibility, never that the case is theirs: DOL's live record names neither the worker nor
 * the wage request. The one exception is a filing DOL's own feed names the followed number on (`named`), which says
 * that, and still never says whose it is.
 */
import type { NextFiling } from "./pipelineMatch";
import type { WageRequest } from "./pipelineMatchReads";
import { SITE_URL } from "./links";
import { longDate } from "./months";
import type { PushMessage } from "./uscisPushWords";
import { stepAfter, stepOf, type StepAfter } from "../../src/lib/stepAfter";

/** A body longer than this is cut: phones show about three lines. */
const BODY_MAX = 240;

/** One filing that may follow a wage request or a job order, as the sweeps hand it to the words. */
export interface MatchTold extends Pick<WageRequest, "since" | "acted" | "employerName" | "jobTitle"> {
  /** The followed number: a wage request's, or a job order's. */
  pwdCaseNumber: string;
  candidate: NextFiling;
}

/** The match's page on the site, where the lookup and its watch buttons are. */
export function matchCaseUrl(caseNumber: string): string {
  return `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`;
}

/** The step a match is about. The sweeps only ever match a number that has one. */
function stepFor(caseNumber: string): StepAfter {
  return stepOf(caseNumber) ?? stepOf("P-100-")!;
}

/** The subject and the title: "A PERM application that may be yours"; `firm` for a case a firm keeps for a client. */
export function matchTitle(caseNumber: string, how: { named?: boolean; count?: number; firm?: boolean } = {}): string {
  const step = stepFor(caseNumber);
  const many = (how.count ?? 1) > 1;
  const what = many ? `${step.applicationNoun}s` : step.application;
  const title = how.named
    ? `${what} filed on ${how.firm ? "this case's" : "your"} ${step.first}`
    : `${what} that may be ${how.firm ? "for this case" : "yours"}`;
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/** What DOL did (or when a job order it hasn't approved was submitted) and what was filed, ending in a colon where the filings are listed under it. */
export function matchLead(
  m: { pwdCaseNumber: string; since: string; acted: boolean; employerName: string; named?: boolean; count?: number },
  how: { explain?: boolean } = {},
): string {
  const step = stepFor(m.pwdCaseNumber);
  const many = (m.count ?? 1) > 1;
  const what = many ? `${m.count} ${step.applicationNoun}s` : step.application;
  const first =
    step.id !== "h2a"
      ? `DOL issued the prevailing wage ${how.explain ? "(the wage DOL sets for the job) " : ""}for ${m.pwdCaseNumber} on ${m.since}.`
      : m.acted
        ? `DOL approved job order ${m.pwdCaseNumber} on ${m.since}.`
        : `Job order ${m.pwdCaseNumber} was submitted on ${m.since}.`;
  return m.named
    ? `${first} ${m.employerName} has filed ${what} that ${many ? "use" : "uses"} it`
    : `${first} Since then, ${m.employerName} has filed ${what} for the same job title`;
}

/** Why it's only a possibility and what was compared, or, where DOL names the number, how we know. */
export function matchCaveat(caseNumber: string, how: { named?: boolean; count?: number; jobTitle?: string } = {}): string {
  const step = stepFor(caseNumber);
  const title = how.jobTitle ? `the job title (${how.jobTitle})` : "the job title";
  const compared = `The employer, ${title} and a filing date after your wage all match. Your employer or attorney can confirm the case number.`;
  const unsure = how.count === undefined ? "whether this is yours" : how.count > 1 ? "whether one of these is yours" : "whether this one is yours";
  if (how.named) {
    return `DOL's record names your ${step.first} on this application. It doesn't name any worker.`;
  }
  if (step.id === "h2b") {
    return `DOL's list of seasonal jobs names the wage request on an application once DOL accepts it. This one isn't listed yet, so for now we can't tell ${unsure}. ${compared}`;
  }
  if (step.id === "cw1") {
    return `DOL's record of a CW-1 application doesn't name the worker or say which wage request it uses, so we can't tell ${unsure}. ${compared}`;
  }
  return `While a PERM is pending, DOL's record doesn't name the worker or say which wage request it uses. DOL names the wage request only once it decides the case, so for now we can't tell ${unsure}. ${compared}`;
}

/** The email's footer: why it came, and where it stops. */
export function matchFooter(caseNumber: string): string {
  const step = stepFor(caseNumber);
  if (step.id === "perm") {
    return `You're watching ${caseNumber}. After DOL issues a PERM job's wage, we look for the PERM application that follows it. We tell you about three at most, and we stop if the employer files more than three for this job title.`;
  }
  const look = `You're watching ${caseNumber}. ${step.done ? `After ${step.done}, we` : "We"} look for the ${step.applicationNoun} that follows it.`;
  return step.byTitle ? `${look} We tell you about three at most, and we stop if the employer files more than three for this job title.` : look;
}

/** The sentence a confirmation adds about the next filing this number's alerts also watch for, or "" when there's none. */
export function matchPromise(step: StepAfter): string {
  if (step.id === "perm") {
    return "When DOL issues the wage for a PERM job, we'll also look for the PERM application that follows it, and email you if one from the same employer for the same job shows up.";
  }
  return `${step.done ? `After ${step.done}, we'll` : "We'll"} also look for the ${step.applicationNoun} that follows ${step.done ? "it" : `the ${step.first}`}, and email you if one that may be yours shows up.`;
}

/** What confirming these numbers adds about the next filing each also watches for, one sentence a step, or "". */
export function matchPromises(caseNumbers: readonly string[]): string {
  const promises = caseNumbers.flatMap((n) => {
    const step = stepAfter(n);
    return step ? [` ${matchPromise(step)}`] : [];
  });
  return [...new Set(promises)].join("");
}

/** The names and days every channel prints, read once. */
export function matchFacts(m: MatchTold) {
  return {
    employerName: m.employerName ?? m.candidate.employerName ?? "The employer",
    since: longDate(m.since) ?? m.since,
    filedOn: longDate(m.candidate.filingDate) ?? m.candidate.filingDate,
    permEmployer: m.candidate.employerName ?? m.employerName ?? "The employer",
    permTitle: m.candidate.jobTitle ?? m.jobTitle ?? "the same job",
  };
}

export function matchPush(m: MatchTold): PushMessage {
  const f = matchFacts(m);
  const step = stepFor(m.pwdCaseNumber);
  const first =
    step.id !== "h2a"
      ? `DOL issued the wage for ${m.pwdCaseNumber} on ${f.since}.`
      : m.acted
        ? `DOL approved ${m.pwdCaseNumber} on ${f.since}.`
        : `${m.pwdCaseNumber} was submitted on ${f.since}.`;
  const body = m.candidate.named
    ? `${first} ${f.employerName} filed ${step.application} that uses it, on ${f.filedOn}. Tap to open it.`
    : `${first} Since then, ${f.employerName} has filed ${step.application} for the same job, on ${f.filedOn}. DOL doesn't say whose it is yet. Tap to open it.`;
  return {
    title: matchTitle(m.pwdCaseNumber, { named: m.candidate.named }),
    body: body.length <= BODY_MAX ? body : `${body.slice(0, BODY_MAX - 1).trimEnd()}…`,
    tag: `match-${m.candidate.caseNumber}`,
    url: matchCaseUrl(m.candidate.caseNumber),
  };
}
