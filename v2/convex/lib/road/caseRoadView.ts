/**
 * A saved case's whole road, step by step, for the case page's "my road" view (Wave 1 item 7) and the weekly email:
 * from the wage request, the I-140 or the I-130 to the card, each step with its state and the dates entered for it. The
 * steps are the site's one road (./steps.ts) cut to the case's own (caseRoadOf: PERM, a self-petition or a family
 * case); where the case stands is the case's own computed stage (caseStatus), never worked out again here. Pure, and
 * under convex/lib so the server reads the same road the pages draw; src/lib/caseRoadView.ts re-exports it.
 */
import { caseRoadShown, isEbCategory, petitionFormOf, type CaseRoad } from "../perm/greenCard";
import { noticeLabel, noticeStep, type AccountNotice } from "../../../src/lib/uscis/accountNotices";
import type { CaseStatus } from "../perm/statusTypes";
import { designationEvents, reregisteredForCurrentPeriod } from "../tps";
import { ROAD, TPS_ROAD, type TpsStepId } from "./steps";

export type CaseRoadStepId = "pwd" | "recruitment" | "perm" | "i130" | "asylum" | "i140" | "visa" | "i485" | "consular" | "card" | TpsStepId;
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
  caseBasis?: "employment" | "family" | "asylum" | "tps" | null;
  ebCategory?: string | null;
  greenCardPath?: "adjustment" | "consular" | null;
  [field: string]: unknown;
}

const dateOf = (c: RoadCase, field: string): string | null => {
  const v = c[field];
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};

/** The road's own names (./steps.ts, its menu names), and the two steps a case has beside it. */
const NAMES: Record<CaseRoadStepId, string> = {
  ...(Object.fromEntries(ROAD.map((s) => [s.id, s.menu])) as Record<(typeof ROAD)[number]["id"], string>),
  i130: "I-130",
  asylum: "Asylum (I-589)",
  card: "Green card",
  ...(Object.fromEntries(TPS_ROAD.map((s) => [s.id, s.name])) as Record<TpsStepId, string>),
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
  tpsFiled: [["i821FilingDate", "I-821 filed"]],
  tpsBiometrics: [["i821BiometricsDate", "Biometrics"]],
  tpsWorkPermit: [["eadFilingDate", "Work permit filed"], ["eadApprovalDate", "Work permit approved"]],
  tpsDecision: [["i821ApprovalDate", "TPS approved"], ["i821DenialDate", "TPS denied"]],
  tpsReregistration: [["tpsReregistrationDate", "Re-registered"]],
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
  // Temporary Protected Status has no green card at its end: it's kept by re-registering each period.
  tps: TPS_ROAD.map((s) => s.id),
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

/**
 * The notices the person's own USCIS account lists for the case (`accountNotices`, from convex/uscisAccountReads.ts
 * `noticesMine`, never a saved field), each on the step its form is (src/lib/uscis/accountNotices.ts) and labelled as
 * from their account. They show beside the step's dates and never move where the case stands.
 */
function accountEvents(c: RoadCase, id: CaseRoadStepId, steps: readonly CaseRoadStepId[]): { label: string; date: string }[] {
  const list = Array.isArray(c.accountNotices) ? (c.accountNotices as AccountNotice[]) : [];
  return list.flatMap((n) => {
    const step = noticeStep(n.form);
    return step === id && steps.includes(step) && /^\d{4}-\d{2}-\d{2}$/.test(n.on) ? [{ label: noticeLabel(n), date: n.on }] : [];
  });
}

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

/**
 * A TPS road's steps, each read from its own facts, in TPS_ROAD's order. A step is done once its closing fact is in
 * (the I-821 filed, or anything after it; the biometrics, or a decision or an approved work permit, which can't come
 * without them; the work permit approved; TPS approved; re-registered for the period in force, convex/lib/tps.ts), and
 * open while it's under way (the biometrics after the filing, the work permit filed, the decision after the
 * biometrics, re-registering after the approval). Every open step is where the person is; with none open, the first
 * step not done after the last one done. A denial that stands stops the road at the decision. A work permit never
 * filed stays ahead of an approved TPS, never done. One rule for the cards, the home, the email and the case page
 * (src/lib/myCase/road.ts).
 */
export function tpsStepStates(c: RoadCase): Record<TpsStepId, RoadStepState> {
  const d = (field: string) => dateOf(c, field);
  const has = (field: string) => typeof c[field] === "string" && (c[field] as string).trim() !== "";
  const approved = d("i821ApprovalDate");
  const denied = d("i821DenialDate");
  // A denial after an approval withdraws TPS; an approval after a denial (a reopened case) grants it.
  const deniedStands = !!denied && (!approved || denied > approved);
  const decided = !!approved || !!denied;
  const eadFiled = !!d("eadFilingDate") || has("eadReceiptNumber");
  const eadApproved = !!d("eadApprovalDate");
  const closed: Record<TpsStepId, boolean> = {
    tpsFiled: has("i821ReceiptNumber") || !!d("i821FilingDate") || !!d("i821BiometricsDate") || decided || eadFiled || eadApproved,
    tpsBiometrics: !!d("i821BiometricsDate") || decided || eadApproved,
    tpsWorkPermit: eadApproved,
    tpsDecision: !!approved && !deniedStands,
    tpsReregistration: reregisteredForCurrentPeriod(c),
  };
  const open: Record<TpsStepId, boolean> = {
    tpsFiled: false,
    tpsBiometrics: closed.tpsFiled && !closed.tpsBiometrics,
    tpsWorkPermit: eadFiled && !eadApproved,
    tpsDecision: closed.tpsBiometrics && !decided,
    tpsReregistration: closed.tpsDecision && !closed.tpsReregistration,
  };
  const ids = TPS_ROAD.map((s) => s.id);
  const decision = ids.indexOf("tpsDecision");
  const lastClosed = ids.reduce((last, id, i) => (closed[id] ? i : last), -1);
  const anyOpen = ids.some((id) => open[id]);
  const firstAfter = ids.findIndex((id, i) => i > lastClosed && !closed[id]);
  return Object.fromEntries(
    ids.map((id, i): [TpsStepId, RoadStepState] => {
      if (deniedStands && i === decision) return [id, "stopped"];
      if (deniedStands && i > decision) return [id, "ahead"];
      if (closed[id]) return [id, "done"];
      if (!deniedStands && (open[id] || (!anyOpen && i === firstAfter))) return [id, "now"];
      return [id, "ahead"];
    }),
  ) as Record<TpsStepId, RoadStepState>;
}

/**
 * A TPS road (TPS_ROAD): each step's own dates, and beside them, never moving a step, the day the work permit's card
 * ends and the country's designation dates (the re-registration window, the period's end) from the Federal Register.
 */
function tpsRoadView(c: RoadCase): RoadViewStep[] {
  const states = tpsStepStates(c);
  const expires = dateOf(c, "eadExpirationDate");
  const beside: Partial<Record<TpsStepId, RoadEvent[]>> = {
    tpsWorkPermit: expires ? [{ label: "Work permit card expires", date: expires }] : [],
    tpsReregistration: designationEvents(c),
  };
  return TPS_ROAD.map(({ id, name }) => {
    const own = EVENTS[id].flatMap(([field, label]) => {
      const date = dateOf(c, field);
      return date ? [{ label, date }] : [];
    });
    own.sort((a, b) => a.date.localeCompare(b.date));
    const state = states[id];
    return {
      id,
      name,
      state,
      events: [...own, ...(beside[id] ?? [])].sort((a, b) => a.date.localeCompare(b.date)),
      started: own[0]?.date ?? null,
      ended: state === "done" || state === "stopped" ? own[own.length - 1]?.date ?? null : null,
    };
  });
}

export function caseRoadView(c: RoadCase): RoadViewStep[] {
  if (c.caseBasis === "tps") return tpsRoadView(c);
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
    const own = [
      ...EVENTS[id].flatMap(([field, label]) => {
        const date = dateOf(c, field);
        return date ? [{ label: named(id, label), date }] : [];
      }),
      ...noticeEvents(c, id),
    ];
    own.sort((a, b) => a.date.localeCompare(b.date));
    // The notices from the person's USCIS account show beside the step's dates and never move where the case stands.
    const events = [...own, ...accountEvents(c, id, steps)].sort((a, b) => a.date.localeCompare(b.date));
    let state: RoadStepState;
    if (stoppedAt === id) state = "stopped";
    else if (stoppedAt) state = steps.indexOf(stoppedAt) < i ? "ahead" : "done";
    else if (nowIndex < 0) state = own.length || i < lastDated ? "done" : "ahead";
    else state = i < nowIndex ? "done" : i === nowIndex ? "now" : "ahead";
    return {
      id,
      // With no path picked, the last step is either, unless the case already holds its I-485.
      name: id === "i485" && !c.greenCardPath && !own.length && !heldNumber(c, "i485") ? "I-485 or consulate" : named(id, NAMES[id]),
      state,
      events,
      started: own[0]?.date ?? null,
      ended: state === "done" || state === "stopped" ? own[own.length - 1]?.date ?? null : null,
    };
  });
}

/**
 * What a person's own case is at, in a few words for its page's header and the weekly email: the road's step now
 * ("Now: I-140"), "Green card received" once every step is done, or null. The waiting side shows this, never the case
 * manager's stage badge: that reads `caseStatus`, which stays "pwd" on a road started from a later number.
 */
export function nowStepLabel(c: RoadCase): string | null {
  const steps = caseRoadView(c);
  const now = steps.find((s) => s.state === "now");
  if (now) return `Now: ${now.name}`;
  return restingLabel(c, steps);
}

/** The most characters a case's own name keeps. */
export const ROAD_NAME_MAX = 60;

/**
 * A case's name: the one its owner gave it (roadName), else the name the app gives it. Every place a person's own case
 * is named reads this: the cases cards, the case page's title, the home's map, the Monday email and Telegram.
 */
export function roadNameOf(c: object, fallback: string): string {
  const name = (c as { roadName?: unknown }).roadName;
  const own = typeof name === "string" ? name.trim() : "";
  return own || fallback;
}

/** A name as it's kept: spaces squeezed, at most ROAD_NAME_MAX characters; nothing left is no name. */
export function cleanRoadName(v: string): string | undefined {
  const s = v.replace(/\s+/g, " ").trim().slice(0, ROAD_NAME_MAX).trim();
  return s || undefined;
}

/**
 * Where a road rests when no step is under way, in a few words: a green card road with every step done has its card;
 * a TPS road was denied, re-registered for the period in force, or approved. Null when there's nothing to say.
 */
export function restingLabel(c: RoadCase, steps: readonly RoadViewStep[] = caseRoadView(c)): string | null {
  if (c.caseBasis === "tps") {
    const at = (id: CaseRoadStepId) => steps.find((s) => s.id === id)?.state;
    if (at("tpsDecision") === "stopped") return "TPS denied";
    if (at("tpsReregistration") === "done") return "Re-registered for this period";
    if (at("tpsDecision") === "done") return "TPS approved";
    return null;
  }
  return steps.length > 0 && steps.every((s) => s.state === "done") ? "Green card received" : null;
}

/**
 * What a road rests on, as the journey map's lane and the weekly email name it when a person keeps more than one: a
 * job, family or asylum, or Temporary Protected Status, which has no green card at its end. An unset basis is a job,
 * as every case was before family cases.
 */
export function greenCardKindName(caseBasis: unknown): string {
  if (caseBasis === "family") return "Green card through family";
  if (caseBasis === "asylum") return "Green card after asylum";
  if (caseBasis === "tps") return "Temporary Protected Status";
  return "Green card through a job";
}
