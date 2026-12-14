/**
 * A saved case's whole road, step by step, for the case page's "my road" view (Wave 1 item 7): from the wage request,
 * the I-140 or the I-130 to the card, each step with its state and the dates entered for it. The steps are the site's
 * one road (src/lib/road.ts) cut to the case's own (caseRoadOf: PERM, a self-petition or a family case); where the
 * case stands is the case's own computed stage (caseStatus), never worked out again here. Pure, so the view and its
 * test share it.
 */
import { caseRoadShown, isEbCategory, petitionFormOf, type CaseRoad, type CaseStatus } from "@/lib/perm";
import { ROAD } from "@/lib/road";
import { officialWindow, type EstimateCaseDates, type StepFiguresPayload } from "./caseStepEstimates";

export type CaseRoadStepId = "pwd" | "recruitment" | "perm" | "i130" | "asylum" | "i140" | "visa" | "i485" | "consular" | "card";
export type RoadStepState = "done" | "now" | "ahead" | "stopped";

export interface RoadEvent {
  label: string;
  date: string;
}

export interface RoadViewStep {
  id: CaseRoadStepId;
  name: string;
  state: RoadStepState;
  events: RoadEvent[];
  started: string | null;
  ended: string | null;
}

/** The case fields the road reads, as the case page holds them: every date "YYYY-MM-DD" or missing, the rest ignored. */
export interface RoadCase {
  caseStatus: CaseStatus;
  caseBasis?: "employment" | "family" | "asylum" | null;
  ebCategory?: string | null;
  greenCardPath?: "adjustment" | "consular" | null;
  [field: string]: unknown;
}

const dateOf = (c: RoadCase, field: string): string | null => {
  const v = c[field];
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};

/** The road's own names (src/lib/road.ts, its menu names), and the two steps a case has beside it. */
const NAMES: Record<CaseRoadStepId, string> = {
  ...(Object.fromEntries(ROAD.map((s) => [s.id, s.menu])) as Record<(typeof ROAD)[number]["id"], string>),
  i130: "I-130",
  asylum: "Asylum (I-589)",
  card: "Green card",
};

/** Each step's dates, in the order they happen, by the case field that holds each. */
const EVENTS: Record<CaseRoadStepId, readonly (readonly [field: string, label: string])[]> = {
  pwd: [["pwdFilingDate", "Wage request filed"], ["pwdDeterminationDate", "Wage determined"]],
  recruitment: [
    ["jobOrderStartDate", "Job order started"],
    ["sundayAdFirstDate", "First Sunday ad"],
    ["noticeOfFilingStartDate", "Notice of filing posted"],
    ["recruitmentEndDate", "Recruitment done"],
  ],
  perm: [
    ["eta9089FilingDate", "PERM filed"],
    ["eta9089CertificationDate", "PERM certified"],
    ["eta9089DenialDate", "PERM denied"],
    ["eta9089ReconsiderationDate", "Reconsideration asked"],
    ["eta9089ReconsiderationDeniedDate", "Reconsideration denied"],
    ["eta9089BalcaRequestDate", "BALCA appeal filed"],
  ],
  i130: [["i130FilingDate", "I-130 filed"], ["i130ApprovalDate", "I-130 approved"], ["i130DenialDate", "I-130 denied"]],
  asylum: [["i589FilingDate", "I-589 filed"], ["asylumInterviewDate", "Asylum interview"], ["asylumDecisionDate", "Asylum decided"]],
  i140: [["i140FilingDate", "I-140 filed"], ["i140ApprovalDate", "I-140 approved"], ["i140DenialDate", "I-140 denied"]],
  visa: [],
  i485: [
    ["i485FilingDate", "I-485 filed"],
    ["i485BiometricsDate", "Biometrics"],
    ["eadApprovalDate", "Work permit approved"],
    ["apApprovalDate", "Travel document approved"],
    ["i485InterviewDate", "Interview"],
    ["i485ApprovalDate", "I-485 approved"],
    ["i485DenialDate", "I-485 denied"],
  ],
  // State's order (convex/lib/perm/greenCard.ts CONSULAR_DATE_FIELDS); the visa and the entry only once a case keeps them.
  consular: [
    ["nvcReceivedDate", "At the NVC"],
    ["nvcWelcomeLetterDate", "Welcome letter"],
    ["nvcFeesPaidDate", "Fees paid"],
    ["ds260SubmittedDate", "DS-260 sent"],
    ["nvcDocumentarilyCompleteDate", "Documentarily complete"],
    ["consularInterviewLetterDate", "Interview letter"],
    ["consularInterviewDate", "Interview"],
    ["consularAdminProcessingDate", "221(g) processing"],
    ["visaIssuedDate", "Visa issued"],
    ["usEntryDate", "Entered the US"],
  ],
  card: [["cardProducedDate", "Card made"], ["cardReceivedDate", "Card received"]],
};

/** A denial on these fields stops the road at its step (PERM's only with no reconsideration or appeal after it). */
const DENIED: Partial<Record<CaseRoadStepId, string>> = { perm: "eta9089DenialDate", i130: "i130DenialDate", i140: "i140DenialDate", i485: "i485DenialDate" };

/** What a step's denial is still waiting on: a reconsideration or a BALCA appeal keeps a PERM denial open. */
function denialStands(c: RoadCase, id: CaseRoadStepId): boolean {
  const denied = DENIED[id] ? dateOf(c, DENIED[id]!) : null;
  if (!denied) return false;
  if (id === "i140" && dateOf(c, "i140ApprovalDate")) return false;
  if (id === "perm") {
    const reconsidering = dateOf(c, "eta9089ReconsiderationDate");
    const appealed = dateOf(c, "eta9089BalcaRequestDate");
    if ((reconsidering && reconsidering >= denied && !dateOf(c, "eta9089ReconsiderationDeniedDate")) || appealed) return false;
  }
  return true;
}

type Entry = { receivedDate?: string; responseSubmittedDate?: string };
const entries = (v: unknown): Entry[] => (Array.isArray(v) ? (v as Entry[]) : []);

/** DOL's RFIs on PERM, and USCIS's RFEs on the USCIS step each falls in by its date. */
function noticeEvents(c: RoadCase, id: CaseRoadStepId): { label: string; date: string }[] {
  const out: { label: string; date: string }[] = [];
  const push = (e: Entry, word: string) => {
    if (e.receivedDate) out.push({ label: `${word} received`, date: e.receivedDate });
    if (e.responseSubmittedDate) out.push({ label: `${word} answered`, date: e.responseSubmittedDate });
  };
  if (id === "perm") entries(c.rfiEntries).forEach((e) => push(e, "RFI"));
  if (id === "i140" || id === "i130" || id === "i485") {
    const i485 = dateOf(c, "i485FilingDate");
    for (const e of entries(c.rfeEntries)) {
      const onI485 = !!i485 && !!e.receivedDate && e.receivedDate >= i485;
      if ((id === "i485") === onI485) push(e, "RFE");
    }
  }
  return out;
}

/**
 * Each kind of case's steps, read from the one road: a PERM case walks it all, a self-petition from its I-140, a family
 * case from its I-130 to the green card line; the consulate stands in for the I-485 below, and every road ends at the
 * card.
 */
const ROAD_IDS: readonly CaseRoadStepId[] = ROAD.map((s) => s.id).filter((id) => id !== "consular");
const from = (id: CaseRoadStepId) => ROAD_IDS.slice(ROAD_IDS.indexOf(id));
const ROADS: Record<CaseRoad, readonly CaseRoadStepId[]> = {
  perm: [...ROAD_IDS, "card"],
  petition: [...from("i140"), "card"],
  family: ["i130", ...from("visa"), "card"],
  // An asylee adjusts in the US a year after the grant, with no visa bulletin wait and no consulate.
  asylum: ["asylum", "i485", "card"],
};

/** The step a case's computed stage is on. */
/** The date that closes a step: once it's in, the person has moved past it. */
const CLOSES: Partial<Record<CaseRoadStepId, string>> = {
  pwd: "pwdDeterminationDate",
  perm: "eta9089CertificationDate",
  i130: "i130ApprovalDate",
  asylum: "asylumDecisionDate",
  i140: "i140ApprovalDate",
  i485: "i485ApprovalDate",
  consular: "visaIssuedDate",
  card: "cardReceivedDate",
};

/** A step's own receipt or case number, when the case holds one: the step was filed even with no date typed yet. */
const NUMBER_OF: Partial<Record<CaseRoadStepId, string>> = {
  i130: "i130ReceiptNumber",
  asylum: "i589ReceiptNumber",
  i140: "i140ReceiptNumber",
  i485: "i485ReceiptNumber",
};

function heldNumber(c: RoadCase, id: CaseRoadStepId): boolean {
  const field = NUMBER_OF[id];
  const v = field ? c[field] : null;
  return typeof v === "string" && v.trim() !== "";
}

function stepOfStatus(c: RoadCase, finalStep: CaseRoadStepId): CaseRoadStepId | "done" | "closed" {
  switch (c.caseStatus) {
    case "pwd":
      return "pwd";
    case "recruitment":
      return "recruitment";
    case "eta9089":
      return "perm";
    case "i130":
      return dateOf(c, "i130ApprovalDate") ? "visa" : "i130";
    case "i140":
      return dateOf(c, "i140ApprovalDate") ? "visa" : "i140";
    case "i485":
    case "consular":
      return finalStep;
    case "complete":
      return dateOf(c, "cardReceivedDate") ? "done" : "card";
    case "closed":
      return "closed";
  }
}

export function caseRoadView(c: RoadCase): RoadViewStep[] {
  const category = { caseBasis: c.caseBasis ?? undefined, ebCategory: isEbCategory(c.ebCategory) ? c.ebCategory : undefined };
  const road = caseRoadShown({ ...(c as Record<string, unknown>), ...category });
  // An EB-4's petition is the I-360 and an EB-5's the I-526: the step and its dates carry the form's own name.
  const form = petitionFormOf(category);
  const named = (id: CaseRoadStepId, words: string) => (id === "i140" ? words.replace("I-140", form) : words);
  const finalStep: CaseRoadStepId = c.greenCardPath === "consular" ? "consular" : "i485";
  const steps = ROADS[road].map((id) => (id === "i485" && road !== "asylum" ? finalStep : id));
  const status = stepOfStatus(c, finalStep);
  // An asylum case is at its I-589 until the I-485 is filed (its stage reads the I-485 it walks to).
  const at = road === "asylum" && status === "i485" && !dateOf(c, "i485FilingDate") ? "asylum" : status;
  const stoppedAt = steps.find((id) => denialStands(c, id)) ?? null;
  // A stage the road has no step for (an empty case's first stage is the wage request) puts the person at its first step.
  const stored = at === "done" ? steps.length : at === "closed" ? -1 : Math.max(0, steps.indexOf(at));
  // Never behind what the case holds: the furthest step with a date or a receipt of its own, or the step after it once
  // its closing date is in. The stored stage stays "pwd" on a road started from a later number (Dec 10 2026: an I-140
  // receipt's road read "Now: Wage request").
  const held = steps.reduce((far, id, i) => (EVENTS[id].some(([field]) => dateOf(c, field)) || heldNumber(c, id) ? i : far), -1);
  const heldAt = held < 0 ? -1 : CLOSES[steps[held]!] && dateOf(c, CLOSES[steps[held]!]!) ? held + 1 : held;
  const nowIndex = stored < 0 || stoppedAt ? stored : Math.min(steps.length, Math.max(stored, heldAt));
  // On a closed case, the last step with a date of its own: every step before it was passed, the visa bulletin's wait
  // (which has no date) included. Dec 13 2026: a case closed with its card showed the bulletin step still "ahead".
  const lastDated = nowIndex < 0 ? steps.reduce((last, id, i) => (EVENTS[id].some(([field]) => dateOf(c, field)) || noticeEvents(c, id).length > 0 ? i : last), -1) : -1;
  return steps.map((id, i) => {
    const events = [
      ...EVENTS[id].flatMap(([field, label]) => {
        const date = dateOf(c, field);
        return date ? [{ label: named(id, label), date }] : [];
      }),
      ...noticeEvents(c, id),
    ];
    events.sort((a, b) => a.date.localeCompare(b.date));
    let state: RoadStepState;
    if (stoppedAt === id) state = "stopped";
    else if (stoppedAt) state = steps.indexOf(stoppedAt) < i ? "ahead" : "done";
    else if (nowIndex < 0) state = events.length || i < lastDated ? "done" : "ahead";
    else state = i < nowIndex ? "done" : i === nowIndex ? "now" : "ahead";
    return {
      id,
      // With no path picked, the last step is either, unless the case already holds its I-485.
      name: id === "i485" && !c.greenCardPath && !events.length && !heldNumber(c, "i485") ? "I-485 or consulate" : named(id, NAMES[id]),
      state,
      events,
      started: events[0]?.date ?? null,
      ended: state === "done" || state === "stopped" ? events[events.length - 1]?.date ?? null : null,
    };
  });
}

/**
 * The line under a pending I-485 on the road: USCIS's posted time counted from its filing (officialWindow, the same
 * rule as the green card tab's figure). Nothing until the figures come, before the filing, or once it's decided.
 */
export function roadStepLines(
  figures: StepFiguresPayload | null,
  c: EstimateCaseDates,
  day: (iso: string) => string,
): Partial<Record<CaseRoadStepId, string>> {
  const w = figures ? officialWindow("i485", figures, c) : null;
  return w ? { i485: `USCIS's posted time puts the decision between ${day(w.from)} and ${day(w.to)}.` } : {};
}

/** The estimate's shape the road reads (src/lib/caseStepEstimate.ts's result, narrowed to what it shows). */
export type RoadEstimate =
  | { step: "perm"; perm: { estimate: { kind: string; estimatedDate?: string; earliestDate?: string | null; latestDate?: string | null } | null } }
  | { step: "pwd"; pwd: { date: string } }
  | { step: null };

/**
 * The line under the step a case is on, from the same estimate as the DOL decision card: when DOL likely decides the
 * PERM (with its range) or the wage request. Nothing for any other step, or when there's no dated estimate.
 */
export function roadEstimateLines(e: RoadEstimate, day: (iso: string) => string): Partial<Record<CaseRoadStepId, string>> {
  if (e.step === "perm" && e.perm.estimate?.kind === "date" && e.perm.estimate.estimatedDate) {
    const { estimatedDate, earliestDate, latestDate } = e.perm.estimate;
    return {
      perm:
        `Likely decided around ${day(estimatedDate)}` +
        (earliestDate && latestDate ? `, between ${day(earliestDate)} and ${day(latestDate)}` : "") +
        ".",
    };
  }
  if (e.step === "pwd") return { pwd: `Likely determined around ${day(e.pwd.date)}.` };
  return {};
}

/**
 * What a person's own case is at, in a few words for its page's header: the road's step now ("Now: I-140"), "Green
 * card received" once every step is done, or null. The waiting side's header shows this, never the case manager's
 * stage badge: that reads `caseStatus`, which stays "pwd" on a road started from a later number (Dec 10 2026, "when i
 * add a case in top left it says pwd").
 */
export function nowStepLabel(c: RoadCase): string | null {
  const steps = caseRoadView(c);
  const now = steps.find((s) => s.state === "now");
  if (now) return `Now: ${now.name}`;
  if (steps.length > 0 && steps.every((s) => s.state === "done")) return "Green card received";
  return null;
}
