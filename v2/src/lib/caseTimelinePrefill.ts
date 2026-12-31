/**
 * A saved case's own answers for the green card timeline share form (ShareTimeline on the case's green card tab):
 * the category, the country the bulletin charges, the path and each date past PERM the case holds (a family case's
 * from the I-130 on, which the form counts apart from every employment figure). Only filled in:
 * nothing goes anywhere until the person presses Save, and a shared timeline waits for review like any other. The
 * public figures' own switch in Settings (counting a saved case's dates) is separate, and the merge reads the two as
 * one person when their dates agree (scripts/build_reported_cases.py).
 */

import { receiptsOfCase } from "@convex/lib/caseReceipts";
import {
  CONSULATE_STEPS_OPEN,
  DATE_FIELDS,
  DETAIL_DATES,
  eventFormOf,
  MAX_ACCOUNT_EVENTS,
  NVC_DATES,
  NVC_TIMELINE_OPEN,
  type AccountEvent,
  type Basis,
  type DateFieldId,
  type DetailDateId,
  type RouteId,
  type TimelineInput,
} from "@convex/lib/communityTimeline";
import {
  bulletinCountryOf,
  chargeabilityOf,
  greenCardPathOf,
  isFamilyBased,
  type EbCategory,
  type FamilyCategory,
  type GreenCardFields,
  type I140Category,
  petitionFormOf,
} from "@/lib/perm";
import { updatesForCase, type SavedReceiptUpdates } from "@/lib/uscis/accountUpdates";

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
  /** A work visa case (H-1B, H-2) has no green card road (SHARE_ROADS). */
  caseType?: unknown;
};

/** The road each kind of case shares on is one table (convex/lib/timelineShareRoads.ts, SHARE_ROADS). */
export { timelineRoadOf, type TimelineRoad } from "@convex/lib/timelineShareRoads";

/** A case date field, by name. */
type CaseDate = Extract<keyof CaseForTimeline, `${string}Date`>;

/**
 * Each shared timeline date and the case field it's read from, by path where the two paths keep it in different
 * fields. ONE table: a date the timelines take from a case is one row here. Which of them a road asks follows from
 * DATE_FIELDS and DETAIL_DATES (their basis and routes), so a family case is never filled an I-140 day.
 */
const FROM_CASE: Partial<Record<DateFieldId | DetailDateId, CaseDate | Record<RouteId, CaseDate>>> = {
  i130FiledOn: "i130FilingDate",
  i130ApprovedOn: "i130ApprovalDate",
  i140FiledOn: "i140FilingDate",
  i140ApprovedOn: "i140ApprovalDate",
  i485FiledOn: "i485FilingDate",
  biometricsOn: "i485BiometricsDate",
  interviewOn: { adjustment: "i485InterviewDate", consular: "consularInterviewDate" },
  eadOn: "eadApprovalDate",
  apOn: "apApprovalDate",
  // Abroad, the timeline's green card day is the day the immigrant visa was issued.
  greenCardOn: { adjustment: "i485ApprovalDate", consular: "visaIssuedDate" },
  cardArrivedOn: "cardReceivedDate",
};

/** The dates a timeline on `route` can't keep (DATE_FIELDS and DETAIL_DATES name each one's routes). */
const offRoute = (route: RouteId): Set<string> =>
  new Set([...DATE_FIELDS, ...DETAIL_DATES].filter((f) => !(f.routes as readonly string[]).includes(route)).map((f) => f.id));

/**
 * The case's answers, each left out when the case doesn't hold it or the day is still ahead of `today`. A consular
 * case's National Visa Center steps come only once the share form takes them (`nvcOpen`, NVC_TIMELINE_OPEN), and its
 * 221(g) and entry to the US under their own switch (`consulateOpen`, CONSULATE_STEPS_OPEN). A day
 * from the other path is never filled in: the form doesn't show it, and a save would refuse it.
 */
export function timelineFromCase(c: CaseForTimeline, today: string, nvcOpen: boolean = NVC_TIMELINE_OPEN, consulateOpen: boolean = CONSULATE_STEPS_OPEN): TimelineInput {
  const past = (d: string | null | undefined) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today ? d : undefined);
  const route = greenCardPathOf(c);
  const column = bulletinCountryOf(chargeabilityOf(c));
  const family = isFamilyBased(c);
  // A family case has no I-140, and an EB-4's or an EB-5's petition can't have premium processing.
  const premiumAsked = !family && petitionFormOf(c) === "I-140";
  const employmentCategory = c.ebCategory ? FROM_EB[c.ebCategory] : c.i140Category ? FROM_I140[c.i140Category] : undefined;
  const basis: Basis = family ? "family" : "employment";
  const path: RouteId = route === "consular" ? "consular" : "adjustment";
  const dates = Object.fromEntries(
    [...DATE_FIELDS, ...DETAIL_DATES]
      .filter((f) => !("basis" in f) || f.basis === basis)
      .map((f) => {
        const from = FROM_CASE[f.id];
        const field = typeof from === "object" ? from[path] : from;
        return [f.id, field ? past(c[field] as string | null | undefined) : undefined];
      }),
  );
  const out: TimelineInput = {
    ...dates,
    category: family ? (c.familyCategory ? FROM_FAMILY[c.familyCategory] : undefined) : employmentCategory,
    country: column ? (column === "worldwide" ? "row" : column) : undefined,
    route,
    applicant: c.householdRole === "spouse" || c.householdRole === "child" ? "dependent" : undefined,
    premium: premiumAsked && typeof c.i140PremiumProcessing === "boolean" ? c.i140PremiumProcessing : undefined,
    // Premium asked for after filing: the day USCIS received the I-907 is the timeline's "requested" day.
    premiumOn: !premiumAsked || c.i140PremiumProcessing !== true ? undefined : past(c.i140I907ReceivedDate),
    ...(nvcOpen && route === "consular" ? Object.fromEntries(NVC_DATES.map((f) => [f.id, past(c[f.caseField])])) : {}),
    ...(consulateOpen && route === "consular"
      ? { consularAdminProcessingOn: past(c.consularAdminProcessingDate), usEntryOn: past(c.usEntryDate) }
      : {}),
  };
  const drop = route ? offRoute(route) : new Set<string>();
  return Object.fromEntries(Object.entries(out).filter(([k, v]) => v !== undefined && !drop.has(k))) as TimelineInput;
}

/** The updates typed in on a case by hand, as a shared timeline records them: only the forms it takes, oldest first. */
export function typedForTimeline(c: Record<string, unknown>, saved: readonly SavedReceiptUpdates[]): AccountEvent[] {
  const byField = updatesForCase(c, saved);
  return receiptsOfCase(c as Record<string, string | undefined>)
    .flatMap(({ field, form: its }) => {
      const form = eventFormOf(its);
      return form ? (byField[field] ?? []).filter((l) => l.typed).map((l) => ({ on: l.on, form, ...(l.code ? { code: l.code } : {}) })) : [];
    })
    .sort((a, b) => a.on.localeCompare(b.on))
    .slice(-MAX_ACCOUNT_EVENTS);
}
