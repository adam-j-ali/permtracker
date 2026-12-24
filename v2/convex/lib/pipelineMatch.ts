/**
 * The next-step match, first built for a wage request and its PERM: after DOL issues a PERM job's prevailing
 * wage, the PERM application that follows it comes from the same employer for
 * the same job, filed after the wage was issued. DOL's live record of a
 * pending PERM names neither the worker nor which wage request it uses (DOL's
 * published file names the wage request only once the case is decided), so a
 * match is a possibility, and every email that reports one says so.
 *
 * Measured on Oct 16 2026 over 10,547 PERM-job wage requests DOL issued from
 * Aug 26 to Sep 25 2026: 566 had exactly one PERM from the same employer with
 * the same job title filed since, 118 had two, 67 three, and 188 more than
 * three (big employers filing one title many times). More than three can't
 * point at anyone, so `pickCandidates` sends nothing there.
 *
 * Titles are compared after `normaliseTitle`: case, punctuation, the common
 * abbreviations, plural endings and word order don't count; a bracketed or
 * parenthesised code counts only when both titles carry one. DOL's files show
 * why: "Senior Software Engineer [*AID060]" and "[*AID010]" are two
 * requisitions, while "IT Manager (DBA)" and "IT Manager" are one job written
 * twice.
 *
 * The same rules pick the application that follows an H-2B or CW-1 wage request, or an H-2A job order; which filing
 * follows which, and how each was measured, is src/lib/stepAfter.ts. Where DOL's own feed names the earlier number on
 * a filing (`named`), that filing is the answer and titles are not consulted.
 *
 * @module convex/lib/pipelineMatch
 */

import { calculatePWDExpiration } from "./perm/calculators/pwd";
import { stepOf } from "../../src/lib/stepAfter";
import { dayFromNumber, dayNumber } from "./time";

/** Possible next filings told per wage request or job order, newest first, ever. */
export const MATCH_CAP = 3;
/** More title matches than this since the wage was issued: no signal, send nothing. */
export const MATCH_AMBIGUOUS_OVER = 3;

/**
 * The last day a browser notification or a Telegram follow of a wage request looks for its PERM: the day the wage
 * determination DOL issued on `issuedOn` ("YYYY-MM-DD") expires, by the one rule for it (calculatePWDExpiration).
 * Those two channels stop status alerts at the decision, so this is what ends them (convex/lib/caseWatchRules.ts).
 * A seasonal filing looks for its step's own number of days (`windowDays`, src/lib/stepAfter.ts).
 */
export function matchWindowEnds(issuedOn: string, caseNumber?: string): string {
  const days = caseNumber ? (stepOf(caseNumber)?.windowDays ?? null) : null;
  return days === null ? calculatePWDExpiration(issuedOn) : dayFromNumber(dayNumber(issuedOn) + days);
}

/** True while `today` ("YYYY-MM-DD", Eastern) is on or before the last day to look. */
export function matchWindowOpen(issuedOn: string, today: string, caseNumber?: string): boolean {
  return today <= matchWindowEnds(issuedOn, caseNumber);
}

const ABBREVIATIONS: Record<string, string> = {
  sr: "senior",
  snr: "senior",
  jr: "junior",
  mgr: "manager",
  eng: "engineer",
  engr: "engineer",
  dev: "developer",
  assoc: "associate",
  asst: "assistant",
  dir: "director",
  admin: "administrator",
  spec: "specialist",
  tech: "technical",
  vp: "vice president",
  svp: "senior vice president",
  avp: "assistant vice president",
};

export interface NormalisedTitle {
  /** The words, normalised and sorted, joined by spaces. Empty when nothing is left. */
  base: string;
  /** The bracketed or parenthesised codes, normalised. */
  tags: string[];
}

function words(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/&/g, " and ").toLowerCase().split(/[^a-z0-9]+/)) {
    if (!raw) continue;
    for (const w of (ABBREVIATIONS[raw] ?? raw).split(" ")) {
      // "Analysts" and "Analyst" are one job; a short word ("sales", "ios") is left alone.
      out.push(w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
    }
  }
  return out;
}

export function normaliseTitle(title: string | null | undefined): NormalisedTitle {
  if (!title) return { base: "", tags: [] };
  const tags: string[] = [];
  const stripped = title.replace(/\[([^\]]*)\]|\(([^)]*)\)/g, (_m, sq: string | undefined, pa: string | undefined) => {
    const tag = words(sq ?? pa ?? "").join(" ");
    if (tag) tags.push(tag);
    return " ";
  });
  return { base: [...words(stripped)].sort().join(" "), tags };
}

/** Same job title, for this purpose. See the module note for the rules. */
export function titlesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normaliseTitle(a);
  const y = normaliseTitle(b);
  if (!x.base || x.base !== y.base) return false;
  if (x.tags.length > 0 && y.tags.length > 0) return x.tags.some((t) => y.tags.includes(t));
  return true;
}

/** A filing that may be the next step: a PERM, or a seasonal application. */
export interface NextFiling {
  caseNumber: string;
  /** "YYYY-MM-DD", DOL's filing day. */
  filingDate: string;
  employerName: string | null;
  jobTitle: string | null;
  /** DOL's feed prints the earlier filing's number on this one: certain, where a title is only a possibility. */
  named?: boolean;
}

export interface MatchPick {
  /** What to tell now, newest first. */
  send: NextFiling[];
  /** Every filing that fits, told or not. */
  matched: number;
  /** Too many matches to point at anyone, or too many filings read to count them. */
  ambiguous: boolean;
}

/**
 * Which filings to tell a wage request's (or job order's) subscriber about.
 *
 * `rows` are the employer's filings on or after `since` (the day DOL
 * issued the wage), in any order. Any that DOL's feed names (`named`) are the
 * whole answer: no title, day or count is asked of them, and no title match
 * is told beside them. `told` holds the filings this address has
 * already been told about; `watched` the cases it already watches, which it
 * has evidently found. `cut` says the read stopped at its cap, so older
 * filings since the wage may be missing: the title's count is then unknown
 * and may be over three, so it's treated as ambiguous.
 */
export function pickCandidates(opts: {
  pwdTitle: string | null | undefined;
  since: string;
  rows: readonly NextFiling[];
  told: ReadonlySet<string>;
  watched: ReadonlySet<string>;
  toldCount: number;
  cut?: boolean;
}): MatchPick {
  const named = opts.rows.filter((r) => r.named === true);
  const matches = (named.length > 0 ? named : opts.rows.filter((r) => r.filingDate >= opts.since && titlesMatch(opts.pwdTitle, r.jobTitle)))
    .filter((r, i, all) => all.findIndex((o) => o.caseNumber === r.caseNumber) === i)
    .sort((a, b) => (a.filingDate === b.filingDate ? b.caseNumber.localeCompare(a.caseNumber) : b.filingDate.localeCompare(a.filingDate)));
  const ambiguous = named.length === 0 && (opts.cut === true || matches.length > MATCH_AMBIGUOUS_OVER);
  const room = Math.max(0, MATCH_CAP - opts.toldCount);
  const send = ambiguous
    ? []
    : matches.filter((r) => !opts.told.has(r.caseNumber) && !opts.watched.has(r.caseNumber)).slice(0, room);
  return { send, matched: matches.length, ambiguous };
}
