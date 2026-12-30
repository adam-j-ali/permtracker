/**
 * The question tools as date calculations: the asylum work permit clock, unlawful presence and changing jobs. Each
 * answers with its page's rule and its page's own words, under the same limits the page states. No loop here runs over
 * days: the only one over what a caller sends is over the court hearings, at most MAX_HEARINGS of them.
 */
import {
  JOB_CHANGE_LIMIT,
  JOB_CHANGE_RULES,
  checkJobChange,
  ruleLine,
  type CaseStage,
  type ClockBand,
  type JobChangeAnswer,
  type I485State,
  type LeavingReason,
  type NewJob,
  type WorkStatus,
} from "@convex/lib/perm";
import { asylumCourtProblems, adjournmentCode } from "@convex/lib/asylumCourt";
import type { CourtHearing } from "@convex/lib/courtHearings";
import { isValidISODate } from "@convex/lib/perm/dates";
import { ASYLUM_RULES, COURT_ANNUAL_FEE, annualFeeDue, asylumClock, renewFrom, type AsylumClockResult } from "@/lib/asylumClock";
import {
  ANNUAL_FEE_DUE_LEAD,
  ANNUAL_FEE_DUE_TAIL,
  ASYLUM_CLOCK_NOTES,
  COURT_CLOCK_APPEAL,
  COURT_CLOCK_LIMITS,
  COURT_CORRECTIONS_URL,
  COURT_COUNT_AFTER,
  COURT_COUNT_LINK,
  RESTARTS,
  USCIS_CLOCK,
  clockMarks,
  courtClockWords,
  courtCountWords,
  datedDay,
  lineText,
  renewalWords,
  runningLines,
  stoppedWords,
  type ClockPlace,
} from "@/lib/asylumClockWords";
import { asylumCourtClock } from "@/lib/asylumCourtClock";
import { PRESENCE_NOTES, PRESENCE_STOPS, presenceAnswer, unlawfulPresence, type PresenceResult } from "@/lib/unlawfulPresence";

import { Unreadable, on, withinReach, type Asked, type Calculation, type DatedDay, type Worked } from "./dateAsk";

/** The most court hearings one call reads, and the characters they take at "2025-01-10:8A-venue," each. */
export const MAX_HEARINGS = 100;
export const HEARINGS_MAX_LENGTH = MAX_HEARINGS * 20;

const YES_NO = ["yes", "no"] as const;

function wholeDays(a: Asked, name: string): number | null {
  const value = a.text(name);
  if (!value) return null;
  if (!/^\d{1,6}$/.test(value)) throw new Unreadable(`Send ${name}, the days on the clock, as a whole number, 0 or more.`);
  return Number(value);
}

/** "2025-01-10:02,2025-03-04": each hearing's day and, after a colon, the adjournment code recorded for it. */
function readHearings(sent: string, today: string): CourtHearing[] {
  const tooMany = `Send at most ${MAX_HEARINGS} hearings.`;
  if (sent.length > HEARINGS_MAX_LENGTH) throw new Unreadable(tooMany);
  const parts = sent.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length > MAX_HEARINGS) throw new Unreadable(tooMany);
  return parts.map((part, i) => {
    const [date = "", code = "", extra] = part.split(":");
    if (extra !== undefined || !isValidISODate(date) || (code && !adjournmentCode(code))) {
      throw new Unreadable("Send hearings as day:code, comma-separated, each day YYYY-MM-DD and each code one of EOIR's adjournment codes (8A-venue or 8B-venue with a change of venue).");
    }
    return { id: String(i), date: withinReach("hearings", "each hearing's day", date, today), kind: "master" as const, ...(code ? { adjournment: code } : {}) };
  });
}

function markedDates(filed: string, clock: AsylumClockResult | null, today: string): DatedDay[] {
  const marks = clock ? clockMarks(filed, clock, today) : { applyOn: null, cardOn: null };
  return [
    on("Filed", filed),
    ...(marks.applyOn ? [on("File the I-765 from", marks.applyOn)] : []),
    ...(marks.cardOn ? [on("A card can be issued from", marks.cardOn)] : []),
  ];
}

function renewalPart(a: Asked, today: string): { dates: DatedDay[]; words: string | null } {
  const cardEnds = a.maybeNear("cardExpires", "the date on the work permit");
  const from = cardEnds ? renewFrom(cardEnds) : null;
  if (!cardEnds || !from) return { dates: [], words: null };
  const { head, body } = renewalWords(cardEnds, from, today);
  return {
    dates: cardEnds < today ? [] : [on("USCIS suggests filing the renewal from", from)],
    words: head ? `${head} ${body}` : body,
  };
}

function asylum(a: Asked, today: string): Worked {
  const filed = a.near("filed", "the day USCIS or the court received your complete Form I-589");
  if (filed > today) throw new Unreadable("The filing date is after today.");
  const where = a.one<ClockPlace>("where", "where you first filed", ["uscis", "court"], "uscis");
  const hearings = readHearings(a.text("hearings"), today);
  const decidedOn = a.maybeNear("decided", "the day the judge decided the case");
  const remandedOn = a.maybeNear("remanded", "the day a higher court sent it back");
  const byHearings = hearings.length > 0 || decidedOn !== undefined || remandedOn !== undefined;
  const daysSoFar = wholeDays(a, "daysSoFar");
  const stoppedAt = wholeDays(a, "stoppedAt");
  if ([daysSoFar !== null, stoppedAt !== null, byHearings].filter(Boolean).length > 1) {
    throw new Unreadable("Send one of daysSoFar, stoppedAt, or the hearings with decided and remanded.");
  }
  const recommended = a.one("recommendedApproval", "whether USCIS sent a notice of recommended approval", YES_NO, "no") === "yes";
  const inCourt = where === "court" || byHearings;
  const renewal = renewalPart(a, today);
  const answer = (clock: AsylumClockResult | null, summary: string, warnings: string[]): Worked => ({
    dates: [...markedDates(filed, clock, today), ...renewal.dates],
    summary: renewal.words ? `${summary} ${renewal.words}` : summary,
    warnings,
  });
  const feeWarning = inCourt ? COURT_ANNUAL_FEE : `${ANNUAL_FEE_DUE_LEAD}${datedDay(annualFeeDue(filed, today))}${ANNUAL_FEE_DUE_TAIL}`;
  const courtCount = (remanded: boolean) => `${courtCountWords(remanded)}${COURT_COUNT_LINK} (${COURT_CORRECTIONS_URL})${COURT_COUNT_AFTER}`;

  if (byHearings) {
    const problem = asylumCourtProblems({ i589FilingDate: filed, asylumJudgeDecisionDate: decidedOn, asylumRemandDate: remandedOn }, today)[0];
    if (problem) throw new Unreadable(problem.message);
    if (hearings.length === 0 && !decidedOn) throw new Unreadable("Send hearings, or the day the judge decided the case.");
    const court = asylumCourtClock({ filedOn: filed, today, hearings, decidedOn, remandedOn });
    if (!court) throw new Unreadable("Check the days: they don't give a count.");
    const { answer: head, detail, rest } = courtClockWords(court);
    const summary = [head, detail, ...(rest?.length ? [`The others: ${rest.join("; ")}.`] : [])].join(" ");
    if (court.state === "missing") return answer(null, summary, []);
    const appeal = court.state === "counted" && court.appealDays > 0;
    return answer(court.state === "counted" ? court.clock : null, summary, [
      ...(court.state === "counted" ? [COURT_CLOCK_LIMITS, ...(appeal ? [COURT_CLOCK_APPEAL] : [])] : []),
      courtCount(appeal),
      ...(court.state === "counted" ? [feeWarning] : []),
    ]);
  }

  const clock = asylumClock({ filedOn: filed, today, daysSoFar, stoppedAt, recommendedApproval: where === "uscis" && recommended });
  if (clock.error) throw new Unreadable(clock.error);
  const running = () => {
    const [first, second] = runningLines(clock, today);
    return [first.map(lineText).join(""), lineText(second)].join(" ");
  };
  return answer(clock, clock.running ? running() : `${stoppedWords(clock)} ${RESTARTS[where]}`, [
    inCourt ? courtCount(false) : USCIS_CLOCK,
    feeWarning,
  ]);
}

const PRESENCE_LIST = PRESENCE_STOPS.map((s) => s.label).join("; ");

function presenceDates(r: PresenceResult, left: string | null): DatedDay[] {
  if (r.kind === "none") return left === null ? [on("Passes 180 days", r.passes180)] : [];
  if (r.kind !== "bar") return [];
  if (r.through !== null) return [on(`The ${r.years} years end`, r.through)];
  return r.years === 3 ? [on("It would be 10 years from about", r.oneYear)] : [];
}

function presence(a: Asked, today: string): Worked {
  const cameIn = a.one("cameIn", "how you last came in (dated: an I-94 with an end date; ds: D/S or none; uninspected)", ["dated", "ds", "uninspected"] as const);
  const counted = cameIn !== "ds";
  const from = counted ? a.near("from", cameIn === "dated" ? "the I-94's end date" : "the day you came in") : "";
  const gone = a.text("left").toLowerCase();
  if (counted && !gone) throw new Unreadable("Send left: the day you left, as YYYY-MM-DD, or no while you're still in the US.");
  const left = !gone || gone === "no" ? null : a.near("left", "the day you left");
  const none = counted
    ? a.one("noneOfThese", `whether none of these is true for you (${PRESENCE_LIST}). Send no if any is, or you're not sure`, YES_NO) === "yes"
    : false;
  const r = unlawfulPresence({ cameIn, from, left, stops: none || !counted ? [] : ["unsure"], today });
  if (!r) throw new Error("unlawfulPresence gave no answer for real days");
  if (r.kind === "error") throw new Unreadable(r.message);
  const said = presenceAnswer(r, left)!;
  return {
    dates: presenceDates(r, left),
    summary: [said.verdict, ...said.more].join(" "),
    warnings: none ? [`This assumes none of these is true: ${PRESENCE_LIST}.`] : [],
  };
}

const STAGES = ["none", "pwd", "perm-filed", "perm-certified", "i140-pending", "i140-approved", "i140-denied"] as const satisfies readonly CaseStage[];
const I485S = ["none", "pending", "denied"] as const satisfies readonly I485State[];
const STATUSES = ["h1b", "grace-other", "ead-only", "other"] as const satisfies readonly WorkStatus[];
const REASONS = ["laid-off", "choice"] as const satisfies readonly LeavingReason[];
const NEW_JOBS = ["same-similar", "different", "none-yet"] as const satisfies readonly NewJob[];
const ANSWERS = ["no", "yes", "unsure"] as const satisfies readonly JobChangeAnswer[];
const BANDS = ["under-180", "180-plus"] as const satisfies readonly ClockBand[];

/** A 180-day clock's start: the exact day, or which side of 180 days it's on. */
function clockStart(a: Asked, name: string, what: string): { on?: string; band?: ClockBand } {
  const value = a.text(name);
  const band = BANDS.find((b) => b === value);
  if (band) return { band };
  if (!value) throw new Unreadable(`Send ${name}: ${what}, as YYYY-MM-DD, or under-180 or 180-plus for how long ago.`);
  return { on: a.near(name, what) };
}

function jobChange(a: Asked, today: string): Worked {
  const stage = a.one("stage", "how far the green card case has gone with this employer", STAGES);
  const hasI140 = stage.startsWith("i140-");
  const approved = stage === "i140-approved";
  const i140Approved = approved ? clockStart(a, "i140Approved", "when the I-140 was approved") : undefined;
  const withdrawn = approved || stage === "i140-pending" ? a.one("withdrawn", "whether the employer has withdrawn the I-140", ANSWERS) : undefined;
  const withdrawnLate =
    approved && withdrawn === "yes"
      ? a.one("withdrawnLate", "whether by then it had been approved 180 days, or the I-485 pending 180 days", ANSWERS)
      : undefined;
  const i485 = hasI140 ? a.one("i485", "whether an I-485 is filed", I485S) : "none";
  const i485Filed = i485 === "pending" ? clockStart(a, "i485Filed", "when USCIS received the I-485") : undefined;
  const r = checkJobChange({
    today,
    stage,
    i140Approved,
    withdrawn,
    withdrawnLate,
    i485,
    i485Filed,
    status: a.one("status", "the status now (ead-only: only a work permit from a pending I-485)", STATUSES),
    reason: a.one("reason", "why the job is ending", REASONS),
    lastDay: a.maybeNear("lastDay", "the last paid day"),
    newJob: a.one("newJob", "what the new job is", NEW_JOBS),
  });
  return {
    dates: r.dates.map((d) => on(d.label, d.on)),
    summary: r.findings.map((f) => `${f.title}: ${f.headline}.`).join(" "),
    warnings: [JOB_CHANGE_LIMIT],
    rules: [...new Set(r.findings.flatMap((f) => f.rules))].map(ruleLine),
    findings: r.findings.map((f) => ({ part: f.title, tone: f.tone, headline: f.headline, detail: f.detail, rules: f.rules.map((id) => JOB_CHANGE_RULES[id].url) })),
    steps: r.steps.map((s) => ({ text: s.text, url: s.href ? new URL(s.href, "https://permtracker.app").href : null })),
  };
}

export const CHECK_CALCULATIONS = {
  asylum_clock: {
    path: "/tools/asylum-clock",
    rules: ASYLUM_CLOCK_NOTES,
    source: `Worked out from what's sent, by 8 CFR 208.7: ${ASYLUM_RULES.applyAfterDays} days to file, a card from ${ASYLUM_RULES.cardAfterDays}`,
    takes: ["filed", "where", "daysSoFar", "stoppedAt", "recommendedApproval", "hearings", "decided", "remanded", "cardExpires"],
    work: asylum,
  },
  unlawful_presence: {
    path: "/tools/unlawful-presence",
    rules: PRESENCE_NOTES,
    source: "Worked out from what's sent, by INA 212(a)(9) and the USCIS Policy Manual, Volume 8, Part O",
    takes: ["cameIn", "from", "left", "noneOfThese"],
    work: presence,
  },
  job_change: {
    path: "/tools/job-change-check",
    rules: [],
    source: "Matched to what's sent, by the regulations' own text (8 CFR 204.5, 205.1, 214.1 and 245.25)",
    takes: ["stage", "i140Approved", "withdrawn", "withdrawnLate", "i485", "i485Filed", "status", "reason", "lastDay", "newJob"],
    work: jobChange,
  },
} as const satisfies Record<string, Calculation>;
