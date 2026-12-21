/**
 * "Getting started" for someone waiting on their own green card, fitted to their road: the person's own case
 * (pickOwnRoad) read as the road page reads it (myCaseRoad), so a step is asked for only where the road has it. A PERM
 * case only on a road with a labor certification, a receipt only ever "if you have one" with the filing day in its
 * place, and each form by the road's own name. Every step is ticked by what the account holds, never stored, and
 * links where the app does it today: the road's own page, the box on the home, or Settings.
 */
import { pickOwnRoad, type OwnRoadCandidate } from "@convex/lib/ownRoad";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { OWN_ROAD_FORM, uscisFormOf } from "@convex/lib/roadNumbers";
import { myCaseRoad, stepStarted, type MyRoadStep } from "@/lib/myCase/road";
import { caseRoadOf, isCaseBasis, isEbCategory } from "@/lib/perm";

export type WaitingChecklistId = "add_case" | "add_category" | "add_perm_case" | "add_petition" | "add_interview" | "turn_on_alerts";

export interface WaitingChecklistItem {
  id: WaitingChecklistId;
  label: string;
  description: string;
  href: string;
  done: boolean;
}

/** A case as the app's list returns it (cases.list): its owner's marks and every field the road reads. */
export interface WaitingChecklistCase extends OwnRoadCandidate {
  _id: string;
  [field: string]: unknown;
}

export interface WaitingChecklistInput {
  /** The account's live cases: the sample, a household member's and the person's own among them. */
  cases: readonly WaitingChecklistCase[];
  /** The USCIS receipts the account holds on a case or follows by email. */
  receipts: number;
  /** Everything the account follows (homeAlertsFrom). */
  alerts: number;
}

/** The green card home's box for any number, with "Start from your dates" under it (AddToMyRoad). */
const ADD_BOX = "/dashboard#add-receipt";
const ALERTS = "/settings?tab=notifications";

const alertsStep = (description: string, done: boolean): WaitingChecklistItem => ({
  id: "turn_on_alerts",
  label: "Turn on alerts",
  description,
  href: ALERTS,
  done,
});

export function waitingChecklist({ cases, receipts, alerts }: WaitingChecklistInput): WaitingChecklistItem[] {
  const road = pickOwnRoad(cases);
  if (!road) {
    // No road yet, so no kind of case to fit: the box takes any number, or starts the road from the dates.
    return [
      {
        id: "add_case",
        label: "Add your case",
        description: "Any number from it, or the dates you know",
        href: ADD_BOX,
        done: receipts > 0 || cases.some((c) => c.isSample !== true),
      },
      alertsStep("An email when your case moves", alerts > 0),
    ];
  }

  const href = `/cases/${road._id}`;
  const kind = caseRoadOf({
    caseBasis: isCaseBasis(road.caseBasis) ? road.caseBasis : undefined,
    ebCategory: isEbCategory(road.ebCategory) ? road.ebCategory : undefined,
  });
  const mine = myCaseRoad(road);
  const step = (key: MyRoadStep["key"]) => mine.steps.find((s) => s.key === key);
  if (hasNoGreenCard({ caseBasis: kind })) {
    // A TPS, DACA, naturalization, O-1 or OPT road (convex/lib/tps.ts, daca.ts, naturalization.ts, o1Road.ts,
    // optRoad.ts): its own form, which the box and the receipt alerts take, then the alert itself.
    const filed = mine.steps[0]!;
    const form = uscisFormOf(OWN_ROAD_FORM[kind as keyof typeof OWN_ROAD_FORM]);
    return [
      {
        id: "add_petition",
        label: `Add your ${form}`,
        description: "Its receipt if you have one, or the day it was filed",
        href,
        done: stepStarted(filed) || filed.state === "done" || receipts > 0,
      },
      alertsStep(`An email when USCIS moves your ${form}`, alerts > 0),
    ];
  }
  // The step a USCIS form is filed for: the I-589 on an asylum road, the petition on every other (the I-140, I-360 or
  // I-526 for a job, the I-130 for family), named as the road page names it.
  const petition = step(kind === "asylum" ? "asylum" : "petition")!;
  const form = kind === "asylum" ? "I-589" : petition.title;
  const petitionStep: WaitingChecklistItem = {
    id: "add_petition",
    label: `Add your ${form}`,
    description: "Its receipt if you have one, or the day it was filed",
    href,
    // A receipt on the home counts, but never for an I-589: the box and the receipt alerts don't take that form
    // (ROAD_FORMS, CASE_RECEIPT_FIELDS).
    done: stepStarted(petition) || petition.state === "done" || (kind !== "asylum" && receipts > 0),
  };

  if (kind === "asylum") {
    // The receipt alerts don't take the I-589, so the asylum road's alert is the reminder before its interview
    // (convex/lib/asylumInterview.ts).
    const interview = petition.dates.find((d) => d.field === "asylumInterviewDate");
    return [
      petitionStep,
      {
        id: "add_interview",
        label: "Add your interview date once it's set",
        description: "We'll remind you before it",
        href,
        done: !!interview?.value || petition.state === "done",
      },
    ];
  }
  if (kind === "family") return [petitionStep, alertsStep("An email when USCIS moves your case", alerts > 0)];

  // A job: the category says whether the road has a PERM. With none picked yet, a road is a PERM road only once a PERM
  // step is in (as every road saved before the category was); until then it may be a self-petition.
  const category = mine.about.find((f) => f.field === "ebCategory")?.value ?? null;
  const permIn = mine.steps.filter((s) => s.key === "pwd" || s.key === "perm").some(stepStarted);
  const hasPerm = kind === "perm" && (category !== null || permIn);
  return [
    {
      id: "add_category",
      label: "Add your green card category",
      description: "It sets your road's steps and your place in line",
      href,
      done: category !== null,
    },
    ...(hasPerm
      ? [{ id: "add_perm_case" as const, label: "Add your PERM case", description: "Its number if you have one, or the day it was filed", href, done: permIn }]
      : []),
    petitionStep,
    alertsStep(
      hasPerm ? "An email when DOL or USCIS moves your case" : category ? "An email when USCIS moves your case" : "An email when your case moves",
      alerts > 0,
    ),
  ];
}
