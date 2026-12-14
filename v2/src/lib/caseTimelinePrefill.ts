/**
 * A saved case's own answers for the green card timeline share form (ShareTimeline on the case's green card tab):
 * the category, the country the bulletin charges, the path and each date past PERM the case holds (a family case's
 * from the I-130 on, which the form counts apart from every employment figure). Only filled in:
 * nothing goes anywhere until the person presses Save, and a shared timeline waits for review like any other. The
 * public figures' own switch in Settings (counting a saved case's dates) is separate, and the merge reads the two as
 * one person when their dates agree (scripts/build_reported_cases.py).
 */

import { NVC_DATES, NVC_TIMELINE_OPEN, type TimelineInput } from "@convex/lib/communityTimeline";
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
};

/**
 * The case's answers, each left out when the case doesn't hold it or the day is still ahead of `today`. A consular
 * case's National Visa Center steps come only once the share form takes them (`nvcOpen`, NVC_TIMELINE_OPEN).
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
    greenCardOn: route === "consular" ? undefined : past(c.i485ApprovalDate),
    cardArrivedOn: past(c.cardReceivedDate),
    ...(nvcOpen && route === "consular" ? Object.fromEntries(NVC_DATES.map((f) => [f.id, past(c[f.caseField])])) : {}),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as TimelineInput;
}
