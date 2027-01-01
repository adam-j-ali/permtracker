/**
 * A saved case's whole road, step by step (Wave 1 item 7). The road itself (caseRoadView, nowStepLabel and their
 * types) lives in convex/lib/road/caseRoadView.ts, so the server reads the same road the pages draw; it's re-exported
 * here for the app's imports. The lines under a step, which read the app's own estimates, stay here.
 */
import { otherCaseForm } from "@convex/lib/perm/greenCard";
import { initialRequestWaiting } from "@convex/lib/daca";
import { likelyLead, permExpected, pwdExpected, type ExpectedWindow } from "@convex/lib/expectedStage";
import { isH4StatusOnly, ownRoadStepStates, type CaseRoadStepId, type RoadCase, type RoadStepState, type RoadViewStep } from "@convex/lib/road/caseRoadView";
import { CASE_TYPE_LABELS, caseTypeOf } from "@convex/lib/perm/workVisa";
import { whenWords } from "./greenCard/whenWords";
import { petitionFormOf } from "@convex/lib/perm";
import { bestWindow, estimatePending, i485WaitsForVisa, postedTimeWords, visaPetitionPending, visaPetitionWindow, type BestWindow, type EstimateCaseDates, type EstimateStep, type StepFiguresPayload, type WindowBasis } from "./caseStepEstimates";
import { formatInt } from "./format";
import { readerToday } from "./readerToday";
import { monthsPhrase, quarterMonths } from "./uscisQuarterlyShape";
import { lowerFirst } from "@convex/lib/format";

export * from "@convex/lib/road/caseRoadView";

/** The steps whose names don't sit in a sentence as they are. */
const STEP_WORDS: Record<string, string> = {
  pwd: "the wage request",
  recruitment: "recruitment",
  perm: "PERM",
  asylum: "the asylum application",
  consular: "consular processing",
  card: "your card",
  k1Nvc: "the National Visa Center",
};

/** A road's step inside a sentence, as the home and setup both say it: "You're at the I-140", "at the biometrics step". */
export function stepInSentence(step: { id: string; name: string }): string {
  const words = STEP_WORDS[step.id];
  if (words) return words;
  // A form's or a visa's own name stands alone; ordinary words are named as a step.
  return /^[A-Z][A-Z0-9-]/.test(step.name) && !step.name.includes(" or ") ? `the ${step.name}` : `the ${lowerFirst(step.name)} step`;
}

/**
 * The lines under a pending I-130, I-140 and I-485 on the road: each one's best window (bestWindow: premium's own
 * clock, then the people in the I-140's lane, then USCIS's posted time for its kind; the I-130's reporters, then its
 * category's posted time; the I-485's field office, then everyone's reports, then USCIS's posted time), the same one
 * every screen shows, and the Monday email under the step a road is on (convex/lib/digestRoads.ts roadDecisionLine).
 * Nothing until the figures come, before the filing, or once it's decided. `today` is the reader's own day on a
 * screen; the email passes its Eastern day.
 */
export function roadStepLines(
  figures: StepFiguresPayload | null,
  c: EstimateCaseDates,
  day: (iso: string) => string,
  today: string = readerToday(),
): Partial<Record<WindowStepId, string>> {
  const own = ownEstimatesOf(c);
  if (own) {
    // A TPS or DACA road's pending work permit and its own form, each by USCIS's posted time (for a TPS road, the
    // case's country's; for DACA, its request's kind); a naturalization road's N-400 under the step it's on; an O-1
    // road's I-129 by premium processing's own clock when it was asked for.
    const out: Partial<Record<CaseRoadStepId, string>> = {};
    for (const { step, estimate, words } of saidNow(own, ownRoadStepStates(c as unknown as RoadCase) ?? {})) {
      const w = figures ? bestWindow(estimate, figures, c, today) : null;
      // USCIS posts one figure for most of these rows: one day, said as one day.
      if (w && w.basis !== "posted") out[step] = windowLine(w, day, today);
      else if (w) out[step] = ownWindowLine(w, words, day, today);
    }
    return out;
  }
  const out: Partial<Record<CaseRoadStepId, string>> = {};
  if (i485WaitsForVisa(c)) out.i485 = "USCIS can't approve it until the priority date is current on the Final Action chart.";
  if (!figures) return out;
  for (const step of ["i130", "i140", "i485"] as const) {
    const w = bestWindow(step, figures, c, today);
    if (w) out[step] = windowLine(w, day, today);
  }
  return out;
}

/**
 * What a pending step needs before it can be dated, for its owner's own screens (a shared case's reader can't add it):
 * USCIS posts an I-130's time by family category, and the categories differ by years.
 */
export function roadStepAsks(c: EstimateCaseDates): Partial<Record<CaseRoadStepId, string>> {
  return estimatePending("i130", c) && !c.familyCategory ? { i130: "Add your family category to the case to see USCIS's posted time for this step." } : {};
}

/**
 * The window `roadStepLines` says for one step, as days (the bar against today, src/lib/greenCard/window.ts): the same
 * estimate the line reads, a TPS, DACA, naturalization or O-1 road's own, else USCIS's figures for an I-130, I-140 or
 * I-485. Null where the line has no window.
 */
export function roadStepWindow(
  figures: StepFiguresPayload | null,
  c: EstimateCaseDates,
  step: CaseRoadStepId,
  today?: string,
): BestWindow | null {
  if (!figures) return null;
  const own = ownEstimatesOf(c);
  if (own) {
    const mine = saidNow(own, ownRoadStepStates(c as unknown as RoadCase) ?? {}).find((o) => o.step === step);
    return mine ? bestWindow(mine.estimate, figures, c, today) : null;
  }
  if (step !== "i130" && step !== "i140" && step !== "i485") return null;
  return bestWindow(step, figures, c, today);
}

/**
 * USCIS's quarterly counts beside a road's pending step, under the step its estimate goes under: a naturalization road's
 * field office's N-400s in USCIS's newest quarter (what it received, approved and denied, and how many waited at the
 * quarter's end against the quarter before), a DACA road's medians for the I-821D and its work permit while each waits, and
 * a family road's I-130 median for its kind of relative.
 * Nothing without the figures, for another office's counts, or once the step is decided. A cell USCIS withheld is left
 * out, never read as zero.
 */
export function roadStepFacts(figures: StepFiguresPayload | null, c: EstimateCaseDates): Partial<Record<WindowStepId, string>> {
  if (!figures) return {};
  const own = ownEstimatesOf(c);
  if (!own) {
    const line = estimatePending("i130", c) ? i130QuarterLine(figures.i130Quarter, c.familyCategory) : null;
    return line ? { i130: line } : {};
  }
  const office = typeof c.i485FieldOffice === "string" ? c.i485FieldOffice.trim().toUpperCase() : "";
  const out: Partial<Record<CaseRoadStepId, string>> = {};
  for (const { step, estimate } of saidNow(own, ownRoadStepStates(c as unknown as RoadCase) ?? {})) {
    if (!estimatePending(estimate, c)) continue;
    const n400 = figures.n400Quarter;
    const line =
      estimate === "n400" && n400 && n400.office === office
        ? n400QuarterLine(n400)
        : // A first request waits on USCIS's own sentence instead (convex/lib/daca.ts): it isn't deciding them.
          estimate === "i821d" && figures.dacaQuarter && !initialRequestWaiting(c)
          ? `USCIS's typical time for the DACA requests (I-821D) it completed in ${quarterMonths(figures.dacaQuarter.fy, figures.dacaQuarter.quarter)} was ${monthsPhrase(figures.dacaQuarter.medianMonths)}, first requests and renewals together.`
          : estimate === "dacaEad" && figures.dacaEadQuarter && !initialRequestWaiting(c)
            ? `USCIS's typical time for the DACA work permits (I-765) it completed in ${quarterMonths(figures.dacaEadQuarter.fy, figures.dacaEadQuarter.quarter)} was ${monthsPhrase(figures.dacaEadQuarter.medianMonths)}.`
            : null;
    if (line) out[step] = line;
  }
  return out;
}

/** Half of the I-130s USCIS completed in its newest quarter for the same kind of relative; nothing without the category. */
function i130QuarterLine(q: StepFiguresPayload["i130Quarter"], category: string | null | undefined): string | null {
  const months = category === "IR" ? q?.immediate : category ? q?.other : null;
  if (!q || typeof months !== "number") return null;
  const whose = category === "IR" ? "a citizen's spouse, parent or child under 21" : "every other relative";
  return `Half of the I-130s it decided in ${quarterMonths(q.fy, q.quarter)} for ${whose} had taken ${monthsPhrase(months)} or less.`;
}

/** A field office's quarter of N-400s in two sentences: what it did, then how many waited. */
function n400QuarterLine(q: NonNullable<StepFiguresPayload["n400Quarter"]>): string | null {
  const { now, before } = q;
  const did = [
    now.received !== null ? `${formatInt(now.received)} received` : null,
    now.approved !== null ? `${formatInt(now.approved)} approved` : null,
    now.denied !== null ? `${formatInt(now.denied)} denied` : null,
  ].filter((x): x is string => x !== null);
  const when = quarterMonths(now.fy, now.quarter);
  const first = did.length > 0 ? `USCIS's count of N-400s at the ${q.name} field office in ${when}: ${did.join(", ")}.` : null;
  let second: string | null = null;
  if (now.pending !== null) {
    const was = before?.pending ?? null;
    const move = was === null ? "" : now.pending > was ? `, up from ${formatInt(was)}` : now.pending < was ? `, down from ${formatInt(was)}` : ", as many as";
    second = `At the quarter's end ${formatInt(now.pending)} were waiting${move}${was === null ? "" : " the quarter before"}.`;
  }
  return [first, second].filter(Boolean).join(" ") || null;
}

/** A posted time on a road of its own, in a sentence naming what it dates ("the work permit", "the decision"). */
function ownWindowLine(w: BestWindow, words: string, day: (iso: string) => string, today: string): string {
  const posted = postedTimeWords(w.postedOn, day);
  if (w.to < today) return `By ${posted}, ${words} was likely by ${day(w.to)}.`;
  return postedAhead(w, words, day, posted, today);
}

/**
 * A posted time still ahead, said as what it is: the time 8 in 10 of USCIS's decisions took, so most people hear before
 * that day. A span is its quickest office's figure and its slowest's; once the quickest office's day is behind the
 * reader, only the slowest's is said.
 */
function postedAhead(w: BestWindow, words: string, day: (iso: string) => string, posted: string, today: string): string {
  const done = `By ${posted}, 8 in 10 ${words === "the decision" ? "are decided" : `have ${words}`}`;
  if (w.from === w.to) return `${done} by ${day(w.to)}.`;
  return w.from < today ? `${done} by ${day(w.to)} at the slowest office.` : `${done} by ${day(w.from)} at the quickest office and by ${day(w.to)} at the slowest.`;
}

/** A best window in one sentence under its step. Once it has begun, its first day is behind the reader and isn't said. */
function windowLine(w: BestWindow, day: (iso: string) => string, today: string): string {
  const begun = w.from < w.to && w.from <= today && today <= w.to;
  const posted = postedTimeWords(w.postedOn, day);
  // The N-400's line says its own months, range and USCIS's figure (savedCaseWords), until they've all passed.
  if (w.basis === "office-line") return w.to < today ? `Our estimate from USCIS's own counts put half of those filed then as decided by ${whenWords(w, w.to, day)}.` : w.note;
  if (w.to < today) {
    // The whole window is behind the reader: say so, never as days still to come.
    if (w.basis === "posted") return `By ${posted}, a decision was likely by ${day(w.to)}.`;
    if (w.basis === "premium") return `A decision was likely by ${day(w.to)}. ${w.note}.`;
    return `Based on ${lowerFirst(w.note)}, a decision was likely by ${day(w.to)}.`;
  }
  if (w.basis === "posted") return postedAhead(w, "the decision", day, posted, today);
  if (w.basis === "premium") return `Likely decided by ${day(w.to)}. ${w.note}.`;
  if (begun) return `Likely decided by ${day(w.to)}, based on ${lowerFirst(w.note)}.`;
  return `Likely decided between ${day(w.from)} and ${day(w.to)}, based on ${lowerFirst(w.note)}.`;
}

/** A step an estimate dates; `whileNow` shows it only while the step is where the person is. */
type OwnRoadEstimate = { step: CaseRoadStepId; estimate: EstimateStep; words: string; whileNow?: true };

/**
 * The steps of a road with no green card at its end that an estimate dates, in the road's order, and what each window
 * is in a sentence: TPS's and DACA's work permit and decision (the decision under the biometrics while the person is
 * there); and a naturalization road's decision, under the
 * biometrics or the interview, whichever the person is at (its decision is never the step they're on: it's made at
 * the interview or within 120 days of it, 8 CFR 335.3(a)).
 */
const OWN_ROAD_ESTIMATES: Partial<Record<string, readonly OwnRoadEstimate[]>> = {
  tps: [
    { step: "tpsBiometrics", estimate: "i821", words: "the decision", whileNow: true },
    { step: "tpsWorkPermit", estimate: "tpsEad", words: "the work permit" },
    { step: "tpsDecision", estimate: "i821", words: "the decision" },
  ],
  daca: [
    { step: "dacaBiometrics", estimate: "i821d", words: "the decision", whileNow: true },
    { step: "dacaWorkPermit", estimate: "dacaEad", words: "the work permit" },
    { step: "dacaDecision", estimate: "i821d", words: "the decision" },
  ],
  n400: [
    { step: "n400Biometrics", estimate: "n400", words: "the decision", whileNow: true },
    { step: "n400Interview", estimate: "n400", words: "the decision", whileNow: true },
  ],
  o1: [{ step: "o1Decision", estimate: "o1", words: "the decision" }],
  opt: [{ step: "optDecision", estimate: "opt", words: "the decision" }],
  // The I-129F, then the I-485 after the wedding: USCIS's family-based time, as Form I-485's instructions file a K-1's.
  k1: [
    { step: "k1Decision", estimate: "k1", words: "the decision" },
    { step: "k1GreenCard", estimate: "i485", words: "the decision" },
  ],
  // An I-751 road's decision, under the step the person is at: the biometrics, or the interview USCIS may waive.
  h4: [{ step: "h4Decision", estimate: "h4", words: "the decision" }],
  i751: [
    { step: "i751Biometrics", estimate: "i751", words: "the decision", whileNow: true },
    { step: "i751Interview", estimate: "i751", words: "the decision", whileNow: true },
  ],
  // Another form's decision, under the step the person is at, as the I-751's is.
  other: [
    { step: "otherBiometrics", estimate: "other", words: "the decision", whileNow: true },
    { step: "otherInterview", estimate: "other", words: "the decision", whileNow: true },
    { step: "otherDecision", estimate: "other", words: "the decision" },
  ],
};

/**
 * The estimates a road says for where its steps stand: one tied to the step the person is at only while they're there,
 * and then never again under its own step further on, so one window is said once.
 */
function saidNow(own: readonly OwnRoadEstimate[], states: Partial<Record<CaseRoadStepId, unknown>>): readonly OwnRoadEstimate[] {
  const here = own.filter((o) => o.whileNow && states[o.step] === "now");
  return own.filter((o) => (o.whileNow ? here.includes(o) : !here.some((h) => h.estimate === o.estimate)));
}

/** An H-4 status case's one estimate: the I-539's own (convex/lib/h4Status.ts). */
const H4_STAY_ESTIMATES: readonly OwnRoadEstimate[] = [{ step: "h4StayDecision", estimate: "h4Stay", words: "the decision" }];

const ownEstimatesOf = (c: object): readonly OwnRoadEstimate[] | null => isH4StatusOnly(c) ? H4_STAY_ESTIMATES : OWN_ROAD_ESTIMATES[String((c as { caseBasis?: unknown }).caseBasis)] ?? null;

/** The form each of those estimates is the decision of. */
const FORM_DATED: Partial<Record<EstimateStep, string>> = { i821: "I-821", tpsEad: "I-765", dacaEad: "I-765", i821d: "I-821D", n400: "N-400", o1: "I-129", opt: "I-765", k1: "I-129F", i485: "I-485", h4: "I-765", h4Stay: "I-539", i751: "I-751" };
/** A case on another form is named by its own number. */
const formDated = (c: object, step: EstimateStep): string | undefined => (step === "other" ? otherCaseForm(c) : FORM_DATED[step]);

/** The form a pending step is waiting on, by its number; null for a step that isn't one. */
export function formOfStep(c: object, step: CaseRoadStepId): string | null {
  if (step === "i130") return "I-130";
  if (step === "i140") return petitionFormOf(c as Parameters<typeof petitionFormOf>[0]);
  if (step === "i485") return "I-485";
  const e = ownEstimatesOf(c)?.find((o) => o.step === step);
  return e ? formDated(c, e.estimate) ?? null : null;
}

/**
 * What a window on one of those steps is the day of, as a label: the I-751's decision under its biometrics, never the
 * biometrics themselves. Null on a green card road, whose steps are named by what ends them.
 */
export function datedByEstimate(c: object, step: WindowStepId): string | null {
  const e = ownEstimatesOf(c)?.find((o) => o.step === step);
  if (!e) return null;
  return e.words === "the work permit" ? "Work permit" : `${formDated(c, e.estimate) ?? "USCIS's"} decision`;
}

/** The filing an estimate's window is about: the I-751 under its biometrics. Any step of a green card road is its own. */
export function estimateOfStep(c: object, step: CaseRoadStepId): EstimateStep | CaseRoadStepId {
  return ownEstimatesOf(c)?.find((o) => o.step === step)?.estimate ?? step;
}

/** Every step an estimate dates on a road with no green card at its end: the case page shows the window under it. */
export const OWN_ROAD_ESTIMATED_STEPS: ReadonlySet<CaseRoadStepId> = new Set([...Object.values(OWN_ROAD_ESTIMATES), H4_STAY_ESTIMATES].flatMap((list) => (list ?? []).map((e) => e.step)));

/**
 * Whether a TPS, DACA or naturalization road has a step an estimate dates under way (its work permit or its own form,
 * filed and not decided), so the posted times are fetched only then.
 */
export function ownRoadStepPending(c: Record<string, unknown>): boolean {
  const own = ownEstimatesOf(c);
  return !!own && own.some((e) => estimatePending(e.estimate, c as EstimateCaseDates));
}

/**
 * Whether a case has a step the step figures date (/api/step-estimates): an I-130, an I-140 or an I-485 filed and not
 * decided, a work visa's petition waiting at USCIS, or a TPS road's pending step. The one rule for when a page fetches
 * them, so a step the estimate can date never goes without its figures.
 */
export function needsStepFigures(c: Record<string, unknown>): boolean {
  const pending = (filed: unknown[], decided: unknown[]) => filed.some(Boolean) && !decided.some(Boolean);
  return (
    pending([c.i130FilingDate, c.i130ReceiptDate], [c.i130ApprovalDate, c.i130DenialDate]) ||
    pending([c.i140FilingDate, c.i140ReceiptDate], [c.i140ApprovalDate, c.i140DenialDate]) ||
    pending([c.i485FilingDate, c.i485ReceiptDate], [c.i485ApprovalDate, c.i485DenialDate]) ||
    visaPetitionPending(c as EstimateCaseDates) !== null ||
    ownRoadStepPending(c)
  );
}

/** The estimate's shape the road reads (src/lib/caseStepEstimate.ts's result, narrowed to what it shows). */
export type RoadEstimate =
  | { step: "perm"; perm: { estimate: { kind: string; estimatedDate?: string; earliestDate?: string | null; latestDate?: string | null; opens?: string | null; passed?: boolean } | null } }
  | { step: "pwd"; pwd: { date: string; earliest?: string; passed?: boolean } }
  | { step: null };

/** A work visa's petition is on no green card road, so its window has a step of its own. */
const VISA_PETITION = "visaPetition";
export type WindowStepId = CaseRoadStepId | typeof VISA_PETITION;

type StepAtWindow = Pick<RoadViewStep, "name" | "state"> & Partial<Pick<RoadViewStep, "started">>;

/** A work visa's petition as the step its window is about. The window is there only while USCIS has it, and holds its filing day. */
export const visaPetitionStep = (c: object): StepAtWindow => ({ name: `${CASE_TYPE_LABELS[caseTypeOf(c)]} petition`, state: "now" });

/** The step a window is about, among its road's own. */
export const stepOfWindow = (c: object, w: RoadWindow, steps: readonly (StepAtWindow & Pick<RoadViewStep, "id">)[]): StepAtWindow | undefined =>
  w.step === VISA_PETITION ? visaPetitionStep(c) : steps.find((s) => s.id === w.step);

/** When the step a case is on is likely decided, as days: our estimate (DOL's steps) or USCIS's posted time (the I-485). */
export interface RoadWindow extends ExpectedWindow {
  step: WindowStepId;
  from: string;
  source: "estimate" | "posted" | "reported";
  /**
   * What dated it exactly, for scoring each kind (convex/estimateRecords.ts): DOL's line model, or bestWindow's basis.
   * "nvc" is the day the National Visa Center should reach the case (src/lib/nvcOwnDay.ts), which ends no step.
   */
  basis?: "line" | WindowBasis | "nvc";
  /** The day its wait began, where that isn't the step's own first day. */
  started?: string;
  /** What happened that day, over the bar's first day, where it isn't a filing. */
  startedAs?: string;
  /** On a window from USCIS's posted time, the day USCIS posted it. */
  postedOn?: string;
  /** The likeliest day in it, where the estimate names one (DOL's line, the N-400's). */
  likely?: string;
  /** Its days stand for months: they're said as months. */
  byMonth?: true;
  /** Its end is the latest month named, or later. */
  openEnd?: true;
  /** What its day is, on a step it doesn't end: the N-400's decision, while the person waits for the interview. */
  dates?: string;
}

/**
 * What a window is called over its days, where it isn't our own estimate: USCIS's posted time with the day it was
 * posted, or premium processing's own clock. Null for an estimate, which each page names in its own words.
 */
export function windowSourceWords(w: RoadWindow, day: (iso: string) => string): string | null {
  if (w.source !== "posted") return null;
  return w.basis === "premium" ? "Premium processing's clock" : postedTimeWords(w.postedOn, day);
}

/** A USCIS step's window on the road. */
const ofUscis = (step: WindowStepId, w: Omit<BestWindow, "note">): RoadWindow => ({
  step,
  from: w.from,
  to: w.to,
  opens: w.opens,
  source: w.basis === "posted" || w.basis === "premium" ? "posted" : w.basis === "office-line" ? "estimate" : "reported",
  basis: w.basis,
  postedOn: w.postedOn,
  ...(w.likely ? { likely: w.likely } : {}),
  ...(w.byMonth ? { byMonth: w.byMonth } : {}),
  ...(w.openEnd ? { openEnd: w.openEnd } : {}),
});

/**
 * The same estimate the road's lines say (roadEstimateLines, roadStepLines), as the window a timeline can draw: the
 * PERM's range (or its one likely day), the wage request's likely day, or USCIS's posted window for a pending I-485 or
 * a work visa's petition.
 * `states` is where a road of its own stands, for a caller that holds the steps and not every day behind them.
 */
export function roadEstimateWindow(
  e: RoadEstimate,
  figures: StepFiguresPayload | null,
  c: EstimateCaseDates,
  states: Partial<Record<CaseRoadStepId, RoadStepState>> = ownRoadStepStates(c as unknown as RoadCase) ?? {},
): RoadWindow | null {
  if (e.step === "perm" && e.perm.estimate?.kind === "date" && e.perm.estimate.estimatedDate) {
    const { estimatedDate, earliestDate, latestDate, opens, passed } = e.perm.estimate;
    return { step: "perm", from: earliestDate || estimatedDate, ...permExpected({ estimatedDate, latestDate, opens, passed }), source: "estimate", basis: "line", likely: estimatedDate };
  }
  if (e.step === "pwd") {
    // DOL's line has passed it: about half came in the next two weeks, so no day is named (longWait says how long).
    if (e.pwd.passed) return null;
    return { step: "pwd", from: e.pwd.date, ...pwdExpected(e.pwd), source: "estimate", basis: "line", likely: e.pwd.date };
  }
  const visa = visaPetitionWindow(c, figures);
  if (visa) return { ...ofUscis(VISA_PETITION, visa), started: visa.filed };
  const own = ownEstimatesOf(c);
  if (own) {
    // The first pending step the road dates, in its order: the work permit, then the decision.
    for (const { step, estimate, whileNow } of own) {
      if (states[step] !== "now") continue;
      const w = figures ? bestWindow(estimate, figures, c) : null;
      // A case on another form waits from its filing, whichever of its own days its step holds first.
      const since = estimate === "other" && c.otherFilingDate ? { started: c.otherFilingDate } : {};
      if (w) return { ...ofUscis(step, w), ...since, ...(whileNow ? { dates: `${formDated(c, estimate)} decision` } : {}) };
    }
    return null;
  }
  // The later pending step: the I-485 once it's filed, else the petition (the I-140, or a family road's I-130).
  for (const step of ["i485", "i140", "i130"] as const) {
    const w = figures ? bestWindow(step, figures, c) : null;
    if (w) return ofUscis(step, w);
  }
  return null;
}

/**
 * A window in words: "Feb 1, 2027 to Apr 3, 2027", or "Around Mar 2, 2027" for one likely day. Once it has begun its
 * first day says nothing about what's ahead: "Likely by Apr 3, 2027". Once it's over: "Was likely by Apr 3, 2027".
 */
export function roadWindowWords(w: RoadWindow, day: (iso: string) => string, today: string): string {
  const said = (iso: string) => whenWords(w, iso, day);
  if (w.to < today) return `Was likely by ${said(w.to)}`;
  if (w.from === w.to) return `Around ${said(w.from)}`;
  return w.from <= today ? `Likely ${w.openEnd ? "around" : "by"} ${said(w.to)}` : `${said(w.from)} to ${said(w.to)}`;
}

/** Why a wage request DOL's line has passed has no day to name. */
export const PWD_PASSED_LINE = "DOL has decided most of the requests filed around the same day as this one.";

/**
 * The line under the step a case is on, from the same estimate as the DOL decision card: when DOL likely decides the
 * PERM (with its range) or the wage request. Nothing for any other step, or when there's no dated estimate. One that
 * has passed is said so, as windowLine says a USCIS step's; how near the day is, is the stage's to say (expectedStage).
 */
export function roadEstimateLines(e: RoadEstimate, day: (iso: string) => string, today: string = readerToday()): Partial<Record<CaseRoadStepId, string>> {
  if (e.step === "perm" && e.perm.estimate?.kind === "date" && e.perm.estimate.estimatedDate) {
    const { estimatedDate, earliestDate, latestDate, passed } = e.perm.estimate;
    const last = latestDate && latestDate > estimatedDate ? latestDate : estimatedDate;
    if (last < today) return { perm: `A decision was likely by ${day(last)}.` };
    if (estimatedDate <= today) return { perm: `${likelyLead({ passed })} decided by ${day(last)}.` };
    const range = earliestDate && latestDate ? (earliestDate <= today ? `, and by ${day(latestDate)}` : `, between ${day(earliestDate)} and ${day(latestDate)}`) : "";
    return { perm: `${likelyLead({ passed })} decided around ${day(estimatedDate)}${range}.` };
  }
  if (e.step === "pwd") {
    if (e.pwd.passed) return { pwd: PWD_PASSED_LINE };
    if (e.pwd.date < today) return { pwd: `A determination was likely by ${day(e.pwd.date)}.` };
    return { pwd: `Likely determined around ${day(e.pwd.date)}.` };
  }
  return {};
}

/** Whether DOL still has the case: a wage request, recruitment or a PERM that's under way. */
export const isAtDol = (steps: readonly { id: string; state: string }[]): boolean =>
  steps.some((s) => (s.id === "pwd" || s.id === "recruitment" || s.id === "perm") && s.state !== "done" && s.state !== "ahead");
