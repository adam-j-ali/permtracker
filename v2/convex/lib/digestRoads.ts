/**
 * The weekly email's roads for someone waiting on their own green card (convex/scheduledJobs.ts sendWeeklyDigest): one
 * per road the account keeps, the person's own first and then their household's (convex/lib/ownRoad.ts), each with the
 * step it's on as its page's header says it (nowStepLabel), what moved on it this week, and its page. A road with no
 * green card at its end is named for itself: "Your TPS", with its country's re-registration window or end when there's
 * one to act on (convex/lib/tps.ts), "Your DACA", with the renewal window USCIS recommends while it's near or open
 * (convex/lib/daca.ts), "Your citizenship", with the first day to file the N-400 when it's a month off or nearer
 * (convex/lib/naturalization.ts), "Your O-1", with the period's end when an extension is due within six months
 * (convex/lib/o1Road.ts), "Your OPT", with the unemployment days used and left and the day it ends while it runs,
 * and the day the cap-gap carries it to when they keep their own H-1B (convex/lib/optRoad.ts), and "Your I-751", with the 90 days to file it when they're a month off, near or open
 * (convex/lib/i751Road.ts), and "Your K-1", with the day to marry by from the entry until the wedding
 * (convex/lib/k1Road.ts). A road on a pending USCIS step also says when it's likely decided, in the app's own sentence
 * (roadDecisionLine). Pure, so the cron and its test share it.
 */
import { ASYLEE_RELATIVE_FIELDS } from "./asyleeRelative";
import { CASE_OUTCOME_FIELDS } from "./caseOutcomes";
import { shownWorker } from "./caseLabel";
import { canAskNow, cutoffsFrom, inquiryAsks, inquirySentence, stepInquiry } from "../../src/lib/caseInquiry";
import { needsStepFigures, roadStepLines, roadStepWindow } from "../../src/lib/caseRoadView";
import type { EstimateCaseDates, StepFiguresPayload } from "../../src/lib/caseStepEstimates";
import type { UscisPosted } from "../../src/lib/uscisPosted";
import type { DigestRoad, DigestRoadTrack } from "./digestHelpers";
import { familyRoads, ownRoadsInOrder, type OwnRoadCandidate } from "./ownRoad";
import type { EmailedEstimate } from "./emailedEstimate";
import { expectedStage, withStage } from "./expectedStage";
import { h1bSteps } from "./road/h1bSteps";
import { caseRoadView, greenCardKindName, nowStepLabel, ownRoadNameOf, roadNameOf, stepAt, type CaseRoadStepId, type RoadCase } from "./road/caseRoadView";
import { takesVisaNumber } from "./road/visaFinalAction";
import { shortDate } from "./months";
import type { DolLines } from "./dolCheck";
import { dolPlaceLine } from "./dolPlace";
import { daysBetween, formatWeekdayDay } from "./time";
import { dacaWeekLines } from "./daca";
import { h4WeekLines } from "./h4Road";
import { i751WeekLines } from "./i751Road";
import { k1WeekLines } from "./k1Road";
import { otherWeekLines } from "./otherForm";
import { n400WeekLines } from "./naturalization";
import { o1WeekLines } from "./o1Road";
import { capGapWeekLines, optWeekLines } from "./optRoad";
import { asylumWeekLines } from "./roadDays";
import { STEP_DETAIL_FIELDS } from "./stepDetails";
import { countriesNamedIn, tpsWeekLines } from "./tps";
import { VISA_REFUSAL_FIELDS } from "./visaRefusal";
import { PETITION_KIND_FIELDS } from "./petitionKind";
import { workedLabel, type EmployerMove } from "../../src/lib/employerStages";
import { lowerFirst } from "./format";

/** What each road with no green card at its end says this week, by its kind: a date to act on, or nothing. */
const OWN_ROAD_WEEK_LINES: Partial<Record<string, (c: DigestRoadCase, today: string, day: (iso: string) => string) => string[]>> = {
  tps: tpsWeekLines,
  daca: dacaWeekLines,
  n400: n400WeekLines,
  o1: o1WeekLines,
  opt: optWeekLines,
  i751: i751WeekLines,
  h4: h4WeekLines,
  k1: k1WeekLines,
  other: otherWeekLines,
};

/** The week a Monday email covers: today and the six days before, so each week's email starts where the last ended. */
const WEEK_DAYS = 7;

/** A road whose case was updated this week with no new date on it (a number added, a field corrected). */
export const UPDATED_LINE = "This case was updated this week.";

/** The parts of a saved case the email reads. */
export type DigestRoadCase = OwnRoadCandidate & RoadCase & { _id: string; beneficiaryIdentifier?: string | null };

/**
 * What the Privacy Policy keeps to the case's own page, so no email says it: a visa refusal and its ground (which can name
 * a crime), the kind of petition, how an asylum office or a judge decided a case, an I-730, and a fingerprint appointment or I-130 interview.
 */
const CASE_PAGE_ONLY: ReadonlySet<string> = new Set([...VISA_REFUSAL_FIELDS, ...PETITION_KIND_FIELDS, ...CASE_OUTCOME_FIELDS, ...ASYLEE_RELATIVE_FIELDS, ...STEP_DETAIL_FIELDS]);

const forEmail = (c: RoadCase): RoadCase => Object.fromEntries(Object.entries(c).filter(([field]) => !CASE_PAGE_ONLY.has(field))) as RoadCase;

/**
 * The road's own dates (its steps' events, the agency's notices included) from this week, oldest first, one sentence
 * each; without the ones kept to the case's own page.
 */
export function roadMovesThisWeek(c: RoadCase, today: string): string[] {
  return caseRoadView(forEmail(c))
    .flatMap((s) => s.events)
    .filter((e) => {
      const ago = daysBetween(e.date, today);
      return ago >= 0 && ago < WEEK_DAYS;
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => `${e.label} on ${formatWeekdayDay(e.date) ?? e.date}.`);
}

/**
 * Every road on the email, in the order the person's pages show them. A road's moves are read only for a case among
 * this week's updates (the ones the case manager's summary lists too), and a closed case is no road.
 */
/** A road and the DOL case number its employer is read by (the employer's line in the email); the number never goes
 *  into the email itself. */
export type DigestRoadRow = DigestRoad & { caseNumber: string | null; decision?: RoadDecision };

/**
 * A road on a step the app dates (needsStepFigures: a pending I-130, I-140 or I-485, or a TPS, DACA, naturalization,
 * O-1 or OPT step), with its case, so the send can read the step figures for it and say when the step is likely decided
 * (roadDecisionLine). The case never goes into the email.
 */
export interface RoadDecision {
  /** The step the road is on (the one nowStepLabel names). */
  step: CaseRoadStepId;
  case: DigestRoadCase;
}

/** A day in the decision line, as the home and the case page's road print it: "Mar 1, 2027". */
const decisionDay = (iso: string) => shortDate(iso) ?? iso;

/**
 * When the step a road is on is likely decided: the sentence the home and the case page show under that step
 * (src/lib/caseRoadView.ts roadStepLines, from bestWindow), from the same figures the app reads for the case
 * (src/lib/stepFiguresRequest.ts), counted on the email's Eastern day. Null without figures, or when the step has no
 * dated window (decided, an unanswered request for evidence, a premium clock that's stopped or past).
 */
export function roadDecisionLine(figures: StepFiguresPayload | null, decision: RoadDecision, today: string): string | null {
  const c = decision.case as unknown as EstimateCaseDates;
  const line = roadStepLines(figures, c, decisionDay, today)[decision.step];
  return line ? withStage(expectedStage(roadStepWindow(figures, c, decision.step, today), today), line) : null;
}

/** The range that sentence is drawn from, for the next email to be held against (./emailedEstimate.ts). */
export function roadDecisionWindow(figures: StepFiguresPayload | null, decision: RoadDecision, today: string): Omit<EmailedEstimate, "on"> | null {
  const w = roadStepWindow(figures, decision.case as unknown as EstimateCaseDates, decision.step, today);
  return w ? { step: decision.step, basis: w.basis, from: w.from, to: w.to } : null;
}

/**
 * How far along a road is, for the bar the email draws: its page's own steps, each done, now or ahead. Only while its
 * header names a step under way, and never for a road stopped on one, which the bar has no honest way to draw.
 */
export function roadTrackOf(c: RoadCase): DigestRoadTrack | undefined {
  if (!nowStepLabel(c)?.startsWith("Now:")) return undefined;
  const steps = caseRoadView(c);
  const states = steps.map((s) => s.state);
  if (states.includes("stopped")) return undefined;
  const next = steps.slice(states.lastIndexOf("now") + 1).find((s) => s.state === "ahead")?.name;
  return { states: states as DigestRoadTrack["states"], ...(next ? { next } : {}) };
}

/** The road's step now, when it's one the app dates; nothing for any other step, or a case with none pending. */
function roadDecisionOf(c: DigestRoadCase): RoadDecision | undefined {
  if (!needsStepFigures(c as unknown as Record<string, unknown>)) return undefined;
  const now = stepAt(caseRoadView(c));
  return now ? { step: now.id, case: c } : undefined;
}

export function digestRoadRowsOf<T extends DigestRoadCase>(
  cases: readonly T[],
  updated: ReadonlySet<string>,
  today: string,
  posted: UscisPosted | null = null,
  news: readonly WeekNotice[] = [],
  { ownH1b = true, roadDays = false, dolLines = null }: { ownH1b?: boolean; roadDays?: boolean; dolLines?: DolLines | null } = {},
): DigestRoadRow[] {
  // The kind of petition goes first, so no estimate the email prints is read from it.
  const live = cases.filter((c) => c.caseStatus !== "closed").map((c): T => {
    const { petitionKind: _kind, ...rest } = c as T & { petitionKind?: unknown };
    return rest as unknown as T;
  });
  const own = ownRoadsInOrder(live);
  // A TPS, DACA, naturalization, O-1 or OPT road is named for itself; the green card roads by their kind only when there's
  // more than one of them.
  const short = (c: DigestRoadCase) => ownRoadNameOf(c as { caseBasis?: unknown; h4StatusOnly?: unknown });
  const greenCards = own.filter((c) => !short(c)).length;
  const titled = [
    ...own.map((c) => ({ c, title: short(c) ? `Your ${short(c)}` : greenCards > 1 ? `Your ${lowerFirst(greenCardKindName(c.caseBasis, c.otherForm))}` : "Your green card" })),
    ...familyRoads(live).map((c) => ({ c, title: `${c.householdRole === "spouse" ? "Your spouse's" : "Your child's"} ${short(c) ?? "green card"}` })),
  ];
  const day = (d: string) => formatWeekdayDay(d) ?? d;
  const uses = new Map<string, number>();
  for (const { title } of titled) uses.set(title, (uses.get(title) || 0) + 1);
  // The person's own H-1B: its own row after their roads, and the cap-gap on their own OPT.
  const visa = live.find((c) => {
    const v = c as unknown as Record<string, unknown>;
    return v.ownVisa === true && v.isSample !== true && !v.duplicateOf;
  });
  const rows: DigestRoadRow[] = titled.map(({ c, title }) => {
    const who = typeof c.beneficiaryIdentifier === "string" ? shownWorker(c.beneficiaryIdentifier) : "";
    const wasUpdated = updated.has(String(c._id));
    const moves = wasUpdated ? roadMovesThisWeek(c, today) : [];
    const number = (c as { caseNumber?: unknown }).caseNumber;
    const ask = inquiryNowLine(c as unknown as Record<string, unknown>, posted, today);
    const place = dolPlaceLine(c, dolLines, today);
    const notes = [
      ...(place ? [place] : []),
      ...(OWN_ROAD_WEEK_LINES[String(c.caseBasis)]?.(c, today, day) ?? []),
      // An asylum clock's days, only for an account that allows them in its emails (roadDays.ts roadDaysFor).
      ...(roadDays ? asylumWeekLines(c, today, day) : []),
      ...(c.householdRole ? [] : capGapWeekLines(c, visa, today, day)),
      ...(ask ? [ask] : []),
      ...roadNewsLines(c as unknown as Record<string, unknown>, news),
    ];
    const decision = roadDecisionOf(c);
    const track = roadTrackOf(c);
    return {
      // Two roads with one name (two children's) are told apart by the name each case keeps.
      // The name the person gave the case wins; two roads with one generated name are told apart by the case's own.
      title: roadNameOf(c, (uses.get(title) || 0) > 1 && who ? `${title} (${who})` : title),
      step: nowStepLabel(c),
      ...(track ? { track } : {}),
      moves: wasUpdated && moves.length === 0 ? [UPDATED_LINE] : moves,
      href: `/cases/${c._id}`,
      ...(notes.length > 0 ? { notes } : {}),
      caseNumber: typeof number === "string" && number.trim() !== "" ? number.trim() : null,
      ...(decision ? { decision } : {}),
    };
  });
  // The person's own H-1B, after their roads, on the step the home's H-1B lane shows (h1bSteps): an account whose only
  // case is its own H-1B gets this email rather than the case manager's summary.
  if (ownH1b && visa) {
    const now = h1bSteps(visa as unknown as Record<string, unknown>, today).find((st) => st.state === "now");
    const said = now && !H1B_NOTES_SAYING_NOTHING.has(now.note);
    rows.push({
      title: roadNameOf(visa, "Your H-1B"),
      step: now ? `Now: ${now.name}${said ? `, ${lowerFirst(now.note)}` : ""}` : null,
      moves: updated.has(String(visa._id)) ? [UPDATED_LINE] : [],
      href: `/cases/${visa._id}`,
      caseNumber: null,
    });
  }
  return rows;
}

/** A case a firm shares with the reader, as its page reads it (clientCaseView), with that page and who shares it. */
export interface SharedDigestCase {
  case: RoadCase;
  title: string;
  sharedBy: string;
  href: string;
}

/**
 * The cases a firm shared with the reader, each as a road of the Monday email: the step it's on, the week's dated
 * moves, the days ahead (AHEAD_DAYS), where DOL is and the week's notices. Never "This case was updated": what the firm
 * changed may be something the reader's page doesn't show. The country of birth stays with the firm, so a case that takes
 * a visa number is read as if the bulletin couldn't be (`visaUnread`): its visa step stays open and its pending I-485 is
 * never dated here.
 */
export function sharedRoadRowsOf(
  shared: readonly SharedDigestCase[],
  today: string,
  posted: UscisPosted | null = null,
  news: readonly WeekNotice[] = [],
  dolLines: DolLines | null = null,
): DigestRoadRow[] {
  return shared
    .filter((s) => s.case.caseStatus !== "closed")
    .map((s) => {
      const c = (takesVisaNumber(s.case) ? { ...s.case, visaUnread: true } : s.case) as DigestRoadCase;
      const place = dolPlaceLine(c, dolLines, today);
      const ask = inquiryNowLine(c as unknown as Record<string, unknown>, posted, today);
      const notes = [...(place ? [place] : []), ...roadDaysAhead(c, today), ...(ask ? [ask] : []), ...roadNewsLines(c as unknown as Record<string, unknown>, news)];
      const number = (c as { caseNumber?: unknown }).caseNumber;
      const decision = roadDecisionOf(c);
      const track = roadTrackOf(c);
      return {
        title: s.title,
        from: `Shared by ${s.sharedBy}.`,
        step: nowStepLabel(c),
        ...(track ? { track } : {}),
        moves: roadMovesThisWeek(c, today),
        href: s.href,
        ...(notes.length > 0 ? { notes } : {}),
        caseNumber: typeof number === "string" && number.trim() !== "" ? number.trim() : null,
        ...(decision ? { decision } : {}),
      };
    });
}

/** How far ahead a shared case's dates are named, as the reader's own deadlines are (getDeadlinesForDigest). */
const AHEAD_DAYS = 14;

/** The road's own days to come within two weeks (an interview, say), soonest first, one sentence each. */
function roadDaysAhead(c: RoadCase, today: string): string[] {
  return caseRoadView(forEmail(c))
    // An interview and the biometrics are named by their step ("I-485 interview").
    .flatMap((s) => s.events.map((e) => (/^(Interview|Biometrics)$/.test(e.label) ? { ...e, label: `${s.name} ${lowerFirst(e.label)}` } : e)))
    .filter((e) => {
      const away = daysBetween(today, e.date);
      return away > 0 && away <= AHEAD_DAYS;
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => `Coming up: ${e.label}, ${formatWeekdayDay(e.date) ?? e.date}.`);
}

/** A step's note that adds nothing beside its name. */
const H1B_NOTES_SAYING_NOTHING: ReadonlySet<string> = new Set(["Ahead", "Its number starts it", "Filed"]);

export function digestRoadsOf<T extends DigestRoadCase>(
  cases: readonly T[],
  updated: ReadonlySet<string>,
  today: string,
  opts: { ownH1b?: boolean } = {},
): DigestRoad[] {
  return digestRoadRowsOf(cases, updated, today, null, [], opts).map(({ caseNumber: _n, decision: _d, ...road }) => road);
}

/**
 * A road's decision line, first among its notes: it's about the step the road is on, which the card names just above.
 * How the estimate moved since the last email goes right under it. The road as it was without one.
 */
export function withDecisionLine(road: DigestRoad, line: string | null, moved: string | null = null): DigestRoad {
  return line ? { ...road, notes: [line, ...(moved ? [moved] : []), ...(road.notes ?? [])] } : road;
}

/** The most employer moves one road's email lists. */
const EMPLOYER_LINES_MAX = 3;

/**
 * The road's pending USCIS step the person can ask USCIS about now, past the time USCIS takes to finish 93% of similar
 * cases (src/lib/caseInquiry.ts, the rule the home's "To do now" reads), in one sentence; null otherwise or without the
 * posting. A step not yet past its time says nothing here: the home shows its day.
 */
export function inquiryNowLine(c: Record<string, unknown>, posted: UscisPosted | null, today: string): string | null {
  if (!posted) return null;
  for (const ask of inquiryAsks(c, today)) {
    const s = stepInquiry(ask, cutoffsFrom(posted, ask) ?? undefined, today);
    if (s && canAskNow(s)) return `${inquirySentence(s, "your")} ${INQUIRY_HOW}`;
  }
  return null;
}

/** A notice the policy feed published this week (policy_notices), as the Monday email reads it. */
export interface WeekNotice {
  title: string;
  type: string;
  date: string;
  url: string;
}

const NEWS_LINES_MAX = 2;

/**
 * The week's notices that bear on a road, by what the road is: a TPS road's own country, a road still at the wage
 * request or PERM (labor certification and prevailing wage rules), one at the I-140 (premium processing and I-140
 * rules), one at the I-485 (adjustment of status), one finishing at a consulate (immigrant visa processing), an
 * asylum road. At most two, newest first; nothing matched, nothing said.
 */
export function roadNewsLines(c: Record<string, unknown>, news: readonly WeekNotice[]): string[] {
  if (news.length === 0) return [];
  const step = nowStepLabel(c as never) ?? "";
  const tests: ((title: string) => boolean)[] = [];
  if (c.caseBasis === "tps") {
    tests.push((t) => /temporary protected status/i.test(t) && countriesNamedIn(t).includes(String(c.tpsCountry)));
  } else if (c.caseBasis === "asylum") {
    tests.push((t) => /\basylum\b/i.test(t));
  } else {
    if (/wage request|PERM|recruitment/i.test(step)) tests.push((t) => /labor certification|prevailing wage|\bPERM\b/i.test(t));
    if (/consul|visa interview|National Visa Center/i.test(step) || c.greenCardPath === "consular") tests.push((t) => /immigrant visa/i.test(t));
    if (/I-140/.test(step)) tests.push((t) => /premium processing|\bI-140\b|petition for alien worker/i.test(t));
    if (/I-485|adjust/i.test(step)) tests.push((t) => /adjustment of status|\bI-485\b/i.test(t));
  }
  if (tests.length === 0) return [];
  return news
    .filter((n) => tests.some((t) => t(n.title)))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, NEWS_LINES_MAX)
    .map((n) => `New this week: ${n.title} (${n.type}, ${formatWeekdayDay(n.date) ?? n.date}). ${n.url}`);
}

/** Where to ask, after the reminder. */
const INQUIRY_HOW = "How to ask: permtracker.app/tools/uscis-case-inquiry.";

/**
 * What DOL did this week with the cases of the employer on a road (the employer-wide moves the daily sweep records,
 * src/lib/employerStages.ts employerMoves: a batch decided, cases put on hold or taken off it), one sentence each,
 * newest first, at most three: "Acme Corp: DOL certified 44 of its cases, Friday, December 11." Nothing when the
 * employer had no move this week.
 */
export function employerWeekLines(moves: readonly EmployerMove[] | undefined, today: string): string[] {
  return (moves ?? [])
    .filter((m) => {
      const ago = daysBetween(m.date, today);
      return ago >= 0 && ago < WEEK_DAYS;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n)
    .slice(0, EMPLOYER_LINES_MAX)
    .map((m) => `${m.name}: ${m.sentence}, ${workedLabel(m.worked, (d) => formatWeekdayDay(d) ?? d)}.`);
}

