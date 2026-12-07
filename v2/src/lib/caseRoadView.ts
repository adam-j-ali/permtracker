/**
 * A saved case's whole road, step by step, for the case page's "my road" view (Wave 1 item 7): from the wage request,
 * the I-140 or the I-130 to the card, each step with its state and the dates entered for it. The steps are the site's
 * one road (src/lib/road.ts) cut to the case's own (caseRoadOf: PERM, a self-petition or a family case); where the
 * case stands is the case's own computed stage (caseStatus), never worked out again here. Pure, so the view and its
 * test share it.
 */
import { caseRoadOf, isEbCategory, type CaseRoad, type CaseStatus } from "@/lib/perm";

export type RoadStepId = "pwd" | "recruitment" | "perm" | "i130" | "i140" | "visa" | "i485" | "consular" | "card";
export type RoadStepState = "done" | "now" | "ahead" | "stopped";

export interface RoadEvent {
  label: string;
  date: string;
}

export interface RoadViewStep {
  id: RoadStepId;
  name: string;
  state: RoadStepState;
  events: RoadEvent[];
  started: string | null;
  ended: string | null;
}

/** The case fields the road reads, as the case page holds them: every date "YYYY-MM-DD" or missing, the rest ignored. */
export interface RoadCase {
  caseStatus: CaseStatus;
  caseBasis?: "employment" | "family" | null;
  ebCategory?: string | null;
  greenCardPath?: "adjustment" | "consular" | null;
  [field: string]: unknown;
}

const dateOf = (c: RoadCase, field: string): string | null => {
  const v = c[field];
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};

const NAMES: Record<RoadStepId, string> = {
  pwd: "Wage request",
  recruitment: "Recruitment",
  perm: "PERM",
  i130: "I-130",
  i140: "I-140",
  visa: "Green card line",
  i485: "I-485",
  consular: "Consulate",
  card: "Green card",
};

/** Each step's dates, in the order they happen, by the case field that holds each. */
const EVENTS: Record<RoadStepId, readonly (readonly [field: string, label: string])[]> = {
  pwd: [["pwdFilingDate", "Wage request filed"], ["pwdDeterminationDate", "Wage determined"]],
  recruitment: [
    ["jobOrderStartDate", "Job order started"],
    ["sundayAdFirstDate", "First Sunday ad"],
    ["noticeOfFilingStartDate", "Notice of filing posted"],
    ["recruitmentEndDate", "Recruitment done"],
  ],
  perm: [["eta9089FilingDate", "PERM filed"], ["eta9089CertificationDate", "PERM certified"]],
  i130: [["i130FilingDate", "I-130 filed"], ["i130ApprovalDate", "I-130 approved"], ["i130DenialDate", "I-130 denied"]],
  i140: [["i140FilingDate", "I-140 filed"], ["i140ApprovalDate", "I-140 approved"]],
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
  consular: [["nvcReceivedDate", "At the NVC"], ["ds260SubmittedDate", "DS-260 sent"], ["consularInterviewDate", "Interview"]],
  card: [["cardProducedDate", "Card made"], ["cardReceivedDate", "Card received"]],
};

/** A denial on these fields stops the road at its step. */
const DENIED: Partial<Record<RoadStepId, string>> = { i130: "i130DenialDate", i485: "i485DenialDate" };

const ROADS: Record<CaseRoad, readonly RoadStepId[]> = {
  perm: ["pwd", "recruitment", "perm", "i140", "visa", "i485", "card"],
  petition: ["i140", "visa", "i485", "card"],
  family: ["i130", "visa", "i485", "card"],
};

/** The step a case's computed stage is on. */
function stepOfStatus(c: RoadCase, finalStep: RoadStepId): RoadStepId | "done" | "closed" {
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
  const road = caseRoadOf({ caseBasis: c.caseBasis ?? undefined, ebCategory: isEbCategory(c.ebCategory) ? c.ebCategory : undefined });
  const finalStep: RoadStepId = c.greenCardPath === "consular" ? "consular" : "i485";
  const steps = ROADS[road].map((id) => (id === "i485" ? finalStep : id));
  const at = stepOfStatus(c, finalStep);
  const stoppedAt = steps.find((id) => DENIED[id] && dateOf(c, DENIED[id]!)) ?? null;
  const nowIndex = at === "done" ? steps.length : at === "closed" ? -1 : steps.indexOf(at);
  return steps.map((id, i) => {
    const events = EVENTS[id].flatMap(([field, label]) => {
      const date = dateOf(c, field);
      return date ? [{ label, date }] : [];
    });
    events.sort((a, b) => a.date.localeCompare(b.date));
    let state: RoadStepState;
    if (stoppedAt === id) state = "stopped";
    else if (stoppedAt) state = steps.indexOf(stoppedAt) < i ? "ahead" : "done";
    else if (nowIndex < 0) state = events.length ? "done" : "ahead";
    else state = i < nowIndex ? "done" : i === nowIndex ? "now" : "ahead";
    return {
      id,
      name: id === "i485" && !c.greenCardPath ? "I-485 or consulate" : NAMES[id],
      state,
      events,
      started: events[0]?.date ?? null,
      ended: state === "done" || state === "stopped" ? events[events.length - 1]?.date ?? null : null,
    };
  });
}
