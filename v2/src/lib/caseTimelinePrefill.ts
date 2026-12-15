/**
 * A saved case's own answers for the green card timeline share form (ShareTimeline on the case's green card tab):
 * the category, the country the bulletin charges, the path and each date past PERM the case holds (a family case's
 * from the I-130 on, which the form counts apart from every employment figure). Only filled in:
 * nothing goes anywhere until the person presses Save, and a shared timeline waits for review like any other. The
 * public figures' own switch in Settings (counting a saved case's dates) is separate, and the merge reads the two as
 * one person when their dates agree (scripts/build_reported_cases.py).
 */

import { DATE_FIELDS, DETAIL_DATES, NVC_DATES, NVC_TIMELINE_OPEN, type Basis, type RouteId, type TimelineInput } from "@convex/lib/communityTimeline";
import { hasNoGreenCard, isAsylum } from "@convex/lib/perm/greenCard";
import {
  bulletinCountryOf,
  chargeabilityOf,
  greenCardPathOf,
  isFamilyBased,
  type EbCategory,
  type FamilyCategory,
  type GreenCardFields,
  type I140Category,
} from "@/lib/perm";

/** The community form's category for each subclass; EB-4 and EB-5 have none there. */
const FROM_EB: Partial<Record<EbCategory, string>> = {
  "EB-1A": "eb1",
  "EB-1B": "eb1",
  "EB-1C": "eb1",
  "EB-2": "eb2",
  "EB-2-NIW": "eb2-niw",
  "EB-3-professional": "eb3",
  "EB-3-skilled": "eb3",
  "EB-3-other": "eb3-other",
};
const FROM_I140: Record<I140Category, string> = { "EB-1": "eb1", "EB-2": "eb2", "EB-2-NIW": "eb2-niw", "EB-3": "eb3" };
/** The community form's category for each family category (convex/lib/communityTimeline.ts CATEGORIES). */
const FROM_FAMILY: Record<FamilyCategory, string> = { IR: "family-ir", F1: "f1", F2A: "f2a", F2B: "f2b", F3: "f3", F4: "f4" };

export type CaseForTimeline = GreenCardFields & {
  i140PremiumProcessing?: boolean | null;
  i140I907ReceivedDate?: string | null;
  i140FilingDate?: string | null;
  i140ApprovalDate?: string | null;
  /** A spouse's or child's case in the household: a dependent's timeline. */
  householdRole?: unknown;
};

/**
 * The road a case's shared timeline follows: where it finishes (null while the case hasn't said) and what it rests on.
 * The share form shows only that road's boxes: a consular case gets the National Visa Center and the interview abroad
 * and no I-485, an adjustment no consulate, a family case the I-130 and no I-140.
 */
export interface TimelineRoad {
  route: RouteId | null;
  basis: Basis;
}

/**
 * The case's road for the green card timelines, or null for a case they don't hold: an asylum case (its I-485 rests on
 * the asylum grant, no category the timelines count) and every road with no green card at its end.
 */
export function timelineRoadOf(c: CaseForTimeline): TimelineRoad | null {
  if (isAsylum(c) || hasNoGreenCard(c)) return null;
  return { route: greenCardPathOf(c) ?? null, basis: isFamilyBased(c) ? "family" : "employment" };
}

/** The dates a timeline on `route` can't keep (DATE_FIELDS and DETAIL_DATES name each one's routes). */
const offRoute = (route: RouteId): Set<string> =>
  new Set([...DATE_FIELDS, ...DETAIL_DATES].filter((f) => !(f.routes as readonly string[]).includes(route)).map((f) => f.id));

/**
 * The case's answers, each left out when the case doesn't hold it or the day is still ahead of `today`. A consular
 * case's National Visa Center steps come only once the share form takes them (`nvcOpen`, NVC_TIMELINE_OPEN). A day
 * from the other path is never filled in: the form doesn't show it, and a save would refuse it.
 */
export function timelineFromCase(c: CaseForTimeline, today: string, nvcOpen: boolean = NVC_TIMELINE_OPEN): TimelineInput {
  const past = (d: string | null | undefined) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today ? d : undefined);
  const route = greenCardPathOf(c);
  const column = bulletinCountryOf(chargeabilityOf(c));
  const family = isFamilyBased(c);
  const employmentCategory = c.ebCategory ? FROM_EB[c.ebCategory] : c.i140Category ? FROM_I140[c.i140Category] : undefined;
  const out: TimelineInput = {
    category: family ? (c.familyCategory ? FROM_FAMILY[c.familyCategory] : undefined) : employmentCategory,
    country: column ? (column === "worldwide" ? "row" : column) : undefined,
    route,
    applicant: c.householdRole === "spouse" || c.householdRole === "child" ? "dependent" : undefined,
    // A family case has no I-140, so neither its dates nor its premium processing.
    premium: !family && typeof c.i140PremiumProcessing === "boolean" ? c.i140PremiumProcessing : undefined,
    // Premium asked for after filing: the day USCIS received the I-907 is the timeline's "requested" day.
    premiumOn: family || c.i140PremiumProcessing !== true ? undefined : past(c.i140I907ReceivedDate),
    i130FiledOn: family ? past(c.i130FilingDate) : undefined,
    i130ApprovedOn: family ? past(c.i130ApprovalDate) : undefined,
    i140FiledOn: family ? undefined : past(c.i140FilingDate),
    i140ApprovedOn: family ? undefined : past(c.i140ApprovalDate),
    i485FiledOn: past(c.i485FilingDate),
    biometricsOn: past(c.i485BiometricsDate),
    interviewOn: route === "consular" ? past(c.consularInterviewDate) : past(c.i485InterviewDate),
    eadOn: past(c.eadApprovalDate),
    apOn: past(c.apApprovalDate),
    // Abroad, the timeline's green card day is the day the immigrant visa was issued.
    greenCardOn: route === "consular" ? past(c.visaIssuedDate) : past(c.i485ApprovalDate),
    cardArrivedOn: past(c.cardReceivedDate),
    ...(nvcOpen && route === "consular" ? Object.fromEntries(NVC_DATES.map((f) => [f.id, past(c[f.caseField])])) : {}),
  };
  const drop = route ? offRoute(route) : new Set<string>();
  return Object.fromEntries(Object.entries(out).filter(([k, v]) => v !== undefined && !drop.has(k))) as TimelineInput;
}
