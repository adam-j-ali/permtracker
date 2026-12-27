import { IMMEDIATE_RELATIVE_LINE } from "@/lib/greenCard/bulletinWhen";
import { immediateRelative, roadEstimateLines, roadStepAsks, roadStepLines, roadStepWindow, stepAt, type CaseRoadStepId, type RoadViewStep } from "@/lib/caseRoadView";
import { caseStepEstimate, caseStepInputOf, type CaseStepCase, type CaseStepResult } from "@/lib/caseStepEstimate";
import { bestWindow, officialTimeFor, postedGroup, type EstimateCaseDates, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { estimateScheduling, ivKindOf, type SchedulingReading } from "@/lib/consular/interviewEstimate";
import type { IvCategory } from "@/lib/consular/scheduling";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { familyReach, reachWords, type FamilyLinePace } from "@/lib/familyReach";
import { lineName } from "@/lib/bulletinLines";
import { linePath } from "@convex/lib/bulletinLineNames";
import type { NvcReading } from "@/lib/nvcTimes";
import { formatInt } from "@/lib/format";
import { roundPeople } from "@/lib/greenCardLine";
import { stepAsk, stepWords } from "@/lib/myCase/stepWords";
import { nvcOwnDay, type NvcOwnDay } from "@/lib/nvcOwnDay";
import { percentBehind } from "@/lib/queueAhead";
import {
  buildPlan,
  bulletinLineOf,
  bulletinReach,
  casePriorityDate,
  caseRoadOf,
  caseRoadShown,
  CONSULAR_DETAILS_OPEN,
  greenCardPathOf,
  isFamilyBased,
  MILESTONE_ORDER,
  petitionFormOf,
  type DayRange,
  type GreenCardFields,
  type Milestone,
  type Plan,
  type PlanFigures,
  type QueueDating,
} from "@/lib/perm";
import { i140PremiumCounts, premiumDeadline } from "@convex/lib/perm/calculators/premiumClock";
import { i485Filed, type FiledInput } from "@convex/lib/perm/filed";
import { travelDocumentOnAsylum, workPermitOnAsylum } from "@convex/lib/perm/greenCard";
import { dolFiledDays, type DolWaitCase } from "@/lib/dolWait";
import { casePlaceHref } from "@/lib/placeInLine";
import { PLAN_CATEGORIES, type PlanAnswer, type PlanCategory, type PlanCountry, type PlanQuery } from "@/lib/planQuery";
import { getI140ProcessingTime, getPremiumBusinessDays, PROCESSING_TIMES_AS_OF, type I140Category } from "@/lib/processing-times/i140ProcessingTimes";
import { windowText } from "@/lib/reportedSummary";
import { longDate, monthYear, shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

import type { HomeCaseInput } from "./build";
import { compareBrief, compareLine, daysInMonths, monthsInDays, monthWindow, windowFromToday, type HomeFact, type HomeNextStep, type HomeNumber, type HomePlace, type UsualTime } from "./home";
import type { StepWindow } from "./window";

/**
 * "Your green card", dated: when the step the person is at should end, a window for each step ahead, their place in the
 * lines ahead of them and where each of their numbers sits against the usual for its form. Every figure comes from an
 * engine the site already prints, read against the account's own case:
 *
 * - the PERM decision and the wage determination: the case page's own estimate (`caseStepEstimate` on the corpus), so the
 *   home and the case page name one day;
 * - every other step: the green card planner (`buildPlan`, /tools/green-card-timeline) from the case's own dates, its
 *   filed PERM or wage request dated by that same estimate, the bulletin by its cutoff's measured pace;
 * - a pending I-485: its best window (`bestWindow`: the field office's reports, then everyone's, then USCIS's posted
 *   time), the case page's road line;
 * - the consulate: the post's scheduling pace (`estimateScheduling`, the case page's interview card);
 * - the people ahead of a priority date: the green card line's model (`estimateLine`, through /api/plan).
 *
 * A step that can't be dated from what the case holds says what to add, or why there's no date; never a made-up range.
 * Pure, so the tests read it directly.
 */

/** The planner's figures (getPlanReading, with the bulletin backtest folded in) and the day each DOL span was read. */
export interface HomePlanFigures {
  figures: PlanFigures;
  asOf: { pwd?: string | null; perm?: string | null; ap?: string | null };
  /**
   * The family charts' pace (getFamilyLinePace), for a family road's place in line: undefined when not given (nothing
   * said), null when it couldn't be read.
   */
  family?: FamilyLinePace | null;
}

/** A consulate's scheduling for the case's kind (useConsularScheduling), when the case keeps its post. */
export interface HomeConsulate {
  name: string;
  readings: readonly SchedulingReading[];
  pausedSince: string | null;
}

/** HomeCaseInput carries every field of the saved case; these are the ones read here. */
type CaseFields = GreenCardFields &
  CaseStepCase & { _id: string; i140PremiumProcessing?: boolean | null; i140I907ReceivedDate?: string | null; consularPost?: string | null };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dateIn = (c: HomeCaseInput, field: string): string | null => {
  const v = c[field];
  return typeof v === "string" && ISO.test(v) ? v : null;
};
const firstDate = (c: HomeCaseInput, fields: readonly string[]): string | null => {
  for (const f of fields) {
    const d = dateIn(c, f);
    if (d) return d;
  }
  return null;
};
const dayWords = (iso: string) => shortDate(iso) ?? iso;
const fieldsOf = (c: HomeCaseInput) => c as unknown as CaseFields;

/** The planner plans the PERM categories it has figures for: EB-2 and EB-3's professionals and skilled workers. */
function planCategoryOf(c: CaseFields): PlanCategory | null {
  if (c.ebCategory) return c.ebCategory === "EB-2" ? "EB2" : c.ebCategory === "EB-3-professional" || c.ebCategory === "EB-3-skilled" ? "EB3" : null;
  return c.i140Category === "EB-2" ? "EB2" : c.i140Category === "EB-3" ? "EB3" : null;
}

/** The milestones the planner reads, by the case field that dates each. */
const MILESTONE_FIELDS: Record<Exclude<Milestone, "greenCard">, readonly string[]> = {
  pwdFiled: ["pwdFilingDate"],
  pwdIssued: ["pwdDeterminationDate"],
  permFiled: ["eta9089FilingDate"],
  permCertified: ["eta9089CertificationDate"],
  i140Filed: ["i140FilingDate", "i140ReceiptDate"],
  i140Approved: ["i140ApprovalDate"],
  i485Filed: ["i485FilingDate", "i485ReceiptDate"],
};

/** The milestone each road step ends at. */
const STEP_END: Partial<Record<CaseRoadStepId, Milestone>> = {
  pwd: "pwdIssued",
  recruitment: "permFiled",
  perm: "permCertified",
  i140: "i140Approved",
  visa: "i485Filed",
  i485: "greenCard",
  consular: "greenCard",
  card: "greenCard",
};

/** How the step the person is at ends, in the line under it on the road. */
const END_WORD: Partial<Record<CaseRoadStepId, string>> = {
  pwd: "determined",
  recruitment: "filed with DOL",
  perm: "decided",
  i140: "decided",
  i485: "decided",
  consular: "issued",
};

const idx = (m: Milestone) => MILESTONE_ORDER.indexOf(m);

/** The case's own estimate turned into the planner's queue dating: the same days, so both say one thing. */
function datingOf(dol: CaseStepResult, perDay: number | null): { perm: QueueDating | null; pwd: QueueDating | null } {
  if (dol.step === "perm") {
    const e = dol.perm.estimate;
    if (e?.kind !== "date" || dol.perm.casesAhead === null || perDay === null) return { perm: null, pwd: null };
    return {
      perm: { low: e.earliestDate ?? e.estimatedDate, mid: e.estimatedDate, high: e.latestDate ?? e.estimatedDate, casesAhead: Math.round(dol.perm.casesAhead), perDay: Math.round(perDay) },
      pwd: null,
    };
  }
  if (dol.step === "pwd") {
    const p = dol.pwd;
    return { perm: null, pwd: { low: p.earliest, mid: p.date, high: p.latest, casesAhead: Math.round(p.requestsAhead), perDay: Math.round(p.pace) } };
  }
  return { perm: null, pwd: null };
}

/** The milestone the road's step now has reached: every one before it has happened, dated or not. */
function reachedOf(now: CaseRoadStepId | null, known: Partial<Record<Milestone, string>>): Milestone | undefined {
  switch (now) {
    case "pwd":
      return known.pwdFiled ? "pwdFiled" : undefined;
    case "recruitment":
      return "pwdIssued";
    case "perm":
      return "permFiled";
    case "i140":
      return known.i140Filed ? "i140Filed" : "permCertified";
    case "visa":
      return "i140Approved";
    case "i485":
    case "consular":
      return known.i485Filed ? "i485Filed" : "i140Approved";
    case "card":
      return "greenCard";
    default:
      return undefined;
  }
}

/** The case's own plan, or why there isn't one. */
type PlanRun =
  | { kind: "plan"; plan: Plan; known: Partial<Record<Milestone, string>>; category: PlanCategory | null; country: PlanCountry | null; premium: boolean }
  // `clash`: the two saved dates that can't both be right, for the "To do now" line. It's about the case, never a step.
  | { kind: "none"; note: string | null; clash?: string };

function runPlan(
  main: HomeCaseInput,
  now: CaseRoadStepId | null,
  plan: HomePlanFigures | null | undefined,
  dol: CaseStepResult,
  /** DOL's measured PERM decisions a day (the corpus's), the pace the case page's estimate runs at. */
  perDay: number | null,
  today: string,
  /** A step running past its usual end is counted as ending today, so the steps after it start from now. */
  reachedToday?: Milestone,
): PlanRun {
  if (plan === undefined) return { kind: "none", note: null };
  const f = fieldsOf(main);
  // The planner walks the PERM road; a self-petition or a family case is dated only where its own figures exist.
  if (isFamilyBased(f) || caseRoadOf(f) !== "perm") return { kind: "none", note: null };
  if (plan === null) return { kind: "none", note: "The figures for this step couldn't be read just now." };
  const known: Partial<Record<Milestone, string>> = {};
  for (const [m, fields] of Object.entries(MILESTONE_FIELDS) as [Milestone, readonly string[]][]) {
    const d = firstDate(main, fields);
    if (d) known[m] = d;
  }
  if (Object.keys(known).length === 0) return { kind: "none", note: "Add the dates your case has, and each step is dated from them." };
  const category = planCategoryOf(f);
  const country = (bulletinLineOf(f)?.country ?? null) as PlanCountry | null;
  const premium = i140PremiumCounts(f);
  const dating = datingOf(dol, perDay);
  const built = buildPlan(
    {
      known,
      startOn: today,
      category: category ?? "EB2",
      country: country ?? "worldwide",
      premium,
      route: greenCardPathOf(f) === "consular" ? "cp" : "aos",
      fees: { petitioner: "regular", adults: 1 },
      today,
      reached: reachedToday ?? reachedOf(now, known),
    },
    { ...plan.figures, permByQueue: dating.perm, pwdByQueue: dating.pwd },
  );
  if (built.problems.length > 0) return { kind: "none", note: null, clash: built.problems[0]!.replace(/\.$/, "") };
  return { kind: "plan", plan: built, known, category, country, premium };
}

/** One step's window and what it rests on, or why there's none. */
interface Dated {
  window: DayRange | null;
  note: string | null;
  asks?: HomeFact;
}

/** What the card's window is: the decision it follows. */
const CARD_NOTE = {
  aos: "When the I-485 is approved; the card follows by mail",
  cp: "When the visa is issued; the card follows by mail once you enter the US",
} as const;

/** The card step's note, with people's reported days from the I-485's approval to the card when there are enough. */
function cardNote(route: "aos" | "cp", figures: StepFiguresPayload | null): string {
  const mail = route === "aos" ? figures?.cardMail : null;
  return mail && mail.median !== null ? `${CARD_NOTE.aos}, a median of ${mail.median} days after approval for the people who shared their dates` : CARD_NOTE[route];
}

const NO_CATEGORY = "Add your preference category to the case to date this step.";
// A category the planner has no figures for: nothing to say, so the step says nothing.
const OTHER_CATEGORY = null;
const NO_COUNTRY = "Add your country of birth to the case to date this step.";
const PERM_UNDATED = "Waits on DOL's decision on your PERM, which has no date yet.";

/** When a road step should end, by the planner, with the case's own gaps named. */
function planDated(id: CaseRoadStepId, run: PlanRun, main: HomeCaseInput, dol: CaseStepResult): Dated {
  if (run.kind === "none") return { window: null, note: run.note };
  const end = STEP_END[id];
  if (!end) return { window: null, note: null };
  const { plan, known, category, country, premium } = run;
  const at = idx(end);
  const hasCategory = !!(fieldsOf(main).ebCategory || fieldsOf(main).i140Category);
  const needsCategory = (at >= idx("i140Approved") && !known.i140Approved && !premium) || (at >= idx("i485Filed") && !known.i485Filed);
  if (category === null && needsCategory) return hasCategory ? { window: null, note: OTHER_CATEGORY } : { window: null, note: NO_CATEGORY, asks: "ebCategory" };
  if (country === null && at >= idx("i485Filed") && !known.i485Filed) return { window: null, note: NO_COUNTRY, asks: "countryOfBirth" };
  // The case page's estimate couldn't date the PERM: nothing after it is dated either.
  if (dol.step === "perm" && dol.perm.estimate?.kind !== "date" && !known.permCertified && at >= idx("permCertified")) {
    return { window: null, note: PERM_UNDATED };
  }
  const stage = id === "card" ? (plan.route === "cp" ? "consular" : "i485") : id === "visa" ? "visa" : id;
  const step = plan.steps.find((s) => s.key === stage);
  if (!step) return { window: null, note: null };
  return { window: step.end, note: step.basis || null };
}

const asWindow = (d: Dated, today: string): string | null => (d.window ? windowFromToday(d.window.low, d.window.high, today) : null);

/** The consulate's scheduling, in the line under the step. */
function consulateLine(consulate: HomeConsulate, month: string): string | null {
  const e = estimateScheduling(consulate.readings, month);
  // A pause suspends the date: a pace read from before it says nothing about when interviews restart.
  if (consulate.pausedSince) {
    const before = e.kind === "now" || e.kind === "estimate" ? ` Before the pause it was scheduling cases complete in ${monthYear(e.scheduling) ?? e.scheduling}.` : "";
    return `Interviews at ${consulate.name} have been paused since ${dayWords(consulate.pausedSince)}, so no interview date can be given until they restart.${before}`;
  }
  switch (e.kind) {
    case "estimate":
      return `${consulate.name} is scheduling cases complete in ${monthYear(e.scheduling) ?? e.scheduling} now. At the pace it has moved, NVC should schedule your interview ${monthWindow(e.reach.early, e.reach.late ?? e.reach.early)}.`;
    case "now":
      return `${consulate.name} is scheduling cases complete in ${monthYear(e.scheduling) ?? e.scheduling}, yours among them.`;
    case "current":
      return `${consulate.name} is scheduling cases as they're completed.`;
    case "stalled":
      return `At ${consulate.name}, scheduling hasn't moved in ${e.sinceMonths} months, so no date can be given.`;
    case "beyond":
      return `At the pace of ${consulate.name}, NVC wouldn't reach your month for over ten years.`;
    default:
      return null;
  }
}

/** The consulate and the month a consular case became documentarily complete, when the case keeps both. */
export function consulateAsk(c: HomeCaseInput): { post: string; month: string; kind: IvCategory } | null {
  const f = fieldsOf(c);
  const post = CONSULAR_DETAILS_OPEN ? f.consularPost : null;
  const complete = dateIn(c, "nvcDocumentarilyCompleteDate");
  if (greenCardPathOf(f) !== "consular" || !post || !complete) return null;
  return { post, month: complete.slice(0, 7), kind: ivKindOf(f) };
}

/** The employment roads: a case with a PERM first, or one that starts at its petition (EB-1, a national interest waiver, EB-4, EB-5). */
const employmentRoad = (f: CaseFields): boolean => !isFamilyBased(f) && (caseRoadOf(f) === "perm" || caseRoadOf(f) === "petition");

/**
 * The bulletin line a case stands in, where its pace and the people ahead are counted. A national interest waiver waits
 * in the EB-2 line, at the same cutoff, so it reads that line; an EB-1, EB-4 or EB-5 line isn't counted yet.
 */
function countedLineOf(f: CaseFields): PlanCategory | null {
  if (caseRoadOf(f) !== "petition") return planCategoryOf(f);
  const category = bulletinLineOf(f)?.category;
  return PLAN_CATEGORIES.find((c) => c === category) ?? null;
}

/** The line a case's priority date stands in, as /api/plan asks it: the planner's categories, a priority date and a country. */
export function lineAsk(c: HomeCaseInput): NonNullable<PlanQuery["line"]> | null {
  const f = fieldsOf(c);
  if (!employmentRoad(f)) return null;
  const pd = casePriorityDate(f)?.date;
  const category = countedLineOf(f);
  const country = bulletinLineOf(f)?.country;
  if (!pd || !category || !country) return null;
  return { pd, category, country: country as PlanCountry };
}

export interface ForecastInput {
  main: HomeCaseInput;
  road: readonly RoadViewStep[];
  /** The case page's estimate corpus: undefined when not given (nothing said), null when it couldn't be read. */
  corpus?: AppCaseCorpus | null;
  plan?: HomePlanFigures | null;
  stepFigures: StepFiguresPayload | null;
  line?: PlanAnswer["line"] | null;
  consulate?: HomeConsulate | null;
  /** The National Visa Center's weekly dates, when the case is waiting on it (src/lib/nvcOwnDay.ts). */
  nvc?: readonly NvcReading[] | null;
  /** The case came without its personal-only facts (the assistant's), so nothing may be said from one being absent. */
  partial?: boolean;
  today: string;
}

export interface Forecast {
  nowLine: string | null;
  /** The window `nowLine` says, as days for the bar against today (./window.ts); null when the line has no window. */
  nowWindow: StepWindow | null;
  /** `nowLine` is the National Visa Center's: its answer, for whether it's getting faster and the link to its page. */
  nvc: NvcOwnDay | null;
  next: HomeNextStep[];
  places: HomePlace[];
  /** Two saved dates that can't both be right, named; the steps get their dates once one is fixed. */
  datesClash: string | null;
}

export function homeForecast(input: ForecastInput): Forecast {
  const { main, road, stepFigures, today } = input;
  const now = stepAt(road);
  const nowId = now?.id ?? null;
  const dol: CaseStepResult = input.corpus === undefined ? { step: null } : caseStepEstimate(caseStepInputOf(fieldsOf(main), input.corpus, today));
  const perDay = input.corpus?.decisionPace?.pace ?? null;
  let run = runPlan(main, nowId, input.plan, dol, perDay, today);
  const pendingI485 = stepFigures ? bestWindow("i485", stepFigures, main as EstimateCaseDates) : null;
  const consulate = input.consulate ?? null;
  const ask = consulateAsk(main);

  // The step the person is at: the case page's own line where it has one, else the planner's window for its end.
  const caseLines = { ...roadEstimateLines(dol, dayWords, today), ...roadStepAsks(main as EstimateCaseDates), ...roadStepLines(stepFigures, main as EstimateCaseDates, dayWords, today) };
  let nowLine: string | null = null;
  // The same window as days, for the bar under the line: read from the estimate the line reads, never a second one.
  let nowWindow: StepWindow | null = null;
  let nvc: NvcOwnDay | null = null;
  const started = now?.started ?? null;
  let fromToday = false;
  if (nowId && caseLines[nowId]) {
    nowLine = caseLines[nowId]!;
    const e = dol.step === "perm" ? dol.perm.estimate : null;
    if (nowId === "perm" && e?.kind === "date" && e.earliestDate && e.latestDate) {
      nowWindow = { started, from: e.earliestDate, to: e.latestDate, likely: e.estimatedDate ?? null };
    } else {
      const w = roadStepWindow(stepFigures, main as EstimateCaseDates, nowId, today);
      if (w) nowWindow = { started, from: w.from, to: w.to, likely: null };
    }
  }
  else if (nowId === "consular" && consulate && ask) nowLine = consulateLine(consulate, ask.month);
  else if (nowId === "consular" && input.nvc) {
    nvc = nvcOwnDay(main, input.nvc, today);
    if (nvc) nowLine = nvc.line;
    if (nvc && !nvc.reach.reached)
      nowWindow = { started: nvc.sent, startedAs: nvc.key === "cases" ? "Received" : "Sent", from: nvc.reach.from, to: nvc.reach.to, likely: nvc.reach.on };
  }
  // A step the case page's estimate couldn't date (an RFI, an appeal) gets no window of the planner's either.
  if (!nowLine && nowId && dol.step !== nowId) {
    const d = planDated(nowId, run, main, dol);
    const w = asWindow(d, today);
    const end = STEP_END[nowId];
    if (nowId === "visa") {
      if (run.kind === "plan" && run.plan.current && d.note !== NO_COUNTRY && d.note !== NO_CATEGORY) nowLine = "Your priority date is current in the newest bulletin.";
      else if (w) {
        nowLine = `Likely current ${w}.`;
        if (d.window) nowWindow = { started, from: d.window.low, to: d.window.high, likely: null };
      }
    } else if (d.window && d.window.high < today && end && run.kind === "plan") {
      // Past the step's usual end: said as that, and the steps after it start from today, the planner's own rule for
      // the step a case stands at.
      nowLine = `Most cases are past this step by ${monthYear(d.window.high.slice(0, 7)) ?? d.window.high}, so yours is taking longer than most.`;
      run = runPlan(main, nowId, input.plan, dol, perDay, today, end);
      fromToday = true;
    } else if (w && END_WORD[nowId]) {
      nowLine = `Likely ${END_WORD[nowId]} ${w}.`;
      if (d.window) nowWindow = { started, from: d.window.low, to: d.window.high, likely: null };
    }
  }
  // Past the bulletin with no I-485 in: why the way is open. What to do about it is the to-do's (doNow.ts).
  if (!nowLine && nowId === "i485" && !i485Filed(main as FiledInput)) {
    const reading = main.visaFinalAction;
    if (immediateRelative(main)) nowLine = IMMEDIATE_RELATIVE_LINE;
    else if (reading?.isCurrent) nowLine = `Your priority date is current in the ${(reading.bulletinMonth && monthYear(reading.bulletinMonth)) ?? "newest"} bulletin.`;
  }
  // The visa step with nothing to read it by says what it needs (caseRoadView's note).
  if (!nowLine && now?.note) nowLine = now.note;
  // Nothing dates the step: what it waits on or asks for, in the case page's own words, else the fact that would date it.
  if (!nowLine && !input.partial) nowLine = stepWords(main as unknown as Record<string, unknown>, today, dayWords)?.text ?? stepAsk(main as unknown as Record<string, unknown>);

  // Every step ahead, the first three: a pending I-485's card comes on USCIS's posted time, the case page's rule.
  const next = road
    .filter((s) => s.state === "ahead")
    .slice(0, 3)
    .map((s, i): HomeNextStep => {
      if (s.id === "card" && pendingI485 && nowId === "i485") {
        // A window already behind the reader is said once, by the step they're at, and never as a step still to come.
        if (pendingI485.to < today) return { label: s.name, window: null, usual: stepUsual(s.id, fieldsOf(main), input) };
        return { label: s.name, window: windowFromToday(pendingI485.from, pendingI485.to, today), note: pendingI485.note };
      }
      const d = planDated(s.id, run, main, dol);
      const note = d.window && s.id === "card" ? cardNote(run.kind === "plan" && run.plan.route === "cp" ? "cp" : "aos", stepFigures) : d.note;
      const window = asWindow(d, today);
      return { label: s.name, window, asks: d.asks, usual: window ? null : stepUsual(s.id, fieldsOf(main), input), note: i === 0 && fromToday && d.window ? "Counted from today, since the step you're at usually ends by now" : note };
    });

  return { nowLine, nowWindow, nvc, next, places: placesFor(input, dol, run, nowId), datesClash: run.kind === "none" ? (run.clash ?? null) : null };
}

/** The person's place in DOL's line for the step they're at, and in the green card line once a priority date can be. */
function placesFor(input: ForecastInput, dol: CaseStepResult, run: PlanRun, nowId: CaseRoadStepId | null): HomePlace[] {
  const { main, road, corpus, today } = input;
  const out: HomePlace[] = [];
  const caseHref = `/cases/${main._id}`;
  const lines = roadEstimateLines(dol, dayWords, today);

  if (nowId === "perm" && corpus !== undefined) {
    const place: HomePlace = { key: "perm", title: "DOL's PERM line", ahead: null, lines: [], href: caseHref };
    if (corpus === null) place.lines = ["DOL's line couldn't be read just now."];
    else if (dol.step === "perm" && dol.perm.estimate?.kind === "date") {
      const ahead = dol.perm.casesAhead;
      const pace = corpus.decisionPace?.pace ?? null;
      if (ahead !== null) place.ahead = { figure: formatInt(Math.round(ahead)), words: "cases ahead of yours" };
      const live = dol.liveStatus ? canonicalStatus(dol.liveStatus) : null;
      // Only a case in the line has a place in it: one on hold or at an RFI isn't being passed or passing anyone.
      if (dol.perm.percentBehind !== null && live === "ANALYST REVIEW") place.behind = { figure: `${dol.perm.percentBehind}%`, words: "of DOL's line is behind you" };
      const checked = corpus.sweepFinishedOn ? ` on ${dayWords(corpus.sweepFinishedOn)}` : "";
      if (live === "ANALYST REVIEW" && dol.perm.lineAhead && dol.perm.lineAhead.length > 0) {
        place.months = dol.perm.lineAhead;
        place.perDay = pace;
      }
      // The card prints the daily pace beside its months; the source line says it only when the card doesn't.
      const paceWords = pace && place.perDay == null ? ` DOL decides about ${formatInt(Math.round(pace))} cases a day.` : "";
      place.lines = [lines.perm!, `Counted from DOL's case records${checked}.${paceWords}`];
    } else if (dol.step === "perm" && dol.perm.estimate?.kind === "no-date") place.lines = [dol.perm.estimate.note];
    else place.lines = ["Add your PERM's filing date or its DOL case number to the case, and this shows how many cases are ahead of yours."];
    out.push(place);
  }

  if (nowId === "pwd" && corpus !== undefined) {
    const place: HomePlace = { key: "pwd", title: "DOL's wage request line", ahead: null, lines: [], href: caseHref };
    if (corpus === null) place.lines = ["DOL's line couldn't be read just now."];
    else if (dol.step === "pwd") {
      const checked = corpus.pwdDay?.queue.asOf ? ` on ${dayWords(corpus.pwdDay.queue.asOf)}` : "";
      place.ahead = { figure: formatInt(Math.round(dol.pwd.requestsAhead)), words: "wage requests filed before yours, still in line" };
      const pct = pwdPercentBehind(input);
      if (pct !== null) place.behind = { figure: `${pct}%`, words: "of DOL's wage request line is behind you" };
      place.lines = [lines.pwd!, `Counted from DOL's records${checked}. DOL finishes about ${formatInt(Math.round(dol.pwd.pace))} a working day.`];
    } else place.lines = ["Add your wage request's filing date or its DOL case number to the case, and this shows how many requests are ahead of yours."];
    out.push(place);
  }

  // An employment case and a family case each wait on their own chart of the bulletin; an immediate relative's visa step
  // is done (no line), so it never gets the card.
  const visa = road.find((s) => s.id === "visa");
  const f = fieldsOf(main);
  if (visa && visa.state !== "done" && input.plan !== undefined && (employmentRoad(f) || caseRoadOf(f) === "family")) out.push(linePlace(input, run));
  return out;
}

/** The share of the wage request line filed after this case's request, by filing day, the counts its estimate reads. */
function pwdPercentBehind({ main, corpus }: ForecastInput): number | null {
  const filed = fieldsOf(main).pwdFilingDate;
  const days = corpus?.pwdDay?.queue.byDay;
  if (!filed || !days) return null;
  const line = days.reduce((n, [, c]) => n + c, 0);
  return percentBehind(days.reduce((n, [d, c]) => (d > filed ? n + c : n), 0), line);
}

/** The family bulletin's own page: the place-in-line page reads the employment charts only. */
const FAMILY_BULLETIN_HREF = "/visa-bulletin/family";

/**
 * The green card line: the people ahead of the case's priority date and when the bulletin should reach it. A family
 * case reads its own row of the family charts: its priority date is the I-130's filing day and its row its family
 * category, never an employment line.
 */
function linePlace(input: ForecastInput, run: PlanRun): HomePlace {
  const f = fieldsOf(input.main);
  const family = isFamilyBased(f);
  // The place-in-line page, opened on the case's own line and date as far as the case holds them.
  const place: HomePlace = { key: "line", title: "Visa availability", ahead: null, lines: [], href: family ? FAMILY_BULLETIN_HREF : casePlaceHref(f) };
  const pd = casePriorityDate(f);
  const bl = bulletinLineOf(f);
  if (!pd) {
    // With no category and nothing from DOL's side saved, which form sets the date isn't known yet: the category says it.
    const first = family ? "I-130" : caseRoadShown(f) === "perm" ? "PERM" : f.ebCategory ? petitionFormOf(f) : null;
    place.lines = [
      first
        ? `Your priority date is the day your ${first} is filed. Once that date is on your case, this shows whether your date is current.`
        : "Add your green card category to the case, and this shows whether your date is current.",
    ];
    // A form the road hasn't reached has no day to add yet.
    const reached = input.road.some((s) => (s.id === "i130" || s.id === "perm" || s.id === "i140") && s.state !== "ahead");
    place.asks = !first ? "ebCategory" : reached || input.road.length === 0 ? "filed" : "later";
    return place;
  }
  if (!chargeable(f)) {
    place.lines = ["Add your country of birth to the case, and this shows whether your date is current."];
    place.asks = "countryOfBirth";
    return place;
  }
  if (!bl) {
    place.lines = [`Add your ${family ? "family" : "preference"} category to the case, and this shows whether your date is current.`];
    place.asks = family ? "familyCategory" : "ebCategory";
    return place;
  }
  place.title = `Visa availability, ${lineName(bl.category, bl.country)}`;
  if (family) place.href = linePath(bl.category, bl.country);
  // The bar reads the bulletin the road's visa step reads (withVisaCurrent), whatever the planner could read.
  if (input.main.visaFinalAction) place.bulletin = input.main.visaFinalAction;
  if (input.plan === null) {
    place.lines = ["Visa availability couldn't be read just now."];
    return place;
  }
  if (bl.set === "family") return familyLinePlace(place, input.plan?.family, pd.date, bl, input.today);
  const petition = caseRoadOf(f) === "petition";
  if (run.kind !== "plan" && !petition) {
    place.lines = [run.note ?? (run.clash ? "Dated once the case's dates agree." : "No estimate for this line here yet.")];
    return place;
  }
  const category = run.kind === "plan" ? run.category : countedLineOf(f);
  if (category === null) {
    // The bar is drawn only once the line's bulletin has been read (place.bulletin); until then the words point to the page.
    place.lines = [
      place.bulletin
        ? "We don't estimate yet when this category's cutoff reaches your date. The bar shows where it is this month."
        : "We don't estimate yet when this category's cutoff reaches your date. The visa bulletin page shows where it is this month.",
    ];
    place.href = "/visa-bulletin";
    return place;
  }
  // The planner walks the PERM road. A case that starts at its petition is dated by the one rule its bulletin step uses.
  const { current, reach } = run.kind === "plan" ? { current: run.plan.current, reach: run.plan.bulletin.reach } : petitionReach(input.plan?.figures, `${category}|${bl.country}`, pd.date);
  const month = monthYear(input.plan?.figures.bulletinMonth ?? null);
  if (current) place.lines.push(`Your priority date is current${month ? ` in the ${month} visa bulletin` : ""}.`);
  else if (reach) {
    place.lines.push(`At the cutoff's pace in the bulletins${month ? ` to ${month}` : ""}, the Final Action date should reach your priority date ${reachWords(reach, input.today)}.`);
  } else {
    const cell = input.plan?.figures.pace[`${category}|${bl.country}`];
    place.lines.push(
      cell?.latest.kind === "unavailable"
        ? `The ${month ? `${month} ` : "latest "}bulletin has no visa numbers for this line, so no date can be given.`
        : `The cutoff hasn't moved enough in the bulletins${month ? ` to ${month}` : " so far"} to give a date.`,
    );
  }
  const people = input.line;
  if (people && !current) {
    // Rounded as the place-in-line page rounds it: the count is an estimate, and its last digits say nothing.
    const [low, high] = [roundPeople(people.peopleAhead.low), roundPeople(people.peopleAhead.high)];
    place.ahead = { figure: low === high ? low : `${low} to ${high}`, words: "people ahead of your priority date, families counted" };
    place.lines.push(`Counted from what USCIS and the State Department publish; the line got ${formatInt(people.perYear)} green cards in fiscal ${people.fy}.`);
  }
  return place;
}

/** Whether a line's cutoff has passed a priority date, else when it should at its pace (bulletinReach, the planner's rule). */
function petitionReach(figures: HomePlanFigures["figures"] | undefined, line: string, pd: string): { current: boolean; reach: DayRange | null } {
  const cell = figures?.pace[line];
  if (!cell || !figures?.bulletinMonth) return { current: false, reach: null };
  if (cell.latest.kind === "current" || (cell.latest.kind === "date" && pd < cell.latest.iso)) return { current: true, reach: null };
  return { current: false, reach: bulletinReach(cell, pd, `${figures.bulletinMonth}-01`, figures.missMonthsAt)?.reach ?? null };
}

/**
 * A family line's place: the family chart's cutoff at its own pace, widened by the family lines' own backtest and never
 * the employment one (familyReach, the family pages' rule), with how that pace held on past bulletins said beside it.
 */
function familyLinePlace(place: HomePlace, family: FamilyLinePace | null | undefined, pd: string, line: { category: string; country: string }, today: string): HomePlace {
  if (family === undefined) return place;
  if (family === null) {
    place.lines = ["Visa availability couldn't be read just now."];
    return place;
  }
  const month = monthYear(family.month);
  const reach = familyReach(family, line.category, line.country, pd, today);
  if (reach.kind === "none") place.lines = ["The family bulletins we hold print no cutoff for this line yet."];
  else if (reach.kind === "now") place.lines = [`Your priority date is current${month ? ` in the ${month} visa bulletin` : ""}.`];
  else if (reach.kind === "shut") place.lines = [`The ${month ? `${month} ` : "latest "}bulletin has no visa numbers for this line, so no date can be given.`];
  else if (reach.kind !== "ahead") place.lines = [`The cutoff hasn't moved enough in the family bulletins${month ? ` to ${month}` : " so far"} to give a date.`];
  else {
    place.lines = [
      `At the cutoff's pace in the family bulletins${month ? ` to ${month}` : ""}, the Final Action date should reach your priority date ${reach.when}.`,
      reach.tested ?? "That pace hasn't been tested against past family bulletins, so take the month as a rough guide.",
    ];
  }
  return place;
}

const chargeable = (f: CaseFields) => !!(f.chargeabilityCountry || f.countryOfBirth);

// ============================================================================
// EACH NUMBER AGAINST THE USUAL
// ============================================================================

/** A receipt field's dates on its case: the day it was filed and the day it was decided. */
const RECEIPT_DATES: Record<string, { filed: readonly string[]; decided: readonly string[] }> = {
  i130ReceiptNumber: { filed: ["i130FilingDate", "i130ReceiptDate"], decided: ["i130ApprovalDate", "i130DenialDate"] },
  i140ReceiptNumber: { filed: ["i140FilingDate", "i140ReceiptDate"], decided: ["i140ApprovalDate", "i140DenialDate"] },
  i485ReceiptNumber: { filed: ["i485FilingDate", "i485ReceiptDate"], decided: ["i485ApprovalDate", "i485DenialDate"] },
  eadReceiptNumber: { filed: ["eadFilingDate"], decided: ["eadApprovalDate", "eadDenialDate"] },
  apReceiptNumber: { filed: ["apFilingDate"], decided: ["apApprovalDate", "apDenialDate"] },
};

/** What a receipt's own case says USCIS decided, and the day: null while the case holds no decision for it. */
export function decisionOnCase(c: HomeCaseInput | null, field: string | undefined): { grp: "approved" | "denied"; day: string } | null {
  const dates = c && field ? RECEIPT_DATES[field] : undefined;
  if (!c || !dates) return null;
  for (const name of dates.decided) {
    const day = dateIn(c, name);
    if (day) return { grp: /Denial/.test(name) ? "denied" : "approved", day };
  }
  return null;
}

/** The I-140's kind as USCIS posts its time, by the case's category: its subtype code and the category it sits in. */
const I140_KIND: Record<string, { category: Exclude<I140Category, "">; code?: string }> = {
  "EB-1A": { category: "EB-1", code: "E11" },
  "EB-1B": { category: "EB-1", code: "E12" },
  "EB-1C": { category: "EB-1", code: "E13" },
  "EB-2": { category: "EB-2", code: "E21" },
  "EB-2-NIW": { category: "EB-2-NIW", code: "NIW" },
  "EB-3-professional": { category: "EB-3", code: "E31" },
  "EB-3-skilled": { category: "EB-3", code: "E31" },
  "EB-3-other": { category: "EB-3", code: "EW3" },
};
/** The older, coarser category: its kind is known only for EB-2 and the waiver; EB-1 and EB-3 keep their range. */
const LEGACY_I140_KIND: Record<string, { category: Exclude<I140Category, "">; code?: string }> = {
  "EB-1": { category: "EB-1" },
  "EB-2": { category: "EB-2", code: "E21" },
  "EB-2-NIW": { category: "EB-2-NIW", code: "NIW" },
  "EB-3": { category: "EB-3" },
};

const monthsText = (low: number, high: number) => (low === high ? `${high} ${high === 1 ? "month" : "months"}` : `${low} to ${high} months`);

/** USCIS's posted time for an I-140 like the case's: its kind's 80% figure, premium processing's days when paid. */
function i140Usual(c: CaseFields | null, filed: string | null): UsualTime | null {
  const kind = (c?.ebCategory && I140_KIND[c.ebCategory]) || (c?.i140Category && LEGACY_I140_KIND[c.i140Category]) || null;
  if (!kind) return null;
  const range = getI140ProcessingTime(kind.category);
  if (!range) return null;
  const read = longDate(PROCESSING_TIMES_AS_OF) ?? PROCESSING_TIMES_AS_OF;
  if (c && i140PremiumCounts(c)) {
    const days = getPremiumBusinessDays(kind.category);
    if (!days || !filed) return null;
    // Premium asked for after filing counts from the day USCIS received the I-907 (8 CFR 106.4(f)(2)).
    const from = c.i140I907ReceivedDate && c.i140I907ReceivedDate > filed ? c.i140I907ReceivedDate : filed;
    return { kind: "within", limitDays: daysBetween(filed, premiumDeadline(from, days)), text: `${days} business days`, of: "within which premium processing has USCIS act on an I-140" };
  }
  const sub = kind.code ? range.subtypes.find((s) => s.code === kind.code) : undefined;
  if (sub) {
    return { kind: "within", limitDays: monthsInDays(sub.months80), text: monthsText(sub.months80, sub.months80), of: `within which USCIS decides 8 in 10 I-140s like yours (${sub.label.toLowerCase()}; its posted time, read ${read})` };
  }
  return {
    kind: "within",
    limitDays: monthsInDays(range.highMonths),
    text: monthsText(range.lowMonths, range.highMonths),
    of: `within which USCIS decides 8 in 10 ${kind.category} I-140s, by kind (its posted time, read ${read})`,
  };
}

/** USCIS's posted time for the I-485 or the work permit (the case page's figures), else the middle half people reported. */
function postedUsual(step: "i485" | "ead", figures: StepFiguresPayload | null, c: CaseFields | null): UsualTime | null {
  // The posted and reported work permit times are for one filed with an I-485, never one filed on an I-589.
  if (step === "ead" && c && workPermitOnAsylum(c)) return null;
  const set = figures?.steps[step];
  if (!figures || !set) return null;
  const dates = (c ?? {}) as unknown as EstimateCaseDates;
  const words = step === "i485" ? postedGroup("i485", dates) : "work permits for a pending I-485";
  const o = officialTimeFor(step, figures, dates);
  if (o) {
    return { kind: "within", limitDays: monthsInDays(o.max), text: monthsText(o.min, o.max), of: `within which USCIS decides 8 in 10 ${words} (its posted time, ${dayWords(o.postedOn)})` };
  }
  const r = set.community;
  if (r && r.p25 !== null && r.p75 !== null) {
    return { kind: "range", low: r.p25, high: r.p75, of: `that the middle half of the ${formatInt(r.n)} cases people reported in ${windowText(r.windowDays)} took` };
  }
  return null;
}

/** The usual for a DOL step: how long the cases DOL decided on its last working day had waited, 8 in 10 of them. */
function dolUsual(step: "perm" | "pwd", plan: HomePlanFigures | null | undefined): UsualTime | null {
  const span = plan?.figures.spans[step];
  const asOf = plan?.asOf[step];
  if (!span || !asOf) return null;
  const what = step === "perm" ? "PERM cases DOL decided" : "wage requests DOL determined";
  return { kind: "range", low: span.low, high: span.high, of: `that 8 in 10 of the ${what} on ${dayWords(asOf)} had waited` };
}

/**
 * How long a step still ahead usually takes, for one no date can be given for yet: DOL's newest decisions, USCIS's
 * posted time for the case's own kind (both the green card's kinds a PERM can end in while it has none), and the days
 * people reported their card took in the mail. Nothing for a step nothing dated is known about.
 */
function stepUsual(id: CaseRoadStepId, f: CaseFields, { plan, stepFigures, main }: Pick<ForecastInput, "plan" | "stepFigures" | "main">): HomeNextStep["usual"] {
  if (id === "pwd" || id === "perm") {
    const u = dolUsual(id, plan);
    const asOf = plan?.asOf[id];
    if (u?.kind !== "range" || !asOf) return null;
    return { figure: `${formatInt(Math.round(u.low))} to ${formatInt(Math.round(u.high))} days`, source: `For 8 in 10 of the ${id === "perm" ? "PERM cases DOL decided" : "wage requests DOL determined"} on ${dayWords(asOf)}` };
  }
  if (id === "i140" && caseRoadOf(f) === "perm" && !isFamilyBased(f)) {
    if (i140PremiumCounts(f)) return null;
    const known = (f.ebCategory && I140_KIND[f.ebCategory]) || (f.i140Category && LEGACY_I140_KIND[f.i140Category]) || null;
    const categories = known ? [known.category] : (["EB-2", "EB-3"] as const);
    // The kinds a PERM can end in: a Schedule A nurse's petition needs none, and its long wait isn't this road's.
    const kinds = categories.flatMap((c) => getI140ProcessingTime(c)?.subtypes ?? []).filter((k) => k.code !== "NUR" && (!known?.code || k.code === known.code));
    if (kinds.length === 0) return null;
    const months = kinds.map((k) => k.months80);
    return { figure: `within ${monthsText(Math.min(...months), Math.max(...months))}`, source: `For 8 in 10 ${categories.join(" and ")} I-140s (USCIS's posted time, ${dayWords(PROCESSING_TIMES_AS_OF)})` };
  }
  if (id === "i485") {
    const o = stepFigures ? officialTimeFor("i485", stepFigures, main as EstimateCaseDates) : null;
    if (o) return { figure: `within ${monthsText(o.min, o.max)}`, source: `For 8 in 10 ${postedGroup("i485", main as EstimateCaseDates)} (USCIS's posted time, ${dayWords(o.postedOn)})` };
    const span = isFamilyBased(f) ? null : plan?.figures.spans.i485;
    if (!span) return null;
    const [low, high] = [daysInMonths(span.low), daysInMonths(span.high)];
    return { figure: monthsText(low, high), source: "USCIS's employment-based medians, the last four quarters" };
  }
  if (id === "card" && greenCardPathOf(f) !== "consular") {
    const mail = stepFigures?.cardMail;
    if (!mail || mail.median === null) return null;
    return { figure: `about ${mail.median} days after the approval`, source: `The middle of ${formatInt(mail.n)} cases people reported in ${windowText(mail.windowDays)}` };
  }
  return null;
}

/** A number's own days: from its filing to its decision, or to today while it waits. */
function ownDays(filed: [string, string] | null, decided: string | null, today: string): { days: [number, number]; decided: boolean } | null {
  if (!filed) return null;
  const [from, to] = filed;
  const end = decided ?? today;
  const days: [number, number] = [daysBetween(to, end), daysBetween(from, end)];
  if (!days.every((d) => Number.isFinite(d) && d >= 0)) return null;
  return { days, decided: decided !== null };
}

/** A number's days against the usual, in its sentence and at a glance. */
type Compared = Pick<HomeNumber, "compare" | "brief">;
const compared = (own: { days: [number, number]; decided: boolean }, usual: UsualTime): Compared => ({
  compare: compareLine(own, usual),
  brief: compareBrief(own, usual),
});

export interface CompareContext {
  plan?: HomePlanFigures | null;
  stepFigures: StepFiguresPayload | null;
  today: string;
}

/** A DOL case number's line: a PERM or a wage request, from its case's dates (DOL's record of the number, then the number's own day, otherwise). */
export function caseCompare(c: HomeCaseInput, step: "perm" | "pwd", ctx: CompareContext): Compared | null {
  const usual = dolUsual(step, ctx.plan);
  if (!usual) return null;
  const filed = dolFiledDays(c as DolWaitCase)[step];
  const decided = step === "perm" ? firstDate(c, ["eta9089CertificationDate", "eta9089DenialDate"]) : dateIn(c, "pwdDeterminationDate");
  // DOL's final word with no decision day on the case: its days can't be counted.
  if (step === "perm" && !decided && c.liveStatus && /certified|denied|withdrawn/i.test(c.liveStatus)) return null;
  const own = ownDays(filed ? [filed, filed] : null, decided, ctx.today);
  return own ? compared(own, usual) : null;
}

/**
 * A receipt's line: its days from its case's dates when a saved case holds it, else from its receipt block's received
 * days while it waits; against USCIS's posted time for its form. Nothing for a form with no usual time here.
 */
export function receiptCompare(
  r: { form: string; field?: string; caseCase?: HomeCaseInput | null },
  received: { from: string; to: string } | null,
  decidedNow: boolean,
  ctx: CompareContext,
): Compared | null {
  const c = r.caseCase ?? null;
  const dates = r.field ? RECEIPT_DATES[r.field] : undefined;
  const filedOnCase = c && dates ? firstDate(c, dates.filed) : null;
  const decidedOnCase = c && dates ? firstDate(c, dates.decided) : null;
  const filed: [string, string] | null = filedOnCase ? [filedOnCase, filedOnCase] : received ? [received.from, received.to] : null;
  // Decided, with no decision day on its case: its days can't be counted.
  if (decidedNow && !decidedOnCase) return null;
  const usual =
    r.form === "I-485"
      ? postedUsual("i485", ctx.stepFigures, c ? fieldsOf(c) : null)
      : r.form === "I-765"
        ? postedUsual("ead", ctx.stepFigures, c ? fieldsOf(c) : null)
        : r.form === "I-140"
          ? i140Usual(c ? fieldsOf(c) : null, filedOnCase)
          : r.form === "I-131"
            ? (c && travelDocumentOnAsylum(c) ? null : apUsual(ctx.plan))
            : null;
  if (!usual) return null;
  const own = ownDays(filed, decidedOnCase, ctx.today);
  if (!own) return null;
  return compared(own, (r.form === "I-485" && c && filedOnCase && i485WindowUsual(c, filedOnCase, ctx)) || usual);
}

/**
 * A pending I-485's usual, from the window the home and its case page date it by: "Taking longer than most" at the top
 * and "within the usual time" on its own row were two readings of one case (USCIS's posted time beside people's reports).
 */
function i485WindowUsual(c: HomeCaseInput, filed: string, { stepFigures, today }: CompareContext): UsualTime | null {
  const w = stepFigures ? bestWindow("i485", stepFigures, c as EstimateCaseDates, today) : null;
  // A window on the posted time is the posted sentence itself, which says it in months, as USCIS does.
  if (!w || w.postedOn || w.from.length < 10 || w.to.length < 10) return null;
  return { kind: "range", low: daysBetween(filed, w.from), high: daysBetween(filed, w.to), of: `it usually takes, from ${w.note}` };
}

/** The travel document: USCIS's quarterly medians over the last four quarters (the planner's own span), dated by quarter. */
function apUsual(plan: HomePlanFigures | null | undefined): UsualTime | null {
  const span = plan?.figures.spans.ap;
  const quarter = plan?.asOf.ap;
  if (!span || !quarter) return null;
  return { kind: "range", low: span.low, high: span.high, of: `USCIS's median for a travel document ran over the four quarters to ${quarter}` };
}
