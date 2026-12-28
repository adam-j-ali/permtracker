/**
 * The to-dos a case page offers, one press each, never added by itself. Only days the app already works out and doesn't
 * list as a deadline: the last day to ask for another look at a denial (the calculators' own, convex/lib/perm). A
 * request's answer day and a certified PERM's I-140 day are deadlines already, so they're never offered again.
 */
import { longDate } from "@convex/lib/months";
import { deniedFiling, type DeniedOf } from "@convex/lib/perm/calculators/deniedFiling";
import { deniedPetition, type DeniedPetitionInput } from "@convex/lib/perm/calculators/deniedPetition";
import { motionDeadline } from "@convex/lib/perm/calculators/motionDeadline";

export interface TodoOffer {
  words: string;
  /** "YYYY-MM-DD". */
  day: string;
}

type OfferCase = DeniedPetitionInput & {
  i485DenialDate?: string | null;
  i485ApprovalDate?: string | null;
  notes?: readonly { content: string; status: string }[];
};

/** The case's own filing and the ones it holds beside it, each read by deniedFiling. */
const FILINGS: readonly DeniedOf[] = ["case", "i539", "ead", "ap"];

/** `act` is the step and the form it goes on, as the case page's card for that denial names them. */
const offer = (act: string, what: string, day: string): TodoOffer => ({ words: `File ${act} for the ${what} by ${longDate(day) ?? day}`, day });
const AAO_ACT = { appeal: "the appeal or motion (Form I-290B)", motion: "the motion (Form I-290B)" } as const;

/** The offers still ahead of `today`, without one the case already holds as a note. */
export function todoOffers(c: OfferCase, today: string): TodoOffer[] {
  const found: TodoOffer[] = [];
  const petition = deniedPetition(c);
  if (petition) {
    // A revocation's appeal has a shorter time than its motion, and an I-130's appeal goes on a form of its own, so
    // only the appeal is named there.
    const act = petition.revoked || petition.on === "EOIR-29" ? `the appeal (Form ${petition.on})` : AAO_ACT.appeal;
    found.push(offer(act, `${petition.revoked ? "revoked" : "denied"} ${petition.form}`, petition.due));
  }
  const i485 = c.i485ApprovalDate ? null : motionDeadline(c.i485DenialDate);
  if (i485) found.push(offer(AAO_ACT.motion, "denied I-485", i485.due));
  for (const of of FILINGS) {
    const d = deniedFiling(c, of);
    if (d?.last && (d.review === "appeal" || d.review === "motion")) found.push(offer(AAO_ACT[d.review], `${d.revoked ? "revoked" : "denied"} ${d.form}`, d.last.due));
  }
  const held = new Set((c.notes ?? []).filter((n) => n.status !== "deleted").map((n) => n.content));
  return found.filter((o) => o.day >= today && !held.has(o.words));
}
