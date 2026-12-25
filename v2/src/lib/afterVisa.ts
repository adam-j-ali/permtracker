/**
 * What's left once a consulate has issued an immigrant visa: USCIS's immigrant fee, the entry while the visa is valid,
 * then the card. One text for the firm's next step and the person's own road, so the two can't differ.
 *
 * Sources, read Dec 23 2026:
 * - 22 CFR 42.72(a): an immigrant visa's validity "shall not exceed six months, beginning with the date of issuance",
 *   and 42.72(d) can make it shorter, so no last day is worked out here: the day printed on the visa is the one.
 * - USCIS, "USCIS Immigrant Fee" (uscis.gov/forms/filing-fees/uscis-immigrant-fee): paid online after the visa is
 *   picked up and before travel; it can be paid after arrival, but no card is sent until it is; a few groups are exempt.
 * - USCIS, "Consular Processing": contact it when the card hasn't come within 90 days of arriving.
 * A K-1 visa is a nonimmigrant's, exempt from the fee, and its day is a different field (k1VisaIssuedDate).
 */
// From its own file: the reminder words read this as they load, before the whole engine has (convex/lib/caseNoticeWords.ts).
import { FEE_SCHEDULE } from "@convex/lib/perm/calculators/greenCardFees";

export const IMMIGRANT_FEE_PAGE = "https://www.uscis.gov/forms/filing-fees/uscis-immigrant-fee";

export interface AfterVisaFields {
  visaIssuedDate?: unknown;
  usEntryDate?: unknown;
  cardProducedDate?: unknown;
  cardReceivedDate?: unknown;
}

export interface AfterVisa {
  /** "enter" until the entry's day is saved, then "card" until the card is made. */
  stage: "enter" | "card";
  text: string;
}

/** What to do between the visa and the entry: the case page, the firm's next step and the reminder (convex/lib/caseNotices.ts). */
export const ENTER_ON_VISA = `Pay USCIS's immigrant fee online ($${FEE_SCHEDULE.immigrantFee} a person, with a few groups exempt) before travelling, and enter the US by the expiration date printed on the visa. That's at most six months after it was issued, and can be sooner.`;

/** The step after an issued visa, or null before the visa and once the card is made or here. */
export function afterVisa(c: AfterVisaFields): AfterVisa | null {
  if (c.cardProducedDate || c.cardReceivedDate) return null;
  if (c.usEntryDate) {
    return {
      stage: "card",
      text: "USCIS mails the card once its immigrant fee is paid. If it hasn't come within 90 days of arriving, USCIS says to contact it.",
    };
  }
  if (!c.visaIssuedDate) return null;
  return { stage: "enter", text: ENTER_ON_VISA };
}
